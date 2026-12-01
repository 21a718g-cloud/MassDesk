import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { CaretDownIcon } from "@phosphor-icons/react"
import { useLocale } from "@/lib/i18n"
import { cn } from "@/lib/utils"

export function FaqSection() {
  const { t } = useLocale()
  const reduceMotion = useReducedMotion()
  const [openId, setOpenId] = useState<string | null>(t.faq.items[0]?.id ?? null)

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id))
  }

  return (
    <section
      id="faq"
      className="section-lazy mx-auto w-full max-w-[1120px] px-4 py-20 sm:px-6 md:py-28"
    >
      <div className="mx-auto max-w-[740px]">
        <h2 className="text-[1.85rem] font-semibold leading-[1.15] tracking-[-0.03em] text-[#F0F1F7] sm:text-[2.45rem]">
          {t.faq.title}
        </h2>

        <div className="mt-8 divide-y divide-white/[0.1] border-y border-white/[0.1]">
          {t.faq.items.map((item) => {
            const isOpen = openId === item.id
            const panelId = `faq-panel-${item.id}`
            return (
              <div key={item.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                  className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 py-4 text-left text-[15px] font-medium text-[#F0F1F7] transition-colors duration-150 hover:text-white sm:text-base"
                >
                  <span>{item.question}</span>
                  <CaretDownIcon
                    weight="bold"
                    className={cn(
                      "size-4 shrink-0 text-[#9CA3AF] transition-transform duration-200 [transition-timing-function:var(--ease-out)]",
                      isOpen && "rotate-180 text-[#F0F1F7]"
                    )}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={panelId}
                      initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={reduceMotion ? undefined : { height: 0, opacity: 0 }}
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : {
                              height: { duration: 0.26, ease: [0.23, 1, 0.32, 1] },
                              opacity: { duration: 0.2, ease: "easeOut" },
                            }
                      }
                      className="overflow-hidden"
                    >
                      <div className="pb-5 pr-8 text-sm leading-relaxed text-[#9CA3AF]">
                        {item.answer}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
