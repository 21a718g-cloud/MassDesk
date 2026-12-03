import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { motion } from "motion/react"
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion"
import { useHeaderTransition } from "@/lib/useHeaderTransition"
import { useScrollThreshold } from "@/lib/useScrollThreshold"
import {
  ArrowSquareOutIcon,
  CaretDownIcon,
  DownloadSimpleIcon,
  GlobeIcon,
  ListIcon,
  XIcon,
} from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { siteConfig } from "@/config/siteConfig"
import { useLocale } from "@/lib/i18n"
import { assetUrl } from "@/lib/utils"
import { cn } from "@/lib/utils"

export function SiteHeader() {
  const { locale, toggleLocale, t } = useLocale()
  const reduceMotion = usePrefersReducedMotion()
  const pinned = useScrollThreshold(48)
  const [activeSection, setActiveSection] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [linksOpen, setLinksOpen] = useState(false)

  const navRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  useHeaderTransition(headerRef, pinned, reduceMotion, locale)
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({})
  const scrollLockUntilRef = useRef<number>(0)
  const [marker, setMarker] = useState<{ left: number; width: number } | null>(null)

  const syncMarker = useCallback(() => {
    if (!activeSection) {
      setMarker(null)
      return
    }
    const el = linkRefs.current[activeSection]
    if (!el) {
      setMarker(null)
      return
    }
    setMarker({ left: el.offsetLeft, width: el.offsetWidth })
  }, [activeSection])

  useLayoutEffect(() => {
    syncMarker()
  }, [syncMarker, locale])

  useEffect(() => {
    window.addEventListener("resize", syncMarker)
    return () => window.removeEventListener("resize", syncMarker)
  }, [syncMarker])

  useEffect(() => {
    const elements = t.nav.items.flatMap(({ id }) => {
      const el = document.getElementById(id)
      return el ? [{ id, el }] : []
    })
    let bounds: { id: string; top: number; bottom: number; height: number }[] = []
    let rafId = 0
    let measureId = 0

    const updateScrollState = () => {
      rafId = 0
      if (Date.now() < scrollLockUntilRef.current) return

      const probeY = window.innerHeight * 0.36
      if (!bounds.length) return
      const y = window.scrollY
      const firstRect = bounds[0]
      const lastRect = bounds[bounds.length - 1]

      // Ignore unmeasured layout (e.g. jsdom where all rects are 0)
      if (firstRect.height === 0 && lastRect.height === 0) return

      // Clear active pill when in Hero (above first section) or past FAQ into Download/Footer
      if (firstRect.top - y > probeY || lastRect.bottom - y < window.innerHeight * 0.22) {
        setActiveSection((prev) => (prev === null ? prev : null))
        return
      }

      let current: string | null = bounds[0].id
      for (const { id, top } of bounds) {
        if (top - y <= probeY) {
          current = id
        }
      }
      setActiveSection((prev) => (prev === current ? prev : current))
    }

    const onScroll = () => {
      if (rafId) return
      rafId = window.requestAnimationFrame(updateScrollState)
    }

    const measure = () => {
      measureId = 0
      const y = window.scrollY
      bounds = elements.map(({ id, el }) => {
        const rect = el.getBoundingClientRect()
        return { id, top: rect.top + y, bottom: rect.bottom + y, height: rect.height }
      })
      updateScrollState()
    }
    const scheduleMeasure = () => {
      if (!measureId) measureId = requestAnimationFrame(measure)
    }
    const observer = new ResizeObserver(scheduleMeasure)
    for (const { el } of elements) observer.observe(el)
    measure()
    window.addEventListener("resize", scheduleMeasure)
    document.fonts?.addEventListener("loadingdone", scheduleMeasure)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", scheduleMeasure)
      document.fonts?.removeEventListener("loadingdone", scheduleMeasure)
      window.removeEventListener("scroll", onScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
      if (measureId) window.cancelAnimationFrame(measureId)
    }
  }, [t.nav.items])

  useEffect(() => {
    if (!mobileOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [mobileOpen])

  const scrollToSection = (href: string, lockNavId?: string) => {
    setMobileOpen(false)
    if (lockNavId) {
      scrollLockUntilRef.current = Date.now() + 750
      setActiveSection(lockNavId)
    } else if (href === "#download") {
      scrollLockUntilRef.current = Date.now() + 750
      setActiveSection(null)
    }
    const id = href.replace("#", "")
    const target = document.getElementById(id)
    if (target) {
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" })
    }
  }

  const handleLinkAction = (item: {
    href: string
    external?: boolean
    action?: "repo"
  }) => {
    setMobileOpen(false)
    if (item.action === "repo") {
      window.open(siteConfig.githubRepoUrl, "_blank", "noopener,noreferrer")
      return
    }
    if (item.external) {
      window.open(item.href, "_blank", "noopener,noreferrer")
      return
    }
    scrollToSection(item.href)
  }

  return (
    <header className="pointer-events-none sticky top-0 z-50 min-h-[72px] w-full px-4 sm:px-6">
      {pinned && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#121212]/95 via-[#121212]/55 to-transparent"
        />
      )}
      <div
        ref={headerRef}
        data-state={pinned ? "pinned" : "top"}
        className={cn(
          "pointer-events-auto relative mx-auto flex w-full items-center justify-between border border-transparent",
          pinned ? "h-14 max-w-[960px] translate-y-3 pr-2.5 pl-4" : "h-[72px] max-w-[1120px] px-0"
        )}
      >
        <div
          aria-hidden="true"
          data-header-part="surface"
          className="pointer-events-none absolute -inset-px origin-top-left border backdrop-blur-sm transition-[background-color,border-color,border-radius,box-shadow] duration-400 [transition-timing-function:var(--ease-in-out)] motion-reduce:transition-none"
          style={{
            borderRadius: pinned ? 9999 : 0,
            borderColor: pinned ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0)",
            backgroundColor: pinned ? "rgba(20,20,23,0.92)" : "rgba(20,20,23,0)",
            boxShadow: pinned ? "0 12px 36px rgba(0,0,0,0.65)" : "0 0px 0px rgba(0,0,0,0)",
          }}
        />
        {/* Brand mark */}
        <a
          data-header-part="brand"
          href="#top"
          onClick={(e) => {
            e.preventDefault()
            scrollLockUntilRef.current = Date.now() + 750
            setActiveSection(null)
            window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" })
          }}
          className="relative z-10 inline-flex h-9 shrink-0 cursor-pointer items-center rounded-lg focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
          aria-label="MassDesk"
        >
          <img
            src={assetUrl("brand/massdesk-logo-horizontal-tile-white.svg")}
            alt="MassDesk"
            className="block h-6 w-auto select-none sm:h-[26px]"
          />
        </a>

        {/* Centered Desktop Navigation (marker positioned in nav-local coords to avoid parent-resize stretch) */}
        <nav
          ref={navRef}
          data-header-part="nav"
          aria-label="Navegação principal"
          className="relative z-10 hidden items-center gap-1 min-[960px]:flex"
        >
          {marker && marker.width > 0 && (
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                x: marker.left,
                width: marker.width,
                opacity: 1,
              }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 420, damping: 36, mass: 0.8 }
              }
              className="pointer-events-none absolute top-0 bottom-0 left-0 -z-10 rounded-full bg-white/[0.09]"
            />
          )}

          {t.nav.items.map((item) => {
            const isActive = activeSection === item.id
            return (
              <a
                key={item.id}
                ref={(el) => {
                  linkRefs.current[item.id] = el
                }}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault()
                  scrollToSection(item.href, item.id)
                }}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "relative inline-flex h-9 cursor-pointer items-center rounded-full px-3.5 text-sm font-medium transition-colors duration-200",
                  isActive ? "text-[#F0F1F7]" : "text-[#9CA3AF] hover:text-[#F0F1F7]"
                )}
              >
                {item.label}
              </a>
            )
          })}
        </nav>

        {/* Right Tools (Desktop) */}
        <div className="relative z-10 hidden items-center min-[960px]:flex">
          <DropdownMenu open={linksOpen} onOpenChange={setLinksOpen}>
            <DropdownMenuTrigger asChild>
              <button
                data-header-part="links"
                type="button"
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-medium text-[#D0D1D7] transition-colors duration-180 hover:bg-white/[0.06] hover:text-[#F0F1F7]"
              >
                <span>{t.nav.linksMenuLabel}</span>
                <CaretDownIcon
                  weight="bold"
                  className={cn(
                    "size-3.5 transition-transform duration-200 [transition-timing-function:var(--ease-out)]",
                    linksOpen && "rotate-180"
                  )}
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={10}
              className="w-68 rounded-2xl border border-white/12 bg-[#111114] p-2 text-[#F0F1F7] shadow-2xl"
            >
              {t.nav.linksMenuItems.map((item) => (
                <DropdownMenuItem
                  key={item.title}
                  onSelect={() => handleLinkAction(item)}
                  className="flex cursor-pointer flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 focus:bg-white/[0.08] focus:text-[#F0F1F7]"
                >
                  <span className="flex w-full items-center justify-between text-sm font-medium text-[#F0F1F7]">
                    {item.title}
                    {item.external && (
                      <ArrowSquareOutIcon className="size-3.5 text-[#9CA3AF]" />
                    )}
                  </span>
                  <span className="text-xs leading-relaxed text-[#9CA3AF]">
                    {item.description}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Language Switcher */}
          <div
            inert={pinned}
            aria-hidden={pinned}
            className={cn(
              "transition-opacity duration-400 [transition-timing-function:var(--ease-in-out)] motion-reduce:transition-none",
              pinned
                ? "pointer-events-none mr-1.5 w-0 opacity-0"
                : "mr-2 ml-1 opacity-100"
            )}
          >
            <button
              data-header-part="language"
              type="button"
              onClick={toggleLocale}
              aria-label={`Switch language (${locale === "pt" ? "EN" : "PT-PT"})`}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-2.5 font-mono-meta text-xs font-medium text-[#D0D1D7] transition-colors duration-180 hover:bg-white/[0.06] hover:text-[#F0F1F7]"
            >
              <GlobeIcon className="size-4 text-[#9CA3AF]" />
              <span>{t.nav.languageLabel}</span>
            </button>
          </div>

          <Button
            data-header-part="download"
            type="button"
            onClick={() => scrollToSection("#download")}
            className="press-feedback h-9 cursor-pointer rounded-full bg-[#FAFAFA] px-4 text-sm font-semibold text-[#111113] hover:bg-white"
          >
            {t.nav.downloadCta}
          </Button>
        </div>

        {/* Mobile Controls (< 960px) */}
        <div data-header-part="mobile" className="relative z-10 flex items-center gap-1.5 min-[960px]:hidden">
          <button
            type="button"
            onClick={toggleLocale}
            aria-label={`Switch language (${locale === "pt" ? "EN" : "PT-PT"})`}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 font-mono-meta text-xs font-medium text-[#D0D1D7] hover:bg-white/[0.08]"
          >
            <GlobeIcon className="size-4 text-[#9CA3AF]" />
            <span>{t.nav.languageLabel}</span>
          </button>

          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? t.nav.closeMenuLabel : t.nav.openMenuLabel}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="press-feedback inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-[#141417]/90 text-[#F0F1F7]"
          >
            {mobileOpen ? <XIcon className="size-5" /> : <ListIcon className="size-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Floating Drawer */}
      {mobileOpen && (
        <div className="pointer-events-auto mx-auto mt-3 max-w-[540px] rounded-2xl border border-white/12 bg-[#111114]/96 p-4 shadow-2xl backdrop-blur-md min-[960px]:hidden">
          <div className="grid grid-cols-2 gap-2">
            {t.nav.items.map((item) => (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault()
                  scrollToSection(item.href, item.id)
                }}
                className="flex min-h-11 cursor-pointer items-center rounded-xl bg-white/[0.04] px-3.5 text-sm font-medium text-[#F0F1F7] hover:bg-white/[0.09]"
              >
                {item.label}
              </a>
            ))}
          </div>

          <div className="my-3 h-px bg-white/[0.08]" />

          <div className="flex flex-col gap-1">
            {t.nav.linksMenuItems.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => handleLinkAction(item)}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl px-3 text-left text-sm text-[#D0D1D7] hover:bg-white/[0.06] hover:text-[#F0F1F7]"
              >
                <span>{item.title}</span>
                {item.external && (
                  <ArrowSquareOutIcon className="size-4 text-[#9CA3AF]" />
                )}
              </button>
            ))}
          </div>

          <Button
            type="button"
            onClick={() => scrollToSection("#download")}
            className="press-feedback mt-3 h-11 w-full cursor-pointer rounded-xl bg-[#FAFAFA] text-sm font-semibold text-[#111113] hover:bg-white"
          >
            <DownloadSimpleIcon weight="bold" className="size-4" />
            {t.nav.downloadCta}
          </Button>
        </div>
      )}
    </header>
  )
}
