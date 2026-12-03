import {
  CheckCircleIcon,
  HardDrivesIcon,
  PauseIcon,
  WindowsLogoIcon,
} from "@phosphor-icons/react"
import { useLocale } from "@/lib/i18n"
import { assetUrl, cn } from "@/lib/utils"

function CatalogStudioVisual() {
  const icons = [
    assetUrl("products/office.svg"),
    assetUrl("products/word.svg"),
    assetUrl("products/excel.svg"),
    assetUrl("products/powerpoint.svg"),
    assetUrl("products/visio.svg"),
    assetUrl("products/project.svg"),
  ]

  return (
    <div
      aria-hidden="true"
      className="relative flex h-44 w-full items-center justify-center overflow-hidden"
    >
      <div className="grid grid-cols-3 gap-4 -rotate-3 sm:gap-5">
        {icons.map((src) => (
          <div
            key={src}
            className="flex size-16 items-center justify-center rounded-2xl bg-[#131418] ring-1 ring-white/[0.07] sm:size-18"
          >
            <img loading="lazy" decoding="async" width={64} height={64} src={src} alt="" className="size-8 select-none" draggable={false} />
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08080a] via-transparent to-[#08080a]/70" />
    </div>
  )
}

function DownloadsStudioVisual() {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-44 w-full flex-col items-center justify-center overflow-hidden px-6"
    >
      <div className="flex w-full max-w-[290px] items-center gap-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-white/[0.1]">
          <PauseIcon weight="fill" className="size-5 text-[#F0F1F7]" />
        </div>
        <div className="flex-1">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div className="h-full w-[68%] rounded-full bg-[#F0F1F7]" />
          </div>
          <div className="mt-2.5 h-2 w-24 rounded-full bg-white/[0.08]" />
        </div>
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08080a] via-transparent to-transparent" />
    </div>
  )
}

function InstallersStudioVisual() {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-44 w-full items-center justify-center gap-6 overflow-hidden"
    >
      <div className="flex flex-col items-center gap-2 opacity-60">
        <span className="font-mono-meta text-3xl font-semibold tracking-tight text-[#F0F1F7]">
          .exe
        </span>
      </div>
      <HardDrivesIcon weight="duotone" className="size-16 text-white/45" />
      <div className="flex flex-col items-center gap-2 opacity-60">
        <span className="font-mono-meta text-3xl font-semibold tracking-tight text-[#F0F1F7]">
          .img
        </span>
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08080a] via-transparent to-transparent" />
    </div>
  )
}

function ActivationStudioVisual() {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-44 w-full items-center justify-center overflow-hidden px-6"
    >
      <div className="flex w-full max-w-[360px] flex-col gap-3">
        <div className="flex items-center justify-between rounded-xl bg-[#131418] px-4 py-3 ring-1 ring-white/[0.07]">
          <div className="flex items-center gap-3">
            <img loading="lazy" decoding="async" width={64} height={64} src={assetUrl("products/office.svg")} alt="" className="size-5" />
            <span className="text-sm font-medium text-[#F0F1F7]">Office</span>
          </div>
          <CheckCircleIcon weight="fill" className="size-4.5 text-[#3fb950]" />
        </div>

        <div className="flex items-center justify-between rounded-xl bg-[#131418] px-4 py-3 opacity-75 ring-1 ring-white/[0.06]">
          <div className="flex items-center gap-3">
            <WindowsLogoIcon weight="fill" className="size-5 text-[#D0D1D7]" />
            <span className="text-sm font-medium text-[#F0F1F7]">Windows</span>
          </div>
          <CheckCircleIcon weight="fill" className="size-4.5 text-[#3fb950]" />
        </div>
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08080a] via-transparent to-transparent" />
    </div>
  )
}

export function FeaturesBento() {
  const { t } = useLocale()

  const visualByCardId = {
    catalog: <CatalogStudioVisual />,
    downloads: <DownloadsStudioVisual />,
    installers: <InstallersStudioVisual />,
    activation: <ActivationStudioVisual />,
  }

  return (
    <section
      id="features"
      className="section-lazy mx-auto w-full max-w-[1145px] px-4 py-20 sm:px-6 md:py-28"
    >
      <div className="mx-auto max-w-[600px] text-center">
        <h2 className="text-balance text-[1.85rem] font-semibold leading-[1.15] tracking-[-0.03em] text-[#F0F1F7] sm:text-[2.45rem] md:text-[2.85rem]">
          {t.features.title}
        </h2>
        <p className="mx-auto mt-4 max-w-[490px] text-pretty text-[15px] leading-relaxed text-[#9CA3AF] sm:text-[17px]">
          {t.features.subtitle}
        </p>
      </div>

      <div className="mt-12 grid grid-cols-12 gap-4 md:mt-16">
        {t.features.cards.map((card) => {
          const spanClass =
            card.span === "wide" ? "col-span-12 lg:col-span-7" : "col-span-12 lg:col-span-5"

          return (
            <article
              key={card.id}
              className={cn(
                spanClass,
                "flex flex-col justify-between overflow-hidden rounded-[10px] border border-white/[0.07] bg-[#08080a]"
              )}
            >
              <div className="pt-4">{visualByCardId[card.id]}</div>

              <div className="px-6 pt-2 pb-6 sm:px-7 sm:pb-7">
                <p className="text-[15px] leading-relaxed text-[#9CA3AF]">
                  <strong className="font-semibold text-[#F0F1F7]">
                    {card.title}
                  </strong>{" "}
                  {card.description}
                </p>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
