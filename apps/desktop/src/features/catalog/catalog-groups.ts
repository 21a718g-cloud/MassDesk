import type { ProductObservation } from "@/lib/contracts"
import type { CatalogProductItem } from "./model"

export type CatalogKind = "all" | "suite" | "app"

export type CatalogProductGroup = {
  key: string
  title: string
  icon: string
  kind: CatalogProductItem["kind"]
  products: CatalogProductItem[]
}

function compareVersions(a: CatalogProductItem, b: CatalogProductItem) {
  if (a.year === "365" && b.year !== "365") return -1
  if (b.year === "365" && a.year !== "365") return 1
  return (
    Number(b.year) - Number(a.year) || b.year.localeCompare(a.year, undefined, { numeric: true })
  )
}

export function groupCatalogProducts(products: CatalogProductItem[]): CatalogProductGroup[] {
  const groups = new Map<string, CatalogProductGroup>()
  for (const product of products) {
    const title = product.product.family.trim()
    const key = title.toLowerCase()
    const group = groups.get(key)
    if (group) {
      group.products.push(product)
    } else {
      groups.set(key, {
        key,
        title,
        icon: product.icon,
        kind: product.kind,
        products: [product],
      })
    }
  }
  return Array.from(groups.values())
    .map((group) => ({ ...group, products: group.products.sort(compareVersions) }))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "suite" ? -1 : 1
      return a.title.localeCompare(b.title)
    })
}

export function selectInitialProduct(
  products: CatalogProductItem[],
  inventory: ProductObservation[],
): CatalogProductItem | null {
  const versions = [...products].sort(compareVersions)
  return (
    versions.find((product) =>
      inventory.some(
        (observed) =>
          observed.productId === product.id &&
          observed.installation === "confirmed" &&
          !observed.includedInSuite,
      ),
    ) ??
    versions[0] ??
    null
  )
}

export function searchCatalogGroups(
  groups: CatalogProductGroup[],
  kind: CatalogKind,
  query: string,
): { group: CatalogProductGroup; matches: CatalogProductItem[] }[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return groups
    .filter((group) => kind === "all" || group.kind === kind)
    .map((group) => ({
      group,
      matches: group.products.filter((product) => {
        const text = `${product.title} ${product.subtitle}`.toLowerCase()
        return words.every((word) => text.includes(word))
      }),
    }))
    .filter((result) => result.matches.length > 0)
}
