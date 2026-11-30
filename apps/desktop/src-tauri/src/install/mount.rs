use crate::contracts::InstallArchitecture;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum MountError {
    #[error("estrutura de imagem Microsoft não reconhecida em {0}")]
    UnsupportedLayout(PathBuf),
    #[error("não foi possível montar a imagem: {0}")]
    MountFailed(String),
    #[error("o volume montado ainda está em uso")]
    VolumeInUse,
    #[error("não foi possível desmontar a imagem: {0}")]
    DismountFailed(String),
}

pub trait VolumeMounter: Send + Sync {
    fn mount_read_only(&self, image_path: &Path) -> Result<PathBuf, MountError>;
    fn is_volume_in_use(&self, image_path: &Path, mount_root: &Path) -> bool;
    fn dismount(&self, image_path: &Path) -> Result<(), MountError>;
}

pub struct MockVolumeMounter {
    mount_root: PathBuf,
    mounted: AtomicBool,
    busy: AtomicBool,
    dismount_calls: Mutex<usize>,
}

impl Default for MockVolumeMounter {
    fn default() -> Self {
        Self::new(PathBuf::from(r"Z:\"))
    }
}

impl MockVolumeMounter {
    pub fn new(mount_root: PathBuf) -> Self {
        Self {
            mount_root,
            mounted: AtomicBool::new(false),
            busy: AtomicBool::new(false),
            dismount_calls: Mutex::new(0),
        }
    }

    pub fn set_busy(&self, busy: bool) {
        self.busy.store(busy, Ordering::Release);
    }

    pub fn is_mounted(&self) -> bool {
        self.mounted.load(Ordering::Acquire)
    }

    pub fn dismount_count(&self) -> usize {
        *self.dismount_calls.lock().unwrap()
    }
}

impl VolumeMounter for MockVolumeMounter {
    fn mount_read_only(&self, _image_path: &Path) -> Result<PathBuf, MountError> {
        self.mounted.store(true, Ordering::Release);
        Ok(self.mount_root.clone())
    }

    fn is_volume_in_use(&self, _image_path: &Path, _mount_root: &Path) -> bool {
        self.busy.load(Ordering::Acquire)
    }

    fn dismount(&self, _image_path: &Path) -> Result<(), MountError> {
        if self.busy.load(Ordering::Acquire) {
            return Err(MountError::VolumeInUse);
        }
        *self.dismount_calls.lock().unwrap() += 1;
        self.mounted.store(false, Ordering::Release);
        Ok(())
    }
}

/// Resolves the official Microsoft Office setup executable inside a mounted IMG
/// using known Microsoft layouts only — never executing an arbitrary first EXE.
pub fn resolve_img_setup(
    mount_root: &Path,
    arch: InstallArchitecture,
) -> Result<PathBuf, MountError> {
    let arch_setup = match arch {
        InstallArchitecture::X64 => mount_root.join("Office").join("Setup64.exe"),
        InstallArchitecture::X86 => mount_root.join("Office").join("Setup32.exe"),
    };
    if arch_setup.is_file() {
        return Ok(arch_setup);
    }
    let root_setup = mount_root.join("setup.exe");
    let office_data = mount_root.join("Office").join("Data");
    if root_setup.is_file() && office_data.is_dir() {
        return Ok(root_setup);
    }
    Err(MountError::UnsupportedLayout(mount_root.to_path_buf()))
}

#[derive(Default)]
pub struct WindowsVolumeMounter;

#[cfg(windows)]
fn run_hidden_powershell(script: &str) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use windows_sys::Win32::System::Threading::CREATE_NO_WINDOW;

    let output = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|error| error.to_string())?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        return Err(if stderr.is_empty() {
            format!("powershell exited with {}", output.status)
        } else {
            stderr
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

#[cfg(windows)]
fn ps_single_quote(path: &Path) -> String {
    let s = path.to_string_lossy();
    format!("'{}'", s.replace('\'', "''"))
}

impl VolumeMounter for WindowsVolumeMounter {
    #[cfg(windows)]
    fn mount_read_only(&self, image_path: &Path) -> Result<PathBuf, MountError> {
        let quoted = ps_single_quote(image_path);
        let script = format!(
            "$img = Mount-DiskImage -ImagePath {quoted} -Access ReadOnly -PassThru -ErrorAction Stop; \
             $vol = $img | Get-Volume | Where-Object {{ $_.DriveLetter }} | Select-Object -First 1; \
             if (-not $vol) {{ Dismount-DiskImage -ImagePath {quoted} -ErrorAction SilentlyContinue; throw 'No drive letter assigned' }}; \
             Write-Output ($vol.DriveLetter + ':\\')"
        );
        let root = run_hidden_powershell(&script).map_err(MountError::MountFailed)?;
        let path = PathBuf::from(root.trim());
        if !path.is_dir() {
            return Err(MountError::MountFailed(
                "unidade montada não está acessível".to_owned(),
            ));
        }
        Ok(path)
    }

    #[cfg(not(windows))]
    fn mount_read_only(&self, _image_path: &Path) -> Result<PathBuf, MountError> {
        Err(MountError::MountFailed(
            "montagem IMG disponível apenas no Windows".to_owned(),
        ))
    }

    #[cfg(windows)]
    fn is_volume_in_use(&self, image_path: &Path, _mount_root: &Path) -> bool {
        let quoted = ps_single_quote(image_path);
        let script = format!(
            "$p = Get-Process -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -and $_.Path -like '*Office*' }}; \
             $img = Get-DiskImage -ImagePath {quoted} -ErrorAction SilentlyContinue; \
             if (-not $img -or -not $img.Attached) {{ Write-Output 'free'; exit 0 }}; \
             if ($p) {{ Write-Output 'busy' }} else {{ Write-Output 'free' }}"
        );
        run_hidden_powershell(&script).is_ok_and(|out| out.trim() == "busy")
    }

    #[cfg(not(windows))]
    fn is_volume_in_use(&self, _image_path: &Path, _mount_root: &Path) -> bool {
        false
    }

    #[cfg(windows)]
    fn dismount(&self, image_path: &Path) -> Result<(), MountError> {
        let quoted = ps_single_quote(image_path);
        let script = format!("Dismount-DiskImage -ImagePath {quoted} -ErrorAction Stop");
        run_hidden_powershell(&script).map_err(MountError::DismountFailed)?;
        Ok(())
    }

    #[cfg(not(windows))]
    fn dismount(&self, _image_path: &Path) -> Result<(), MountError> {
        Ok(())
    }
}
