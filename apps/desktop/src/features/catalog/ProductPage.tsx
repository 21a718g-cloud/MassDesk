import { useEffect, useMemo, useState } from "react"
import { Link, Navigate, useNavigate, useParams } from "react-router-dom"
import {
  CaretDownIcon,
  CheckIcon,
  DownloadSimpleIcon,
  KeyIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { ProductIcon, ProductStatusBadge } from "@/components/ProductStatusBadge"
import { useI18n } from "@/app/i18n"
import { useAppStore } from "@/app/store"
import type { InstallArchitecture, InstallConflict, Media } from "@/lib/contracts"
import {
  allowedArchitecturesForVariant,
  buildCatalogProducts,
  formatBytes,
  formatEditionLabel,
  formatLocaleLabel,
  resolveBestVariant,
} from "./model"

function Choice({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: [string, string][]
}) {
  const locked = options.length <= 1
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange} disabled={locked}>
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map(([id, text]) => (
              <SelectItem value={id} key={id}>
                {text}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

export default function ProductPage() {
  const params = useParams()
  const id = params["*"] ?? params.id ?? ""
  const { t, language } = useI18n()
  const navigate = useNavigate()
  const {
    loading,
    catalogView,
    jobs,
    inventory,
    activatingTarget,
    downloadsError,
    activationError,
    startDownloadJob,
    resumeDownloadJob,
    restartDownloadJob,
    checkConflict,
    installDownloadJob,
    runOfficeActivation,
    openAppsSettings,
  } = useAppStore()

  const products = useMemo(
    () => buildCatalogProducts(catalogView?.snapshot ?? null),
    [catalogView?.snapshot],
  )
  const product = products.find((p) => p.id === id) ?? null

  const defaultLocale = useMemo(() => {
    if (!product) return "pt-pt"
    const locales = Array.from(new Set(product.variants.map((v) => v.locale)))
    const preferred = language.toLowerCase()
    if (locales.includes(preferred)) return preferred
    if (locales.includes("pt-pt")) return "pt-pt"
    if (locales.includes("en-us")) return "en-us"
    return locales[0] ?? "pt-pt"
  }, [product, language])

  const [editionId, setEditionId] = useState("")
  const [locale, setLocale] = useState("")
  const [arch, setArch] = useState<InstallArchitecture>("x64")
  const [media, setMedia] = useState<Media>("online")
  const [conflict, setConflict] = useState<InstallConflict | null>(null)
  const [installingNow, setInstallingNow] = useState(false)

  useEffect(() => {
    if (!product) return
    setEditionId((prev) =>
      product.editions.some((e) => e.id === prev) ? prev : product.editions[0]?.id ?? "",
    )
    setLocale((prev) =>
      product.variants.some((v) => v.locale === prev) ? prev : defaultLocale,
    )
  }, [product, defaultLocale])

  const selection = useMemo(() => {
    if (!product) return { variant: null, installArchitecture: arch }
    return resolveBestVariant(
      product.variants,
      editionId || product.editions[0]?.id || "",
      locale || defaultLocale,
      arch,
      media,
    )
  }, [product, editionId, locale, arch, media, defaultLocale])

  const activeVariant = selection.variant
  const effectiveArch = selection.installArchitecture

  // Match job strictly to the selected variant + install architecture
  const matchingJob = useMemo(
    () =>
      activeVariant
        ? jobs.find(
            (j) =>
              j.variantId === activeVariant.id &&
              j.installArchitecture === effectiveArch &&
              j.phase !== "cancelled",
          ) ?? null
        : null,
    [jobs, activeVariant, effectiveArch],
  )

  // Keep observed installation independent of variant selection
  const observedProduct = useMemo(
    () =>
      inventory.products.find(
        (obs) => obs.productId === id && obs.installation === "confirmed",
      ) ?? null,
    [inventory.products, id],
  )

  useEffect(() => {
    let active = true
    if (matchingJob?.phase === "completed") {
      checkConflict(matchingJob.id)
        .then((res) => {
          if (active) setConflict(res)
        })
        .catch(() => {})
    } else {
      setConflict(null)
    }
    return () => {
      active = false
    }
  }, [matchingJob?.id, matchingJob?.phase, checkConflict])

  if (loading) {
    return <div className="page">{t("detail.prepareDownload")}</div>
  }
  if (!product) {
    return (
      <Navigate
        to={id.startsWith("sku:") ? "/activation" : "/catalog"}
        replace
      />
    )
  }

  const localeMap = catalogView?.snapshot?.locales ?? {}
  const editionOptions: [string, string][] = product.editions.map((ed) => [
    ed.id,
    formatEditionLabel(ed.sku, ed.channel),
  ])
  const availableLocales = Array.from(
    new Set(
      product.variants
        .filter((v) => !editionId || v.edition_id === editionId)
        .map((v) => v.locale),
    ),
  )
  const localeOptions: [string, string][] = availableLocales.map((code) => [
    code,
    formatLocaleLabel(localeMap[code] || code),
  ])

  const mediaTypes = Array.from(
    new Set(
      product.variants
        .filter(
          (v) =>
            (!editionId || v.edition_id === editionId) &&
            (!locale || v.locale === locale),
        )
        .map((v) => v.media),
    ),
  )
  const mediaOptions: [string, string][] = (mediaTypes.length ? mediaTypes : (["online"] as Media[])).map(
    (m) => [m, m === "offline" ? t("detail.mediaOffline") : t("detail.mediaOnline")],
  )

  const archPool = product.variants.filter(
    (v) =>
      (!editionId || v.edition_id === editionId) &&
      (!locale || v.locale === locale) &&
      v.media === media,
  )
  const allowedArches = Array.from(
    new Set(archPool.flatMap((v) => allowedArchitecturesForVariant(v))),
  )
  const archOptions: [string, string][] = (
    allowedArches.length ? allowedArches : (["x64"] as InstallArchitecture[])
  ).map((a) => [a, a === "x86" ? t("detail.arch32") : t("detail.arch64")])

  const currentEditionLabel =
    editionOptions.find(([k]) => k === (editionId || product.editions[0]?.id))?.[1] ?? ""

  const isInstalled = Boolean(observedProduct)
  const isActivated = observedProduct?.license === "confirmed"

  let primaryLabel = t("detail.download")
  if (isInstalled)
    primaryLabel = isActivated
      ? t("activation.reactivate")
      : t("detail.activateOffice")
  else if (matchingJob?.phase === "completed") primaryLabel = t("detail.install")
  else if (matchingJob?.phase === "downloading" || matchingJob?.phase === "queued")
    primaryLabel = t("detail.viewDownload")
  else if (matchingJob?.phase === "paused") primaryLabel = t("detail.resume")
  else if (matchingJob?.phase === "restartRequired") primaryLabel = t("detail.restart")

  const handlePrimary = async () => {
    if (isInstalled) {
      await runOfficeActivation()
      return
    }
    if (!activeVariant) return

    if (matchingJob?.phase === "completed") {
      setInstallingNow(true)
      try {
        await installDownloadJob(matchingJob.id, Boolean(conflict))
      } finally {
        setInstallingNow(false)
      }
    } else if (matchingJob?.phase === "downloading" || matchingJob?.phase === "queued") {
      navigate("/downloads")
    } else if (matchingJob?.phase === "paused") {
      await resumeDownloadJob(matchingJob.id)
    } else if (matchingJob?.phase === "restartRequired") {
      await restartDownloadJob(matchingJob.id)
    } else {
      await startDownloadJob(activeVariant.id, effectiveArch)
    }
  }

  const pageError = downloadsError || activationError
  const knownPct =
    matchingJob &&
    matchingJob.totalBytes !== null &&
    matchingJob.totalBytes > 0
      ? Math.min(100, Math.floor((matchingJob.downloadedBytes / matchingJob.totalBytes) * 100))
      : null

  const downloadDone = isInstalled || matchingJob?.phase === "completed"
  const installDone = isInstalled
  const activateDone = isActivated
  const steps = [
    {
      num: 1,
      title: t("detail.stepDownloadTitle"),
      body: t("detail.stepDownloadBody"),
      state: downloadDone
        ? ("done" as const)
        : matchingJob && matchingJob.phase !== "cancelled"
          ? ("active" as const)
          : ("active" as const),
    },
    {
      num: 2,
      title: t("detail.stepInstallTitle"),
      body: t("detail.stepInstallBody"),
      state: installDone
        ? ("done" as const)
        : downloadDone
          ? ("active" as const)
          : ("pending" as const),
    },
    {
      num: 3,
      title: t("detail.stepActivateTitle"),
      body: t("detail.stepActivateBody"),
      state: activateDone
        ? ("done" as const)
        : installDone
          ? ("active" as const)
          : ("pending" as const),
    },
  ]

  return (
    <div className="page">
      <section className={`detail-banner cover-${product.icon}`}>
        <div>
          <span>
            {product.kind === "suite" ? t("detail.suiteLabel") : t("detail.appLabel")}
          </span>
          <h1>{product.title}</h1>
          <p>{product.subtitle}</p>
        </div>
        <ProductIcon name={product.icon} />
      </section>

      {pageError && (
        <Alert variant="destructive" className="mb-6">
          <WarningCircleIcon />
          <AlertTitle>{t("status.failed")}</AlertTitle>
          <AlertDescription>{pageError}</AlertDescription>
        </Alert>
      )}

      <div className="detail-layout">
        <section>
          <div className="section-heading">
            <h2>{isInstalled ? t("detail.openAppNote") : t("detail.prepareDownload")}</h2>
            <ProductStatusBadge productId={product.id} scope="detail" />
          </div>

          {!isInstalled && (
            <>
              <FieldGroup>
                <Choice
                  label={t("detail.language")}
                  value={locale || defaultLocale}
                  onChange={setLocale}
                  options={localeOptions}
                />
              </FieldGroup>

              <Collapsible className="advanced-options">
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm">
                    {`${t("detail.advancedOptions")} (${currentEditionLabel}, ${effectiveArch === "x64" ? "64 bits" : "32 bits"}, .${media === "offline" ? "img" : "exe"})`}
                    <CaretDownIcon data-icon="inline-end" />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <FieldGroup className="choice-grid">
                    <Choice
                      label={t("detail.edition")}
                      value={editionId || product.editions[0]?.id || ""}
                      onChange={setEditionId}
                      options={editionOptions}
                    />
                    <Choice
                      label={t("detail.architecture")}
                      value={effectiveArch}
                      onChange={(v) => setArch(v as InstallArchitecture)}
                      options={archOptions}
                    />
                    <Choice
                      label={t("detail.fileType")}
                      value={media}
                      onChange={(v) => setMedia(v as Media)}
                      options={mediaOptions}
                    />
                  </FieldGroup>
                </CollapsibleContent>
              </Collapsible>
            </>
          )}

          {conflict && !isInstalled && (
            <Alert variant="destructive" className="mt-4">
              <WarningCircleIcon />
              <AlertTitle>{t("detail.conflictTitle")}</AlertTitle>
              <AlertDescription>
                <p>{conflict.reason}</p>
                <div className="conflict-actions">
                  <Button variant="outline" size="sm" onClick={openAppsSettings}>
                    {t("detail.openWindowsApps")}
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}

          <div className="install-action">
            <Button
              size="lg"
              variant={isInstalled && isActivated ? "secondary" : "default"}
              onClick={handlePrimary}
              disabled={
                installingNow ||
                activatingTarget === "office" ||
                (!isInstalled && !activeVariant)
              }
            >
              {isInstalled && !isActivated && (
                <KeyIcon data-icon="inline-start" />
              )}
              {!isInstalled && <DownloadSimpleIcon data-icon="inline-start" />}
              {activatingTarget === "office" ? t("detail.activating") : primaryLabel}
            </Button>
            {!isInstalled && (
              <Button variant="outline" size="lg" asChild>
                <Link to="/downloads">{t("detail.viewDownloads")}</Link>
              </Button>
            )}
          </div>

          {!isInstalled &&
            matchingJob &&
            (matchingJob.phase === "downloading" || matchingJob.phase === "queued") && (
              <div className="inline-progress">
                <Progress
                  value={knownPct ?? undefined}
                  aria-label={product.title}
                />
                <span>
                  {knownPct !== null
                    ? `${knownPct}% (${formatBytes(matchingJob.downloadedBytes)} / ${formatBytes(matchingJob.totalBytes!)})`
                    : `${formatBytes(matchingJob.downloadedBytes)} (${t("downloads.unknownTotal")})`}
                </span>
              </div>
            )}

          {isInstalled ? (
            <p className="detail-hint">{t("detail.officeScopeHint")}</p>
          ) : (
            <p className="detail-hint">
              {media === "offline" ? t("detail.offlineHint") : t("detail.onlineHint")}
            </p>
          )}

          <Separator />

          <section className="included">
            <h2>{t("detail.includedApps")}</h2>
            <div className="app-list">
              {product.apps.map((app) => (
                <div key={app.key}>
                  <ProductIcon name={app.icon} />
                  <span>{app.label}</span>
                </div>
              ))}
            </div>
          </section>
        </section>

        <aside>
          <Card className="steps-card">
            <CardHeader>
              <CardTitle>{t("detail.stepsTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="stepper">
                {steps.map((step) => (
                  <li
                    key={step.num}
                    data-state={step.state}
                    aria-current={step.state === "active" ? "step" : undefined}
                  >
                    <span className="stepper-marker" aria-hidden="true">
                      {step.state === "done" ? <CheckIcon weight="bold" /> : step.num}
                    </span>
                    <div className="stepper-copy">
                      <strong>{step.title}</strong>
                      <span>{step.body}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}
