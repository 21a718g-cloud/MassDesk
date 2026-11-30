use crate::contracts::DownloadPhase;
use crate::downloads::manager::DownloadManager;
use crate::storage::db::DbError;
use crate::storage::{
    cleanup_download_files, list_pending_download_files, resolve_app_paths, resolve_data_root,
    AppPaths, CleanupSummary, Database, DownloadFile, StorageError,
};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

const GATE_OPEN: u8 = 0;
const GATE_DECIDING: u8 = 1;
const GATE_CLOSING: u8 = 2;

/// Coordinates window close requests so repeated clicks on X share one decision
/// and cancelling the prompt reopens the gate cleanly.
#[derive(Debug, Default)]
pub struct CloseGate {
    state: AtomicU8,
}

impl CloseGate {
    pub fn begin(&self) -> bool {
        self.state
            .compare_exchange(
                GATE_OPEN,
                GATE_DECIDING,
                Ordering::AcqRel,
                Ordering::Acquire,
            )
            .is_ok()
    }

    pub fn cancel(&self) {
        let _ = self.state.compare_exchange(
            GATE_DECIDING,
            GATE_OPEN,
            Ordering::AcqRel,
            Ordering::Acquire,
        );
    }

    pub fn finish(&self) {
        self.state.store(GATE_CLOSING, Ordering::Release);
    }

    pub fn can_exit(&self) -> bool {
        self.state.load(Ordering::Acquire) == GATE_CLOSING
    }
}

#[derive(Debug, thiserror::Error, Clone, PartialEq, Eq)]
pub enum LifecycleError {
    #[error("external installer, activation and diagnostic operations are disabled in smoke mode")]
    ExternalOperationsDisabledInSmokeMode,
}

/// Runtime mode controlling storage isolation and whether external OS operations are allowed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RunMode {
    Normal,
    Smoke { root: PathBuf },
}

impl RunMode {
    pub fn smoke() -> Result<Self, StorageError> {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let root =
            std::env::temp_dir().join(format!("massdesk-smoke-{}-{nonce}", std::process::id()));
        Ok(Self::Smoke { root })
    }

    pub fn from_args() -> Result<Self, StorageError> {
        let mut args = std::env::args_os().skip(1);
        let mut smoke = false;
        let mut smoke_dir: Option<PathBuf> = None;
        while let Some(arg) = args.next() {
            if arg == "--smoke" {
                smoke = true;
            } else if arg == "--smoke-dir" {
                if let Some(dir) = args.next() {
                    smoke = true;
                    smoke_dir = Some(PathBuf::from(dir));
                }
            }
        }
        if !smoke {
            return Ok(Self::Normal);
        }
        match smoke_dir {
            Some(root) => Ok(Self::Smoke { root }),
            None => Self::smoke(),
        }
    }

    pub fn is_smoke(&self) -> bool {
        matches!(self, Self::Smoke { .. })
    }

    pub fn paths(&self) -> Result<AppPaths, StorageError> {
        self.paths_with_overrides(None, None)
    }

    pub fn paths_with_overrides(
        &self,
        data_root_override: Option<&Path>,
        downloads_override: Option<&Path>,
    ) -> Result<AppPaths, StorageError> {
        match self {
            Self::Normal => match downloads_override {
                Some(dl) => {
                    let base = match data_root_override {
                        Some(custom) => Some(custom.to_path_buf()),
                        None => std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
                    };
                    resolve_app_paths(base.as_deref(), Some(dl))
                }
                None => resolve_data_root(data_root_override),
            },
            Self::Smoke { root } => resolve_app_paths(Some(root), downloads_override),
        }
    }

    pub fn require_external_operation(&self) -> Result<(), LifecycleError> {
        match self {
            Self::Normal => Ok(()),
            Self::Smoke { .. } => Err(LifecycleError::ExternalOperationsDisabledInSmokeMode),
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum CloseCleanupOutcome {
    NoPendingFiles,
    Cleaned(CleanupSummary),
    KeptFiles,
    Cancelled,
}

#[derive(Debug, PartialEq, Eq)]
pub enum ExitReady {
    Ready(CloseCleanupOutcome),
    Cancelled,
}

#[derive(Debug, thiserror::Error)]
pub enum CloseError {
    #[error(transparent)]
    Storage(#[from] StorageError),
    #[error(transparent)]
    Db(#[from] DbError),
    #[error("download state error while preparing exit: {0}")]
    Downloads(String),
}

/// Checks whether MassDesk-owned files exist in `Downloads/` and, when present,
/// invokes `ask_cleanup` (`Some(true)` = delete, `Some(false)` = keep, `None` = cancel close).
pub fn resolve_close_cleanup<F>(
    db: &Arc<Mutex<Database>>,
    downloads_dir: &Path,
    ask_cleanup: F,
) -> Result<CloseCleanupOutcome, CloseError>
where
    F: FnOnce(usize) -> Option<bool>,
{
    resolve_close_cleanup_excluding(db, downloads_dir, &HashSet::new(), ask_cleanup)
}

pub fn resolve_close_cleanup_excluding<F>(
    db: &Arc<Mutex<Database>>,
    downloads_dir: &Path,
    protected_job_dirs: &HashSet<String>,
    ask_cleanup: F,
) -> Result<CloseCleanupOutcome, CloseError>
where
    F: FnOnce(usize) -> Option<bool>,
{
    let registered: Vec<DownloadFile> = {
        let guard = db.lock().expect("database lock poisoned");
        guard
            .downloads(downloads_dir)?
            .into_iter()
            .filter(|f| !protected_job_dirs.contains(f.components().0))
            .collect()
    };
    if registered.is_empty() {
        let guard = db.lock().expect("database lock poisoned");
        guard.flush()?;
        return Ok(CloseCleanupOutcome::NoPendingFiles);
    }

    let pending = list_pending_download_files(downloads_dir, &registered)?;
    if pending.is_empty() {
        let guard = db.lock().expect("database lock poisoned");
        guard.flush()?;
        return Ok(CloseCleanupOutcome::NoPendingFiles);
    }

    match ask_cleanup(pending.len()) {
        Some(true) => {
            let summary = cleanup_download_files(downloads_dir, &registered)?;
            let guard = db.lock().expect("database lock poisoned");
            for file in &registered {
                guard.remove_download_file(downloads_dir, file)?;
            }
            guard.flush()?;
            Ok(CloseCleanupOutcome::Cleaned(summary))
        }
        Some(false) => {
            let guard = db.lock().expect("database lock poisoned");
            guard.flush()?;
            Ok(CloseCleanupOutcome::KeptFiles)
        }
        None => Ok(CloseCleanupOutcome::Cancelled),
    }
}

/// Pauses active downloads, runs optional Downloads cleanup prompt (skipping any mounted
/// installer images and paused/active resumable downloads), and flushes SQLite before allowing exit.
pub fn prepare_exit<F>(
    db: &Arc<Mutex<Database>>,
    downloads: &DownloadManager,
    downloads_dir: &Path,
    mounted_job_ids: &HashSet<String>,
    ask_cleanup: F,
) -> Result<ExitReady, CloseError>
where
    F: FnOnce(usize) -> Option<bool>,
{
    downloads.pause_all_and_wait();

    let jobs = downloads
        .list_jobs()
        .map_err(|e| CloseError::Downloads(e.to_string()))?;

    let mut protected_job_ids = mounted_job_ids.clone();
    for job in &jobs {
        if matches!(
            job.phase,
            DownloadPhase::Paused | DownloadPhase::Queued | DownloadPhase::Downloading
        ) {
            protected_job_ids.insert(job.id.clone());
        }
    }

    let protected_dirs: HashSet<String> = jobs
        .into_iter()
        .filter(|job| protected_job_ids.contains(&job.id))
        .map(|job| job.job_dir)
        .collect();

    let outcome = resolve_close_cleanup_excluding(db, downloads_dir, &protected_dirs, ask_cleanup)?;
    match outcome {
        CloseCleanupOutcome::Cancelled => Ok(ExitReady::Cancelled),
        CloseCleanupOutcome::Cleaned(summary) => {
            downloads
                .mark_cleaned_except(downloads_dir, &protected_job_ids)
                .map_err(|e| CloseError::Downloads(e.to_string()))?;
            Ok(ExitReady::Ready(CloseCleanupOutcome::Cleaned(summary)))
        }
        other => Ok(ExitReady::Ready(other)),
    }
}
