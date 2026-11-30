use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ArtifactId {
    MasAio,
    CasPowershell,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum OperationId {
    OfficeOhook,
    WindowsHwid,
    CasDiagnosis,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Artifact {
    pub artifact_id: ArtifactId,
    pub repository: String,
    pub path: String,
    pub url: String,
    pub commit: String,
    pub sha256: String,
    pub bytes: u64,
    pub authors: Vec<String>,
    pub license: String,
    pub adapter_version: u32,
    pub allowed_operations: Vec<OperationId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ArtifactManifest {
    pub artifacts: Vec<Artifact>,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ManifestError {
    #[error("invalid artifact manifest JSON: {0}")]
    InvalidJson(String),
    #[error("{0:?} requires a full lowercase Git commit SHA")]
    InvalidCommit(ArtifactId),
    #[error("{0:?} requires a lowercase SHA-256 digest")]
    InvalidHash(ArtifactId),
    #[error("{0:?} requires a nonzero byte count")]
    InvalidSize(ArtifactId),
    #[error("{0:?} requires the approved repository, path and commit-specific raw URL")]
    InvalidOrigin(ArtifactId),
    #[error("{0:?} requires author credits, the upstream license and an adapter revision")]
    InvalidMetadata(ArtifactId),
    #[error("{0:?} requires its full set of permitted operations without duplicates")]
    InvalidOperations(ArtifactId),
    #[error("duplicate artifact identifier: {0:?}")]
    DuplicateArtifact(ArtifactId),
    #[error("missing artifact: {0:?}")]
    MissingArtifact(ArtifactId),
}

impl ArtifactManifest {
    pub fn bundled() -> Result<Self, ManifestError> {
        Self::from_json(include_str!("../../resources/upstream-manifest.json"))
    }

    pub fn from_json(json: &str) -> Result<Self, ManifestError> {
        let manifest: Self = serde_json::from_str(json)
            .map_err(|error| ManifestError::InvalidJson(error.to_string()))?;
        manifest.validate()?;
        Ok(manifest)
    }

    pub fn validate(&self) -> Result<(), ManifestError> {
        let mut seen = HashSet::new();
        for artifact in &self.artifacts {
            if !seen.insert(artifact.artifact_id) {
                return Err(ManifestError::DuplicateArtifact(artifact.artifact_id));
            }
            artifact.validate()?;
        }

        for id in [ArtifactId::MasAio, ArtifactId::CasPowershell] {
            if !seen.contains(&id) {
                return Err(ManifestError::MissingArtifact(id));
            }
        }

        Ok(())
    }
}

impl Artifact {
    fn validate(&self) -> Result<(), ManifestError> {
        let id = self.artifact_id;
        let (repository, path, license, operations): (&str, &str, &str, &[OperationId]) = match id {
            ArtifactId::MasAio => (
                "massgravel/Microsoft-Activation-Scripts",
                "MAS/All-In-One-Version-KL/MAS_AIO.cmd",
                "GPL-3.0",
                &[OperationId::OfficeOhook, OperationId::WindowsHwid],
            ),
            ArtifactId::CasPowershell => (
                "gravesoft/CAS",
                "Check-Activation-Status.ps1",
                "MIT",
                &[OperationId::CasDiagnosis],
            ),
        };

        if !is_lowercase_hex(&self.commit, 40) {
            return Err(ManifestError::InvalidCommit(id));
        }
        if !is_lowercase_hex(&self.sha256, 64) {
            return Err(ManifestError::InvalidHash(id));
        }
        if self.bytes == 0 {
            return Err(ManifestError::InvalidSize(id));
        }

        let raw_url = format!(
            "https://raw.githubusercontent.com/{repository}/{}/{path}",
            self.commit
        );
        if self.repository != repository || self.path != path || self.url != raw_url {
            return Err(ManifestError::InvalidOrigin(id));
        }
        if self.license != license
            || self.authors.is_empty()
            || self.authors.iter().any(|author| author.trim().is_empty())
            || self.adapter_version == 0
        {
            return Err(ManifestError::InvalidMetadata(id));
        }
        if self.allowed_operations.len() != operations.len()
            || !operations
                .iter()
                .all(|operation| self.allowed_operations.contains(operation))
        {
            return Err(ManifestError::InvalidOperations(id));
        }

        Ok(())
    }
}

fn is_lowercase_hex(value: &str, digits: usize) -> bool {
    value.len() == digits
        && value
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}
