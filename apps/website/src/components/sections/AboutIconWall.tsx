import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion"
import { WindowsLogoIcon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { useLocale } from "@/lib/i18n"
import { assetUrl } from "@/lib/utils"

const WALL_TILES = [
  { src: assetUrl("products/office.svg"), alt: "" },
  { src: assetUrl("products/word.svg"), alt: "" },
  { src: assetUrl("products/excel.svg"), alt: "" },
  { src: assetUrl("products/powerpoint.svg"), alt: "" },
  { src: assetUrl("brand/massdesk-symbol-white.svg"), alt: "" },
  { src: assetUrl("products/outlook.svg"), alt: "" },
  { src: assetUrl("products/visio.svg"), alt: "" },
  { src: assetUrl("products/project.svg"), alt: "" },
  { src: assetUrl("products/onenote.svg"), alt: "" },
  { src: assetUrl("products/access.svg"), alt: "" },
  { src: assetUrl("products/word.svg"), alt: "" },
  { src: assetUrl("products/excel.svg"), alt: "" },
  { src: assetUrl("products/powerpoint.svg"), alt: "" },
  { src: assetUrl("products/office.svg"), alt: "" },
  { src: assetUrl("products/visio.svg"), alt: "" },
  { src: assetUrl("products/project.svg"), alt: "" },
  { src: assetUrl("brand/massdesk-symbol-white.svg"), alt: "" },
  { src: assetUrl("products/outlook.svg"), alt: "" },
  { src: assetUrl("products/onenote.svg"), alt: "" },
  { src: assetUrl("products/access.svg"), alt: "" },
  { src: assetUrl("products/excel.svg"), alt: "" },
  { src: assetUrl("products/office.svg"), alt: "" },
  { src: assetUrl("products/word.svg"), alt: "" },
  { src: assetUrl("products/powerpoint.svg"), alt: "" },
]

export function AboutIconWall() {
  const { t } = useLocale()
  const reduceMotion = usePrefersReducedMotion()

  const scrollToDownload = () => {
    const target = document.getElementById("download")
    if (target) {
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" })
    }
  }

  return (
    <section
      id="about"
      className="section-lazy relative isolate mx-auto flex min-h-[500px] w-full max-w-[1280px] items-center justify-center overflow-hidden px-4 py-24 sm:px-6 md:min-h-[560px]"
    >
      {/* Subtle Hydra-style tilted product tile wall behind centered copy */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center overflow-hidden"
      >
        <div className="pointer-events-auto grid w-[112%] max-w-[1240px] -rotate-2 grid-cols-4 gap-4 sm:grid-cols-6 md:grid-cols-8">
          {WALL_TILES.map((tile, index) => (
            <div
              key={`${tile.src}-${index}`}
              className="flex aspect-[4/3] items-center justify-center rounded-xl border border-white/[0.08] bg-[#16171b] opacity-[0.11] transition-opacity duration-300 hover:opacity-[0.28]"
            >
              <img
                loading="lazy"
                decoding="async"
                width={64}
                height={64}
                src={tile.src}
                alt=""
                className="size-8 select-none object-contain sm:size-10"
                draggable={false}
              />
            </div>
          ))}
        </div>

        {/* Soft edge fade masks keeping the canvas seamlessly framed */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_56%_52%_at_50%_50%,rgba(18,18,18,0.8)_0%,rgba(18,18,18,0.45)_54%,#121212_94%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#121212] to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#121212] to-transparent" />
      </div>

      {/* Centered copy */}
      <div className="relative z-10 mx-auto flex max-w-[580px] flex-col items-center text-center">
        <h2 className="text-balance text-[2.1rem] font-semibold leading-[1.12] tracking-[-0.03em] text-[#F0F1F7] sm:text-[3rem] md:text-[3.5rem]">
          {t.about.title}
        </h2>

        <p className="mt-5 max-w-[520px] text-pretty text-[15px] leading-relaxed text-[#D0D1D7] sm:text-[17px]">
          {t.about.description}
        </p>

        <Button
          type="button"
          onClick={scrollToDownload}
          className="press-feedback mt-8 h-12 rounded-xl bg-[#FAFAFA] px-6 text-[15px] font-semibold text-[#111113] hover:bg-white"
        >
          <WindowsLogoIcon weight="fill" className="size-4.5" />
          {t.about.cta}
        </Button>
      </div>
    </section>
  )
}
