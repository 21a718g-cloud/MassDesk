import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AboutIconWall } from "@/components/sections/AboutIconWall"
import { DownloadStage } from "@/components/sections/DownloadStage"
import { FaqSection } from "@/components/sections/FaqSection"
import { FeaturesBento } from "@/components/sections/FeaturesBento"
import { HeroSection } from "@/components/sections/HeroSection"
import { SiteFooter } from "@/components/sections/SiteFooter"
import { SiteHeader } from "@/components/sections/SiteHeader"
import { SourcesSplit } from "@/components/sections/SourcesSplit"
import { I18nProvider, type Locale } from "@/lib/i18n"

export function App({ initialLocale = "pt" }: { initialLocale?: Locale }) {
  return (
    <TooltipProvider>
      <I18nProvider initialLocale={initialLocale}>
        <div className="min-h-screen bg-[#121212] text-[#D0D1D7]">
          <SiteHeader />
          <main>
            <HeroSection />
            <AboutIconWall />
            <FeaturesBento />
            <SourcesSplit />
            <DownloadStage />
            <FaqSection />
          </main>
          <SiteFooter />
          <Toaster position="bottom-center" />
        </div>
      </I18nProvider>
    </TooltipProvider>
  )
}

export default App
