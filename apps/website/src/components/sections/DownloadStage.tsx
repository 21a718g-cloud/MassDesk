import { useState } from "react";
import {
  DownloadSimpleIcon,
  GithubLogoIcon,
  InfoIcon,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/siteConfig";
import { useLocale } from "@/lib/i18n";
import { assetUrl } from "@/lib/utils";

const SUBTLE_PRODUCT_TILES = [
  {
    src: assetUrl("products/office.svg"),
    className: "top-16 left-[7%] -rotate-12 size-16 sm:left-[12%] sm:size-18",
  },
  {
    src: assetUrl("products/word.svg"),
    className: "bottom-20 left-[11%] rotate-6 size-14 sm:left-[17%] sm:size-16",
  },
  {
    src: assetUrl("products/excel.svg"),
    className: "top-18 right-[8%] rotate-12 size-15 sm:right-[13%] sm:size-17",
  },
  {
    src: assetUrl("products/powerpoint.svg"),
    className:
      "bottom-20 right-[11%] -rotate-6 size-14 sm:right-[17%] sm:size-16",
  },
] as const;

export function DownloadStage() {
  const { t } = useLocale();
  const [showPendingNotice, setShowPendingNotice] = useState(false);

  const handleDownloadClick = () => {
    if (siteConfig.releaseDownloadUrl) {
      window.location.assign(siteConfig.releaseDownloadUrl);
      return;
    }
    setShowPendingNotice(true);
  };

  const handleGitHubClick = () => {
    if (siteConfig.githubRepoUrl) {
      window.open(siteConfig.githubRepoUrl, "_blank", "noopener,noreferrer");
      return;
    }
    setShowPendingNotice(true);
    toast.info(t.hero.repoPendingTitle, {
      description: t.hero.repoPendingDescription,
    });
  };

  return (
    <section
      id="download"
      className="relative isolate mx-auto w-full max-w-[1120px] overflow-hidden px-4 py-24 sm:px-6 md:py-32"
    >
      {/* Subtle centered ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-14 left-1/2 -z-10 h-64 w-[520px] -translate-x-1/2 rounded-full bg-[#2563EB]/14 blur-3xl"
      />

      {/* Very subtle floating Office / Word / Excel / PowerPoint backdrop icons */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden md:block"
      >
        {SUBTLE_PRODUCT_TILES.map((tile) => (
          <div
            key={tile.src}
            className={`absolute flex items-center justify-center rounded-2xl border border-white/[0.07] bg-[#16171b]/75 opacity-[0.22] ${tile.className}`}
          >
            <img
              src={tile.src}
              alt=""
              className="size-1/2 select-none object-contain"
              draggable={false}
            />
          </div>
        ))}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_74%_68%_at_50%_50%,rgba(18,18,18,0.45)_0%,transparent_72%,#121212_98%)]" />
      </div>

      <div className="mx-auto flex max-w-[660px] flex-col items-center text-center">
        {/* Crisp rounded-dark App Icon */}
        <div className="mb-8 flex size-20 items-center justify-center rounded-[20px] border border-white/15 bg-[#111113] shadow-[0_24px_60px_-15px_rgba(37,99,235,0.45),0_12px_32px_rgba(0,0,0,0.8)]">
          <img
            src={assetUrl("brand/massdesk-app-icon.svg")}
            alt="MassDesk"
            className="size-full rounded-[19px] select-none"
            draggable={false}
          />
        </div>

        <h2 className="text-balance text-[2.1rem] font-semibold leading-[1.12] tracking-[-0.03em] text-[#F0F1F7] sm:text-[2.9rem] md:text-[3.35rem]">
          {t.download.title}
        </h2>

        <p className="mt-5 max-w-[540px] text-pretty text-[15px] leading-relaxed text-[#9CA3AF] sm:text-[17px]">
          {t.download.subtitle}
        </p>

        {/* Actions */}
        <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
          {siteConfig.releaseDownloadUrl ? (
            <Button
              asChild
              className="press-feedback h-12 w-full cursor-pointer rounded-xl bg-[#FAFAFA] px-7 text-[15px] font-semibold text-[#111113] shadow-[0_12px_32px_-12px_rgba(56,189,248,0.4)] hover:bg-white sm:w-auto"
            >
              <a href={siteConfig.releaseDownloadUrl} download="MassDesk.exe">
                <DownloadSimpleIcon weight="bold" className="size-4.5" />
                {t.download.primaryButton}
              </a>
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleDownloadClick}
              className="press-feedback h-12 w-full cursor-pointer rounded-xl bg-[#FAFAFA] px-7 text-[15px] font-semibold text-[#111113] shadow-[0_12px_32px_-12px_rgba(56,189,248,0.4)] hover:bg-white sm:w-auto"
            >
              <DownloadSimpleIcon weight="bold" className="size-4.5" />
              {t.download.primaryButton}
            </Button>
          )}
        </div>

        {showPendingNotice && (
          <div
            role="status"
            className="mt-6 flex max-w-[520px] items-start gap-2.5 rounded-xl border border-white/12 bg-[#14151a] p-4 text-left text-xs leading-relaxed text-[#D0D1D7]"
          >
            <InfoIcon className="mt-0.5 size-4 shrink-0 text-[#38BDF8]" />
            <span>{t.download.inlineNotice}</span>
          </div>
        )}
      </div>
    </section>
  );
}
