import { useEffect, useRef, useState } from "react"
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react"

interface AppShowcaseTiltProps {
  imageSrc: string
  alt: string
}

export function AppShowcaseTilt({ imageSrc, alt }: AppShowcaseTiltProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const rectRef = useRef<DOMRect | null>(null)
  const reduceMotion = useReducedMotion()
  const [finePointer, setFinePointer] = useState(false)

  const rawRotateX = useMotionValue(0)
  const rawRotateY = useMotionValue(0)
  const spotX = useMotionValue(50)
  const spotY = useMotionValue(30)
  const spotOpacity = useMotionValue(0)

  const rotateX = useSpring(rawRotateX, { stiffness: 180, damping: 24 })
  const rotateY = useSpring(rawRotateY, { stiffness: 180, damping: 24 })
  const spotlight = useMotionTemplate`radial-gradient(220px circle at ${spotX}% ${spotY}%, rgba(255, 255, 255, 0.04), transparent 65%)`

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)")
    const sync = () => setFinePointer(mq.matches)
    sync()
    mq.addEventListener("change", sync)
    return () => mq.removeEventListener("change", sync)
  }, [])

  const interactiveEnabled = finePointer && !reduceMotion

  const handlePointerEnter = () => {
    if (!interactiveEnabled || !containerRef.current) return
    rectRef.current = containerRef.current.getBoundingClientRect()
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!interactiveEnabled || !containerRef.current) return
    const rect = rectRef.current ?? containerRef.current.getBoundingClientRect()
    rectRef.current = rect
    const px = (event.clientX - rect.left) / rect.width
    const py = (event.clientY - rect.top) / rect.height

    rawRotateY.set((px - 0.5) * 5)
    rawRotateX.set((0.5 - py) * 4)
    spotX.set(px * 100)
    spotY.set(py * 100)
    spotOpacity.set(1)
  }

  const handlePointerLeave = () => {
    rectRef.current = null
    rawRotateX.set(0)
    rawRotateY.set(0)
    spotOpacity.set(0)
  }

  const webpSrc = imageSrc.replace(/\.png$/i, ".webp")
  const srcSet = [640, 1040, 1600].map((width) =>
    `${webpSrc.replace(/\.webp$/i, `-${width}w.webp`)} ${width}w`
  ).concat(`${webpSrc} 2732w`).join(", ")

  return (
    <div
      ref={containerRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative mx-auto mt-12 w-full max-w-[1040px] [perspective:1100px] md:mt-16"
    >
      <motion.div
        style={
          interactiveEnabled
            ? {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d",
              }
            : undefined
        }
        className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#111113] shadow-[0_32px_96px_-22px_rgba(37,99,235,0.34),0_20px_50px_-20px_rgba(0,0,0,0.9)]"
      >
        <picture>
          {webpSrc !== imageSrc && (
            <source
              srcSet={srcSet}
              sizes="(max-width: 639px) calc(100vw - 32px), (max-width: 1088px) calc(100vw - 48px), 1040px"
              type="image/webp"
            />
          )}
          <img
            src={imageSrc}
            alt={alt}
            width={2732}
            height={1800}
            decoding="async"
            fetchPriority="high"
            className="block aspect-[2732/1800] h-auto w-full select-none object-cover"
            draggable={false}
          />
        </picture>

        {interactiveEnabled && (
          <motion.div
            aria-hidden="true"
            style={{ background: spotlight, opacity: spotOpacity }}
            className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          />
        )}
      </motion.div>
    </div>
  )
}
