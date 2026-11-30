import {
  FolderOpenIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldGroup } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useI18n, type Language } from "@/app/i18n"
import { useAppStore } from "@/app/store"

export default function SettingsPage() {
  const { language, t } = useI18n()
  const {
    preferences,
    settingsError,
    updatePreferences,
    pickDownloadsFolder,
    resetDownloadsFolderPref,
    cleanupDownloads,
  } = useAppStore()

  return (
    <div className="page settings-page">
      <div className="intro">
        <div>
          <h1>{t("settings.title")}</h1>
          <p>{t("settings.subtitle")}</p>
        </div>
      </div>

      {settingsError && (
        <Alert variant="destructive" className="mb-5">
          <WarningCircleIcon />
          <AlertTitle>{t("status.failed")}</AlertTitle>
          <AlertDescription>{settingsError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.languageLabel")}</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <Select
                value={language}
                onValueChange={(val) =>
                  updatePreferences("dark", val as Language)
                }
              >
                <SelectTrigger className="w-full" aria-label={t("settings.languageLabel")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="pt-PT">Português (Portugal)</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.storageTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="settings-path">
            <FolderOpenIcon />
            <code>
              {preferences?.downloadsDir ?? "%LOCALAPPDATA%\\MassDesk\\Downloads"}
            </code>
            {preferences?.customDownloadsOverride && (
              <Badge variant="outline">{t("settings.customDestinationBadge")}</Badge>
            )}
            <Button variant="outline" size="sm" onClick={pickDownloadsFolder}>
              {t("settings.changeFolder")}
            </Button>
            {preferences?.customDownloadsOverride && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetDownloadsFolderPref}
              >
                {t("settings.resetFolder")}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={cleanupDownloads}>
              {t("settings.cleanNow")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
