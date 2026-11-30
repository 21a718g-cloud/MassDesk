import { HashRouter, MemoryRouter } from "react-router-dom"
import { MotionConfig } from "motion/react"
import { ThemeProvider } from "next-themes"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { I18nProvider, type Language } from "@/app/i18n"
import { AppStoreProvider, type NativeClient } from "@/app/store"
import { Shell } from "@/app/Shell"

export function AppRoot({
  client,
  initialLanguage = "pt-PT",
  initialRoute,
}: {
  client?: NativeClient
  initialLanguage?: Language
  initialRoute?: string
}) {
  const router = initialRoute ? (
    <MemoryRouter initialEntries={[initialRoute]}>
      <Shell />
    </MemoryRouter>
  ) : (
    <HashRouter>
      <Shell />
    </HashRouter>
  )

  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        forcedTheme="dark"
        disableTransitionOnChange
      >
        <TooltipProvider>
          <I18nProvider initialLanguage={initialLanguage}>
            <AppStoreProvider client={client}>{router}</AppStoreProvider>
          </I18nProvider>
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </MotionConfig>
  )
}

export default AppRoot
