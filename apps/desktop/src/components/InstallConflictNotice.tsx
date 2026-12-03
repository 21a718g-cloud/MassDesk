import type { ReactNode } from "react"
import { WarningIcon } from "@phosphor-icons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useI18n } from "@/app/i18n"
import type { InstallConflict } from "@/lib/contracts"

export function InstallConflictNotice({ conflict, children }: { conflict: InstallConflict; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <Alert className="install-conflict">
      <WarningIcon aria-hidden="true" />
      <AlertTitle>{t("detail.conflictTitle")}</AlertTitle>
      <AlertDescription>
        <p>{t("detail.conflictReasons." + conflict.reason)}</p>
        <div className="conflict-actions">{children}</div>
      </AlertDescription>
    </Alert>
  )
}
