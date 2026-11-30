import { useEffect, useState } from "react"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { useI18n } from "@/app/i18n"

export function isTauriWindowAvailable(): boolean {
  if (typeof window === "undefined") return false
  const internals = (
    window as unknown as {
      __TAURI_INTERNALS__?: { metadata?: { currentWindow?: unknown } }
    }
  ).__TAURI_INTERNALS__
  return Boolean(internals?.metadata?.currentWindow)
}

export async function toggleWindowMaximize(): Promise<void> {
  if (!isTauriWindowAvailable()) return
  try {
    await getCurrentWindow().toggleMaximize()
  } catch {
    // Ignore outside Tauri desktop runtime.
  }
}

export function WindowControls() {
  const { t } = useI18n()
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (!isTauriWindowAvailable()) return
    let active = true
    let unlisten: (() => void) | undefined

    try {
      const win = getCurrentWindow()
      win
        .isMaximized()
        .then((val) => {
          if (active) setMaximized(val)
        })
        .catch(() => {})

      win
        .onResized(async () => {
          try {
            const val = await win.isMaximized()
            if (active) setMaximized(val)
          } catch {
            // Ignore resize sync error outside desktop host.
          }
        })
        .then((fn) => {
          if (active) {
            unlisten = fn
          } else {
            fn()
          }
        })
        .catch(() => {})
    } catch {
      // Ignore outside Tauri desktop runtime.
    }

    return () => {
      active = false
      unlisten?.()
    }
  }, [])

  const handleMinimize = async () => {
    if (!isTauriWindowAvailable()) return
    try {
      await getCurrentWindow().minimize()
    } catch {
      // Ignore outside Tauri desktop runtime.
    }
  }

  const handleClose = async () => {
    if (!isTauriWindowAvailable()) return
    try {
      await getCurrentWindow().close()
    } catch {
      // Ignore outside Tauri desktop runtime.
    }
  }

  return (
    <div className="window-controls">
      <button
        type="button"
        className="window-btn"
        aria-label={t("window.minimize")}
        title={t("window.minimize")}
        onClick={handleMinimize}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path
            d="M2.5 7h9"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
      </button>

      <button
        type="button"
        className="window-btn"
        aria-label={maximized ? t("window.restore") : t("window.maximize")}
        title={maximized ? t("window.restore") : t("window.maximize")}
        onClick={toggleWindowMaximize}
      >
        {maximized ? (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path
              d="M4.5 4.25V2.5h7v7H9.75"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <rect
              x="2.5"
              y="4.5"
              width="7"
              height="7"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              rx="0.75"
            />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <rect
              x="2.5"
              y="2.5"
              width="9"
              height="9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              rx="0.75"
            />
          </svg>
        )}
      </button>

      <button
        type="button"
        className="window-btn window-btn-close"
        aria-label={t("window.close")}
        title={t("window.close")}
        onClick={handleClose}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path
            d="M3 3l8 8M11 3L3 11"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  )
}
