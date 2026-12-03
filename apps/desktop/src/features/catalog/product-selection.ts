import type { Edition, InstallArchitecture, Media, Variant } from "@/lib/contracts"
import { resolveBestVariant, type CatalogProductItem } from "./model"

type SelectionPreferences = {
  editionId: string
  locale: string
  architecture: InstallArchitecture
  media: Media
}

type ProductSelection = {
  edition: Edition | null
  variant: Variant | null
  installArchitecture: InstallArchitecture
}

export function resolveProductSelection(
  product: CatalogProductItem,
  preferences: SelectionPreferences,
): ProductSelection {
  const available = product.editions.filter((edition) =>
    product.variants.some((variant) => variant.edition_id === edition.id),
  )
  const explicit = available.find((edition) => edition.id === preferences.editionId)
  let best: ProductSelection = {
    edition: null,
    variant: null,
    installArchitecture: preferences.architecture,
  }
  let bestScore = -1
  for (const edition of explicit ? [explicit] : available) {
    const selection = resolveBestVariant(
      product.variants,
      edition.id,
      preferences.locale,
      preferences.architecture,
      preferences.media,
    )
    if (!selection.variant) continue
    // Keep language first, then media and architecture when choosing a destination edition.
    const score =
      (selection.variant.locale === preferences.locale ? 4 : 0) +
      (selection.variant.media === preferences.media ? 2 : 0) +
      (selection.installArchitecture === preferences.architecture ? 1 : 0) +
      (/^(?:O365)?ProPlus/i.test(edition.sku) ? 0.5 : 0)
    if (score > bestScore) {
      best = { ...selection, edition }
      bestScore = score
    }
  }
  return best
}
