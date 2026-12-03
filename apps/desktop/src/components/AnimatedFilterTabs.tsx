import { motion } from "motion/react"
import { cn } from "@/lib/utils"

export type FilterTabOption<T extends string> = {
  value: T
  label: string
}

export function AnimatedFilterTabs<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  layoutId = "catalog-filter-pill",
}: {
  value: T
  onValueChange: (value: T) => void
  options: FilterTabOption<T>[]
  ariaLabel: string
  layoutId?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="animated-tabs"
    >
      {options.map((opt) => {
        const selected = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            data-state={selected ? "active" : "inactive"}
            className={cn("animated-tab", selected && "is-active")}
            onClick={() => onValueChange(opt.value)}
          >
            {selected && (
              <motion.span
                aria-hidden="true"
                layoutId={layoutId}
                className="animated-tab-pill"
                transition={{ type: "spring", stiffness: 560, damping: 42, mass: 0.5 }}
              />
            )}
            <span className="animated-tab-label">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
