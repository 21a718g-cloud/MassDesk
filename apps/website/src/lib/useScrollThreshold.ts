import { useEffect, useState } from "react"

export function useScrollThreshold(threshold: number) {
  const [past, setPast] = useState(() => typeof window !== "undefined" && window.scrollY > threshold)

  useEffect(() => {
    const sentinel = document.createElement("span")
    sentinel.setAttribute("aria-hidden", "true")
    Object.assign(sentinel.style, {
      position: "absolute", top: `${threshold}px`, left: "0", width: "1px", height: "1px",
      pointerEvents: "none",
    })
    document.body.appendChild(sentinel)
    const observer = new IntersectionObserver(([entry]) => {
      setPast(entry.boundingClientRect.top < 0)
    }, { threshold: 1 })
    observer.observe(sentinel)
    return () => {
      observer.disconnect()
      sentinel.remove()
    }
  }, [threshold])

  return past
}
