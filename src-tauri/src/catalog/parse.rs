use super::model::*;
use dom_query::{Document, Selection};
use std::collections::{BTreeMap, BTreeSet};
use url::Url;

type Result<T> = std::result::Result<T, CatalogError>;

fn invalid(message: impl Into<String>) -> CatalogError {
    CatalogError::Structure(message.into())
}

pub fn parse_office_catalog(html: &str, source: &SourceRevision) -> Result<CatalogSnapshot> {
    if SourceRevision::digest(html.as_bytes()) != source.sha256 {
        return Err(invalid("source revision digest does not match the HTML"));
    }
    let document = Document::from(html);
    let mut id_counts = BTreeMap::new();
    for node in document.select("[id]").iter() {
        if let Some(id) = node.attr("id") {
            *id_counts.entry(id.to_string()).or_insert(0usize) += 1;
        }
    }
    let mut catalog = CatalogSnapshot {
        source: source.clone(),
        locales: BTreeMap::new(),
        products: BTreeMap::new(),
        editions: BTreeMap::new(),
        variants: BTreeMap::new(),
        unresolved: BTreeSet::new(),
        resolved_matrix_cells: BTreeSet::new(),
        withheld: vec![],
    };
    let mut table_count = 0;
    for h in document.select("h2").iter() {
        let title = h.text().replace('\u{200b}', "").trim().to_owned();
        let Some((_, suffix)) = title.rsplit_once('[') else {
            continue;
        };
        let (code, _) = suffix.split_once(']').ok_or_else(|| invalid(&title))?;
        let locale = code.to_ascii_lowercase();
        if !valid_locale(&locale)
            || catalog
                .locales
                .insert(locale.clone(), title.clone())
                .is_some()
        {
            return Err(invalid(format!(
                "invalid or repeated locale heading {title}"
            )));
        }
        let section = h.next_sibling();
        if section.is("table") {
            parse_matrix(&mut catalog, &section, &locale)?;
            table_count += 1;
        } else {
            table_count += parse_tabs(&mut catalog, &section, &locale, &id_counts)?;
        }
    }
    if catalog.variants.is_empty() || table_count != document.select("table").length() {
        return Err(invalid(
            "empty catalog or tables outside recognized language sections",
        ));
    }
    Ok(catalog)
}

fn valid_locale(code: &str) -> bool {
    !code.is_empty()
        && code
            .split('-')
            .all(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric()))
}

fn generation(text: &str) -> Result<String> {
    let title = text.trim();
    match title {
        "Microsoft 365 / Sub" | "Microsoft 365" | "Office 365" => Ok("365".into()),
        _ => title
            .strip_prefix("Office ")
            .filter(|n| n.len() == 4 && n.bytes().all(|b| b.is_ascii_digit()))
            .map(str::to_owned)
            .ok_or_else(|| invalid(format!("unknown Office generation {title}"))),
    }
}

fn parse_tabs(
    catalog: &mut CatalogSnapshot,
    section: &Selection<'_>,
    locale: &str,
    id_counts: &BTreeMap<String, usize>,
) -> Result<usize> {
    let lists = section.select("[role=tablist]");
    let tabs = lists.children().filter("[role=tab]");
    let panels = section.select("[role=tabpanel]");
    if lists.length() != 1 || tabs.is_empty() || tabs.length() != panels.length() {
        return Err(invalid(format!("unpaired generation tabs in {locale}")));
    }
    let panels: Vec<_> = panels.iter().collect();
    let tabs: Vec<_> = tabs.iter().collect();
    let order = tab_panel_order(&tabs, &panels, id_counts)?;
    let mut seen = BTreeSet::new();
    for (tab, index) in tabs.iter().zip(order) {
        let panel = &panels[index];
        let generation = generation(&tab.text())?;
        let table = panel.select("table");
        if !seen.insert(generation.clone()) || table.length() != 1 {
            return Err(invalid(format!(
                "ambiguous table for Office {generation} in {locale}"
            )));
        }
        parse_rows(catalog, &table, locale, &generation)?;
    }
    Ok(panels.len())
}

fn tab_panel_order(
    tabs: &[Selection<'_>],
    panels: &[Selection<'_>],
    id_counts: &BTreeMap<String, usize>,
) -> Result<Vec<usize>> {
    let mut pairs = BTreeSet::new();
    for (elements, attribute, targets) in [
        (tabs, "aria-controls", panels),
        (panels, "aria-labelledby", tabs),
    ] {
        for (index, element) in elements.iter().enumerate() {
            let Some(reference) = element.attr(attribute) else {
                continue;
            };
            let id = reference.trim();
            if id.is_empty()
                || id.bytes().any(|b| b.is_ascii_whitespace())
                || id_counts.get(id) != Some(&1)
            {
                return Err(invalid(format!(
                    "ambiguous or missing {attribute} target {id}"
                )));
            }
            let target = targets
                .iter()
                .position(|node| node.attr("id").as_deref() == Some(id))
                .ok_or_else(|| {
                    invalid(format!(
                        "{attribute} target outside the Office tab group: {id}"
                    ))
                })?;
            if attribute == "aria-controls" {
                pairs.insert((index, target));
            } else {
                pairs.insert((target, index));
            }
        }
    }
    if pairs.is_empty() {
        return Ok((0..tabs.len()).collect());
    }
    let tab_indices: BTreeSet<_> = pairs.iter().map(|&(tab, _)| tab).collect();
    let panel_indices: BTreeSet<_> = pairs.iter().map(|&(_, panel)| panel).collect();
    if pairs.len() != tabs.len()
        || tab_indices.len() != tabs.len()
        || panel_indices.len() != panels.len()
    {
        return Err(invalid("incomplete or conflicting tab/panel associations"));
    }
    Ok(pairs.into_iter().map(|(_, panel)| panel).collect())
}

fn headers(table: &Selection<'_>) -> Result<Vec<String>> {
    let rows = table.select("thead tr");
    if rows.length() != 1 {
        return Err(invalid("expected one table header row"));
    }
    Ok(rows
        .children()
        .iter()
        .map(|c| c.text().trim().to_owned())
        .collect())
}

fn checked_rows<'a>(table: &Selection<'a>) -> Result<Selection<'a>> {
    let rows = table.select("tbody tr");
    if rows.is_empty() {
        return Err(invalid("empty product table"));
    }
    Ok(rows)
}

fn parse_rows(
    catalog: &mut CatalogSnapshot,
    table: &Selection<'_>,
    locale: &str,
    gen: &str,
) -> Result<()> {
    let header = headers(table)?;
    let index = |s| {
        header
            .iter()
            .position(|col| col == s)
            .ok_or_else(|| invalid(format!("missing {s} column")))
    };
    if header.len() != 5 {
        return Err(invalid("unsupported product table columns"));
    }
    let sku_col = index("Product ID")?;
    let apps_col = index("Included Apps")?;
    let slots = [
        (index("Online x64")?, Slot::Online64),
        (index("Online x32")?, Slot::Online86),
        (index("Offline x32-x64")?, Slot::Offline),
    ];
    for row in checked_rows(table)?.iter() {
        let cells: Vec<_> = row.children().filter("td").iter().collect();
        if cells.len() != header.len() {
            return Err(invalid("incomplete product row"));
        }
        let sku = cells[sku_col].text();
        let apps = cells[apps_col]
            .text()
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .collect();
        let edition = record_edition(catalog, gen, sku.trim(), locale, apps)?;
        for (i, slot) in slots {
            let cell = &cells[i];
            let anchors = cell.select("a");
            if anchors.is_empty() && cell.text().trim() == "NA" {
                continue;
            }
            if anchors.length() != 1 {
                return Err(invalid(format!("ambiguous media in {edition} ({locale})")));
            }
            let link = Link::read(&anchors, slot)?;
            if link.sku != sku.trim() || link.locale != locale {
                return Err(invalid(format!(
                    "SKU or locale disagrees with media URL for {edition} ({locale})"
                )));
            }
            record_variant(catalog, &edition, locale, link)?;
        }
    }
    Ok(())
}

fn parse_matrix(catalog: &mut CatalogSnapshot, table: &Selection<'_>, locale: &str) -> Result<()> {
    let mut labeled_cells = BTreeSet::new();
    let generations = headers(table)?
        .iter()
        .map(|label| generation(label))
        .collect::<Result<Vec<_>>>()?;
    if generations.is_empty()
        || generations.iter().collect::<BTreeSet<_>>().len() != generations.len()
    {
        return Err(invalid("empty or duplicate matrix columns"));
    }
    for row in checked_rows(table)?.iter() {
        let cells = row.children().filter("td");
        if cells.length() != generations.len() {
            return Err(invalid("incomplete matrix row"));
        }
        for (gen, cell) in generations.iter().zip(cells.iter()) {
            let label = cell.select("strong").text().trim().to_owned();
            if label.is_empty() && cell.text().trim().is_empty() && cell.select("a").is_empty() {
                continue;
            }
            if label.is_empty() {
                return Err(invalid("missing matrix product label"));
            }
            if !labeled_cells.insert((gen, label.clone())) {
                return Err(invalid(
                    "ambiguous matrix product label in the same generation and locale",
                ));
            }
            let mut links = Vec::new();
            for anchor in cell.select("a").iter() {
                let slot = match anchor.text().trim() {
                    "x64" => Slot::Online64,
                    "x86" => Slot::Online86,
                    "Offline" => Slot::Offline,
                    other => return Err(invalid(format!("unknown matrix media {other}"))),
                };
                links.push(Link::read(&anchor, slot)?);
            }
            let identity = MatrixCell {
                generation: gen.clone(),
                locale: locale.into(),
                label,
            };
            let Some(first) = links.first() else {
                catalog.unresolved.insert(identity);
                continue;
            };
            if links.iter().any(|l| l.sku != first.sku) {
                return Err(invalid("matrix cell contains multiple SKUs"));
            }
            let edition = record_edition(catalog, gen, &first.sku, locale, vec![])?;
            if links.iter().any(|link| link.locale == locale) {
                catalog.resolved_matrix_cells.insert(identity);
            }
            let mut slots = BTreeSet::new();
            for link in links {
                if !slots.insert(link.slot) {
                    return Err(invalid("repeated matrix media slot"));
                }
                if link.locale == locale {
                    record_variant(catalog, &edition, locale, link)?;
                } else {
                    catalog.withheld.push(WithheldLink {
                        edition_id: edition.clone(),
                        declared_locale: locale.into(),
                        url_locale: link.locale,
                        url: link.url,
                        cell_text: cell.text().split_whitespace().collect::<Vec<_>>().join(" "),
                    });
                }
            }
        }
    }
    Ok(())
}

// The historical matrix supplies no included-app list. Use the same SKU grouping for both
// formats so a switch of page generator cannot rename existing products or downloads.
fn family<'a>(sku_stem: &'a str, generation: &str) -> &'a str {
    let stem = sku_stem.strip_suffix(generation).unwrap_or(sku_stem);
    if stem.starts_with("O365") {
        return "Office";
    }
    match stem {
        "Home" | "HomeBusiness" | "HomeBusinessPipc" | "HomeStudent" | "HomeStudentVNext"
        | "Personal" | "PersonalPipc" | "Professional" | "ProfessionalPipc" | "ProPlus"
        | "Standard" => "Office",
        "ProjectPro" | "ProjectStd" => "Project",
        "VisioPro" | "VisioStd" => "Visio",
        "AccessRuntime" => "Access",
        "OneNoteFree" => "OneNote",
        "LyncAcademic" | "LyncEntry" => "Lync",
        "SkypeforBusiness" | "SkypeforBusinessEntry" => "SkypeForBusiness",
        "SPD" => "SharePointDesigner",
        _ => stem,
    }
}

fn record_edition(
    catalog: &mut CatalogSnapshot,
    gen: &str,
    sku: &str,
    locale: &str,
    apps: Vec<String>,
) -> Result<String> {
    if sku.is_empty() || !sku.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err(invalid(format!("invalid SKU {sku}")));
    }
    let (stem, channel) = if let Some(stem) = sku.strip_suffix("Retail") {
        (stem, "retail")
    } else if let Some(stem) = sku.strip_suffix("Volume") {
        (stem, "volume")
    } else {
        (sku, "unknown")
    };
    let family = family(stem, gen);
    if family.is_empty() {
        return Err(invalid("empty product family"));
    }
    let product_id = format!("{}/{gen}", family.to_ascii_lowercase());
    let id = format!("{product_id}/{}/{channel}", sku.to_ascii_lowercase());
    catalog
        .products
        .entry(product_id.clone())
        .or_insert_with(|| Product {
            id: product_id.clone(),
            family: family.into(),
            generation: gen.into(),
        });
    let edition = catalog
        .editions
        .entry(id.clone())
        .or_insert_with(|| Edition {
            id: id.clone(),
            product_id,
            sku: sku.into(),
            channel: channel.into(),
            included_apps: apps.clone(),
            locales: BTreeSet::new(),
        });
    let members = |list: &[String]| list.iter().cloned().collect::<BTreeSet<_>>();
    if edition.sku != sku
        || (edition.included_apps != apps && members(&edition.included_apps) != members(&apps))
        || !edition.locales.insert(locale.into())
    {
        return Err(invalid(format!(
            "conflicting or repeated edition {id} ({locale})"
        )));
    }
    Ok(id)
}

#[derive(Clone, Copy, Eq, PartialEq, Ord, PartialOrd)]
enum Slot {
    Online64,
    Online86,
    Offline,
}

impl Slot {
    fn variant_id(self, edition: &str, locale: &str) -> String {
        let suffix = match self {
            Self::Online64 => "online-x64",
            Self::Online86 => "online-x86",
            Self::Offline => "offline-dual",
        };
        format!("{edition}/{locale}/{suffix}")
    }
}

impl WithheldLink {
    /// Logical media slot in the declared locale, derived from the preserved source URL.
    pub fn declared_variant_id(&self) -> Option<String> {
        let link = Link::from_url(self.url.clone()).ok()?;
        Some(
            link.slot
                .variant_id(&self.edition_id, &self.declared_locale),
        )
    }
}

struct Link {
    url: String,
    sku: String,
    locale: String,
    slot: Slot,
}

impl Link {
    fn read(anchor: &Selection<'_>, slot: Slot) -> Result<Self> {
        let href = anchor
            .attr("href")
            .ok_or_else(|| invalid("missing media href"))?
            .to_string();
        let link = Self::from_url(href)?;
        if link.slot != slot {
            return Err(invalid(
                "link media or platform disagrees with the source cell",
            ));
        }
        Ok(link)
    }

    fn from_url(href: String) -> Result<Self> {
        let url = Url::parse(&href).map_err(|_| invalid("invalid media URL"))?;
        if url.scheme() != "https"
            || !url.username().is_empty()
            || url.password().is_some()
            || url.port().is_some()
            || url.fragment().is_some()
        {
            return Err(invalid("unsupported media URL origin"));
        }
        let (sku, lang, slot) = match url.host_str() {
            Some("c2rsetup.officeapps.live.com") => {
                if url.path() != "/c2r/download.aspx" {
                    return Err(invalid("unsupported online Office URL"));
                }
                let mut query = BTreeMap::new();
                for (key, value) in url.query_pairs() {
                    if query.insert(key.to_ascii_lowercase(), value).is_some() {
                        return Err(invalid("duplicate online URL parameter"));
                    }
                }
                let slot = match query.get("platform").map(|s| s.as_ref()) {
                    Some("x64") => Slot::Online64,
                    Some("x86") => Slot::Online86,
                    _ => return Err(invalid("unknown online Office platform")),
                };
                let get = |key| {
                    query
                        .get(key)
                        .map(|s| s.to_string())
                        .ok_or_else(|| invalid(format!("missing URL parameter {key}")))
                };
                (get("productreleaseid")?, get("language")?, slot)
            }
            Some("officecdn.microsoft.com") => {
                if url.query().is_some() {
                    return Err(invalid("unsupported offline Office URL"));
                }
                let parts = url.path().split('/').collect::<Vec<_>>();
                let ["", "db" | "pr", guid, "media", lang, filename] = parts.as_slice() else {
                    return Err(invalid("unknown Office image path"));
                };
                if !valid_guid(guid) {
                    return Err(invalid("invalid Office CDN channel ID"));
                }
                let sku = filename
                    .strip_suffix(".img")
                    .ok_or_else(|| invalid("unknown Office image extension"))?;
                (sku.into(), (*lang).into(), Slot::Offline)
            }
            _ => return Err(invalid("unsupported Office media host")),
        };
        if sku.is_empty() || !sku.bytes().all(|b| b.is_ascii_alphanumeric()) || !valid_locale(&lang)
        {
            return Err(invalid("invalid SKU or locale in URL"));
        }
        Ok(Self {
            url: href,
            sku,
            locale: lang.to_ascii_lowercase(),
            slot,
        })
    }
}

fn valid_guid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}

fn record_variant(
    catalog: &mut CatalogSnapshot,
    edition: &str,
    locale: &str,
    link: Link,
) -> Result<()> {
    let (media, architecture) = match link.slot {
        Slot::Online64 => (Media::Online, Architecture::X64),
        Slot::Online86 => (Media::Online, Architecture::X86),
        Slot::Offline => (Media::Offline, Architecture::Dual),
    };
    let id = link.slot.variant_id(edition, locale);
    let variant = Variant {
        id: id.clone(),
        edition_id: edition.into(),
        locale: locale.into(),
        media,
        architecture,
        url: link.url,
        source_sha256: catalog.source.sha256.clone(),
    };
    if catalog.variants.insert(id.clone(), variant).is_some() {
        return Err(invalid(format!("duplicate media identity {id}")));
    }
    Ok(())
}
