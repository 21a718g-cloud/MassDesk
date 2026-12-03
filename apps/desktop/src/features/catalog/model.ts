import type {
  CatalogSnapshot,
  Edition,
  InstallArchitecture,
  Media,
  Product,
  Variant,
} from "@/lib/contracts"

export type IncludedAppItem = {
  key: string
  label: string
  icon: string
}

export type CatalogProductItem = {
  id: string
  product: Product
  title: string
  subtitle: string
  year: string
  icon: string
  kind: "suite" | "app"
  editions: Edition[]
  variants: Variant[]
  apps: IncludedAppItem[]
}

const APP_ICONS = new Set([
  "word",
  "excel",
  "powerpoint",
  "outlook",
  "onenote",
  "access",
  "publisher",
  "visio",
  "project",
  "onedrive",
  "skype",
  "lync",
  "infopath",
  "sharepoint",
])

export function resolveProductIcon(family: string): string {
  const lower = family.toLowerCase()
  if (lower === "groove") return "onedrive"
  for (const name of APP_ICONS) {
    if (lower.includes(name)) return name
  }
  return "office"
}

export function formatLocaleLabel(raw: string): string {
  return raw.replace(/\s*\[[^\]]+\]\s*$/, "").trim()
}

export function formatProductTitle(product: Product): string {
  const fam = product.family.trim()
  const gen = product.generation.trim()
  if (!gen || fam.toLowerCase().includes(gen.toLowerCase())) {
    return fam
  }
  return `${fam} ${gen}`
}

export function isSuiteProduct(product: Product, editions: Edition[]): boolean {
  const fam = product.family.toLowerCase()
  if (fam.includes("office")) return true
  return editions.some(
    (ed) =>
      ed.included_apps.filter((app) => app.trim().toLowerCase() !== "onedrive")
        .length > 1,
  )
}

export function formatEditionLabel(sku: string, channel: string): string {
  const cleanSku = sku
    .replace(/Retail$/i, "")
    .replace(/Volume$/i, " (VL)")
    .replace(/^ProPlus/i, "Professional Plus ")
    .replace(/^O365ProPlus/i, "Apps for Enterprise ")
    .replace(/^HomeBusiness/i, "Home & Business ")
    .replace(/^HomeStudent/i, "Home & Student ")
    .replace(/^VisioPro/i, "Visio Professional ")
    .replace(/^ProjectPro/i, "Project Professional ")
    .replace(/20\d{2}/g, "")
    .trim()
  if (channel && channel.toLowerCase() !== "current") {
    return `${cleanSku || sku} (${channel})`
  }
  return cleanSku || sku
}

export function buildCatalogProducts(snapshot: CatalogSnapshot | null): CatalogProductItem[] {
  if (!snapshot) return []
  const editionsByProduct = new Map<string, Edition[]>()
  for (const ed of Object.values(snapshot.editions)) {
    if (!ed) continue
    const list = editionsByProduct.get(ed.product_id) ?? []
    list.push(ed)
    editionsByProduct.set(ed.product_id, list)
  }

  const variantsByEdition = new Map<string, Variant[]>()
  for (const v of Object.values(snapshot.variants)) {
    if (!v) continue
    const list = variantsByEdition.get(v.edition_id) ?? []
    list.push(v)
    variantsByEdition.set(v.edition_id, list)
  }

  const items: CatalogProductItem[] = []
  for (const product of Object.values(snapshot.products)) {
    if (!product) continue
    const editions = editionsByProduct.get(product.id) ?? []
    const variants = editions.flatMap((ed) => variantsByEdition.get(ed.id) ?? [])
    if (variants.length === 0) continue

    const kind = isSuiteProduct(product, editions) ? "suite" : "app"
    const appsMap = new Map<string, IncludedAppItem>()
    for (const ed of editions) {
      for (const appName of ed.included_apps) {
        const clean = appName.trim()
        if (!clean) continue
        const key = clean.toLowerCase()
        if (!appsMap.has(key)) {
          appsMap.set(key, {
            key,
            label: clean,
            icon: resolveProductIcon(clean),
          })
        }
      }
    }
    const apps = Array.from(appsMap.values())
    const fallbackIcon = resolveProductIcon(product.family)
    const primary = editions[0]
    items.push({
      id: product.id,
      product,
      title: formatProductTitle(product),
      subtitle: primary ? formatEditionLabel(primary.sku, primary.channel) : product.family,
      year: product.generation,
      icon: fallbackIcon,
      kind,
      editions,
      variants,
      apps:
        apps.length > 0
          ? apps
          : [{ key: product.family.toLowerCase(), label: product.family, icon: fallbackIcon }],
    })
  }

  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "suite" ? -1 : 1
    return b.year.localeCompare(a.year) || a.title.localeCompare(b.title)
  })
  return items
}

export function allowedArchitecturesForVariant(variant: Variant): InstallArchitecture[] {
  if (variant.media === "offline" && variant.architecture === "dual") {
    return ["x64", "x86"]
  }
  if (variant.architecture === "x86") return ["x86"]
  return ["x64"]
}

export function resolveBestVariant(
  variants: Variant[],
  editionId: string,
  locale: string,
  arch: InstallArchitecture,
  media: Media,
): { variant: Variant | null; installArchitecture: InstallArchitecture } {
  const edVariants = variants.filter((v) => v.edition_id === editionId)
  const localeVariants = edVariants.filter((v) => v.locale === locale)
  const pool = localeVariants.length > 0 ? localeVariants : edVariants
  const mediaVariants = pool.filter((v) => v.media === media)
  const mediaPool = mediaVariants.length > 0 ? mediaVariants : pool

  const exact = mediaPool.find((v) =>
    allowedArchitecturesForVariant(v).includes(arch),
  )
  const chosen = exact ?? mediaPool[0] ?? null
  if (!chosen) {
    return { variant: null, installArchitecture: arch }
  }
  const allowed = allowedArchitecturesForVariant(chosen)
  return {
    variant: chosen,
    installArchitecture: allowed.includes(arch) ? arch : allowed[0],
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

export function estimateEtaSeconds(
  downloadedBytes: number,
  totalBytes: number | null,
  bytesPerSec: number | null,
): number | null {
  if (totalBytes === null || bytesPerSec === null || bytesPerSec <= 0) {
    return null
  }
  const remaining = totalBytes - downloadedBytes
  if (remaining <= 0) return null
  return Math.max(1, Math.ceil(remaining / bytesPerSec))
}

export function formatDurationCompact(totalSeconds: number): string {
  const s = Math.max(1, Math.ceil(totalSeconds))
  if (s < 60) return `${s}s`
  const mins = Math.floor(s / 60)
  const secs = s % 60
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
  }
  const hours = Math.floor(mins / 60)
  const remMins = mins % 60
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`
}
