import { describe, expect, it } from "vitest"
import { buildCatalogProducts } from "@/features/catalog/model"
import { resolveProductSelection } from "@/features/catalog/product-selection"
import { makeMultiVersionCatalog } from "./catalog-fixtures"

describe("Default Office edition", () => {
  const view = makeMultiVersionCatalog()
  const snapshot = view.snapshot!
  snapshot.editions = {
    basic: { ...snapshot.editions["office/365/proplus/retail"]!, id: "basic", sku: "O365AppsBasicRetail" },
    ...snapshot.editions,
  }
  for (const variant of Object.values(snapshot.variants)) {
    if (variant.edition_id !== "office/365/proplus/retail") continue
    snapshot.variants[`basic/${variant.id}`] = { ...variant, id: `basic/${variant.id}`, edition_id: "basic" }
  }
  const product = buildCatalogProducts(snapshot).find((item) => item.id === "office/365")!
  const preferences = { editionId: "", locale: "pt-pt", architecture: "x64" as const, media: "online" as const }

  it("prefers Professional Plus when another edition is listed first", () => {
    expect(resolveProductSelection(product, preferences).edition?.id).toBe("office/365/proplus/retail")
  })

  it("keeps an explicitly chosen edition", () => {
    expect(resolveProductSelection(product, { ...preferences, editionId: "basic" }).edition?.id).toBe("basic")
  })
})
