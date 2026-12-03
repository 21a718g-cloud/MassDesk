import { useLayoutEffect, useRef, type RefObject } from "react"

type Position = { x: number; y: number; width: number; height: number }

export function useHeaderTransition(
  rootRef: RefObject<HTMLDivElement | null>,
  pinned: boolean,
  reduceMotion: boolean,
  locale: string
) {
  const positions = useRef(new Map<HTMLElement, Position>())
  const animations = useRef(new Map<HTMLElement, Animation>())
  const previous = useRef({ pinned, locale })

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const parts = [...root.querySelectorAll<HTMLElement>("[data-header-part]")]
    const before = new Map(positions.current)
    for (const [part, animation] of animations.current) {
      const position = before.get(part)
      if (position) {
        const transform = new DOMMatrixReadOnly(getComputedStyle(part).transform)
        before.set(part, {
          x: position.x + transform.m41,
          y: position.y + transform.m42,
          width: position.width * transform.a,
          height: position.height * transform.d,
        })
      }
      animation.cancel()
    }
    animations.current.clear()
    const after = new Map(parts.map((part) => [part, part.getBoundingClientRect()]))
    const changed = previous.current.pinned !== pinned && previous.current.locale === locale
    for (const [part, rect] of after) {
      const old = before.get(part)
      if (!old || !changed || reduceMotion || !part.animate || !rect.width || !rect.height) continue
      const surface = part.dataset.headerPart === "surface"
      const dx = old.x - rect.x
      const dy = old.y - rect.y
      const from = `translate(${dx}px, ${dy}px)${surface ? ` scale(${old.width / rect.width}, ${old.height / rect.height})` : ""}`
      const animation = part.animate([{ transform: from }, { transform: "none" }], {
        duration: 400,
        easing: "cubic-bezier(0.77, 0, 0.175, 1)",
      })
      animations.current.set(part, animation)
      animation.onfinish = () => animations.current.delete(part)
    }
    positions.current = after
    previous.current = { pinned, locale }
  }, [rootRef, pinned, reduceMotion, locale])

  useLayoutEffect(() => {
    const refresh = () => {
      for (const animation of animations.current.values()) animation.cancel()
      animations.current.clear()
      positions.current = new Map(
        [...(rootRef.current?.querySelectorAll<HTMLElement>("[data-header-part]") ?? [])]
          .map((part) => [part, part.getBoundingClientRect()])
      )
    }
    window.addEventListener("resize", refresh)
    document.fonts?.addEventListener("loadingdone", refresh)
    return () => {
      window.removeEventListener("resize", refresh)
      document.fonts?.removeEventListener("loadingdone", refresh)
      for (const animation of animations.current.values()) animation.cancel()
      animations.current.clear()
    }
  }, [rootRef])
}
