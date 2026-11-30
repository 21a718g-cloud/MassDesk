use crate::catalog::{Architecture, Edition, Media, Variant};
use crate::contracts::{DownloadJob, DownloadPhase, InstallArchitecture};
use crate::storage::DownloadFile;
use std::fs;
use std::path::Path;

pub fn validate_install_architecture(
    variant: &Variant,
    install_arch: InstallArchitecture,
) -> Result<(), String> {
    match (variant.media, variant.architecture, install_arch) {
        (Media::Offline, Architecture::Dual, _) => Ok(()),
        (_, Architecture::X64, InstallArchitecture::X64) => Ok(()),
        (_, Architecture::X86, InstallArchitecture::X86) => Ok(()),
        (_, expected, requested) => Err(format!(
            "arquitetura de instalação {:?} incompatível com variante {:?}",
            requested, expected
        )),
    }
}

/// Derives an owned, safe installer filename strictly from catalog metadata,
/// never trusting server-provided `Content-Disposition` or arbitrary URL paths.
pub fn derive_safe_filename(edition: &Edition, variant: &Variant) -> String {
    match variant.media {
        Media::Online => "OfficeSetup.exe".to_owned(),
        Media::Offline => {
            let mut sku: String = edition
                .sku
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
                .collect();
            if sku.is_empty() {
                sku = "OfficeOffline".to_owned();
            }
            format!("{sku}.img")
        }
    }
}

pub fn make_job_dir_name(job_id: &str) -> String {
    let clean: String = job_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    format!("job-{clean}")
}

pub fn part_filename(file_name: &str) -> String {
    format!("{file_name}.part")
}

pub fn job_owned_files(job: &DownloadJob) -> Result<(DownloadFile, DownloadFile), String> {
    let part = DownloadFile::new(&job.job_dir, &part_filename(&job.file_name))
        .map_err(|error| error.to_string())?;
    let final_file =
        DownloadFile::new(&job.job_dir, &job.file_name).map_err(|error| error.to_string())?;
    Ok((part, final_file))
}

pub fn is_strong_etag(value: &str) -> bool {
    let trimmed = value.trim();
    !trimmed.is_empty() && !trimmed.starts_with("W/") && !trimmed.starts_with("w/")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ContentRange {
    pub start: u64,
    pub end: u64,
    pub total: Option<u64>,
}

pub fn parse_content_range(header: &str) -> Option<ContentRange> {
    let rest = header.trim().strip_prefix("bytes ")?;
    let (range_part, total_part) = rest.split_once('/')?;
    let (start_str, end_str) = range_part.split_once('-')?;
    let start = start_str.trim().parse::<u64>().ok()?;
    let end = end_str.trim().parse::<u64>().ok()?;
    if end < start {
        return None;
    }
    let total = if total_part.trim() == "*" {
        None
    } else {
        let t = total_part.trim().parse::<u64>().ok()?;
        if end >= t {
            return None;
        }
        Some(t)
    };
    Some(ContentRange { start, end, total })
}

pub fn verify_partial_for_resume(downloads_dir: &Path, job: &DownloadJob) -> Result<(), String> {
    if job.etag.as_deref().is_none_or(|e| !is_strong_etag(e)) && job.last_modified.is_none() {
        return Err("A origem desta transferência não fornece identificador para retoma segura; é necessário reiniciar do início.".to_owned());
    }
    let part_path = downloads_dir
        .join(&job.job_dir)
        .join(part_filename(&job.file_name));
    let meta = fs::metadata(&part_path).map_err(|_| {
        "O ficheiro parcial já não existe no disco; é necessário reiniciar a transferência."
            .to_owned()
    })?;
    if meta.len() != job.downloaded_bytes {
        return Err(
            "O tamanho do ficheiro parcial no disco diverge do estado guardado; é necessário reiniciar."
                .to_owned(),
        );
    }
    if let Some(total) = job.total_bytes {
        if meta.len() > total {
            return Err("O ficheiro parcial excede o tamanho declarado pela origem.".to_owned());
        }
    }
    Ok(())
}

pub fn is_active_phase(phase: DownloadPhase) -> bool {
    matches!(
        phase,
        DownloadPhase::Queued
            | DownloadPhase::Downloading
            | DownloadPhase::Paused
            | DownloadPhase::RestartRequired
            | DownloadPhase::Completed
    )
}
