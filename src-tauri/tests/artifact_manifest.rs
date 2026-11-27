use massdesk_core::upstream::manifest::{ArtifactId, ArtifactManifest, ManifestError, OperationId};
use serde_json::Value;

fn manifest() -> ArtifactManifest {
    ArtifactManifest::bundled().unwrap()
}

#[test]
fn included_manifest_matches_the_recorded_raw_http_bytes() {
    let manifest = manifest();
    manifest.validate().unwrap();

    let evidence: Vec<Value> = serde_json::from_str(include_str!(
        "fixtures/upstream/2026-11-29-artifact-hashes.json"
    ))
    .unwrap();
    let serialized = serde_json::to_value(&manifest).unwrap();
    let artifacts = serialized["artifacts"].as_array().unwrap();
    assert_eq!(artifacts.len(), evidence.len());

    for recorded in evidence {
        let artifact = artifacts
            .iter()
            .find(|artifact| artifact["artifactId"] == recorded["id"])
            .unwrap();
        for field in ["repository", "commit", "path", "url", "bytes"] {
            assert_eq!(artifact[field], recorded[field], "{}", recorded["id"]);
        }
        assert_eq!(artifact["sha256"], recorded["sha256RawBytes"]);
    }
}

#[test]
fn included_manifest_assigns_each_operation_to_its_artifact() {
    let manifest = manifest();
    let mas = manifest
        .artifacts
        .iter()
        .find(|artifact| artifact.artifact_id == ArtifactId::MasAio)
        .unwrap();
    let cas = manifest
        .artifacts
        .iter()
        .find(|artifact| artifact.artifact_id == ArtifactId::CasPowershell)
        .unwrap();

    assert_eq!(
        mas.allowed_operations,
        [OperationId::OfficeOhook, OperationId::WindowsHwid]
    );
    assert_eq!(cas.allowed_operations, [OperationId::CasDiagnosis]);
}

#[test]
fn rejects_mutable_or_abbreviated_revisions() {
    for revision in ["main", "master", "v3.14", "6cfd6f4"] {
        let mut manifest = manifest();
        manifest.artifacts[0].commit = revision.into();
        assert_eq!(
            manifest.validate(),
            Err(ManifestError::InvalidCommit(ArtifactId::MasAio)),
            "{revision}"
        );
    }
}

#[test]
fn rejects_sha256_with_invalid_length_or_characters() {
    for hash in ["00".into(), "g".repeat(64), "a".repeat(65)] {
        let mut manifest = manifest();
        manifest.artifacts[0].sha256 = hash.clone();
        assert_eq!(
            manifest.validate(),
            Err(ManifestError::InvalidHash(ArtifactId::MasAio)),
            "{hash}"
        );
    }
}

#[test]
fn rejects_a_zero_byte_artifact() {
    let mut manifest = manifest();
    manifest.artifacts[1].bytes = 0;
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidSize(ArtifactId::CasPowershell))
    );
}

#[test]
fn rejects_wrong_endpoint_revision_or_raw_path() {
    let canonical = manifest().artifacts[0].url.clone();
    for url in [
        "https://get.activated.win".into(),
        canonical.replace("https:", "http:"),
        canonical.replace(
            "raw.githubusercontent.com",
            "raw.githubusercontent.com.example.org",
        ),
        canonical.replace(
            "raw.githubusercontent.com",
            "raw.githubusercontent.com@example.org",
        ),
        canonical.replace("6cfd6f455ffb4983ce567231d800f08c44c39f00", "main"),
        canonical.replace(
            "6cfd6f455ffb4983ce567231d800f08c44c39f00",
            "cb5672904b7859fc3b0f926410aeaf0c21473b66",
        ),
        canonical.replace("MAS_AIO.cmd", "alternate.cmd"),
        format!("{canonical}?redirect=1"),
    ] {
        let mut manifest = manifest();
        manifest.artifacts[0].url = url.clone();
        assert_eq!(
            manifest.validate(),
            Err(ManifestError::InvalidOrigin(ArtifactId::MasAio)),
            "{url}"
        );
    }
}

#[test]
fn rejects_unapproved_repositories_even_at_matching_raw_urls() {
    let mut manifest = manifest();
    let mas = &mut manifest.artifacts[0];
    mas.repository = "example/Microsoft-Activation-Scripts".into();
    mas.url = mas.url.replace("massgravel/", "example/");
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidOrigin(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_unapproved_paths_even_at_matching_raw_urls() {
    let mut manifest = manifest();
    let cas = &mut manifest.artifacts[1];
    cas.path = "alternate.ps1".into();
    cas.url = cas
        .url
        .replace("Check-Activation-Status.ps1", "alternate.ps1");
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidOrigin(ArtifactId::CasPowershell))
    );
}

#[test]
fn rejects_operations_incompatible_with_the_artifact() {
    let mut manifest = manifest();
    manifest.artifacts[0].allowed_operations = vec![OperationId::CasDiagnosis];
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidOperations(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_duplicate_operations() {
    let mut manifest = manifest();
    manifest.artifacts[0].allowed_operations = vec![OperationId::OfficeOhook; 2];
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidOperations(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_missing_permitted_operations() {
    let mut manifest = manifest();
    manifest.artifacts[0].allowed_operations = vec![OperationId::OfficeOhook];
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidOperations(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_same_cardinality_incompatible_operations() {
    let mut manifest = manifest();
    manifest.artifacts[0].allowed_operations =
        vec![OperationId::OfficeOhook, OperationId::CasDiagnosis];
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidOperations(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_a_manifest_missing_an_artifact() {
    let mut manifest = manifest();
    manifest.artifacts.pop();
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::MissingArtifact(ArtifactId::CasPowershell))
    );
}

#[test]
fn rejects_duplicate_artifact_identifiers() {
    let mut manifest = manifest();
    manifest.artifacts.push(manifest.artifacts[0].clone());
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::DuplicateArtifact(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_missing_credit_or_adapter_revision() {
    let mut without_credit = manifest();
    without_credit.artifacts[1].authors.clear();
    assert_eq!(
        without_credit.validate(),
        Err(ManifestError::InvalidMetadata(ArtifactId::CasPowershell))
    );

    let mut without_adapter_revision = manifest();
    without_adapter_revision.artifacts[0].adapter_version = 0;
    assert_eq!(
        without_adapter_revision.validate(),
        Err(ManifestError::InvalidMetadata(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_misattributed_license() {
    let mut manifest = manifest();
    manifest.artifacts[0].license = "MIT".into();
    assert_eq!(
        manifest.validate(),
        Err(ManifestError::InvalidMetadata(ArtifactId::MasAio))
    );
}

#[test]
fn rejects_unknown_manifest_fields() {
    let mut json = serde_json::to_value(manifest()).unwrap();
    json["artifacts"][0]["shell"] = Value::String("unused".into());
    assert!(matches!(
        ArtifactManifest::from_json(&json.to_string()),
        Err(ManifestError::InvalidJson(_))
    ));
}
