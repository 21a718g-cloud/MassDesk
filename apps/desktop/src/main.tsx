import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { AppRoot } from "./App"
import "./styles.css"
import "./tokens.css"

const initialLanguage = navigator.language.toLowerCase().startsWith("pt")
  ? "pt-PT"
  : "en"
document.documentElement.lang = initialLanguage

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppRoot initialLanguage={initialLanguage} />
  </StrictMode>,
)
