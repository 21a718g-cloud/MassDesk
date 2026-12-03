import { describe, expect, it } from "vitest"
import { buildCatalogProducts } from "@/features/catalog/model"
import {
  groupCatalogProducts,
  searchCatalogGroups,
  selectInitialProduct,
} from "@/features/catalog/catalog-groups"
import { installedProduct, makeMultiVersionCatalog } from "./catalog-fixtures"

describe("Catalog product groups", () => {
  it("groups canonical families while retaining each version's original identity", () => {
    const view = makeMultiVersionCatalog()
    view.snapshot!.products["office/2021"]!.family = " office "
    const products = buildCatalogProducts(view.snapshot)
    const ids = products.map((p) => p.id)
    const groups = groupCatalogProducts(products)

    expect(groups.map((g) => g.key)).toEqual(["office", "visio"])
    expect(groups[0].products.map((p) => p.id)).toEqual([
      "office/365",
      "office-2024",
      "office/2021",
    ])
    expect(products.map((p) => p.id)).toEqual(ids)
    expect(groupCatalogProducts([])).toEqual([])
  })

  it("selects a confirmed standalone installation before 365 or the newest year", () => {
    const products = buildCatalogProducts(makeMultiVersionCatalog().snapshot)
    const office = groupCatalogProducts(products)[0].products
    expect(selectInitialProduct(office, [installedProduct("office/2021")])?.id).toBe("office/2021")
    expect(selectInitialProduct(office, [installedProduct("office/missing")])?.id).toBe(
      "office/365",
    )
    expect(
      selectInitialProduct(office, [installedProduct("office/2021", { installation: "unknown" })])
        ?.id,
    ).toBe("office/365")
    expect(
      selectInitialProduct(office, [installedProduct("office/2021", { includedInSuite: "suite" })])
        ?.id,
    ).toBe("office/365")
    expect(
      selectInitialProduct(
        office.filter((p) => p.year !== "365"),
        [],
      )?.id,
    ).toBe("office-2024")
    expect(selectInitialProduct([], [])).toBeNull()
  })

  it("matches version searches without removing sibling versions from the group", () => {
    const groups = groupCatalogProducts(buildCatalogProducts(makeMultiVersionCatalog().snapshot))
    const results = searchCatalogGroups(groups, "all", " 2021 OFFICE ")
    expect(results).toHaveLength(1)
    expect(results[0].matches.map((p) => p.id)).toEqual(["office/2021"])
    expect(results[0].group.products).toHaveLength(3)
    expect(searchCatalogGroups(groups, "app", "Office")).toEqual([])
    expect(searchCatalogGroups(groups, "all", "inexistente")).toEqual([])
    expect(searchCatalogGroups(groups, "suite", "")[0].matches).toHaveLength(3)
  })
})
