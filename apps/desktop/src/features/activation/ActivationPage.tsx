import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  MonitorIcon,
  ShieldCheckIcon,
  WarningCircleIcon,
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
import { ExternalLink } from "@/components/ExternalLink"
import { ProductIcon } from "@/components/ProductStatusBadge"
import { useI18n } from "@/app/i18n"
import { useAppStore } from "@/app/store"
import { formatProductTitle } from "@/features/catalog/model"

export default function ActivationPage() {
  const { t } = useI18n()
  const {
    catalogView,
    inventory,
    operations,
    diagnostic,
    provenance,
    runningDiagnostics,
    activatingTarget,
    activationError,
    runDiagnostics,
    runOfficeActivation,
    runWindowsActivation,
  } = useAppStore()

  const snapshot = catalogView?.snapshot
  const installedOffice = inventory.products.filter(
    (p) => p.installation === "confirmed" && !p.includedInSuite,
  )
  const officeConfirmed =
    diagnostic?.officeLicense === "confirmed" ||
    diagnostic?.methodEvidence.ohookDetected === true ||
    (installedOffice.length > 0 &&
      installedOffice.every((p) => p.license === "confirmed"))
  const officeUnknown =
    !officeConfirmed && (!diagnostic || diagnostic.officeLicense === "unknown")
  const officeBadge = officeConfirmed
    ? t("status.activated")
    : officeUnknown
      ? t("status.unconfirmed")
      : t("status.needsActivation")

  const winConfirmed = diagnostic?.windowsLicense === "confirmed"
  const winUnknown =
    !winConfirmed && (!diagnostic || diagnostic.windowsLicense === "unknown")
  const winBadge = winConfirmed
    ? t("status.activated")
    : winUnknown
      ? t("status.unconfirmed")
      : t("status.needsActivation")

  const hasUnobserved = operations.some(
    (op) => op.processOutcome === "unobservedAfterExit",
  )

  return (
    <div className="page">
      <div className="intro">
        <div>
          <h1>{t("activation.title")}</h1>
        </div>
        <Button
          variant="outline"
          disabled={runningDiagnostics}
          onClick={runDiagnostics}
        >
          <ArrowClockwiseIcon data-icon="inline-start" />
          {runningDiagnostics ? t("activation.checking") : t("activation.recheck")}
        </Button>
      </div>

      {activationError && (
        <Alert variant="destructive" className="mb-5">
          <WarningCircleIcon />
          <AlertTitle>{t("status.failed")}</AlertTitle>
          <AlertDescription>{activationError}</AlertDescription>
        </Alert>
      )}

      {hasUnobserved && (
        <Alert className="mb-5">
          <WarningCircleIcon />
          <AlertDescription>{t("activation.unobservedNote")}</AlertDescription>
        </Alert>
      )}

      <div className="activation-grid">
        <Card>
          <CardHeader>
            <div className="activation-product">
              <ProductIcon name="office" />
              <div>
                <CardTitle>{t("activation.officeTitle")}</CardTitle>
                <CardDescription>{t("activation.officeSubtitle")}</CardDescription>
              </div>
            </div>
            <CardAction>
              <Badge variant={officeConfirmed ? "secondary" : "outline"}>
                {officeBadge}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            {installedOffice.length > 0 ? (
              <div className="detected-list">
                {installedOffice.map((obs) => {
                  const prod = snapshot?.products[obs.productId]
                  const label = prod
                    ? formatProductTitle(prod)
                    : obs.sku ?? obs.productId
                  return (
                    <div key={`${obs.productId}-${obs.sku ?? ""}`}>
                      <CheckCircleIcon />
                      <span>{label}</span>
                      <span>
                        {obs.architecture === "x86" ? "32 bits" : "64 bits"}
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="muted-note">{t("activation.officeEmpty")}</p>
            )}

            {installedOffice.length > 0 && officeUnknown ? (
              <div className="unknown-box">{t("activation.unknownGuidance")}</div>
            ) : (
              <p className="detail-hint">{t("activation.officeScopeNote")}</p>
            )}
          </CardContent>
          <CardFooter>
            <Button
              variant={officeConfirmed ? "secondary" : "default"}
              disabled={activatingTarget !== null}
              onClick={runOfficeActivation}
            >
              {!officeConfirmed && <ShieldCheckIcon data-icon="inline-start" />}
              {activatingTarget === "office"
                ? t("activation.checking")
                : officeConfirmed
                  ? t("activation.reactivate")
                  : t("activation.activateOffice")}
            </Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <div className="activation-product">
              <ProductIcon name="windows" />
              <div>
                <CardTitle>{t("activation.windowsTitle")}</CardTitle>
                <CardDescription>
                  {inventory.windows?.productName ?? t("activation.windowsUnknown")}
                </CardDescription>
              </div>
            </div>
            <CardAction>
              <Badge variant={winConfirmed ? "secondary" : "outline"}>
                {winBadge}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <div className="detected-list">
              <div>
                <MonitorIcon />
                <span>{t("activation.windowsSystemRow")}</span>
                <span>{inventory.windows?.editionId ?? ""}</span>
              </div>
            </div>
            {winUnknown && (
              <div className="unknown-box">{t("activation.windowsUnknownGuidance")}</div>
            )}
          </CardContent>
          <CardFooter>
            <Button
              variant={winConfirmed ? "secondary" : "default"}
              disabled={activatingTarget !== null}
              onClick={runWindowsActivation}
            >
              {!winConfirmed && <ShieldCheckIcon data-icon="inline-start" />}
              {activatingTarget === "windows"
                ? t("activation.checking")
                : winConfirmed
                  ? t("activation.reactivate")
                  : t("activation.activateWindows")}
            </Button>
          </CardFooter>
        </Card>
      </div>

      {provenance.length > 0 && (
        <div className="upstream-links">
          {provenance.map((art) => (
            <ExternalLink
              key={art.artifactId}
              href={`https://github.com/${art.repository}`}
            >
              <span>{`${art.repository} (${art.license})`}</span>
              <ArrowSquareOutIcon />
            </ExternalLink>
          ))}
        </div>
      )}
    </div>
  )
}
