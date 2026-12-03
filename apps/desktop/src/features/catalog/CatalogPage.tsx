import { useMemo } from "react"
import { Link, useLocation, useSearchParams } from "react-router-dom"
import { ArrowClockwiseIcon, ArrowSquareOutIcon, WarningCircleIcon } from "@phosphor-icons/react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import { ProductIcon } from "@/components/ProductStatusBadge"
import { useI18n } from "@/app/i18n"
import { useAppStore } from "@/app/store"
import { buildCatalogProducts } from "./model"
import {
  groupCatalogProducts,
  searchCatalogGroups,
  selectInitialProduct,
  type CatalogKind,
} from "./catalog-groups"

export default function CatalogPage() {
  const { t } = useI18n()
  const {
    loading,
    catalogView,
    refreshingCatalog,
    catalogError,
    refreshCatalogNow,
    inventory,
    jobs,
  } = useAppStore()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const query = params.get("q") ?? ""
  const rawKind = params.get("kind")
  const kind: CatalogKind = rawKind === "suite" || rawKind === "app" ? rawKind : "all"
  const catalogPath = location.pathname + location.search

  const setFilters = (nextQuery: string, nextKind: CatalogKind) => {
    const next = new URLSearchParams(params)
    if (nextQuery) next.set("q", nextQuery)
    else next.delete("q")
    if (nextKind !== "all") next.set("kind", nextKind)
    else next.delete("kind")
    setParams(next, { replace: true })
  }

  const groups = useMemo(
    () => groupCatalogProducts(buildCatalogProducts(catalogView?.snapshot ?? null)),
    [catalogView?.snapshot],
  )
  const results = useMemo(() => searchCatalogGroups(groups, kind, query), [groups, kind, query])
  const office = groups.find((group) => group.key === "office")
  const featured = office?.products.find((product) => product.year === "365") ?? office?.products[0]
  const sourceError = catalogError || catalogView?.source.error || null
  const errorMessage = sourceError?.includes("catalog request failed:")
    ? t("catalog.connectionError")
    : sourceError

  return (
    <div className="page catalog-page">
      <div className="intro">
        <div>
          <h1>{t("catalog.title")}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={refreshingCatalog}
            onClick={refreshCatalogNow}
          >
            <ArrowClockwiseIcon data-icon="inline-start" aria-hidden="true" />
            {refreshingCatalog ? t("catalog.refreshing") : t("catalog.refreshAction")}
          </Button>
          <Button variant="ghost" size="icon-sm" asChild>
            <ExternalLink
              href="https://massgrave.dev/office_c2r_links"
              aria-label={t("catalog.sourceLink")}
              title={t("catalog.sourceLink")}
            >
              <ArrowSquareOutIcon aria-hidden="true" />
            </ExternalLink>
          </Button>
        </div>
      </div>

      {sourceError && (
        <Alert className="mb-5">
          <WarningCircleIcon />
          <AlertTitle>
            {t(catalogView?.snapshot ? "catalog.cacheWarningTitle" : "catalog.unavailableTitle")}
          </AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {loading && (
        <div className="product-grid" aria-busy="true">
          {[1, 2, 3].map((key) => (
            <Card key={key}>
              <CardHeader>
                <Skeleton className="h-12 w-12" />
                <Skeleton className="h-5 w-32" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-4 w-40" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!loading && groups.length > 0 && (
        <>
          {featured && (
            <section className="feature-banner" aria-labelledby="catalog-featured-title">
              <div className="hero-ambient-bg" />
              <div className="feature-copy">
                <h2 id="catalog-featured-title">{featured.title}</h2>
                <p>{t("catalog.heroDescription")}</p>
                <Button asChild size="sm">
                  <Link to={"/product/" + featured.id} state={{ catalogPath }}>
                    {t("catalog.heroAction", { title: featured.title })}
                  </Link>
                </Button>
              </div>
              <div className="feature-art" aria-hidden="true">
                <div className="art-tile art-office"><ProductIcon name="office" /></div>
                <div className="art-tile art-word"><ProductIcon name="word" /></div>
                <div className="art-tile art-excel"><ProductIcon name="excel" /></div>
                <div className="art-tile art-powerpoint"><ProductIcon name="powerpoint" /></div>
              </div>
            </section>
          )}
          <div className="catalog-toolbar">
            <Input
              className="catalog-search"
              type="search"
              aria-label={t("catalog.searchLabel")}
              placeholder={t("catalog.searchPlaceholder")}
              value={query}
              onChange={(event) => setFilters(event.target.value, kind)}
            />
            <AnimatedFilterTabs
              value={kind}
              onValueChange={(value) => setFilters(query, value)}
              ariaLabel={t("catalog.filterLabel")}
              options={[
                { value: "all", label: t("catalog.filterAll") },
                { value: "suite", label: t("catalog.filterSuites") },
                { value: "app", label: t("catalog.filterApps") },
              ]}
            />
          </div>
          <div className="product-grid">
            {results.map(({ group, matches }) => {
              const initial = selectInitialProduct(matches, inventory.products)
              if (!initial) return null
              const installed = group.products.filter((product) =>
                inventory.products.some(
                  (observed) =>
                    observed.productId === product.id &&
                    observed.installation === "confirmed" &&
                    !observed.includedInSuite,
                ),
              )
              const transfers = group.products.flatMap((product) => {
                const job = jobs.find(
                  (candidate) =>
                    candidate.productId === product.id && candidate.phase !== "cancelled",
                )
                return job ? [{ product, job }] : []
              })
              const titleId = "catalog-product-" + group.key
              return (
                <Card
                  key={group.key}
                  className="catalog-product-card"
                  role="article"
                  aria-labelledby={titleId}
                >
                  <div
                    className={`product-cover cover-${group.icon} ${initial.year === "365" ? "cover-365" : ""}`}
                    aria-hidden="true"
                  >
                    <ProductIcon name={group.icon} />
                    <span>{initial.year}</span>
                    <div className="cover-apps">
                      {initial.apps.slice(0, 3).map((app) => (
                        <ProductIcon key={app.key} name={app.icon} />
                      ))}
                    </div>
                  </div>
                  <CardHeader>
                    <div className="catalog-product-heading">
                      <CardTitle>
                        <h2 id={titleId}>
                          <Link
                            className="catalog-product-link"
                            to={"/product/" + initial.id}
                            state={{ catalogPath }}
                          >
                            {group.title}
                          </Link>
                        </h2>
                      </CardTitle>
                      {transfers.length > 0 && (
                        <div className="catalog-statuses">
                          {transfers.map(({ product, job }) => {
                            const status = job.phase === "completed"
                              ? "readyToInstall"
                              : job.phase === "queued" ? "downloading" : job.phase
                            const label = t("status." + status)
                            return (
                              <Link
                                key={product.id}
                                className="catalog-status"
                                to="/downloads"
                                aria-label={`${product.title} ${label}`}
                                title={`${product.title} — ${label}`}
                              >
                                <Badge variant={job.phase === "failed" ? "destructive" : "outline"}>
                                  {label}
                                </Badge>
                              </Link>
                            )
                          })}
                        </div>
                      )}
                    </div>
                    <CardDescription>{matches.map((product) => product.year).join(", ")}</CardDescription>
                  </CardHeader>
                  {installed.length > 0 && (
                    <CardContent>
                      <div className="catalog-installed">
                        <Badge variant="secondary">{t("status.installed")}</Badge>
                        <span>{installed.map((product) => product.title).join(", ")}</span>
                      </div>
                    </CardContent>
                  )}
                </Card>
              )
            })}
          </div>
        </>
      )}

      {!loading && groups.length === 0 && (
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

      {!loading && groups.length > 0 && results.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("catalog.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("catalog.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => setFilters("", "all")}>
              {t("catalog.clearFilters")}
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </div>
  )
}
