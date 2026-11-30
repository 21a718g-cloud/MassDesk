import { describe, expect, it } from "vitest"
import { siteContent } from "@/content/siteContent"
import { siteConfig } from "@/config/siteConfig"

const BANNED_BUZZWORDS = [
  "ai powered",
  "next generation",
  "revolutionary",
  "seamless",
  "cutting edge",
  "game-changer",
  "unlock",
  "elevate",
  "lorem ipsum",
  "sem conta, sem telemetria",
  "transparência total",
]

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectStrings)
  }
  return []
}

describe("siteContent & siteConfig integrity", () => {
  it("exposes both pt and en locales with matching lean section counts", () => {
    expect(siteContent.pt.nav.items).toHaveLength(4)
    expect(siteContent.en.nav.items).toHaveLength(4)

    expect(siteContent.pt.features.cards).toHaveLength(4)
    expect(siteContent.en.features.cards).toHaveLength(4)

    expect(siteContent.pt.sources.points).toHaveLength(4)
    expect(siteContent.en.sources.points).toHaveLength(4)
    expect(siteContent.pt.faq.items).toHaveLength(6)
    expect(siteContent.en.faq.items).toHaveLength(6)
  })

  it("contains zero em-dashes, middle-dots, non-empty strings, and zero AI slop patterns", () => {
    const allTexts = [
      ...collectStrings(siteContent.pt),
      ...collectStrings(siteContent.en),
    ]

    expect(allTexts.length).toBeGreaterThan(20)

    for (const text of allTexts) {
      expect(text.trim().length).toBeGreaterThan(0)
      expect(text).not.toContain("—")
      expect(text).not.toContain("·")
      const lower = text.toLowerCase()
      for (const word of BANNED_BUZZWORDS) {
        expect(lower).not.toContain(word)
      }
    }
  })

  it("keeps verified upstream and release URLs in siteConfig", () => {
    expect(siteConfig.upstreamLinks.massgrave).toBe("https://massgrave.dev")
    expect(siteConfig.upstreamLinks.officeC2r).toBe("https://massgrave.dev/office_c2r_links")
    expect(siteConfig.upstreamLinks.mas).toBe(
      "https://github.com/massgravel/Microsoft-Activation-Scripts"
    )
    expect(siteConfig.upstreamLinks.cas).toBe("https://github.com/gravesoft/CAS")
    expect(siteConfig.githubRepoUrl).toBe("https://github.com/jauzin23/MassDesk")
    expect(siteConfig.releaseDownloadUrl).toBe(
      "https://github.com/jauzin23/MassDesk/releases/latest/download/MassDesk.exe"
    )
  })
})
