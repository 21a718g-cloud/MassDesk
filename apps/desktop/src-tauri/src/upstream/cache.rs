use super::manifest::{Artifact, ArtifactId, ArtifactManifest};
use reqwest::blocking::Client;
use reqwest::redirect::Policy;
use reqwest::Url;
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

const MAX_ARTIFACT_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum ArtifactCacheError {
    #[error("artefacto ausente no manifesto incluído: {0:?}")]
    UnknownArtifact(ArtifactId),
    #[error("origem do artefacto não aprovada: {0}")]
    UnapprovedOrigin(String),
    #[error("falha ao obter artefacto upstream: {0}")]
    Fetch(String),
    #[error("tamanho divergente para {id:?}: esperado {expected} bytes, obtido {actual}")]
    SizeMismatch {
        id: ArtifactId,
        expected: u64,
        actual: u64,
    },
    #[error("hash SHA-256 divergente para {id:?}")]
    HashMismatch { id: ArtifactId },
    #[error("erro de ficheiro no cache de artefactos: {0}")]
    Io(String),
}

#[derive(Debug, Clone)]
pub struct VerifiedArtifact {
    pub artifact: Artifact,
    pub path: PathBuf,
}

pub trait ArtifactTransport: Send + Sync {
    fn fetch_bytes(&self, url: &str) -> Result<Vec<u8>, String>;
}

#[derive(Default)]
pub struct ProductionArtifactTransport;

fn is_approved_raw_url(raw: &str) -> Result<Url, ArtifactCacheError> {
    let url = Url::parse(raw).map_err(|e| ArtifactCacheError::UnapprovedOrigin(e.to_string()))?;
    if url.scheme() != "https"
        || url.host_str() != Some("raw.githubusercontent.com")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(ArtifactCacheError::UnapprovedOrigin(raw.to_owned()));
    }
    Ok(url)
}

impl ArtifactTransport for ProductionArtifactTransport {
    fn fetch_bytes(&self, url: &str) -> Result<Vec<u8>, String> {
        is_approved_raw_url(url).map_err(|e| e.to_string())?;
        let client = Client::builder()
            .timeout(Duration::from_secs(30))
            .redirect(Policy::custom(|attempt| {
                if attempt.previous().len() <= 3
                    && is_approved_raw_url(attempt.url().as_str()).is_ok()
                {
                    attempt.follow()
                } else {
                    attempt.error("redirecionamento fora de raw.githubusercontent.com")
                }
            }))
            .build()
            .map_err(|e| e.to_string())?;

        let response = client.get(url).send().map_err(|e| e.to_string())?;
        if !response.status().is_success() {
            return Err(format!("HTTP {} ao obter artefacto", response.status()));
        }
        let mut bytes = Vec::new();
        response
            .take(MAX_ARTIFACT_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        if bytes.len() as u64 > MAX_ARTIFACT_BYTES {
            return Err("artefacto excede o limite de tamanho".to_owned());
        }
        Ok(bytes)
    }
}

pub fn artifact_cache_path(data_dir: &Path, artifact: &Artifact) -> PathBuf {
    let id_dir = match artifact.artifact_id {
        ArtifactId::MasAio => "mas-aio",
        ArtifactId::CasPowershell => "cas-powershell",
    };
    let filename = Path::new(&artifact.path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("artifact.bin");
    data_dir
        .join("artifacts")
        .join(id_dir)
        .join(&artifact.commit)
        .join(filename)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

pub fn verify_bytes(artifact: &Artifact, bytes: &[u8]) -> Result<(), ArtifactCacheError> {
    if bytes.len() as u64 != artifact.bytes {
        return Err(ArtifactCacheError::SizeMismatch {
            id: artifact.artifact_id,
            expected: artifact.bytes,
            actual: bytes.len() as u64,
        });
    }
    if sha256_hex(bytes) != artifact.sha256 {
        return Err(ArtifactCacheError::HashMismatch {
            id: artifact.artifact_id,
        });
    }
    Ok(())
}

/// Opens the cached artifact with `FILE_SHARE_READ` only (blocking concurrent write/delete)
/// and verifies raw SHA-256 + byte size from that exact open handle before execution.
pub fn open_verified_for_execution(
    verified: &VerifiedArtifact,
) -> Result<File, ArtifactCacheError> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ;
        options.share_mode(FILE_SHARE_READ);
    }
    let mut file = options
        .open(&verified.path)
        .map_err(|e| ArtifactCacheError::Io(e.to_string()))?;
    let mut buf = Vec::new();
    file.read_to_end(&mut buf)
        .map_err(|e| ArtifactCacheError::Io(e.to_string()))?;
    verify_bytes(&verified.artifact, &buf)?;
    Ok(file)
}

pub fn ensure_artifact_with(
    manifest: &ArtifactManifest,
    id: ArtifactId,
    data_dir: &Path,
    transport: &dyn ArtifactTransport,
) -> Result<VerifiedArtifact, ArtifactCacheError> {
    let artifact = manifest
        .artifacts
        .iter()
        .find(|a| a.artifact_id == id)
        .cloned()
        .ok_or(ArtifactCacheError::UnknownArtifact(id))?;

    let target_path = artifact_cache_path(data_dir, &artifact);
    if target_path.is_file() {
        let candidate = VerifiedArtifact {
            artifact: artifact.clone(),
            path: target_path.clone(),
        };
        if open_verified_for_execution(&candidate).is_ok() {
            return Ok(candidate);
        }
    }

    let bytes = transport
        .fetch_bytes(&artifact.url)
        .map_err(ArtifactCacheError::Fetch)?;
    verify_bytes(&artifact, &bytes)?;

    let parent = target_path
        .parent()
        .ok_or_else(|| ArtifactCacheError::Io("caminho de cache inválido".to_owned()))?;
    fs::create_dir_all(parent).map_err(|e| ArtifactCacheError::Io(e.to_string()))?;
    let staging = parent.join("staging.tmp");
    {
        let mut f = OpenOptions::new()
            .create(true)
            .truncate(true)
            .write(true)
            .open(&staging)
            .map_err(|e| ArtifactCacheError::Io(e.to_string()))?;
        f.write_all(&bytes)
            .map_err(|e| ArtifactCacheError::Io(e.to_string()))?;
        f.sync_all()
            .map_err(|e| ArtifactCacheError::Io(e.to_string()))?;
    }
    if target_path.exists() {
        let _ = fs::remove_file(&target_path);
    }
    fs::rename(&staging, &target_path).map_err(|e| ArtifactCacheError::Io(e.to_string()))?;

    let verified = VerifiedArtifact {
        artifact,
        path: target_path,
    };
    let _guard = open_verified_for_execution(&verified)?;
    Ok(verified)
}
