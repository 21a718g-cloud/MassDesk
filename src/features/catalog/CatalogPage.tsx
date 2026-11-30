import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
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
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { AnimatedFilterTabs } from "@/components/AnimatedFilterTabs"
import { ExternalLink } from "@/components/ExternalLink"
import { ProductIcon, ProductStatusBadge } from "@/components/ProductStatusBadge"
import { useI18n } from "@/app/i18n"
import { useAppStore } from "@/app/store"
import { buildCatalogProducts } from "./model"

export default function CatalogPage() {
  const { t } = useI18n()
  const {
    loading,
    catalogView,
    refreshingCatalog,
    catalogError,
    refreshCatalogNow,
  } = useAppStore()
  const [query, setQuery] = useState("")
  const [kind, setKind] = useState<"all" | "suite" | "app">("all")

  const heroRef = useRef<HTMLElement | null>(null)
  const [heroActive, setHeroActive] = useState(true)

  useEffect(() => {
    let inView = true
    let focused = document.hasFocus()
    let visible = !document.hidden

    const sync = () => setHeroActive(inView && focused && visible)

    const onVisibility = () => {
      visible = !document.hidden
      sync()
    }
    const onFocus = () => {
      focused = true
      sync()
    }
    const onBlur = () => {
      focused = false
      sync()
    }

    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("focus", onFocus)
    window.addEventListener("blur", onBlur)

    let observer: IntersectionObserver | null = null
    if (heroRef.current && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        (entries) => {
          inView = entries[0]?.isIntersecting ?? true
          sync()
        },
        { threshold: 0.1 },
      )
      observer.observe(heroRef.current)
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener("blur", onBlur)
      observer?.disconnect()
    }
  }, [])

  const products = useMemo(
    () => buildCatalogProducts(catalogView?.snapshot ?? null),
    [catalogView?.snapshot],
  )

  const featured = useMemo(
    () =>
      products.find((p) => p.id.includes("office-2024")) ??
      products.find((p) => p.kind === "suite") ??
      products[0] ??
      null,
    [products],
  )

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products.filter(
      (p) =>
        (kind === "all" || kind === p.kind) &&
        (!q || `${p.title} ${p.subtitle}`.toLowerCase().includes(q)),
    )
  }, [products, kind, query])

  const sourceError = catalogError || catalogView?.source.error || null

  return (
    <div className="page">
      <div className="intro">
        <div>
          <h1>{t("catalog.title")}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="catalog-search"
            aria-label={t("catalog.searchLabel")}
            placeholder={t("catalog.searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={refreshingCatalog}
            onClick={refreshCatalogNow}
          >
            <ArrowClockwiseIcon data-icon="inline-start" />
            {refreshingCatalog ? t("catalog.refreshing") : t("catalog.refreshAction")}
          </Button>
        </div>
      </div>

      {sourceError && (
        <Alert className="mb-5">
          <WarningCircleIcon />
          <AlertTitle>{t("catalog.cacheWarningTitle")}</AlertTitle>
          <AlertDescription>{sourceError}</AlertDescription>
        </Alert>
      )}

      {loading && (
        <div className="product-grid" aria-busy="true">
          {[1, 2, 3].map((k) => (
            <Card key={k}>
              <Skeleton className="h-32 w-full rounded-none" />
              <CardHeader>
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-28" />
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      {!loading && products.length > 0 && (
        <div className="section-toolbar">
          <AnimatedFilterTabs
            value={kind}
            onValueChange={setKind}
            ariaLabel={t("catalog.filterLabel")}
            options={[
              { value: "all", label: t("catalog.filterAll") },
              { value: "suite", label: t("catalog.filterSuites") },
              { value: "app", label: t("catalog.filterApps") },
            ]}
          />
          <Button variant="ghost" size="icon-sm" asChild>
            <ExternalLink
              href="https://massgrave.dev/office_c2r_links"
              aria-label={t("catalog.sourceLink")}
              title={t("catalog.sourceLink")}
            >
              <ArrowSquareOutIcon />
            </ExternalLink>
          </Button>
        </div>
      )}

      {!loading && featured && !query && kind === "all" && (
        <section
          ref={heroRef}
          className="feature-banner"
          data-ambient-paused={!heroActive ? "true" : "false"}
        >
          <div className="hero-ambient-bg" aria-hidden="true" />
          <div className="feature-copy">
            <span>{t("catalog.heroLabel")}</span>
            <h2>{featured.title}</h2>
            <p>{t("catalog.heroDescription")}</p>
            <Button asChild>
              <Link to={`/product/${featured.id}`}>
                {t("catalog.heroAction", { title: featured.title })}
              </Link>
            </Button>
          </div>
          <div className="feature-art" aria-hidden="true">
            <div className="art-tile art-office">
              <ProductIcon name="office" />
            </div>
            <div className="art-tile art-word">
              <ProductIcon name="word" />
            </div>
            <div className="art-tile art-excel">
              <ProductIcon name="excel" />
            </div>
            <div className="art-tile art-powerpoint">
              <ProductIcon name="powerpoint" />
            </div>
          </div>
        </section>
      )}

      {!loading && products.length > 0 && (
        <div className="product-grid">
          {results.map((p) => (
            <Card key={p.id}>
              <Link
                className={`product-cover cover-${p.icon} ${p.id.includes("365") ? "cover-365" : ""}`}
                to={`/product/${p.id}`}
                aria-label={p.title}
              >
                <ProductIcon name={p.icon} />
                <span>{p.year}</span>
                <div className="cover-apps" aria-hidden="true">
                  {p.apps.slice(0, 3).map((a) => (
                    <ProductIcon key={a.key} name={a.icon} />
                  ))}
                </div>
              </Link>
              <CardHeader>
                <CardTitle>
                  <Link to={`/product/${p.id}`}>{p.title}</Link>
                </CardTitle>
                <CardDescription>{p.subtitle}</CardDescription>
              </CardHeader>
              <CardContent>
                <ProductStatusBadge productId={p.id} scope="catalog" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!loading && products.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("catalog.unavailableTitle")}</EmptyTitle>
            <EmptyDescription>{t("catalog.unavailableDescription")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={refreshCatalogNow} disabled={refreshingCatalog}>
              {t("catalog.refreshAction")}
            </Button>
          </EmptyContent>
        </Empty>
      )}

      {!loading && products.length > 0 && results.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("catalog.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("catalog.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setKind("all")
              }}
            >
              {t("catalog.clearFilters")}
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </div>
  )
}
