import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import ptPT from "@/locales/pt-PT.json"
import en from "@/locales/en.json"

export type Language = "pt-PT" | "en"
const dictionaries = { "pt-PT": ptPT, en }

type I18nValue = {
  language: Language
  setLanguage: (lang: Language) => void
  t: (path: string, vars?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nValue | null>(null)

function lookup(dict: Record<string, unknown>, path: string): string {
  const parts = path.split(".")
  let cur: unknown = dict
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in cur) {
      cur = (cur as Record<string, unknown>)[part]
    } else {
      return path
    }
  }
  return typeof cur === "string" ? cur : path
}

export function I18nProvider({
  initialLanguage = "pt-PT",
  children,
}: {
  initialLanguage?: Language
  children: ReactNode
}) {
  const [language, setLanguage] = useState<Language>(initialLanguage)

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const t = (path: string, vars?: Record<string, string | number>) => {
    let text = lookup(dictionaries[language] as Record<string, unknown>, path)
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replaceAll(`{${k}}`, String(v))
      }
    }
    return text
  }

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider")
  }
  return ctx
}
