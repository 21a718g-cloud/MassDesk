import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { motion, useReducedMotion } from "motion/react"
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
  const reduceMotion = useReducedMotion()
  const [pinned, setPinned] = useState(() =>
    typeof window !== "undefined" ? window.scrollY > 48 : false
  )
  const [activeSection, setActiveSection] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [linksOpen, setLinksOpen] = useState(false)

  const navRef = useRef<HTMLElement>(null)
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
    const navIds = t.nav.items.map((item) => item.id)
    let rafId = 0

    const updateScrollState = () => {
      rafId = 0
      const nextPinned = window.scrollY > 48
      setPinned((prev) => (prev === nextPinned ? prev : nextPinned))

      if (Date.now() < scrollLockUntilRef.current) return

      const probeY = window.innerHeight * 0.36
      const elements = navIds
        .map((id) => ({ id, el: document.getElementById(id) }))
        .filter((entry): entry is { id: (typeof navIds)[number]; el: HTMLElement } => entry.el !== null)

      if (!elements.length) return

      const firstRect = elements[0].el.getBoundingClientRect()
      const lastRect = elements[elements.length - 1].el.getBoundingClientRect()

      // Ignore unmeasured layout (e.g. jsdom where all rects are 0)
      if (firstRect.height === 0 && lastRect.height === 0) return

      // Clear active pill when in Hero (above first section) or past FAQ into Download/Footer
      if (firstRect.top > probeY || lastRect.bottom < window.innerHeight * 0.22) {
        setActiveSection((prev) => (prev === null ? prev : null))
        return
      }

      let current: string | null = elements[0].id
      for (const { id, el } of elements) {
        const rect = el.getBoundingClientRect()
        if (rect.top <= probeY) {
          current = id
        }
      }
      setActiveSection((prev) => (prev === current ? prev : current))
    }

    const onScroll = () => {
      if (rafId) return
      rafId = window.requestAnimationFrame(updateScrollState)
    }

    updateScrollState()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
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
      <motion.div
        data-state={pinned ? "pinned" : "top"}
        initial={false}
        animate={
          pinned
            ? {
                maxWidth: "960px",
                height: "56px",
                y: 12,
                borderRadius: "9999px",
                borderColor: "rgba(255,255,255,0.12)",
                backgroundColor: "rgba(20,20,23,0.92)",
                boxShadow: "0 12px 36px rgba(0,0,0,0.65)",
                paddingLeft: "16px",
                paddingRight: "10px",
              }
            : {
                maxWidth: "1120px",
                height: "72px",
                y: 0,
                borderRadius: "0px",
                borderColor: "rgba(255,255,255,0)",
                backgroundColor: "rgba(20,20,23,0)",
                boxShadow: "0 0px 0px rgba(0,0,0,0)",
                paddingLeft: "0px",
                paddingRight: "0px",
              }
        }
        transition={
          reduceMotion
            ? { duration: 0 }
            : { duration: 0.4, ease: [0.77, 0, 0.175, 1] }
        }
        className="pointer-events-auto relative mx-auto flex w-full items-center justify-between border backdrop-blur-sm"
        style={{ willChange: "transform" }}
      >
        {/* Brand mark */}
        <a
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

          {/* Language Switcher: collapses width & margin cleanly when pinned */}
          <div
            className={cn(
              "overflow-hidden transition-[max-width,margin,opacity] duration-400 [transition-timing-function:var(--ease-in-out)]",
              pinned
                ? "pointer-events-none mr-1.5 max-w-0 opacity-0"
                : "mr-2 ml-1 max-w-20 opacity-100"
            )}
          >
            <button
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
            type="button"
            onClick={() => scrollToSection("#download")}
            className="press-feedback h-9 cursor-pointer rounded-full bg-[#FAFAFA] px-4 text-sm font-semibold text-[#111113] hover:bg-white"
          >
            {t.nav.downloadCta}
          </Button>
        </div>

        {/* Mobile Controls (< 960px) */}
        <div className="relative z-10 flex items-center gap-1.5 min-[960px]:hidden">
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
      </motion.div>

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
