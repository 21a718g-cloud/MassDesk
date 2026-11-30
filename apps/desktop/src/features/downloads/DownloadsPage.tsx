import { memo, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowClockwiseIcon,
  InfoIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Progress } from "@/components/ui/progress"
import { ProductIcon } from "@/components/ProductStatusBadge"
import { useI18n } from "@/app/i18n"
import { useAppStore } from "@/app/store"
import type { DownloadJob, InstallConflict } from "@/lib/contracts"
import {
  estimateEtaSeconds,
  formatBytes,
  formatDurationCompact,
  formatEditionLabel,
  formatProductTitle,
  resolveProductIcon,
} from "@/features/catalog/model"

const DownloadRow = memo(function DownloadRow({
  job,
  productTitle,
  productIcon,
  editionLabel,
  onPause,
  onResume,
  onRestart,
  onInstall,
  onCancel,
}: {
  job: DownloadJob
  productTitle: string
  productIcon: string
  editionLabel: string
  onPause: (id: string) => void
  onResume: (id: string) => void
  onRestart: (id: string) => void
  onInstall: (id: string) => void
  onCancel: (id: string, deleteFiles: boolean) => void
}) {
  const { t } = useI18n()

  const phaseLabel: Record<DownloadJob["phase"], string> = {
    queued: t("downloads.phaseQueued"),
    downloading: t("downloads.phaseDownloading"),
    paused: t("downloads.phasePaused"),
    restartRequired: t("downloads.phaseRestartRequired"),
    completed: t("downloads.phaseCompleted"),
    cancelled: t("downloads.phaseCancelled"),
    failed: t("downloads.phaseFailed"),
  }

  const pct =
    job.totalBytes !== null && job.totalBytes > 0
      ? Math.min(100, Math.floor((job.downloadedBytes / job.totalBytes) * 100))
      : null
  const etaSeconds =
    job.phase === "downloading"
      ? estimateEtaSeconds(job.downloadedBytes, job.totalBytes, job.bytesPerSec)
      : null
  const etaLabel = etaSeconds !== null ? formatDurationCompact(etaSeconds) : null

  return (
    <Card>
      <CardHeader>
        <div className="download-product">
          <ProductIcon name={productIcon} />
          <div>
            <CardTitle>
              <Link to={`/product/${job.productId}`}>{productTitle}</Link>
            </CardTitle>
            <CardDescription>
              {`${editionLabel}, ${job.variant.locale}, ${job.installArchitecture === "x64" ? "64 bits" : "32 bits"} (${job.fileName})`}
            </CardDescription>
          </div>
        </div>
        <CardAction>
          <Badge variant={job.phase === "failed" ? "destructive" : "secondary"}>
            {phaseLabel[job.phase]}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        {pct !== null ? (
          <Progress value={pct} aria-label={productTitle} />
        ) : (
          <Progress value={job.phase === "completed" ? 100 : undefined} aria-label={productTitle} />
        )}
        <div className="download-meta">
          <span>
            {pct !== null
              ? etaLabel
                ? `${pct}% · ${t("downloads.etaRemaining", { eta: etaLabel })}`
                : `${pct}%`
              : `${formatBytes(job.downloadedBytes)} (${t("downloads.unknownTotal")})`}
          </span>
          <span>
            {job.totalBytes !== null
              ? `${formatBytes(job.downloadedBytes)} / ${formatBytes(job.totalBytes)}`
              : formatBytes(job.downloadedBytes)}
            {job.bytesPerSec ? ` (${formatBytes(job.bytesPerSec)}/s)` : ""}
          </span>
        </div>
        {job.error && (
          <Alert variant="destructive" className="mt-3">
            <WarningCircleIcon />
            <AlertDescription>{job.error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
      <CardFooter className="justify-between gap-2 flex-wrap">
        <div className="flex gap-2">
          {job.phase !== "completed" && job.phase !== "cancelled" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onCancel(job.id, false)}
            >
              <XIcon data-icon="inline-start" />
              {t("downloads.cancelKeep")}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onCancel(job.id, true)}
          >
            <TrashIcon data-icon="inline-start" />
            {t("downloads.cancelDelete")}
          </Button>
        </div>
        <div className="flex gap-2">
          {(job.phase === "downloading" || job.phase === "queued") && (
            <Button variant="outline" size="sm" onClick={() => onPause(job.id)}>
              <PauseIcon data-icon="inline-start" />
              {t("downloads.pause")}
            </Button>
          )}
          {(job.phase === "paused" || job.phase === "failed") && (
            <Button variant="outline" size="sm" onClick={() => onResume(job.id)}>
              <PlayIcon data-icon="inline-start" />
              {t("downloads.resume")}
            </Button>
          )}
          {job.phase === "restartRequired" && (
            <Button variant="outline" size="sm" onClick={() => onRestart(job.id)}>
              <ArrowClockwiseIcon data-icon="inline-start" />
              {t("downloads.restart")}
            </Button>
          )}
          {job.phase === "completed" && (
            <Button size="sm" onClick={() => onInstall(job.id)}>
              <PlayIcon data-icon="inline-start" />
              {t("downloads.install")}
            </Button>
          )}
        </div>
      </CardFooter>
    </Card>
  )
})

export default function DownloadsPage() {
  const { t } = useI18n()
  const {
    catalogView,
    jobs,
    downloadsError,
    pauseDownloadJob,
    resumeDownloadJob,
    restartDownloadJob,
    cancelDownloadJob,
    checkConflict,
    installDownloadJob,
    cleanupDownloads,
    openAppsSettings,
  } = useAppStore()
  const [pendingConflict, setPendingConflict] = useState<{
    jobId: string
    conflict: InstallConflict
  } | null>(null)

  const snapshot = catalogView?.snapshot
  const visibleJobs = useMemo(
    () => jobs.filter((j) => j.phase !== "cancelled"),
    [jobs],
  )

  const handleInstall = async (jobId: string) => {
    const conflict = await checkConflict(jobId)
    if (conflict) {
      setPendingConflict({ jobId, conflict })
      return
    }
    await installDownloadJob(jobId, false)
  }

  return (
    <div className="page">
      <div className="intro">
        <div>
          <h1>{t("downloads.title")}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {visibleJobs.length > 0 && (
            <Button variant="outline" onClick={cleanupDownloads}>
              <TrashIcon data-icon="inline-start" />
              {t("downloads.cleanupAll")}
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/catalog">{t("downloads.addProduct")}</Link>
          </Button>
        </div>
      </div>

      {downloadsError && (
        <Alert variant="destructive" className="mb-5">
          <WarningCircleIcon />
          <AlertTitle>{t("status.failed")}</AlertTitle>
          <AlertDescription>{downloadsError}</AlertDescription>
        </Alert>
      )}

      {pendingConflict && (
        <Alert variant="destructive" className="mb-5">
          <WarningCircleIcon />
          <AlertTitle>{t("detail.conflictTitle")}</AlertTitle>
          <AlertDescription>
            <p>{pendingConflict.conflict.reason}</p>
            <div className="conflict-actions">
              <Button variant="outline" size="sm" onClick={openAppsSettings}>
                {t("detail.openWindowsApps")}
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  const jobId = pendingConflict.jobId
                  setPendingConflict(null)
                  await installDownloadJob(jobId, true)
                }}
              >
                {t("detail.installAnyway")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <div className="download-list">
        {visibleJobs.map((job) => {
          const prod = snapshot?.products[job.productId]
          const ed = snapshot?.editions[job.editionId]
          const title = prod ? formatProductTitle(prod) : job.productId
          const icon = prod ? resolveProductIcon(prod.family) : "office"
          const edLabel = ed
            ? formatEditionLabel(ed.sku, ed.channel)
            : job.editionId
          return (
            <DownloadRow
              key={job.id}
              job={job}
              productTitle={title}
              productIcon={icon}
              editionLabel={edLabel}
              onPause={pauseDownloadJob}
              onResume={resumeDownloadJob}
              onRestart={restartDownloadJob}
              onInstall={handleInstall}
              onCancel={cancelDownloadJob}
            />
          )
        })}
      </div>

      {visibleJobs.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("downloads.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("downloads.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild>
              <Link to="/catalog">{t("downloads.openCatalog")}</Link>
            </Button>
          </EmptyContent>
        </Empty>
      )}

      <p className="quiet-note">
        <InfoIcon />
        {t("downloads.openFolderNote")}
      </p>
    </div>
  )
}
