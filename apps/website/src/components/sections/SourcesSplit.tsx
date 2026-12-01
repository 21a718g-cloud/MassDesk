import { useState } from "react"
import { ArrowSquareOutIcon } from "@phosphor-icons/react"
import { useLocale } from "@/lib/i18n"
import { cn } from "@/lib/utils"

export function SourcesSplit() {
  const { t } = useLocale()
  const [activeIndex, setActiveIndex] = useState(0)

  return (
    <section
      id="sources"
      className="section-lazy mx-auto w-full max-w-[1120px] px-4 py-20 sm:px-6 md:py-28"
    >
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-16">
        {/* Left: Clean editorial heading & summary */}
        <div className="lg:col-span-5">
          <h2 className="text-balance text-[1.85rem] font-semibold leading-[1.15] tracking-[-0.03em] text-[#F0F1F7] sm:text-[2.45rem] md:text-[2.75rem]">
            {t.sources.title}
          </h2>
          <p className="mt-4 max-w-[420px] text-pretty text-[15px] leading-relaxed text-[#9CA3AF] sm:text-[16px]">
            {t.sources.subtitle}
          </p>
        </div>

        {/* Right: Spotlight list */}
        <div className="flex flex-col gap-3.5 lg:col-span-7">
          {t.sources.points.map((point, index) => {
            const isActive = index === activeIndex
            return (
              <div
                key={point.id}
                className={cn(
                  "border-l pl-5 transition-[border-color,opacity] duration-200",
                  isActive
                    ? "border-[#38BDF8] opacity-100"
                    : "border-[#27272a] opacity-55 hover:opacity-90"
                )}
              >
                <button
                  type="button"
                  aria-expanded={isActive}
                  onClick={() => setActiveIndex(index)}
                  className="w-full cursor-pointer py-1 text-left"
                >
                  <h3 className="text-base font-semibold text-[#F0F1F7]">
                    {point.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#D0D1D7]">
                    {point.detail}
                  </p>
                </button>

                {isActive && point.href && point.linkLabel && (
                  <a
                    href={point.href}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 pb-1 text-xs font-medium text-[#38BDF8] hover:underline"
                  >
                    {point.linkLabel}
                    <ArrowSquareOutIcon className="size-3.5" />
                  </a>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
