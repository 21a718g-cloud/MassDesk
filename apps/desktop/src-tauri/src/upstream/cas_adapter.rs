use super::manifest::ArtifactId;
use crate::contracts::{
    DiagnosticInstallationRef, DiagnosticMethodEvidence, DiagnosticObservation, Observation,
    ProcessOutcome,
};

#[derive(Debug, Clone)]
pub struct DiagnosticCapture {
    pub artifact_id: ArtifactId,
    pub commit: String,
    pub adapter_version: u32,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub process_outcome: ProcessOutcome,
    pub started_at: u64,
    pub completed_at: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Section {
    None,
    Windows,
    Office,
    ClientLicensing,
    Ohook,
    VNext,
}

fn parse_license_status(raw: &str) -> Observation {
    let lower = raw.trim().to_ascii_lowercase();
    if lower == "licensed" || lower.contains("licensed") && !lower.contains("unlicensed") {
        Observation::Confirmed
    } else if lower.contains("unlicensed")
        || lower.contains("notification")
        || lower.contains("grace")
        || lower.contains("rfm")
    {
        Observation::Absent
    } else {
        Observation::Unknown
    }
}

/// Versioned conservative parser for Check Activation Status (CAS) output.
/// Unrecognized or incomplete output always remains `Observation::Unknown` even when `exit_code == Some(0)`.
pub fn adapt_cas_output(capture: DiagnosticCapture, report_ref: &str) -> DiagnosticObservation {
    let mut section = Section::None;
    let mut method = DiagnosticMethodEvidence::default();
    let mut installations: Vec<DiagnosticInstallationRef> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    if !capture.stderr.trim().is_empty() {
        warnings.push(capture.stderr.trim().to_owned());
    }

    let mut current_name: Option<String> = None;
    let mut current_status: Option<String> = None;
    let mut current_family: Option<&'static str> = None;

    let flush_record = |name: &mut Option<String>,
                        status: &mut Option<String>,
                        family: Option<&'static str>,
                        out: &mut Vec<DiagnosticInstallationRef>| {
        if let (Some(n), Some(fam)) = (name.take(), family) {
            let st = status.take();
            let reported = st
                .as_deref()
                .map(parse_license_status)
                .unwrap_or(Observation::Unknown);
            out.push(DiagnosticInstallationRef {
                name: n,
                architecture: None,
                reported_license: reported,
                raw_status: st,
                product_family: fam.to_owned(),
            });
        } else {
            *status = None;
        }
    };

    for raw_line in capture.stdout.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let lower = line.to_ascii_lowercase();
        // Real gravesoft/CAS wraps section headings in `=== ... ===`.
        let header = line
            .trim_matches(|c: char| c == '=' || c.is_whitespace())
            .to_ascii_lowercase();

        if header.starts_with("windows status") {
            flush_record(
                &mut current_name,
                &mut current_status,
                current_family,
                &mut installations,
            );
            section = Section::Windows;
            current_family = Some("windows");
            continue;
        }
        if header.starts_with("office status") {
            flush_record(
                &mut current_name,
                &mut current_status,
                current_family,
                &mut installations,
            );
            section = Section::Office;
            current_family = Some("office");
            continue;
        }
        if header.starts_with("client licensing check") {
            flush_record(
                &mut current_name,
                &mut current_status,
                current_family,
                &mut installations,
            );
            section = Section::ClientLicensing;
            current_family = None;
            continue;
        }
        if header.starts_with("office ohook status") {
            flush_record(
                &mut current_name,
                &mut current_status,
                current_family,
                &mut installations,
            );
            section = Section::Ohook;
            current_family = Some("office");
            continue;
        }
        if header.starts_with("office vnext status") {
            flush_record(
                &mut current_name,
                &mut current_status,
                current_family,
                &mut installations,
            );
            section = Section::VNext;
            current_family = Some("office");
            method.vnext_detected = true;
            continue;
        }

        if lower.contains("isdigitallicense=true") {
            method.hwid_detected = true;
            method.notes.push(line.to_owned());
            continue;
        }

        match section {
            Section::Windows | Section::Office => {
                if let Some(val) = line.strip_prefix("Name:") {
                    flush_record(
                        &mut current_name,
                        &mut current_status,
                        current_family,
                        &mut installations,
                    );
                    current_name = Some(val.trim().to_owned());
                } else if let Some(val) = line.strip_prefix("License Status:") {
                    current_status = Some(val.trim().to_owned());
                    flush_record(
                        &mut current_name,
                        &mut current_status,
                        current_family,
                        &mut installations,
                    );
                }
            }
            Section::Ohook => {
                if lower.contains("ohook")
                    && !lower.contains("not installed")
                    && !lower.contains("not active")
                    && (lower.contains("installed")
                        || lower.contains("active")
                        || lower.contains("enabled"))
                {
                    method.ohook_detected = true;
                    method.notes.push(line.to_owned());
                }
            }
            Section::VNext => {
                if let Some(val) = line.strip_prefix("Product:") {
                    flush_record(
                        &mut current_name,
                        &mut current_status,
                        current_family,
                        &mut installations,
                    );
                    current_name = Some(val.trim().to_owned());
                } else if let Some(val) = line.strip_prefix("LicenseState:") {
                    current_status = Some(val.trim().to_owned());
                    flush_record(
                        &mut current_name,
                        &mut current_status,
                        current_family,
                        &mut installations,
                    );
                }
            }
            Section::None | Section::ClientLicensing => {}
        }
    }

    flush_record(
        &mut current_name,
        &mut current_status,
        current_family,
        &mut installations,
    );

    let windows_license = summarize_family(&installations, "windows");
    let raw_office_license = summarize_family(&installations, "office");
    let office_license = if method.ohook_detected {
        Observation::Confirmed
    } else {
        raw_office_license
    };

    let overall_license = match (windows_license, office_license) {
        (Observation::Confirmed, _) | (_, Observation::Confirmed) => Observation::Confirmed,
        (Observation::Absent, _) | (_, Observation::Absent) => Observation::Absent,
        _ => Observation::Unknown,
    };

    if installations.is_empty() && !method.ohook_detected && !method.hwid_detected {
        warnings.push(
            "A saída do diagnóstico não correspondeu a um formato conhecido; estado mantido como desconhecido."
                .to_owned(),
        );
    }

    let raw_excerpt = if capture.stdout.trim().is_empty() {
        None
    } else {
        Some(
            capture
                .stdout
                .lines()
                .take(24)
                .collect::<Vec<_>>()
                .join("\n"),
        )
    };

    DiagnosticObservation {
        id: format!("diag-{}", capture.completed_at),
        artifact_id: match capture.artifact_id {
            ArtifactId::MasAio => "mas-aio".to_owned(),
            ArtifactId::CasPowershell => "cas-powershell".to_owned(),
        },
        commit: capture.commit,
        adapter_version: capture.adapter_version,
        process_outcome: capture.process_outcome,
        exit_code: capture.exit_code,
        overall_license,
        windows_license,
        office_license,
        method_evidence: method,
        installations,
        warnings,
        observed_at: capture.completed_at,
        report_ref: report_ref.to_owned(),
        raw_excerpt,
    }
}

fn summarize_family(refs: &[DiagnosticInstallationRef], family: &str) -> Observation {
    let mut saw_absent = false;
    let mut saw_any = false;
    for item in refs {
        if item.product_family != family {
            continue;
        }
        saw_any = true;
        match item.reported_license {
            Observation::Confirmed => return Observation::Confirmed,
            Observation::Absent => saw_absent = true,
            Observation::Unknown => {}
        }
    }
    if !saw_any {
        Observation::Unknown
    } else if saw_absent {
        Observation::Absent
    } else {
        Observation::Unknown
    }
}

/// Redacts product keys, partial keys, and user home directories before exporting a report.
pub fn redact_report(raw: &str) -> String {
    let mut out = Vec::new();
    for line in raw.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.contains("partial product key") || lower.contains("product key") {
            if let Some((prefix, _)) = line.split_once(':') {
                out.push(format!("{prefix}: [REDACTED]"));
                continue;
            }
        }
        if lower.contains("machineid") || lower.contains("clientmachineid") {
            if let Some((prefix, _)) = line.split_once(':') {
                out.push(format!("{prefix}: [REDACTED]"));
                continue;
            }
        }
        let mut scrubbed = line.to_owned();
        if let Some(idx) = lower.find("\\users\\") {
            let after = &line[idx + 7..];
            if let Some(end) = after.find('\\') {
                let user = &after[..end];
                if !user.is_empty() {
                    scrubbed = line.replace(&format!("\\Users\\{user}\\"), "\\Users\\[REDACTED]\\");
                }
            }
        }
        out.push(scrubbed);
    }
    out.join("\n")
}
