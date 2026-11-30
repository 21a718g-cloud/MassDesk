use super::cache::{
    artifact_cache_path, ensure_artifact_with, open_verified_for_execution, ArtifactCacheError,
    ArtifactTransport, ProductionArtifactTransport, VerifiedArtifact,
};
use super::cas_adapter::{adapt_cas_output, redact_report, DiagnosticCapture};
use super::manifest::{Artifact, ArtifactId, ArtifactManifest, OperationId};
use crate::contracts::{
    ActivationTarget, ArtifactProvenance, DiagnosticObservation, Operation, OperationKind,
    ProcessOutcome,
};
use crate::events::unix_timestamp_secs;
use crate::storage::Database;
use std::collections::VecDeque;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordedUpstreamCall {
    pub artifact_id: ArtifactId,
    pub operation: OperationId,
    pub switch_used: String,
}

#[derive(Debug, Clone)]
pub struct ExecutionOutcome {
    pub process_outcome: ProcessOutcome,
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub elevation_denied: bool,
}

pub trait UpstreamExecutor: Send + Sync {
    fn execute(
        &self,
        verified: &VerifiedArtifact,
        operation: OperationId,
        switch_arg: &str,
    ) -> Result<ExecutionOutcome, String>;
}

#[derive(Default)]
pub struct MockUpstreamExecutor {
    outcomes: Mutex<VecDeque<ExecutionOutcome>>,
    calls: Mutex<Vec<RecordedUpstreamCall>>,
}

impl MockUpstreamExecutor {
    pub fn push_outcome(&self, outcome: ExecutionOutcome) {
        self.outcomes.lock().unwrap().push_back(outcome);
    }

    pub fn recorded_calls(&self) -> Vec<RecordedUpstreamCall> {
        self.calls.lock().unwrap().clone()
    }
}

impl UpstreamExecutor for MockUpstreamExecutor {
    fn execute(
        &self,
        verified: &VerifiedArtifact,
        operation: OperationId,
        switch_arg: &str,
    ) -> Result<ExecutionOutcome, String> {
        let _handle = open_verified_for_execution(verified).map_err(|e| e.to_string())?;
        self.calls.lock().unwrap().push(RecordedUpstreamCall {
            artifact_id: verified.artifact.artifact_id,
            operation,
            switch_used: switch_arg.to_owned(),
        });
        Ok(self
            .outcomes
            .lock()
            .unwrap()
            .pop_front()
            .unwrap_or(ExecutionOutcome {
                process_outcome: ProcessOutcome::Exited,
                exit_code: Some(0),
                stdout: String::new(),
                stderr: String::new(),
                elevation_denied: false,
            }))
    }
}

pub const ELEVATED_MAS_FLAG: &str = "--elevated-mas";

pub fn build_elevated_mas_params(op_id: &str, cmd_path: &Path) -> String {
    let escaped = cmd_path.to_string_lossy().replace('"', "\\\"");
    format!("{ELEVATED_MAS_FLAG} {op_id} \"{escaped}\"")
}

pub fn build_cmd_c_raw_arg(cmd_path: &Path, switch_arg: &str) -> String {
    let path_str = cmd_path.to_string_lossy();
    // cmd.exe /c ""path" /switch /S"" preserves quotes around paths containing spaces.
    format!("/c \"\"{path_str}\" {switch_arg} /S\"")
}

/// Runs a verified MAS script in an already-elevated child invocation before Tauri initializes.
pub fn run_elevated_mas_from_args(args: &[std::ffi::OsString]) -> Option<i32> {
    if args.first().and_then(|s| s.to_str()) != Some(ELEVATED_MAS_FLAG) {
        return None;
    }

    let op_str = args.get(1).and_then(|s| s.to_str())?;
    let cmd_path = args.get(2).map(PathBuf::from)?;
    let (operation, switch_arg) = match op_str {
        "office-ohook" => (OperationId::OfficeOhook, "/Ohook"),
        "windows-hwid" => (OperationId::WindowsHwid, "/HWID-NoEditionChange"),
        _ => return Some(2),
    };

    let Ok(manifest) = ArtifactManifest::bundled() else {
        return Some(3);
    };
    let Some(artifact) = manifest
        .artifacts
        .into_iter()
        .find(|a| a.artifact_id == ArtifactId::MasAio && a.allowed_operations.contains(&operation))
    else {
        return Some(4);
    };
    let verified = VerifiedArtifact {
        artifact,
        path: cmd_path,
    };
    let Ok(_lock) = open_verified_for_execution(&verified) else {
        return Some(5);
    };

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        use windows_sys::Win32::System::Threading::CREATE_NO_WINDOW;

        let raw_arg = build_cmd_c_raw_arg(&verified.path, switch_arg);
        match Command::new("cmd.exe")
            .raw_arg(raw_arg)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
        {
            Ok(status) => Some(status.code().unwrap_or(1)),
            Err(_) => Some(6),
        }
    }

    #[cfg(not(windows))]
    {
        let _ = switch_arg;
        Some(1)
    }
}

#[derive(Default)]
pub struct WindowsUpstreamExecutor;

impl UpstreamExecutor for WindowsUpstreamExecutor {
    #[cfg(windows)]
    fn execute(
        &self,
        verified: &VerifiedArtifact,
        operation: OperationId,
        switch_arg: &str,
    ) -> Result<ExecutionOutcome, String> {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_CANCELLED};
        use windows_sys::Win32::System::Threading::{
            GetExitCodeProcess, WaitForSingleObject, CREATE_NO_WINDOW, INFINITE,
        };
        use windows_sys::Win32::UI::Shell::{
            ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

        let _lock = open_verified_for_execution(verified).map_err(|e| e.to_string())?;

        match operation {
            OperationId::CasDiagnosis => {
                let output = Command::new("powershell.exe")
                    .args([
                        "-NoProfile",
                        "-NonInteractive",
                        "-WindowStyle",
                        "Hidden",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-File",
                    ])
                    .arg(&verified.path)
                    .arg(switch_arg)
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                    .map_err(|e| e.to_string())?;
                Ok(ExecutionOutcome {
                    process_outcome: ProcessOutcome::Exited,
                    exit_code: output.status.code(),
                    stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
                    stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
                    elevation_denied: false,
                })
            }
            OperationId::OfficeOhook | OperationId::WindowsHwid => {
                let op_id = match operation {
                    OperationId::OfficeOhook => "office-ohook",
                    OperationId::WindowsHwid => "windows-hwid",
                    OperationId::CasDiagnosis => unreachable!(),
                };
                let exe_path = std::env::current_exe().map_err(|e| e.to_string())?;
                let params_str = build_elevated_mas_params(op_id, &verified.path);

                let verb: Vec<u16> = "runas\0".encode_utf16().collect();
                let file: Vec<u16> = exe_path
                    .to_string_lossy()
                    .encode_utf16()
                    .chain(std::iter::once(0))
                    .collect();
                let params: Vec<u16> = params_str
                    .encode_utf16()
                    .chain(std::iter::once(0))
                    .collect();

                let mut sei = SHELLEXECUTEINFOW {
                    cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
                    fMask: SEE_MASK_NOCLOSEPROCESS,
                    hwnd: std::ptr::null_mut(),
                    lpVerb: verb.as_ptr(),
                    lpFile: file.as_ptr(),
                    lpParameters: params.as_ptr(),
                    lpDirectory: std::ptr::null(),
                    nShow: SW_HIDE,
                    hInstApp: std::ptr::null_mut(),
                    lpIDList: std::ptr::null_mut(),
                    lpClass: std::ptr::null(),
                    hkeyClass: std::ptr::null_mut(),
                    dwHotKey: 0,
                    Anonymous: unsafe { std::mem::zeroed() },
                    hProcess: std::ptr::null_mut(),
                };

                let ok = unsafe { ShellExecuteExW(&mut sei) };
                if ok == 0 {
                    let err = unsafe { GetLastError() };
                    if err == ERROR_CANCELLED {
                        return Ok(ExecutionOutcome {
                            process_outcome: ProcessOutcome::Cancelled,
                            exit_code: None,
                            stdout: String::new(),
                            stderr: "Operação cancelada no pedido de elevação (UAC).".to_owned(),
                            elevation_denied: true,
                        });
                    }
                    return Err(format!("falha ao solicitar elevação UAC (código {err})"));
                }

                let mut exit_code: u32 = 0;
                if !sei.hProcess.is_null() {
                    unsafe {
                        WaitForSingleObject(sei.hProcess, INFINITE);
                        GetExitCodeProcess(sei.hProcess, &mut exit_code);
                        CloseHandle(sei.hProcess);
                    }
                }

                Ok(ExecutionOutcome {
                    process_outcome: ProcessOutcome::Exited,
                    exit_code: Some(exit_code as i32),
                    stdout: String::new(),
                    stderr: String::new(),
                    elevation_denied: false,
                })
            }
        }
    }

    #[cfg(not(windows))]
    fn execute(
        &self,
        _verified: &VerifiedArtifact,
        _operation: OperationId,
        _switch_arg: &str,
    ) -> Result<ExecutionOutcome, String> {
        Err("execução upstream disponível apenas no Windows".to_owned())
    }
}

#[derive(Debug, thiserror::Error)]
pub enum UpstreamError {
    #[error("operação {operation:?} não permitida para o artefacto {artifact:?}")]
    OperationNotAllowed {
        artifact: ArtifactId,
        operation: OperationId,
    },
    #[error(transparent)]
    Cache(#[from] ArtifactCacheError),
    #[error("falha na execução upstream: {0}")]
    Execution(String),
    #[error("erro interno de persistência: {0}")]
    Persistence(String),
}

#[derive(Debug, Clone)]
pub struct ActivationRunResult {
    pub operation: Operation,
    pub diagnosis: Option<DiagnosticObservation>,
}

pub struct UpstreamManager {
    db: Arc<Mutex<Database>>,
    data_dir: PathBuf,
    manifest: ArtifactManifest,
    transport: Arc<dyn ArtifactTransport>,
    executor: Arc<dyn UpstreamExecutor>,
}

impl UpstreamManager {
    pub fn new(db: Arc<Mutex<Database>>, data_dir: PathBuf, manifest: ArtifactManifest) -> Self {
        Self::with_adapters(
            db,
            data_dir,
            manifest,
            Arc::new(ProductionArtifactTransport),
            Arc::new(WindowsUpstreamExecutor),
        )
    }

    pub fn with_adapters(
        db: Arc<Mutex<Database>>,
        data_dir: PathBuf,
        manifest: ArtifactManifest,
        transport: Arc<dyn ArtifactTransport>,
        executor: Arc<dyn UpstreamExecutor>,
    ) -> Self {
        Self {
            db,
            data_dir,
            manifest,
            transport,
            executor,
        }
    }

    pub fn provenance(&self) -> Vec<ArtifactProvenance> {
        self.manifest
            .artifacts
            .iter()
            .map(|a| {
                let path = artifact_cache_path(&self.data_dir, a);
                ArtifactProvenance {
                    artifact_id: match a.artifact_id {
                        ArtifactId::MasAio => "mas-aio".to_owned(),
                        ArtifactId::CasPowershell => "cas-powershell".to_owned(),
                    },
                    repository: a.repository.clone(),
                    path: a.path.clone(),
                    url: a.url.clone(),
                    commit: a.commit.clone(),
                    sha256: a.sha256.clone(),
                    bytes: a.bytes,
                    authors: a.authors.clone(),
                    license: a.license.clone(),
                    adapter_version: a.adapter_version,
                    allowed_operations: a
                        .allowed_operations
                        .iter()
                        .map(|op| match op {
                            OperationId::OfficeOhook => "office-ohook".to_owned(),
                            OperationId::WindowsHwid => "windows-hwid".to_owned(),
                            OperationId::CasDiagnosis => "cas-diagnosis".to_owned(),
                        })
                        .collect(),
                    cached_present: path.is_file(),
                }
            })
            .collect()
    }

    pub fn validate_operation(
        &self,
        artifact_id: ArtifactId,
        operation: OperationId,
    ) -> Result<Artifact, UpstreamError> {
        let artifact = self
            .manifest
            .artifacts
            .iter()
            .find(|a| a.artifact_id == artifact_id)
            .cloned()
            .ok_or(ArtifactCacheError::UnknownArtifact(artifact_id))?;
        if !artifact.allowed_operations.contains(&operation) {
            return Err(UpstreamError::OperationNotAllowed {
                artifact: artifact_id,
                operation,
            });
        }
        Ok(artifact)
    }

    pub fn diagnose(&self) -> Result<DiagnosticObservation, UpstreamError> {
        let artifact =
            self.validate_operation(ArtifactId::CasPowershell, OperationId::CasDiagnosis)?;
        let verified = ensure_artifact_with(
            &self.manifest,
            ArtifactId::CasPowershell,
            &self.data_dir,
            &*self.transport,
        )?;
        let started_at = unix_timestamp_secs();
        let outcome = self
            .executor
            .execute(&verified, OperationId::CasDiagnosis, "-Pass")
            .map_err(UpstreamError::Execution)?;
        let completed_at = unix_timestamp_secs();

        let reports_dir = self.data_dir.join("reports");
        fs::create_dir_all(&reports_dir).map_err(|e| UpstreamError::Persistence(e.to_string()))?;
        let report_name = format!("cas-{completed_at}.txt");
        let report_path = reports_dir.join(&report_name);
        let raw_report = format!(
            "=== STDOUT ===\n{}\n=== STDERR ===\n{}",
            outcome.stdout, outcome.stderr
        );
        fs::write(&report_path, &raw_report)
            .map_err(|e| UpstreamError::Persistence(e.to_string()))?;

        let obs = adapt_cas_output(
            DiagnosticCapture {
                artifact_id: ArtifactId::CasPowershell,
                commit: artifact.commit,
                adapter_version: artifact.adapter_version,
                stdout: outcome.stdout,
                stderr: outcome.stderr,
                exit_code: outcome.exit_code,
                process_outcome: outcome.process_outcome,
                started_at,
                completed_at,
            },
            &format!("reports/{report_name}"),
        );

        let guard = self
            .db
            .lock()
            .map_err(|_| UpstreamError::Persistence("database lock poisoned".to_owned()))?;
        guard
            .save_diagnostic(&obs)
            .map_err(|e| UpstreamError::Persistence(e.to_string()))?;
        Ok(obs)
    }

    pub fn latest_diagnostic(&self) -> Result<Option<DiagnosticObservation>, UpstreamError> {
        let guard = self
            .db
            .lock()
            .map_err(|_| UpstreamError::Persistence("database lock poisoned".to_owned()))?;
        guard
            .latest_diagnostic()
            .map_err(|e| UpstreamError::Persistence(e.to_string()))
    }

    pub fn run_activation(
        &self,
        target: ActivationTarget,
    ) -> Result<ActivationRunResult, UpstreamError> {
        let (op_id, op_kind, switch_arg) = match target {
            ActivationTarget::Office => (
                OperationId::OfficeOhook,
                OperationKind::OfficeOhook,
                "/Ohook",
            ),
            ActivationTarget::Windows => (
                OperationId::WindowsHwid,
                OperationKind::WindowsHwid,
                "/HWID-NoEditionChange",
            ),
        };

        self.validate_operation(ArtifactId::MasAio, op_id)?;
        let verified = ensure_artifact_with(
            &self.manifest,
            ArtifactId::MasAio,
            &self.data_dir,
            &*self.transport,
        )?;
        let started_at = unix_timestamp_secs();
        let outcome = self
            .executor
            .execute(&verified, op_id, switch_arg)
            .map_err(UpstreamError::Execution)?;
        let completed_at = unix_timestamp_secs();

        let operation = Operation {
            id: format!("act-{started_at}"),
            kind: op_kind,
            job_id: None,
            edition_id: None,
            install_architecture: None,
            process_outcome: outcome.process_outcome,
            exit_code: outcome.exit_code,
            installation_confirmed: false,
            awaiting_inventory: false,
            mount_image_path: None,
            mount_letter: None,
            error: if outcome.elevation_denied {
                Some("Operação recusada no pedido de elevação (UAC).".to_owned())
            } else if outcome.stderr.trim().is_empty() {
                None
            } else {
                Some(outcome.stderr.trim().to_owned())
            },
            started_at,
            completed_at: Some(completed_at),
        };

        {
            let guard = self
                .db
                .lock()
                .map_err(|_| UpstreamError::Persistence("database lock poisoned".to_owned()))?;
            guard
                .save_operation(&operation)
                .map_err(|e| UpstreamError::Persistence(e.to_string()))?;
        }

        let diagnosis =
            if outcome.elevation_denied || outcome.process_outcome == ProcessOutcome::Cancelled {
                None
            } else {
                Some(self.diagnose()?)
            };

        Ok(ActivationRunResult {
            operation,
            diagnosis,
        })
    }

    pub fn export_redacted_report(&self, report_ref: &str) -> Result<String, UpstreamError> {
        let filename = Path::new(report_ref)
            .file_name()
            .and_then(|n| n.to_str())
            .filter(|n| !n.contains("..") && !n.contains('/') && !n.contains('\\'))
            .ok_or_else(|| {
                UpstreamError::Persistence("referência de relatório inválida".to_owned())
            })?;
        let path = self.data_dir.join("reports").join(filename);
        let raw =
            fs::read_to_string(&path).map_err(|e| UpstreamError::Persistence(e.to_string()))?;
        Ok(redact_report(&raw))
    }
}
