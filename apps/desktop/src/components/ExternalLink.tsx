import type { AnchorHTMLAttributes, MouseEvent } from "react"
import { openExternalUrl } from "@/lib/native-client"

function isTauriInvokeAvailable(): boolean {
  if (typeof window === "undefined") return false
  const internals = (
    window as Window & {
      __TAURI_INTERNALS__?: {
        invoke?: unknown
        metadata?: { currentWindow?: unknown }
      }
    }
  ).__TAURI_INTERNALS__
  return Boolean(
    internals &&
      typeof internals.invoke === "function" &&
      internals.metadata?.currentWindow,
  )
}

export function ExternalLink({
  href,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    if (isTauriInvokeAvailable()) {
      event.preventDefault()
      void openExternalUrl(href).catch((err) => {
        console.error("Failed to open external URL:", err)
      })
    }
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={handleClick}
      {...props}
    />
  )
}
