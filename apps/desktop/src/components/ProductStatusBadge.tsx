import { CheckCircleIcon } from "@phosphor-icons/react"
import { Badge } from "@/components/ui/badge"
import { useI18n } from "@/app/i18n"
import { useAppStore } from "@/app/store"

export function ProductIcon({ name, className }: { name: string; className?: string }) {
  return (
    <img
      className={className ? `product-icon ${className}` : "product-icon"}
      src={`/products/${name}.svg`}
      alt=""
      aria-hidden="true"
    />
  )
}

export function getProductStatusKind(
  productId: string,
  inventory: ReturnType<typeof useAppStore>["inventory"],
  jobs: ReturnType<typeof useAppStore>["jobs"],
  diagnostic: ReturnType<typeof useAppStore>["diagnostic"],
  scope: "catalog" | "detail" = "catalog",
) {
  const obs = inventory.products.find(
    (p) =>
      p.productId === productId &&
      p.installation === "confirmed" &&
      !p.includedInSuite,
  )
  if (obs) {
    if (scope === "catalog") return "installed" as const
    if (obs.license === "confirmed") return "activated" as const
    if (diagnostic?.overallLicense === "unknown") return "unconfirmed" as const
    return "needsActivation" as const
  }

  const activeJob = jobs.find(
    (j) =>
      j.productId === productId &&
      j.phase !== "cancelled",
  )
  if (activeJob) {
    return activeJob.phase
  }
  return "available" as const
}

export function ProductStatusBadge({
  productId,
  scope = "catalog",
}: {
  productId: string
  scope?: "catalog" | "detail"
}) {
  const { t } = useI18n()
  const { inventory, jobs, diagnostic } = useAppStore()
  const kind = getProductStatusKind(productId, inventory, jobs, diagnostic, scope)

  if (kind === "installed") {
    return <Badge variant="secondary">{t("status.installed")}</Badge>
  }
  if (kind === "activated") {
    return (
      <Badge variant="secondary">
        <CheckCircleIcon data-icon="inline-start" />
        {t("status.activated")}
      </Badge>
    )
  }
  if (kind === "unconfirmed") {
    return <Badge variant="outline">{t("status.unconfirmed")}</Badge>
  }
  if (kind === "needsActivation") {
    return <Badge variant="outline">{t("status.needsActivation")}</Badge>
  }
  if (kind === "completed") {
    return <Badge variant="outline">{t("status.readyToInstall")}</Badge>
  }
  if (kind === "downloading" || kind === "queued") {
    return <Badge variant="outline">{t("status.downloading")}</Badge>
  }
  if (kind === "paused") {
    return <Badge variant="outline">{t("status.paused")}</Badge>
  }
  if (kind === "restartRequired") {
    return <Badge variant="outline">{t("status.restartRequired")}</Badge>
  }
  if (kind === "failed") {
    return <Badge variant="destructive">{t("status.failed")}</Badge>
  }
  return <span className="muted-note">{t("status.microsoftInstaller")}</span>
}
