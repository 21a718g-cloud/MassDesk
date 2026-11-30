import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { siteContent, type Locale, type SiteCopy } from "@/content/siteContent"
export type { Locale }

interface I18nContextValue {
  locale: Locale
  setLocale: (locale: Locale) => void
  toggleLocale: () => void
  t: SiteCopy
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({
  children,
  initialLocale = "pt",
}: {
  children: ReactNode
  initialLocale?: Locale
}) {
  const [locale, setLocale] = useState<Locale>(initialLocale)

  useEffect(() => {
    const langTag = locale === "pt" ? "pt-PT" : "en"
    document.documentElement.lang = langTag
    document.title = siteContent[locale].meta.title
  }, [locale])

  const toggleLocale = () => setLocale((prev) => (prev === "pt" ? "en" : "pt"))

  return (
    <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t: siteContent[locale] }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useLocale() {
  const ctx = useContext(I18nContext)
  if (!ctx) {
    throw new Error("useLocale must be used inside I18nProvider")
  }
  return ctx
}
