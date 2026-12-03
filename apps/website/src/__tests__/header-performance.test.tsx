import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SiteHeader } from "@/components/sections/SiteHeader"
import { I18nProvider } from "@/lib/i18n"

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("header scroll navigation", () => {
  it("keeps the active section accurate without measuring layout on every scroll", () => {
    vi.useFakeTimers()
    let scrollY = 0
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY)
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(1000)
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) =>
      window.setTimeout(() => callback(performance.now()), 16)
    )
    const measure = vi.spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const tops: Record<string, number> = { about: 1000, features: 1800, sources: 2600, faq: 3400 }
        const top = (tops[this.id] ?? 0) - scrollY
        return { x: 0, y: top, top, bottom: top + 600, left: 0, right: 1000, width: 1000, height: 600, toJSON() {} }
      })
    render(
      <I18nProvider initialLocale="pt">
        <SiteHeader />
        {["about", "features", "sources", "faq"].map((id) => <section key={id} id={id} />)}
      </I18nProvider>
    )
    act(() => vi.advanceTimersByTime(32))

    const scrollTo = (y: number) => {
      scrollY = y
      fireEvent.scroll(window)
      act(() => vi.advanceTimersByTime(32))
    }
    scrollTo(100)
    measure.mockClear()
    scrollTo(800)
    expect(screen.getByRole("link", { name: "Sobre" })).toHaveAttribute("aria-current", "true")
    scrollTo(1700)
    expect(screen.getByRole("link", { name: "Recursos" })).toHaveAttribute("aria-current", "true")
    scrollTo(3900)
    expect(screen.queryByRole("link", { current: true })).not.toBeInTheDocument()
    expect(measure).not.toHaveBeenCalled()
  })
})
