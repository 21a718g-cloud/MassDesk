use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use ts_rs::TS;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
pub struct SourceRevision {
    pub url: String,
    #[ts(type = "number")]
    pub fetched_at_unix: u64,
    pub sha256: String,
}

impl SourceRevision {
    pub fn from_body(url: &str, fetched_at_unix: u64, bytes: &[u8]) -> Self {
        Self {
            url: url.to_owned(),
            fetched_at_unix,
            sha256: Self::digest(bytes),
        }
    }

    pub(super) fn digest(bytes: &[u8]) -> String {
        Sha256::digest(bytes)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
pub struct Product {
    pub id: String,
    pub family: String,
    pub generation: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
pub struct Edition {
    pub id: String,
    pub product_id: String,
    pub sku: String,
    pub channel: String,
    pub included_apps: Vec<String>,
    /// Presence in the source row is independent of whether any media exist for this locale.
    pub locales: BTreeSet<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
pub enum Media {
    Online,
    Offline,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
pub enum Architecture {
    X64,
    X86,
    Dual,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
pub struct Variant {
    pub id: String,
    pub edition_id: String,
    pub locale: String,
    pub architecture: Architecture,
    pub media: Media,
    pub url: String,
    pub source_sha256: String,
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
pub struct MatrixCell {
    pub generation: String,
    pub locale: String,
    pub label: String,
}

pub type UnresolvedCell = MatrixCell;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
pub struct WithheldLink {
    pub edition_id: String,
    pub declared_locale: String,
    pub url_locale: String,
    pub url: String,
    pub cell_text: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
pub struct CatalogSnapshot {
    pub source: SourceRevision,
    /// Normalized locale code to verbatim heading text.
    pub locales: BTreeMap<String, String>,
    pub products: BTreeMap<String, Product>,
    pub editions: BTreeMap<String, Edition>,
    pub variants: BTreeMap<String, Variant>,
    pub unresolved: BTreeSet<UnresolvedCell>,
    /// Labeled Pandoc cells with a resolved SKU and selectable media in the declared locale.
    #[serde(default)]
    pub resolved_matrix_cells: BTreeSet<MatrixCell>,
    pub withheld: Vec<WithheldLink>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct CoverageLoss {
    pub locales: BTreeSet<String>,
    pub edition_locales: BTreeSet<String>,
    pub included_apps: BTreeSet<(String, String)>,
    pub variants: BTreeSet<String>,
    pub unresolved: BTreeSet<UnresolvedCell>,
    pub withheld: Vec<WithheldLink>,
}

#[derive(Debug, thiserror::Error)]
pub enum CatalogError {
    #[error("unsupported or inconsistent Office catalog: {0}")]
    Structure(String),
    #[error("catalog request failed: {0}")]
    Fetch(String),
    #[error("catalog coverage decreased ({} locales, {} edition-locales, {} app memberships, {} variants, {} unresolved cells and {} withheld links removed)", .0.locales.len(), .0.edition_locales.len(), .0.included_apps.len(), .0.variants.len(), .0.unresolved.len(), .0.withheld.len())]
    CoverageLoss(Box<CoverageLoss>),
}

#[derive(Debug)]
pub enum RefreshResult<'a> {
    Accepted {
        snapshot: CatalogSnapshot,
        reason: Acceptance,
    },
    Rejected {
        cached: Option<&'a CatalogSnapshot>,
        attempted: Option<SourceRevision>,
        reason: CatalogError,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Acceptance {
    InitialCatalog,
    UnchangedPayload,
    PreservedCoverage,
}
