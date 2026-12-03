import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
} from "react"
import { Link, NavLink, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom"
import {
  DownloadSimpleIcon,
  GridFourIcon,
  KeyIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { ProductIcon } from "@/components/ProductStatusBadge"
import { ExternalLink } from "@/components/ExternalLink"
import { WindowControls, toggleWindowMaximize } from "@/components/WindowControls"
import { useI18n } from "@/app/i18n"
import { useAppStore } from "@/app/store"
import { buildCatalogProducts } from "@/features/catalog/model"

const CatalogPage = lazy(() => import("@/features/catalog/CatalogPage"))
const ProductPage = lazy(() => import("@/features/catalog/ProductPage"))
const DownloadsPage = lazy(() => import("@/features/downloads/DownloadsPage"))
const ActivationPage = lazy(() => import("@/features/activation/ActivationPage"))
const SettingsPage = lazy(() => import("@/features/settings/SettingsPage"))

function DetailRoute() {
  const params = useParams()
  const id = params["*"] ?? params.id ?? ""
  return <ProductPage key={id} />
}

function Navigation() {
  const { t } = useI18n()
  const { catalogView, inventory } = useAppStore()
  const location = useLocation()
  const lastCatalogPath = useRef("/catalog")
  const catalogTarget =
    location.pathname === "/catalog" ? location.pathname + location.search : lastCatalogPath.current

  useEffect(() => {
    if (location.pathname === "/catalog") {
      lastCatalogPath.current = location.pathname + location.search
    }
  }, [location.pathname, location.search])

  const catalogProducts = useMemo(
    () => buildCatalogProducts(catalogView?.snapshot ?? null),
    [catalogView?.snapshot],
  )

  const libraryItems = useMemo(() => {
    const ids = new Set<string>()
    for (const obs of inventory.products) {
      if (obs.installation === "confirmed" && !obs.includedInSuite) {
        ids.add(obs.productId)
      }
    }

    return Array.from(ids).map((id) => {
      const cat = catalogProducts.find((p) => p.id === id)
      const obs = inventory.products.find(
        (p) => p.productId === id && p.installation === "confirmed",
      )
      const needsActivation = Boolean(obs && obs.license !== "confirmed")
      const fallbackTitle = obs?.sku ?? id.replace(/^sku:/, "")
      return {
        id,
        title: cat?.title ?? fallbackTitle,
        targetPath: cat ? `/product/${id}` : "/activation",
        icon: cat?.icon ?? "office",
        needsActivation,
      }
    })
  }, [catalogProducts, inventory])

  const entries = [
    { path: "/catalog", label: t("nav.catalog"), Icon: GridFourIcon },
    { path: "/downloads", label: t("nav.downloads"), Icon: DownloadSimpleIcon },
    { path: "/activation", label: t("nav.activation"), Icon: KeyIcon },
  ]

  const smallSymbol = "/massdesk-symbol-small.svg"

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader
        data-tauri-drag-region
        className="brand-header group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0"
      >
        <Link
          className="brand group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
          to={catalogTarget}
          aria-label={`MassDesk, ${t("nav.catalog")}`}
        >
          <img className="brand-symbol" src={smallSymbol} alt="" aria-hidden="true" />
          <span className="brand-wordmark group-data-[collapsible=icon]:hidden">MassDesk</span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="side-menu">
              {entries.map(({ path, label, Icon }) => (
                <SidebarMenuItem key={path}>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === path}
                    tooltip={label}
                    className="side-btn group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0"
                  >
                    <NavLink to={path === "/catalog" ? catalogTarget : path} aria-label={label}>
                      <Icon />
                      <span className="group-data-[collapsible=icon]:hidden">{label}</span>
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {libraryItems.length > 0 && (
          <SidebarGroup className="library">
            <SidebarGroupLabel className="library-label">{t("nav.library")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="side-menu">
                {libraryItems.map((item) => {
                  const statusText = item.needsActivation ? t("status.needsActivation") : ""
                  const accessibleName = statusText ? `${item.title} (${statusText})` : item.title

                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname === item.targetPath}
                        tooltip={accessibleName}
                        className="side-btn group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0"
                      >
                        <Link
                          to={item.targetPath}
                          state={{ catalogPath: catalogTarget }}
                          className="library-item"
                          aria-label={accessibleName}
                        >
                          <ProductIcon name={item.icon} />
                          <span className="group-data-[collapsible=icon]:hidden truncate">
                            {item.title}
                          </span>
                          {item.needsActivation && (
                            <Badge
                              variant="outline"
                              className="library-status group-data-[collapsible=icon]:hidden"
                            >
                              {t("status.needsActivation")}
                            </Badge>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="side-footer">
        <SidebarMenu className="side-menu">
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={location.pathname === "/settings"}
              tooltip={t("nav.settings")}
              className="side-btn group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0"
            >
              <Link to="/settings" aria-label={t("nav.settings")}>
                <SlidersHorizontalIcon />
                <span className="group-data-[collapsible=icon]:hidden">{t("nav.settings")}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function Header() {
  const { t } = useI18n()

  return (
    <header className="app-header">
      <div className="header-leading">
        <SidebarTrigger aria-label={t("nav.toggleSidebar")} label={t("nav.toggleSidebar")} />
      </div>
      <div className="header-drag" data-tauri-drag-region onDoubleClick={toggleWindowMaximize} />
      <WindowControls />
    </header>
  )
}

export function Shell() {
  const { t } = useI18n()
  const { jobs } = useAppStore()
  const activeCount = jobs.filter((j) => j.phase === "downloading" || j.phase === "queued").length
  const pausedCount = jobs.filter((j) => j.phase === "paused").length
  const completedCount = jobs.filter((j) => j.phase === "completed").length
  const footerStatusText =
    activeCount > 0
      ? t(activeCount === 1 ? "status.activeDownloadsCount" : "status.activeDownloadsPlural", {
          count: activeCount,
        })
      : pausedCount > 0
        ? t(pausedCount === 1 ? "status.pausedDownloadsCount" : "status.pausedDownloadsPlural", {
            count: pausedCount,
          })
        : completedCount > 0
          ? t(
              completedCount === 1
                ? "status.completedDownloadsCount"
                : "status.completedDownloadsPlural",
              { count: completedCount },
            )
          : t("status.noActiveDownloads")
  const contentRef = useRef<HTMLElement>(null)
  const catalogScroll = useRef(0)
  const location = useLocation()

  useLayoutEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = location.pathname === "/catalog" ? catalogScroll.current : 0
    }
  }, [location.pathname])

  return (
    <SidebarProvider
      style={{ "--sidebar-width": "224px" } as CSSProperties}
      onDragStartCapture={(event) => {
        if ((event.target as Element).closest("a, img")) event.preventDefault()
      }}
    >
      <Navigation />
      <SidebarInset>
        <Header />
        <main
          ref={contentRef}
          className="app-content"
          onScroll={(event) => {
            if (location.pathname === "/catalog") {
              catalogScroll.current = event.currentTarget.scrollTop
            }
          }}
        >
          <Suspense
            fallback={
              <div className="page">
                <Skeleton className="h-8 w-48 mb-6" />
                <Skeleton className="h-44 w-full" />
              </div>
            }
          >
            <Routes>
              <Route path="/catalog" element={<CatalogPage />} />
              <Route path="/product/*" element={<DetailRoute />} />
              <Route path="/downloads" element={<DownloadsPage />} />
              <Route path="/activation" element={<ActivationPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/catalog" replace />} />
            </Routes>
          </Suspense>
        </main>
        <footer className="app-status">
          <Link to="/downloads" className="footer-status-pill">
            <span>{footerStatusText}</span>
          </Link>
          <span className="footer-credit">
            <span>{t("status.madeByPrefix")}</span>
            <ExternalLink href="https://github.com/jauzin23" className="footer-author-link">
              jauzin23
            </ExternalLink>
          </span>
        </footer>
      </SidebarInset>
    </SidebarProvider>
  )
}
