use massdesk_core::contracts::{ActivationTarget, Observation, ProcessOutcome};
use massdesk_core::storage::{resolve_app_paths, Database};
use massdesk_core::upstream::cache::{
    ensure_artifact_with, open_verified_for_execution, ArtifactCacheError, ArtifactTransport,
    VerifiedArtifact,
};
use massdesk_core::upstream::cas_adapter::{adapt_cas_output, redact_report, DiagnosticCapture};
use massdesk_core::upstream::manifest::{Artifact, ArtifactId, ArtifactManifest, OperationId};
use massdesk_core::upstream::runner::{
    build_cmd_c_raw_arg, build_elevated_mas_params, ExecutionOutcome, MockUpstreamExecutor,
    UpstreamError, UpstreamManager,
};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

struct TempDirGuard {
    path: PathBuf,
}

impl TempDirGuard {
    fn new(name: &str) -> Self {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("massdesk-up-test-{name}-{nonce}"));
        fs::create_dir_all(&path).unwrap();
        Self { path }
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

struct MockArtifactTransport {
    responses: HashMap<String, Result<Vec<u8>, String>>,
}

impl ArtifactTransport for MockArtifactTransport {
    fn fetch_bytes(&self, url: &str) -> Result<Vec<u8>, String> {
        self.responses
            .get(url)
            .cloned()
            .unwrap_or_else(|| Err(format!("missing fixture for {url}")))
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn test_manifest(mas_bytes: &[u8], cas_bytes: &[u8]) -> ArtifactManifest {
    let mas_commit = "6cfd6f455ffb4983ce567231d800f08c44c39f00".to_owned();
    let cas_commit = "5d2f48b18af15719a289c3de860af87ce2063838".to_owned();
    ArtifactManifest {
        artifacts: vec![
            Artifact {
                artifact_id: ArtifactId::MasAio,
                repository: "massgravel/Microsoft-Activation-Scripts".into(),
                path: "MAS/All-In-One-Version-KL/MAS_AIO.cmd".into(),
                url: format!(
                    "https://raw.githubusercontent.com/massgravel/Microsoft-Activation-Scripts/{mas_commit}/MAS/All-In-One-Version-KL/MAS_AIO.cmd"
                ),
                commit: mas_commit,
                sha256: sha256_hex(mas_bytes),
                bytes: mas_bytes.len() as u64,
                authors: vec!["WindowsAddict".into()],
                license: "GPL-3.0".into(),
                adapter_version: 1,
                allowed_operations: vec![OperationId::OfficeOhook, OperationId::WindowsHwid],
            },
            Artifact {
                artifact_id: ArtifactId::CasPowershell,
                repository: "gravesoft/CAS".into(),
                path: "Check-Activation-Status.ps1".into(),
                url: format!(
                    "https://raw.githubusercontent.com/gravesoft/CAS/{cas_commit}/Check-Activation-Status.ps1"
                ),
                commit: cas_commit,
                sha256: sha256_hex(cas_bytes),
                bytes: cas_bytes.len() as u64,
                authors: vec!["abbodi1406".into()],
                license: "MIT".into(),
                adapter_version: 1,
                allowed_operations: vec![OperationId::CasDiagnosis],
            },
        ],
    }
}

#[test]
fn cache_verifies_hash_rejects_corruption_and_detects_tampering_before_launch() {
    let temp = TempDirGuard::new("cache");
    let mas_bytes = b"@echo off\r\nrem mas\r\n";
    let cas_bytes = b"Write-Host 'cas'\r\n";
    let manifest = test_manifest(mas_bytes, cas_bytes);

    let mut responses = HashMap::new();
    responses.insert(manifest.artifacts[0].url.clone(), Ok(mas_bytes.to_vec()));
    responses.insert(manifest.artifacts[1].url.clone(), Ok(cas_bytes.to_vec()));
    let transport = MockArtifactTransport { responses };

    // First ensure downloads, verifies exact hash, and promotes atomically.
    let verified: VerifiedArtifact =
        ensure_artifact_with(&manifest, ArtifactId::MasAio, &temp.path, &transport).unwrap();
    assert_eq!(fs::read(&verified.path).unwrap(), mas_bytes);

    // Tamper with cached file on disk (different size and same-size byte swap) -> rejected before launch!
    fs::write(&verified.path, b"tampered").unwrap();
    assert!(matches!(
        open_verified_for_execution(&verified),
        Err(ArtifactCacheError::SizeMismatch { .. })
    ));
    let mut same_len = mas_bytes.to_vec();
    same_len[0] ^= 0xff;
    fs::write(&verified.path, &same_len).unwrap();
    assert!(matches!(
        open_verified_for_execution(&verified),
        Err(ArtifactCacheError::HashMismatch { .. })
    ));

    // Re-ensuring repairs tampered cache from verified upstream bytes.
    let repaired =
        ensure_artifact_with(&manifest, ArtifactId::MasAio, &temp.path, &transport).unwrap();
    assert!(open_verified_for_execution(&repaired).is_ok());

    // Divergent hash or interrupted download fails and leaves valid cache untouched.
    let mut bad_responses = HashMap::new();
    bad_responses.insert(manifest.artifacts[1].url.clone(), Ok(b"truncated".to_vec()));
    let bad_transport = MockArtifactTransport {
        responses: bad_responses,
    };
    assert!(matches!(
        ensure_artifact_with(
            &manifest,
            ArtifactId::CasPowershell,
            &temp.path,
            &bad_transport
        ),
        Err(ArtifactCacheError::SizeMismatch { .. } | ArtifactCacheError::HashMismatch { .. })
    ));
}

#[test]
fn runner_rejects_unallowed_operation_handles_uac_cancel_and_never_uses_plain_hwid() {
    let temp = TempDirGuard::new("runner");
    let paths = resolve_app_paths(Some(&temp.path), None).unwrap();
    fs::create_dir_all(&paths.data_dir).unwrap();
    let db = Arc::new(Mutex::new(
        Database::open(&paths.data_dir.join("massdesk.sqlite3")).unwrap(),
    ));

    let mas_bytes = b"@echo off\r\nrem mas\r\n";
    let cas_bytes = b"Write-Host 'cas'\r\n";
    let manifest = test_manifest(mas_bytes, cas_bytes);

    let mut responses = HashMap::new();
    responses.insert(manifest.artifacts[0].url.clone(), Ok(mas_bytes.to_vec()));
    responses.insert(manifest.artifacts[1].url.clone(), Ok(cas_bytes.to_vec()));
    let transport = Arc::new(MockArtifactTransport { responses });
    let executor = Arc::new(MockUpstreamExecutor::default());

    let mgr = UpstreamManager::with_adapters(
        db,
        paths.data_dir.clone(),
        manifest,
        transport,
        executor.clone(),
    );

    // Rejects mismatched artifact + operation pair.
    assert!(matches!(
        mgr.validate_operation(ArtifactId::CasPowershell, OperationId::WindowsHwid),
        Err(UpstreamError::OperationNotAllowed { .. })
    ));

    // Elevation refused (UAC cancel) yields Cancelled without silent fallback!
    executor.push_outcome(ExecutionOutcome {
        process_outcome: ProcessOutcome::Cancelled,
        exit_code: None,
        stdout: String::new(),
        stderr: "UAC cancelado".into(),
        elevation_denied: true,
    });
    let uac_op = mgr.run_activation(ActivationTarget::Windows).unwrap();
    assert_eq!(uac_op.operation.process_outcome, ProcessOutcome::Cancelled);

    // Verify Windows uses /HWID-NoEditionChange and Office uses /Ohook, never plain /HWID!
    executor.push_outcome(ExecutionOutcome {
        process_outcome: ProcessOutcome::Exited,
        exit_code: Some(0),
        stdout: String::new(),
        stderr: String::new(),
        elevation_denied: false,
    });
    executor.push_outcome(ExecutionOutcome {
        process_outcome: ProcessOutcome::Exited,
        exit_code: Some(0),
        stdout: "Windows Status\nName: Windows 11 Pro\nLicense Status: Licensed\nIsDigitalLicense=TRUE\n".into(),
        stderr: String::new(),
        elevation_denied: false,
    });
    let win_run = mgr.run_activation(ActivationTarget::Windows).unwrap();
    assert_eq!(win_run.operation.process_outcome, ProcessOutcome::Exited);
    assert!(win_run.diagnosis.is_some());
    assert_eq!(
        win_run.diagnosis.unwrap().windows_license,
        Observation::Confirmed
    );

    let calls = executor.recorded_calls();
    assert!(calls.iter().any(
        |c| c.operation == OperationId::WindowsHwid && c.switch_used == "/HWID-NoEditionChange"
    ));
    assert!(!calls.iter().any(|c| c.switch_used == "/HWID"));
}

#[test]
fn cas_adapter_parses_ohook_vnext_unlicensed_and_keeps_unknown_as_unknown() {
    // 1. Ohook present alongside underlying Unlicensed Office record -> ohook_detected = true,
    //    both evidence and underlying status preserved without falsely inventing Microsoft sub!
    let ohook_raw = "\
Windows Status
Name: Windows(R), Professional edition
Activation ID: 4de7cb65-cdf1-4de9-8ae8-e3cce27b9f2c
Partial Product Key: 3V66T
License Status: Licensed
IsDigitalLicense=TRUE

Office Status
Name: Office 24, Office24ProPlus2024VL_KMS_Client_AE edition
Activation ID: 5b5cf08f-b81a-431d-b080-3450d8620565
License Status: Unlicensed

Office Ohook Status
Ohook Status: Installed and active for Office C2R
";
    let obs_ohook = adapt_cas_output(
        DiagnosticCapture {
            artifact_id: ArtifactId::CasPowershell,
            commit: "5d2f48b18af15719a289c3de860af87ce2063838".into(),
            adapter_version: 1,
            stdout: ohook_raw.into(),
            stderr: String::new(),
            exit_code: Some(0),
            process_outcome: ProcessOutcome::Exited,
            started_at: 100,
            completed_at: 102,
        },
        "reports/diag-1.txt",
    );
    assert_eq!(obs_ohook.windows_license, Observation::Confirmed);
    assert!(obs_ohook.method_evidence.hwid_detected);
    assert!(obs_ohook.method_evidence.ohook_detected);
    assert_eq!(obs_ohook.office_license, Observation::Confirmed);
    assert!(obs_ohook
        .installations
        .iter()
        .any(|r| r.product_family == "office" && r.raw_status.as_deref() == Some("Unlicensed")));

    // 2. Office vNext Licensed.
    let vnext_raw = "\
Office vNext Status
Product: Microsoft 365 Apps for enterprise
LicenseState: Licensed
";
    let obs_vnext = adapt_cas_output(
        DiagnosticCapture {
            artifact_id: ArtifactId::CasPowershell,
            commit: "5d2f48b18af15719a289c3de860af87ce2063838".into(),
            adapter_version: 1,
            stdout: vnext_raw.into(),
            stderr: String::new(),
            exit_code: Some(0),
            process_outcome: ProcessOutcome::Exited,
            started_at: 200,
            completed_at: 201,
        },
        "reports/diag-2.txt",
    );
    assert!(obs_vnext.method_evidence.vnext_detected);
    assert_eq!(obs_vnext.office_license, Observation::Confirmed);

    // 3. Unknown / unrecognized CAS output with exitCode = 0 MUST stay Unknown!
    let unknown_obs = adapt_cas_output(
        DiagnosticCapture {
            artifact_id: ArtifactId::CasPowershell,
            commit: "5d2f48b18af15719a289c3de860af87ce2063838".into(),
            adapter_version: 1,
            stdout: "Unexpected completely new CAS format v99\nAll checks ran.\n".into(),
            stderr: "minor warning".into(),
            exit_code: Some(0),
            process_outcome: ProcessOutcome::Exited,
            started_at: 300,
            completed_at: 301,
        },
        "reports/diag-3.txt",
    );
    assert_eq!(unknown_obs.overall_license, Observation::Unknown);
    assert_eq!(unknown_obs.windows_license, Observation::Unknown);
    assert_eq!(unknown_obs.office_license, Observation::Unknown);
    assert!(!unknown_obs.warnings.is_empty());

    // 4. Export redaction strips 25-char product keys and partial keys.
    let raw_with_key = "Product Key: W269N-WFGWX-YVC9B-4J6C9-T83GX\nPartial Product Key: T83GX\n";
    let redacted = redact_report(raw_with_key);
    assert!(!redacted.contains("W269N-WFGWX"));
    assert!(!redacted.contains("T83GX"));
    assert!(redacted.contains("[REDACTED]"));
}

#[test]
fn elevated_mas_args_and_cmd_c_quote_paths_with_spaces() {
    let path = PathBuf::from(r"C:\Users\Joao Silva\AppData\Local\MassDesk\Data\MAS_AIO.cmd");
    let params = build_elevated_mas_params("office-ohook", &path);
    assert_eq!(
        params,
        r#"--elevated-mas office-ohook "C:\Users\Joao Silva\AppData\Local\MassDesk\Data\MAS_AIO.cmd""#
    );
    let raw_arg = build_cmd_c_raw_arg(&path, "/Ohook");
    assert_eq!(
        raw_arg,
        r#"/c ""C:\Users\Joao Silva\AppData\Local\MassDesk\Data\MAS_AIO.cmd" /Ohook /S""#
    );
    assert!(!raw_arg.contains("\"\"\""));
}

#[test]
fn cas_adapter_parses_real_banner_headings_and_ignores_negative_ohook() {
    let real_cas = "\
============================================================
===                   Windows Status                     ===
============================================================

Name: Windows(R), Core edition
Description: Windows(R) Operating System, RETAIL channel
License Status: Licensed

    The machine is permanently activated.
____________________________________________________________

Client Licensing Check information:
    LicenseState=SL_LICENSING_STATUS_LICENSED
    IsDigitalLicense=TRUE
____________________________________________________________

============================================================
===                Office Ohook Status                   ===
============================================================

Ohook for permanent Office activation is installed.
You can ignore the below mentioned Office activation status.

============================================================
===                   Office Status                      ===
============================================================

Name: Office 16, Office16O365ProPlusR_Subscription2 edition
License Status: Notification
Notification Reason: 0xC004F009 (grace time expired).
";
    let obs = adapt_cas_output(
        DiagnosticCapture {
            artifact_id: ArtifactId::CasPowershell,
            commit: "5d2f48b18af15719a289c3de860af87ce2063838".into(),
            adapter_version: 1,
            stdout: real_cas.into(),
            stderr: String::new(),
            exit_code: Some(0),
            process_outcome: ProcessOutcome::Exited,
            started_at: 400,
            completed_at: 402,
        },
        "reports/diag-real.txt",
    );
    assert_eq!(obs.windows_license, Observation::Confirmed);
    assert_eq!(obs.office_license, Observation::Confirmed);
    assert!(obs.method_evidence.hwid_detected);
    assert!(obs.method_evidence.ohook_detected);

    let not_installed = "\
============================================================
===                Office Ohook Status                   ===
============================================================

Ohook for permanent Office activation is not installed.

============================================================
===                   Office Status                      ===
============================================================

Name: Office 16, Office16O365ProPlusR_Subscription2 edition
License Status: Notification
";
    let obs_unactivated = adapt_cas_output(
        DiagnosticCapture {
            artifact_id: ArtifactId::CasPowershell,
            commit: "5d2f48b18af15719a289c3de860af87ce2063838".into(),
            adapter_version: 1,
            stdout: not_installed.into(),
            stderr: String::new(),
            exit_code: Some(0),
            process_outcome: ProcessOutcome::Exited,
            started_at: 500,
            completed_at: 501,
        },
        "reports/diag-unactivated.txt",
    );
    assert!(!obs_unactivated.method_evidence.ohook_detected);
    assert_eq!(obs_unactivated.office_license, Observation::Absent);
}
