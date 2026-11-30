import { Toaster as Sonner, type ToasterProps } from "sonner"
import {
  CheckCircleIcon,
  InfoIcon,
  WarningIcon,
  XCircleIcon,
  SpinnerIcon,
} from "@phosphor-icons/react"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      icons={{
        success: <CheckCircleIcon className="size-4 text-[#38BDF8]" />,
        info: <InfoIcon className="size-4 text-[#38BDF8]" />,
        warning: <WarningIcon className="size-4 text-amber-400" />,
        error: <XCircleIcon className="size-4 text-red-400" />,
        loading: <SpinnerIcon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "#141417",
          "--normal-text": "#F0F1F7",
          "--normal-border": "rgba(255, 255, 255, 0.12)",
          "--border-radius": "12px",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
