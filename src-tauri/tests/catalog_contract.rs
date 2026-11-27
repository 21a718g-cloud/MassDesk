use massdesk_core::catalog::*;
use std::collections::BTreeSet;
use std::io::Read;

const CURRENT: &str = include_str!("fixtures/catalog/docusaurus.html");
const LEGACY: &str = include_str!("fixtures/catalog/pandoc.html");
const CHANNELS: &str = include_str!("fixtures/catalog/channels.html");
const INVALID: &str = include_str!("fixtures/catalog/invalid.html");

fn source(html: &str) -> SourceRevision {
    SourceRevision::from_body(CATALOG_URL, 123, html.as_bytes())
}

fn parse(html: &str) -> CatalogSnapshot {
    parse_office_catalog(html, &source(html)).unwrap()
}

fn ids(snapshot: &CatalogSnapshot) -> BTreeSet<&str> {
    snapshot.variants.keys().map(String::as_str).collect()
}

#[test]
fn parses_supported_variants() {
    let current = parse(CURRENT);
    assert_eq!(
        ids(&current),
        BTreeSet::from([
            "office/365/o365proplusretail/retail/en-us/online-x64",
            "office/365/o365proplusretail/retail/en-us/online-x86",
            "office/365/o365proplusretail/retail/en-us/offline-dual",
            "project/365/projectproretail/retail/en-us/online-x64",
            "project/365/projectproretail/retail/en-us/online-x86",
            "project/2016/projectproretail/retail/en-us/online-x64",
            "project/2016/projectproretail/retail/en-us/online-x86",
            "project/2016/projectproretail/retail/en-us/offline-dual",
            "access/2016/accessretail/retail/hi-in/offline-dual",
        ])
    );
    let project = &current.editions["project/365/projectproretail/retail"];
    assert!(project.locales.contains("bg-bg"));
    assert_eq!(project.sku, "ProjectProRetail");
    assert_eq!(project.included_apps, ["Project"]);
    let variant = &current.variants["project/2016/projectproretail/retail/en-us/offline-dual"];
    assert_eq!(variant.media, Media::Offline);
    assert_eq!(variant.architecture, Architecture::Dual);
    assert_eq!(variant.source_sha256, current.source.sha256);
    assert_eq!(variant.url, "https://officecdn.microsoft.com/db/492350f6-3a01-4f97-b9c0-c7c6ddf67d60/media/en-us/ProjectProRetail.img");
    let legacy = parse(LEGACY);
    assert_eq!(
        ids(&legacy),
        BTreeSet::from([
            "office/365/o365proplusretail/retail/en-us/online-x64",
            "office/365/o365proplusretail/retail/en-us/online-x86",
            "office/365/o365proplusretail/retail/en-us/offline-dual",
        ])
    );
    assert_eq!(legacy.unresolved.len(), 1);
    let cell = legacy.unresolved.iter().next().unwrap();
    assert_eq!(
        (&*cell.locale, &*cell.generation, &*cell.label),
        ("sr-latn-cs", "365", "ProPlus")
    );
}

#[test]
fn keeps_channels_distinct() {
    let s = parse(CHANNELS);
    assert_eq!(s.products.len(), 1);
    assert_eq!(s.editions.len(), 2);
    assert_eq!(
        ids(&s),
        BTreeSet::from([
            "project/2016/projectproretail/retail/en-us/online-x64",
            "project/2016/projectproretail/retail/en-us/online-x86",
            "project/2016/projectproretail/retail/en-us/offline-dual",
            "project/2016/projectprovolume/volume/en-us/online-x64",
            "project/2016/projectprovolume/volume/en-us/online-x86",
            "project/2016/projectprovolume/volume/en-us/offline-dual",
        ])
    );
}

#[test]
fn rejects_unknown_structure() {
    for html in [
        INVALID.to_string(),
        CURRENT.replace("Offline x32-x64", "Files"),
        CURRENT.replacen(
            "ProjectProRetail&amp;platform=x64",
            "ProjectStdRetail&amp;platform=x64",
            1,
        ),
        CURRENT.replace(
            "officecdn.microsoft.com/",
            "officecdn.microsoft.com.example/",
        ),
        CURRENT.replace("https://c2rsetup.", "http://c2rsetup."),
        CHANNELS.replace("ProjectProVolume", "ProjectProRetail"),
    ] {
        assert!(
            parse_office_catalog(&html, &source(&html)).is_err(),
            "accepted invalid source"
        );
    }
}

#[test]
fn retains_cache_on_invalid_refresh() {
    let old = parse(CURRENT);

    let result = refresh_from_html(Some(&old), INVALID, &source(INVALID));
    assert!(
        matches!(result, RefreshResult::Rejected{cached:Some(s), attempted: Some(rev), reason: CatalogError::Structure(_)} if s == &old && rev == source(INVALID))
    );
}

#[test]
fn retains_cache_on_identity_loss_even_when_counts_match() {
    let old = parse(CHANNELS);
    let html = CHANNELS.replace("ProjectProVolume", "ProjectStdVolume");
    let result = refresh_from_html(Some(&old), &html, &source(&html));
    let RefreshResult::Rejected {
        cached: Some(cached),
        reason: CatalogError::CoverageLoss(loss),
        ..
    } = result
    else {
        panic!("expected coverage rejection")
    };
    assert_eq!(cached, &old);
    assert!(loss
        .variants
        .contains("project/2016/projectprovolume/volume/en-us/online-x64"));
    let html = CURRENT.replace("Bulgarian [bg-BG]", "Other [xx-YY]");
    assert!(matches!(
        refresh_from_html(Some(&parse(CURRENT)), &html, &source(&html)),
        RefreshResult::Rejected {
            reason: CatalogError::CoverageLoss(_),
            ..
        }
    ));
}

#[test]
fn accepts_new_build_url_without_changing_logical_ids() {
    let old = parse(CURRENT);
    let html = CURRENT.replace("version=O16GA", "version=NextBuild");
    let RefreshResult::Accepted {
        snapshot: new,
        reason: Acceptance::PreservedCoverage,
    } = refresh_from_html(Some(&old), &html, &source(&html))
    else {
        panic!("expected replacement")
    };
    assert_eq!(ids(&new), ids(&old));
    assert_ne!(new.source.sha256, old.source.sha256);
    let id = "office/365/o365proplusretail/retail/en-us/online-x64";
    assert!(new.variants[id].url.ends_with("NextBuild"));
    assert!(old.variants[id].url.ends_with("O16GA"));
}

fn decompress(gz: &[u8]) -> String {
    let mut body = String::new();
    flate2::read::GzDecoder::new(gz)
        .read_to_string(&mut body)
        .unwrap();
    body
}

// The expected digests come from a separate extraction of all upstream anchors.
fn link_set_digest(s: &CatalogSnapshot) -> String {
    let mut lines: Vec<_> = s
        .variants
        .values()
        .map(|variant| {
            let edition = &s.editions[&variant.edition_id];
            let generation = &s.products[&edition.product_id].generation;
            let slot = match (variant.media, variant.architecture) {
                (Media::Online, Architecture::X86) => "online-x86",
                (Media::Online, Architecture::X64) => "online-x64",
                (Media::Offline, Architecture::Dual) => "offline-dual",
                _ => panic!("invalid media and architecture pairing"),
            };
            format!(
                "{generation}\t{}\t{}\t{slot}\t{}\n",
                edition.sku, variant.locale, variant.url
            )
        })
        .collect();
    lines.sort();
    SourceRevision::from_body("fixture", 0, lines.concat().as_bytes()).sha256
}

#[test]
fn full_current_source_includes_hidden_panels_and_every_available_link() {
    let body = decompress(include_bytes!("fixtures/catalog/current-office.html.gz"));
    let s = parse(&body);
    assert_eq!(
        s.source.sha256,
        "5c228b8f95024a40d62f9ee2585d55a1ececebb4a20f478a501d31cde2aba691"
    );
    assert_eq!(s.locales.len(), 44);
    assert!(s.locales.contains_key("sr-latn-cs") && s.locales.contains_key("sr-latn-rs"));
    assert_eq!(s.editions.len(), 114);
    assert_eq!(
        s.editions.values().map(|e| e.locales.len()).sum::<usize>(),
        5016
    );
    assert_eq!(s.variants.len(), 11565);
    assert_eq!(
        link_set_digest(&s),
        "20bc63bfed28768faf5f9e9e08486ee1102c094ed00ca5828515faeb0964e95d"
    );
    assert_eq!(
        s.variants
            .values()
            .filter(|v| v.media == Media::Offline)
            .count(),
        2637
    );
    assert!(s.unresolved.is_empty() && s.withheld.is_empty());
}

#[test]
fn full_legacy_source_keeps_unresolved_cells_and_conflicting_url_evidence() {
    let body = decompress(include_bytes!("fixtures/catalog/legacy-office.html.gz"));
    let s = parse(&body);
    assert_eq!(
        s.source.sha256,
        "de46e04d4022912584c80db285e89f43c7075550a66d5f6e864ee06cbcadc2c3"
    );
    assert_eq!(s.locales.len(), 44);
    assert_eq!(
        s.editions.values().map(|e| e.locales.len()).sum::<usize>(),
        3727
    );
    assert_eq!(s.variants.len(), 9667);
    assert_eq!(
        link_set_digest(&s),
        "91c92e7dedb0ddc9aa4ce40d4b3386a2a343e7cbfd71589438b684d42b2750d3"
    );
    assert_eq!(s.unresolved.len(), 541);
    assert_eq!(s.withheld.len(), 1);
    let conflict = &s.withheld[0];
    assert_eq!(conflict.declared_locale, "sr-latn-cs");
    assert_eq!(conflict.url_locale, "sr-latn-rs");
    assert!(conflict.url.ends_with("/sr-latn-rs/O365HomePremRetail.img"));
    assert!(conflict.cell_text.contains("file is sr-latn-cs"));
    assert!(!ids(&s).contains("office/2013/o365homepremretail/retail/sr-latn-cs/offline-dual"));
}

#[test]
fn rejects_wrong_payload_provenance_even_without_cache() {
    let revision = source(CHANNELS);
    let result = refresh_from_html(None, CURRENT, &revision);
    assert!(
        matches!(result, RefreshResult::Rejected{cached:None,attempted:Some(attempted),reason:CatalogError::Structure(_)} if attempted==revision)
    );
}

#[test]
fn retains_cache_when_an_included_app_disappears() {
    let old = parse(CURRENT);
    let body = CURRENT.replace("PowerPoint, Publisher, Word", "PowerPoint, Word");
    let result = refresh_from_html(Some(&old), &body, &source(&body));
    assert!(
        matches!(result, RefreshResult::Rejected{cached:Some(snapshot),reason:CatalogError::CoverageLoss(_),..} if snapshot==&old)
    );
}

#[test]
fn unknown_product_family_preserves_meaningful_trailing_digits() {
    let body = CHANNELS.replace("ProjectProVolume", "Widget42Volume");
    let snapshot = parse(&body);
    assert_eq!(snapshot.products["widget42/2016"].family, "Widget42");
}

#[test]
#[ignore = "requests only the live Office catalog HTML"]
fn fetches_the_live_catalog() {
    match refresh_catalog(None) {
        RefreshResult::Accepted {
            snapshot: s,
            reason,
        } => {
            assert_eq!(reason, Acceptance::InitialCatalog);
            assert!(s.source.url.starts_with("https://massgrave.dev/"));
            assert!(s.source.fetched_at_unix > 0);
            println!(
                "{} locales, {} editions, {} variants, SHA-256 {}",
                s.locales.len(),
                s.editions.len(),
                s.variants.len(),
                s.source.sha256
            );
        }
        RefreshResult::Rejected { reason, .. } => panic!("live catalog failed: {reason:?}"),
    }
}

#[test]
fn unchanged_source_records_a_successful_recheck() {
    let old = parse(CURRENT);
    let later = SourceRevision::from_body(CATALOG_URL, 456, CURRENT.as_bytes());
    let result = refresh_from_html(Some(&old), CURRENT, &later);
    assert!(
        matches!(result, RefreshResult::Accepted { snapshot, reason: Acceptance::UnchangedPayload } if snapshot.source == later)
    );
}

mod review_contract {
    use super::*;

    const SERBIAN_IMG: &str = r#"<a href="https://officecdn.microsoft.com/db/492350f6-3a01-4f97-b9c0-c7c6ddf67d60/media/sr-latn-cs/O365ProPlusRetail.img">Offline</a>"#;

    #[test]
    fn unavailable_matrix_cell_can_gain_media_without_losing_its_source_identity() {
        // A saved snapshot from before resolved-cell evidence was added.
        let mut saved = serde_json::to_value(parse(LEGACY)).unwrap();
        saved
            .as_object_mut()
            .unwrap()
            .remove("resolved_matrix_cells");
        let old: CatalogSnapshot = serde_json::from_value(saved).unwrap();
        let corrected = LEGACY.replace('❌', SERBIAN_IMG);
        let RefreshResult::Accepted { snapshot, .. } =
            refresh_from_html(Some(&old), &corrected, &source(&corrected))
        else {
            panic!("same Serbian ProPlus cell gained an image")
        };
        assert!(snapshot.unresolved.is_empty());
        assert!(
            ids(&snapshot).contains("office/365/o365proplusretail/retail/sr-latn-cs/offline-dual")
        );
        let unrelated = corrected.rsplit_once("<strong>ProPlus</strong>").unwrap();
        let renamed = format!(
            "{}<strong>Different product</strong>{}",
            unrelated.0, unrelated.1
        );
        assert!(
            matches!(refresh_from_html(Some(&old),&renamed,&source(&renamed)),RefreshResult::Rejected {reason:CatalogError::CoverageLoss(loss), ..} if loss.unresolved==old.unresolved)
        );
    }

    fn tabbed(reverse: bool) -> String {
        let panel = |id: &str| {
            format!(
                r#"<div role="tabpanel" id="p-{id}" aria-labelledby="t-{id}"><table>
            <thead><tr><th>Product ID<th>Included Apps<th>Online x64<th>Online x32<th>Offline x32-x64</thead>
            <tbody><tr><td>ProjectProRetail<td>Project<td><a href="https://c2rsetup.officeapps.live.com/c2r/download.aspx?ProductreleaseID=ProjectProRetail&amp;platform=x64&amp;language=en-us&amp;version={id}">Link</a><td>NA<td>NA</tbody></table></div>"#
            )
        };
        let (first, second) = if reverse {
            ("2016", "365")
        } else {
            ("365", "2016")
        };
        format!(
            r#"<h2>English [en-US]</h2><div><ul role="tablist"><li role="tab" id="t-365" aria-controls="p-365">Office 365<li role="tab" id="t-2016" aria-controls="p-2016">Office 2016</ul>{}{}</div>"#,
            panel(first),
            panel(second)
        )
    }

    #[test]
    fn explicit_tab_associations_follow_targets_even_when_table_slots_match() {
        let old = parse(&tabbed(false));
        for body in [
            tabbed(true),
            tabbed(true)
                .replace(" aria-controls=\"p-365\"", "")
                .replace(" aria-controls=\"p-2016\"", ""),
            tabbed(true)
                .replace(" aria-labelledby=\"t-365\"", "")
                .replace(" aria-labelledby=\"t-2016\"", ""),
        ] {
            let RefreshResult::Accepted { snapshot, .. } =
                refresh_from_html(Some(&old), &body, &source(&body))
            else {
                panic!("valid association rejected")
            };
            for gen in ["365", "2016"] {
                let id = format!("project/{gen}/projectproretail/retail/en-us/online-x64");
                assert!(snapshot.variants[&id]
                    .url
                    .ends_with(&format!("version={gen}")));
            }
        }
    }

    #[test]
    fn incomplete_conflicting_and_non_unique_tab_references_are_rejected() {
        let original = tabbed(true);
        for bad in [
            original.replace("aria-controls=\"p-2016\"", "aria-controls=\"p-365\""),
            original.replace("aria-controls=\"p-2016\"", "aria-controls=\"unknown\""),
            original.replace("aria-controls=\"p-2016\"", "aria-controls=\"p-365 p-2016\""),
            original.replace("id=\"p-2016\"", "id=\"p-365\""),
            original.replace("aria-labelledby=\"t-2016\"", "aria-labelledby=\"t-365\""),
            original
                .replace(" aria-controls=\"p-2016\"", "")
                .replace(" aria-labelledby=\"t-2016\"", ""),
        ] {
            assert!(
                matches!(
                    parse_office_catalog(&bad, &source(&bad)),
                    Err(CatalogError::Structure(_))
                ),
                "parsed invalid tab references"
            );
        }
    }

    #[test]
    fn missing_withheld_media_requires_a_correction_in_the_same_slot() {
        let other_locale_img = SERBIAN_IMG.replace("media/sr-latn-cs/", "media/sr-latn-rs/");
        let online = r#"<a href="https://c2rsetup.officeapps.live.com/c2r/download.aspx?ProductreleaseID=O365ProPlusRetail&amp;platform=x64&amp;language=sr-latn-cs">x64</a>"#;
        let before = LEGACY.replace('❌', &format!("{online}{other_locale_img}"));
        let old = parse(&before);
        assert_eq!(old.withheld.len(), 1);
        assert!(matches!(
            refresh_from_html(Some(&old), &before, &source(&before)),
            RefreshResult::Accepted {
                reason: Acceptance::UnchangedPayload,
                ..
            }
        ));
        let missing = before.replace(&other_locale_img, "");
        assert!(
            matches!(refresh_from_html(Some(&old),&missing,&source(&missing)),RefreshResult::Rejected {cached:Some(s),reason:CatalogError::CoverageLoss(loss),..} if s==&old && loss.withheld==old.withheld)
        );
        let corrected = before.replace(&other_locale_img, SERBIAN_IMG);
        let RefreshResult::Accepted { snapshot, .. } =
            refresh_from_html(Some(&old), &corrected, &source(&corrected))
        else {
            panic!("corrected Serbian image rejected")
        };
        assert!(snapshot.withheld.is_empty());
        assert!(
            ids(&snapshot).contains("office/365/o365proplusretail/retail/sr-latn-cs/offline-dual")
        );
    }

    #[test]
    fn included_apps_are_consistent_across_locales_when_source_order_changes() {
        let en = CHANNELS.replace("<td>Project</td>", "<td>Project, OneDrive</td>");
        let other = en
            .replace("en-us", "de-de")
            .replace("en-US", "de-DE")
            .replace("Project, OneDrive", "OneDrive, Project");
        let both = format!("{en}{other}");
        assert_eq!(
            parse(&both).editions["project/2016/projectproretail/retail"].included_apps,
            ["Project", "OneDrive"]
        );
        let conflict = format!(
            "{en}{}",
            other.replace("OneDrive, Project", "OneDrive, Excel")
        );
        assert!(parse_office_catalog(&conflict, &source(&conflict)).is_err());
    }
}
