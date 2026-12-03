import type { ProductObservation } from "@/lib/contracts"
import { makeCatalogView } from "./mock-client"

export function makeMultiVersionCatalog() {
  const view = makeCatalogView()
  const snapshot = view.snapshot!
  for (const year of ["365", "2021"]) {
    const id = `office/${year}`
    const editionId = `${id}/proplus/retail`
    snapshot.products[id] = { id, family: "Office", generation: year }
    snapshot.editions[editionId] = {
      ...snapshot.editions["office-2024-proplus"]!,
      id: editionId,
      product_id: id,
      sku: `ProPlus${year}Retail`,
    }
    for (const variant of Object.values(view.snapshot!.variants)) {
      if (variant?.edition_id !== "office-2024-proplus") continue
      snapshot.variants[`${id}/${variant.id}`] = {
        ...variant,
        id: `${id}/${variant.id}`,
        edition_id: editionId,
      }
    }
  }
  snapshot.editions["office/2021/proplus/retail"]!.included_apps = ["Word", "Excel"]
  return view
}

export function installedProduct(
  productId: string,
  overrides: Partial<ProductObservation> = {},
): ProductObservation {
  return {
    productId,
    editionId: null,
    sku: null,
    architecture: "x64",
    locale: "pt-pt",
    installPath: "C:\\Office",
    packageVersion: "16.0",
    versionToReport: "16.0",
    includedInSuite: null,
    installation: "confirmed",
    license: "confirmed",
    evidence: [],
    ...overrides,
  }
}
