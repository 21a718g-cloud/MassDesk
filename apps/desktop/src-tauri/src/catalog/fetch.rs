use super::{model::*, parse_office_catalog};
use reqwest::{blocking::Client, redirect::Policy, Url};
use std::io::Read;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const CATALOG_URL: &str = "https://massgrave.dev/office_c2r_links";
const MAX_HTML_BYTES: u64 = 16 * 1024 * 1024;

fn lost_coverage(old: &CatalogSnapshot, new: &CatalogSnapshot) -> CoverageLoss {
    let current_conflicts: std::collections::BTreeSet<_> = new
        .withheld
        .iter()
        .filter_map(|link| Some((link.declared_variant_id()?, link.url_locale.as_str())))
        .collect();
    let mut loss = CoverageLoss {
        locales: old
            .locales
            .keys()
            .filter(|key| !new.locales.contains_key(*key))
            .cloned()
            .collect(),
        variants: old
            .variants
            .keys()
            .filter(|key| !new.variants.contains_key(*key))
            .cloned()
            .collect(),
        unresolved: old
            .unresolved
            .difference(&new.unresolved)
            .filter(|cell| !new.resolved_matrix_cells.contains(*cell))
            .cloned()
            .collect(),
        withheld: old
            .withheld
            .iter()
            .filter(|link| {
                let Some(slot) = link.declared_variant_id() else {
                    return true;
                };
                !new.variants.contains_key(&slot)
                    && !current_conflicts.contains(&(slot, link.url_locale.as_str()))
            })
            .cloned()
            .collect(),
        ..CoverageLoss::default()
    };
    for (id, edition) in &old.editions {
        let replacement = new.editions.get(id);
        if let Some(current) = replacement {
            for app in &edition.included_apps {
                if !current.included_apps.contains(app) {
                    loss.included_apps.insert((id.clone(), app.clone()));
                }
            }
        }
        for locale in &edition.locales {
            if replacement.is_none_or(|e| !e.locales.contains(locale)) {
                loss.edition_locales.insert(format!("{id}/{locale}"));
            }
        }
    }
    loss
}

pub fn refresh_from_html<'a>(
    previous: Option<&'a CatalogSnapshot>,
    html: &str,
    source: &SourceRevision,
) -> RefreshResult<'a> {
    let candidate = parse_office_catalog(html, source).and_then(|snapshot| {
        if let Some(old) = previous {
            let loss = lost_coverage(old, &snapshot);
            if loss != CoverageLoss::default() {
                return Err(CatalogError::CoverageLoss(Box::new(loss)));
            }
        }
        Ok(snapshot)
    });
    match candidate {
        Ok(snapshot) => {
            let reason = match previous {
                None => Acceptance::InitialCatalog,
                Some(old) if old.source.sha256 == source.sha256 => Acceptance::UnchangedPayload,
                Some(_) => Acceptance::PreservedCoverage,
            };
            RefreshResult::Accepted { snapshot, reason }
        }
        Err(reason) => RefreshResult::Rejected {
            cached: previous,
            attempted: Some(source.clone()),
            reason,
        },
    }
}

/// Blocking catalog-page GET. Invoke on a worker thread when calling from desktop IPC.
pub fn refresh_catalog(previous: Option<&CatalogSnapshot>) -> RefreshResult<'_> {
    match fetch_page() {
        Ok((body, source)) => refresh_from_html(previous, &body, &source),
        Err(reason) => RefreshResult::Rejected {
            cached: previous,
            attempted: None,
            reason,
        },
    }
}

fn allowed_source(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("massgrave.dev")
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
        && matches!(url.path(), "/office_c2r_links" | "/office_c2r_links/")
}

fn fetch_error(error: impl std::fmt::Display) -> CatalogError {
    CatalogError::Fetch(error.to_string())
}

fn fetch_page() -> Result<(String, SourceRevision), CatalogError> {
    let client = Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(Policy::custom(|attempt| {
            if allowed_source(attempt.url()) && attempt.previous().len() <= 3 {
                attempt.follow()
            } else {
                attempt.error("redirect outside allowed Office catalog page or too many redirects")
            }
        }))
        .build()
        .map_err(fetch_error)?;
    let response = client
        .get(CATALOG_URL)
        .header(reqwest::header::ACCEPT, "text/html")
        .send()
        .map_err(fetch_error)?;
    read_page(response)
}

fn read_page(
    response: reqwest::blocking::Response,
) -> Result<(String, SourceRevision), CatalogError> {
    if response.status() != reqwest::StatusCode::OK {
        return Err(fetch_error(format!("catalog HTTP {}", response.status())));
    }
    if !response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|s| s.to_str().ok())
        .is_some_and(|s| {
            s.split(';')
                .next()
                .unwrap_or("")
                .trim()
                .eq_ignore_ascii_case("text/html")
        })
    {
        return Err(fetch_error("catalog response is not HTML"));
    }
    let url = response.url().to_string();
    let mut body = Vec::new();
    response
        .take(MAX_HTML_BYTES + 1)
        .read_to_end(&mut body)
        .map_err(fetch_error)?;
    if body.len() as u64 > MAX_HTML_BYTES {
        return Err(fetch_error("catalog HTML exceeds size limit"));
    }
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(fetch_error)?
        .as_secs();
    let source = SourceRevision::from_body(&url, time, &body);
    Ok((String::from_utf8(body).map_err(fetch_error)?, source))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redirects_stay_on_the_catalog_page() {
        assert!(allowed_source(
            &Url::parse(&format!("{CATALOG_URL}/")).unwrap()
        ));
        for url in [
            "http://massgrave.dev/office_c2r_links",
            "https://massgrave.dev:8443/office_c2r_links",
            "https://massgrave.dev.example/office_c2r_links",
            "https://user@massgrave.dev/office_c2r_links",
            "https://massgrave.dev/windows",
            "https://massgrave.dev/office_c2r_links?file=image",
        ] {
            assert!(!allowed_source(&Url::parse(url).unwrap()), "accepted {url}");
        }
    }

    #[test]
    fn incomplete_or_non_html_responses_do_not_reach_the_parser() {
        for (status, content_type, body) in [
            (206, "text/html", b"<html>partial</html>".to_vec()),
            (200, "application/octet-stream", vec![42]),
            (200, "text/html", vec![0xff]),
            (200, "text/html", vec![b'x'; MAX_HTML_BYTES as usize + 1]),
        ] {
            let response = http::Response::builder()
                .status(status)
                .header("content-type", content_type)
                .body(body)
                .unwrap();
            assert!(
                matches!(read_page(response.into()), Err(CatalogError::Fetch(_))),
                "accepted HTTP {status} {content_type}"
            );
        }
    }
}
