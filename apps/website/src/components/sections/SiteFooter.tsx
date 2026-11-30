import { useEffect, useState } from "react"
import { useReducedMotion } from "motion/react"
import {
  ArrowSquareOutIcon,
  ArrowUpIcon,
  CaretDownIcon,
  GithubLogoIcon,
} from "@phosphor-icons/react"
import { toast } from "sonner"
import { siteConfig } from "@/config/siteConfig"
import { useLocale } from "@/lib/i18n"
import { assetUrl } from "@/lib/utils"

export function SiteFooter() {
  const { t } = useLocale()
  const reduceMotion = useReducedMotion()
  const [showTop, setShowTop] = useState(false)

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 420)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const handleFooterLink = (
    e: React.MouseEvent<HTMLAnchorElement>,
    link: { href: string; external?: boolean; action?: "repo" }
  ) => {
    if (link.action === "repo") {
      e.preventDefault()
      if (siteConfig.githubRepoUrl) {
        window.open(siteConfig.githubRepoUrl, "_blank", "noopener,noreferrer")
      } else {
        toast.info(t.hero.repoPendingTitle, {
          description: t.hero.repoPendingDescription,
        })
        document.getElementById("download")?.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
        })
      }
      return
    }
    if (!link.external && link.href.startsWith("#")) {
      e.preventDefault()
      const target = document.getElementById(link.href.slice(1))
      target?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" })
    }
  }

  return (
    <>
      <footer className="mt-8 border-t border-white/[0.08] bg-[#0b0b0d]">
        <div className="mx-auto max-w-[1120px] px-4 py-14 sm:px-6 md:py-16">
          <div className="flex flex-col justify-between gap-12 lg:flex-row">
            {/* Brand & Creator Credit */}
            <div className="max-w-[340px]">
              <img
                src={assetUrl("brand/massdesk-logo-horizontal-tile-white.svg")}
                alt="MassDesk"
                className="h-7 w-auto select-none"
              />
              <p className="mt-4 text-sm leading-relaxed text-[#9CA3AF]">
                {t.footer.description}
              </p>

              <a
                href={siteConfig.author.githubUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#D0D1D7] transition-colors hover:text-[#F0F1F7]"
              >
                <GithubLogoIcon weight="fill" className="size-4 text-[#9CA3AF]" />
                <span>
                  {t.footer.madeByLabel}{" "}
                  <span className="text-[#F0F1F7] underline decoration-white/25 underline-offset-4">
                    {siteConfig.author.name}
                  </span>
                </span>
                <ArrowSquareOutIcon className="size-3.5 text-[#9CA3AF]" />
              </a>
            </div>

            {/* Desktop Link Columns */}
            <div className="hidden gap-12 sm:grid sm:grid-cols-3 lg:gap-16">
              {t.footer.columns.map((col) => (
                <div key={col.title}>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F0F1F7]">
                    {col.title}
                  </h3>
                  <ul className="mt-4 flex flex-col gap-2.5">
                    {col.links.map((link) => (
                      <li key={link.label}>
                        <a
                          href={link.href}
                          target={link.external ? "_blank" : undefined}
                          rel={link.external ? "noreferrer" : undefined}
                          onClick={(e) => handleFooterLink(e, link)}
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm text-[#9CA3AF] transition-colors duration-150 hover:text-[#F0F1F7]"
                        >
                          <span>{link.label}</span>
                          {link.external && <ArrowSquareOutIcon className="size-3.5 shrink-0" />}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {/* Mobile Collapsible Link Groups (< 640px) */}
            <div className="flex flex-col divide-y divide-white/[0.08] border-y border-white/[0.08] sm:hidden">
              {t.footer.columns.map((col) => (
                <details key={col.title} className="group py-3">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold text-[#F0F1F7]">
                    <span>{col.title}</span>
                    <CaretDownIcon className="size-4 text-[#9CA3AF] transition-transform duration-200 group-open:rotate-180" />
                  </summary>
                  <ul className="mt-2 flex flex-col gap-2 pb-2">
                    {col.links.map((link) => (
                      <li key={link.label}>
                        <a
                          href={link.href}
                          target={link.external ? "_blank" : undefined}
                          rel={link.external ? "noreferrer" : undefined}
                          onClick={(e) => handleFooterLink(e, link)}
                          className="flex min-h-10 cursor-pointer items-center gap-1.5 text-sm text-[#9CA3AF] hover:text-[#F0F1F7]"
                        >
                          <span>{link.label}</span>
                          {link.external && <ArrowSquareOutIcon className="size-3.5 shrink-0" />}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </div>

          {/* Bottom Hairline Bar */}
          <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-white/[0.06] pt-6 text-xs text-[#8E919B] sm:flex-row sm:items-center">
            <p>{t.footer.tagline}</p>
            <a
              href={siteConfig.author.githubUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex cursor-pointer items-center gap-1.5 text-[#9CA3AF] transition-colors hover:text-[#F0F1F7]"
            >
              <span>github.com/{siteConfig.author.name}</span>
              <ArrowSquareOutIcon className="size-3" />
            </a>
          </div>
        </div>
      </footer>

      {/* Back to Top Button */}
      {showTop && (
        <button
          type="button"
          aria-label={t.footer.backToTopLabel}
          onClick={() =>
            window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" })
          }
          className="press-feedback fixed right-5 bottom-5 z-40 inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#0d0d0d]/95 text-[#F0F1F7] shadow-xl backdrop-blur-sm hover:border-white/30 hover:bg-[#17181d]"
        >
          <ArrowUpIcon weight="bold" className="size-4.5" />
        </button>
      )}
    </>
  )
}
