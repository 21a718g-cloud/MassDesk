import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from "react"
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion"
import { GithubLogoIcon, WindowsLogoIcon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { siteConfig } from "@/config/siteConfig"
import { useLocale } from "@/lib/i18n"
import { AppShowcaseTilt } from "./AppShowcaseTilt"

const Dither = lazy(() => import("@/components/ui/dither").then(({ Dither }) => ({ default: Dither })))

function HeroEnter({ children, delay, duration, offset, className }: {
  children: ReactNode
  delay: number
  duration: number
  offset: number
  className?: string
}) {
  return (
    <div
      className={`hero-enter ${className ?? ""}`}
      style={{
        "--hero-offset": `${-offset}px`,
        animationDelay: `${delay + 0.04}s`,
        animationDuration: `${duration}s`,
      } as CSSProperties}
    >
      {children}
    </div>
  )
}

const HERO_DITHER_STOPS = ["#121212", "#162038", "#1d4ed8", "#38BDF8"] as const

export function HeroSection() {
  const { t } = useLocale()
  const reduceMotion = usePrefersReducedMotion()

  const [backdropReady, setBackdropReady] = useState(false)
  useEffect(() => {
    let idle = 0
    let timer = 0
    let secondFrame = 0
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (window.requestIdleCallback) {
          idle = window.requestIdleCallback(() => setBackdropReady(true), { timeout: 200 })
        } else {
          timer = window.setTimeout(() => setBackdropReady(true), 0)
        }
      })
    })
    return () => {
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
      if (idle) window.cancelIdleCallback(idle)
      clearTimeout(timer)
    }
  }, [])

  const scrollToDownload = () => {
    const target = document.getElementById("download")
    if (target) {
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" })
    }
  }

  const handleGitHubClick = () => {
    window.open(siteConfig.githubRepoUrl, "_blank", "noopener,noreferrer")
  }

  return (
    <section
      id="top"
      className="relative isolate flex min-h-[calc(100svh-72px)] flex-col items-center justify-start overflow-hidden pt-12 pb-16 sm:pt-16 md:pt-20 md:pb-24"
    >
      {/* Library-sourced Hero animated backdrop (Magic UI Dither) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        {/* Soft upper-center atmospheric ambient glow */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 48% at 50% 34%, rgba(37, 99, 235, 0.22), rgba(56, 189, 248, 0.08) 45%, transparent 76%)",
          }}
        />

        {/* WebGL2 Bayer-dithered aurora curtains, radially feathered via static vignette */}
        <div className="absolute inset-0">
          {backdropReady && (
            <Suspense fallback={null}>
              <Dither
                colors={HERO_DITHER_STOPS}
                matrix={8}
                dotSize={2}
                intensity={0.62}
                speed={reduceMotion ? 0 : 0.65}
                fps={24}
                maxDpr={1.25}
                interactive={!reduceMotion}
                className="opacity-80"
              />
            </Suspense>
          )}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_82%_72%_at_50%_36%,transparent_25%,#121212_84%)]" />
        </div>

        {/* Top & bottom canvas fades */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#121212] to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#121212] via-[#121212]/80 to-transparent" />
      </div>

      {/* Hero Foreground Content */}
      <div className="pointer-events-none relative z-10 mx-auto w-full max-w-[1120px] px-4 sm:px-6">
        <div className="mx-auto flex max-w-[740px] flex-col items-center text-center">
          <HeroEnter delay={0.04} duration={reduceMotion ? 0.15 : 0.4} offset={10}>
            <h1 className="text-balance text-[2.25rem] font-bold leading-[1.14] tracking-[-0.03em] text-[#F0F1F7] sm:text-[2.85rem] md:text-[3.35rem]">
              {t.hero.title}
            </h1>
          </HeroEnter>

          <HeroEnter delay={0.12} duration={reduceMotion ? 0.15 : 0.4} offset={8}>
            <p className="mt-5 max-w-[540px] text-pretty text-[15px] leading-relaxed text-[#D0D1D7] sm:text-[17px]">
              {t.hero.subtitle}
            </p>
          </HeroEnter>

          <HeroEnter delay={0.18} duration={reduceMotion ? 0.15 : 0.4} offset={8}>
            <div className="pointer-events-auto mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
              <Button
                type="button"
                onClick={scrollToDownload}
                className="press-feedback h-12 w-full rounded-xl bg-[#FAFAFA] px-6 text-[15px] font-semibold text-[#111113] shadow-[0_12px_32px_-12px_rgba(56,189,248,0.45)] hover:bg-white sm:w-auto"
              >
                <WindowsLogoIcon weight="fill" className="size-4.5" />
                {t.hero.primaryCta}
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleGitHubClick}
                className="press-feedback h-12 w-full rounded-xl border-white/15 bg-[#121212]/90 px-6 text-[15px] font-medium text-[#F0F1F7] hover:border-white/30 hover:bg-[#191A1F] sm:w-auto"
              >
                <GithubLogoIcon weight="fill" className="size-4.5" />
                {t.hero.secondaryCta}
              </Button>
            </div>
          </HeroEnter>
        </div>

        <HeroEnter
          delay={0.26}
          duration={reduceMotion ? 0.15 : 0.45}
          offset={12}
          className="pointer-events-auto"
        >
          <AppShowcaseTilt
            imageSrc={t.hero.showcaseImageSrc}
            alt={t.hero.showcaseAlt}
          />
        </HeroEnter>
      </div>
    </section>
  )
}
