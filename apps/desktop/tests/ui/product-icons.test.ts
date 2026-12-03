import { describe, expect, it } from "vitest"
import { resolveProductIcon } from "@/features/catalog/model"

describe("Legacy product icons", () => {
  it.each([
    ["SkypeForBusiness", "skype"],
    ["SkypeServiceBypass", "skype"],
    ["Lync", "lync"],
    ["InfoPath", "infopath"],
    ["SharePointDesigner", "sharepoint"],
    ["Groove", "onedrive"],
  ])("resolves %s to its own product image", (family, icon) => {
    expect(resolveProductIcon(family)).toBe(icon)
  })
})
