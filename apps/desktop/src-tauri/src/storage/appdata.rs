use serde::Serialize;
use std::env;
use std::fs::{self, File, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};
use thiserror::Error;
use ts_rs::TS;

const APP_DIR_NAME: &str = "MassDesk";
const DATA_DIR_NAME: &str = "Data";
const DOWNLOADS_DIR_NAME: &str = "Downloads";

/// Resolved directories used by MassDesk under `%LOCALAPPDATA%\MassDesk`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppPaths {
    pub root_dir: PathBuf,
    pub data_dir: PathBuf,
    pub downloads_dir: PathBuf,
    pub custom_downloads_override: bool,
}

/// Summary of deleted files and reclaimed bytes after post-install or exit cleanup.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, TS)]
pub struct CleanupSummary {
    pub removed_files: usize,
    #[ts(type = "number")]
    pub reclaimed_bytes: u64,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum StorageError {
    #[error("LOCALAPPDATA is unavailable or empty")]
    MissingLocalAppData,
    #[error("downloads override path must not be empty")]
    EmptyDownloadsOverride,
    #[error("failed to inspect or clean storage path {path}: {reason}")]
    Io { path: PathBuf, reason: String },
}

/// Resolves MassDesk storage directories from the host `LOCALAPPDATA` environment variable.
pub fn resolve_system_app_paths(
    downloads_override: Option<&Path>,
) -> Result<AppPaths, StorageError> {
    let local_app_data = env::var_os("LOCALAPPDATA").map(PathBuf::from);
    resolve_app_paths(local_app_data.as_deref(), downloads_override)
}

/// Resolves `Data` and `Downloads` directories inside `<LOCALAPPDATA>\MassDesk`.
///
/// Keeping app state in AppData avoids writing folders beside `MassDesk.exe` when
/// launched directly from the user's Downloads folder or Desktop.
pub fn resolve_app_paths(
    local_app_data: Option<&Path>,
    downloads_override: Option<&Path>,
) -> Result<AppPaths, StorageError> {
    let base = local_app_data
        .filter(|path| !path.as_os_str().is_empty())
        .ok_or(StorageError::MissingLocalAppData)?;

    absolute(base)?;
    let root_dir = base.join(APP_DIR_NAME);
    let data_dir = root_dir.join(DATA_DIR_NAME);

    let (downloads_dir, custom_downloads_override) = match downloads_override {
        Some(path) => {
            if path.as_os_str().is_empty() {
                return Err(StorageError::EmptyDownloadsOverride);
            }
            absolute(path)?;
            (path.to_path_buf(), true)
        }
        None => (root_dir.join(DOWNLOADS_DIR_NAME), false),
    };

    Ok(AppPaths {
        root_dir,
        data_dir,
        downloads_dir,
        custom_downloads_override,
    })
}

fn fault(path: &Path, reason: impl ToString) -> StorageError {
    StorageError::Io {
        path: path.into(),
        reason: reason.to_string(),
    }
}

fn absolute(path: &Path) -> Result<(), StorageError> {
    if !path.is_absolute()
        || path
            .components()
            .any(|c| c == std::path::Component::ParentDir)
    {
        return Err(fault(path, "expected an absolute storage directory"));
    }
    Ok(())
}

/// An alternate base is selected through the native folder dialog. Keep our files
/// in a MassDesk child even when the user selects a folder that contains other data.
pub fn resolve_data_root(override_path: Option<&Path>) -> Result<AppPaths, StorageError> {
    match override_path {
        Some(base) => resolve_app_paths(Some(base), None),
        None => resolve_system_app_paths(None),
    }
}

#[cfg(windows)]
fn is_link(metadata: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    metadata.file_attributes()
        & windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT
        != 0
}

#[cfg(not(windows))]
fn is_link(metadata: &fs::Metadata) -> bool {
    metadata.is_symlink()
}

/// Hold each ancestor open without FILE_SHARE_DELETE throughout inspection and
/// removal. A junction replacement between a pathname check and use cannot
/// redirect cleanup while these handles remain open.
pub struct DirectoryGuard {
    _handles: Vec<File>,
}

impl DirectoryGuard {
    pub fn open(path: &Path, create: bool) -> Result<Self, StorageError> {
        absolute(path)?;
        let mut handles = Vec::new();
        for ancestor in path.ancestors().collect::<Vec<_>>().into_iter().rev() {
            if create && !ancestor.try_exists().map_err(|e| fault(ancestor, e))? {
                match fs::create_dir(ancestor) {
                    Err(e) if e.kind() != io::ErrorKind::AlreadyExists => {
                        return Err(fault(ancestor, e))
                    }
                    _ => (),
                }
            }
            let mut options = OpenOptions::new();
            options.read(true);
            #[cfg(windows)]
            {
                use std::os::windows::fs::OpenOptionsExt;
                use windows_sys::Win32::Storage::FileSystem::*;
                options
                    .access_mode(FILE_READ_ATTRIBUTES)
                    .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
                    .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT);
            }
            let handle = options.open(ancestor).map_err(|e| fault(ancestor, e))?;
            let metadata = handle.metadata().map_err(|e| fault(ancestor, e))?;
            if !metadata.is_dir()
                || is_link(&metadata)
                || fs::symlink_metadata(ancestor)
                    .map_err(|e| fault(ancestor, e))?
                    .is_symlink()
            {
                return Err(fault(ancestor, "storage crosses a link or non-directory"));
            }
            handles.push(handle);
        }
        Ok(Self { _handles: handles })
    }
}

pub fn prepare_storage(paths: &AppPaths) -> Result<DirectoryGuard, StorageError> {
    let guard = DirectoryGuard::open(&paths.data_dir, true)?;
    // A unique probe cannot truncate another file and checks the real write path.
    tempfile::tempfile_in(&paths.data_dir).map_err(|e| fault(&paths.data_dir, e))?;
    if !paths.custom_downloads_override {
        DirectoryGuard::open(&paths.downloads_dir, true)?;
    }
    Ok(guard)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DownloadFile {
    job: String,
    name: String,
}

impl DownloadFile {
    pub fn new(job: &str, name: &str) -> Result<Self, StorageError> {
        for part in [job, name] {
            let stem = part.split('.').next().unwrap_or("").to_ascii_uppercase();
            let device = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
                || (stem.starts_with("COM") || stem.starts_with("LPT"))
                    && stem.len() == 4
                    && stem.as_bytes()[3].is_ascii_digit();
            if stem.is_empty()
                || part.ends_with('.')
                || device
                || !part
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
            {
                return Err(fault(
                    Path::new(part),
                    "invalid download filename component",
                ));
            }
        }
        Ok(Self {
            job: job.into(),
            name: name.into(),
        })
    }

    pub fn components(&self) -> (&str, &str) {
        (&self.job, &self.name)
    }
}

fn open_download(path: &Path, remove: bool) -> Result<Option<File>, StorageError> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::*;
        options
            .access_mode(FILE_READ_ATTRIBUTES | if remove { DELETE } else { 0 })
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS);
    }
    match options.open(path) {
        Ok(file) => {
            let meta = file.metadata().map_err(|e| fault(path, e))?;
            if !meta.is_file()
                || is_link(&meta)
                || fs::symlink_metadata(path)
                    .map_err(|e| fault(path, e))?
                    .is_symlink()
            {
                return Err(fault(path, "refusing a linked or non-regular download"));
            }
            Ok(Some(file))
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(fault(path, e)),
    }
}

#[cfg(windows)]
fn unlink(file: &File, _path: &Path) -> io::Result<()> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::*;
    let flags = FILE_DISPOSITION_INFO { DeleteFile: true };
    // The handle identifies exactly the file just checked, including when a
    // different process tries to rename the path during cleanup.
    let ok = unsafe {
        SetFileInformationByHandle(
            file.as_raw_handle(),
            FileDispositionInfo,
            (&flags as *const FILE_DISPOSITION_INFO).cast(),
            size_of_val(&flags) as u32,
        )
    };
    if ok == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn unlink(_: &File, path: &Path) -> io::Result<()> {
    fs::remove_file(path)
}

fn visit_registered(
    root: &Path,
    entries: &[DownloadFile],
    remove: bool,
    mut visit: impl FnMut(&Path, &File) -> Result<(), StorageError>,
) -> Result<(), StorageError> {
    let _root = DirectoryGuard::open(root, false)?;
    for entry in entries {
        let job = root.join(&entry.job);
        match fs::symlink_metadata(&job) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
            Err(e) => return Err(fault(&job, e)),
            Ok(_) => (),
        }
        let job_guard = DirectoryGuard::open(&job, false)?;
        let path = job.join(&entry.name);
        if let Some(file) = open_download(&path, remove)? {
            visit(&path, &file)?;
        }
        drop(job_guard);
        if remove {
            match fs::remove_dir(&job) {
                Err(e)
                    if !matches!(
                        e.kind(),
                        io::ErrorKind::DirectoryNotEmpty | io::ErrorKind::NotFound
                    ) =>
                {
                    return Err(fault(&job, e))
                }
                _ => (),
            }
        }
    }
    Ok(())
}

pub fn list_pending_download_files(
    root: &Path,
    entries: &[DownloadFile],
) -> Result<Vec<PathBuf>, StorageError> {
    let mut files = Vec::new();
    visit_registered(root, entries, false, |path, _| {
        files.push(path.into());
        Ok(())
    })?;
    files.sort();
    Ok(files)
}

pub fn cleanup_download_files(
    root: &Path,
    entries: &[DownloadFile],
) -> Result<CleanupSummary, StorageError> {
    let mut summary = CleanupSummary::default();
    visit_registered(root, entries, true, |path, file| {
        let size = file.metadata().map_err(|e| fault(path, e))?.len();
        unlink(file, path).map_err(|e| fault(path, e))?;
        summary.removed_files += 1;
        summary.reclaimed_bytes += size;
        Ok(())
    })?;
    Ok(summary)
}
