import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { AppRoot } from "@/App"
import { createMockClient, makeCatalogView } from "./mock-client"

describe("Catalog and Product Detail contracts", () => {
  it("identifies the current installation step without making steps interactive", async () => {
    render(<AppRoot client={createMockClient()} initialRoute="/product/office-2024" />)

    const current = await screen.findByRole("listitem", { current: "step" })
    expect(current).toHaveTextContent("Descarregar")
    expect(screen.getAllByRole("listitem", { current: "step" })).toHaveLength(1)
    expect(screen.queryByRole("button", { name: /Instalador oficial Microsoft/i })).not.toBeInTheDocument()
  })

  it("renders real catalog without slogan or middle dots and retains cache on refresh failure", async () => {
    const client = createMockClient({
      getCatalog: vi.fn(async () => makeCatalogView("Falha temporária de rede")),
    })
    render(<AppRoot client={client} initialRoute="/catalog" />)

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Office 2024" })).toBeInTheDocument()
    })
    expect(screen.getByText("Visio 2024")).toBeInTheDocument()
    expect(screen.queryByText(/Office e Windows, à mão/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/·/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Última verificação/i)).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Detalhes técnicos/i })).not.toBeInTheDocument()
    expect(screen.queryByText("Fonte pública Massgrave")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Fonte pública Massgrave" })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "Pacotes Office" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Minimizar" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Maximizar" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Fechar" })).toBeInTheDocument()
    expect(screen.getByText(/Falha temporária de rede/)).toBeInTheDocument()
  })

  it("exposes Windows Apps button on conflict when another edition is installed and keeps variant choice", async () => {
    const user = userEvent.setup()
    const client = createMockClient({
      getInventory: vi.fn(async () => ({
        observedAt: 100,
        products: [
          {
            productId: "office/365",
            editionId: "office/365/o365proplusretail/retail",
            sku: "O365ProPlusRetail",
            architecture: "x64",
            locale: "pt-pt",
            installPath: "C:\\Program Files\\Microsoft Office",
            packageVersion: "16.0.17928.20156",
            versionToReport: "16.0.17928.20114",
            includedInSuite: null,
            installation: "confirmed",
            license: "confirmed",
            evidence: ["HKLM\\C2R"],
          },
        ],
        windows: null,
      })),
      listDownloads: vi.fn(async () => [
        {
          id: "dl-done",
          variantId: "v-online-pt-x64",
          productId: "office-2024",
          editionId: "office-2024-proplus",
          installArchitecture: "x64",
          variant: makeCatalogView().snapshot!.variants["v-online-pt-x64"],
          catalogRevision: makeCatalogView().snapshot!.source,
          jobDir: "job-dl-done",
          fileName: "OfficeSetup.exe",
          phase: "completed",
          downloadedBytes: 100,
          totalBytes: 100,
          bytesPerSec: null,
          etag: null,
          lastModified: null,
          error: null,
          createdAt: 100,
          updatedAt: 100,
        },
      ]),
      checkInstallConflict: vi.fn(async () => ({
        reason: "Conflito Office detetado",
        installedSkus: ["O365ProPlusRetail"],
        installedArchitecture: "x64",
      })),
    })

    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    // Pre-install conflict warning shows direct button for Windows Apps without observed alert box
    await waitFor(() => {
      expect(screen.getByText("Conflito Office detetado")).toBeInTheDocument()
    })
    expect(screen.queryByText(/Instalação observada neste PC/)).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Abrir Aplicações do Windows" }))
    expect(client.openWindowsAppsSettings).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole("combobox", { name: "Idioma" }))
    await user.click(await screen.findByRole("option", { name: "English" }))
    expect(screen.getByRole("combobox", { name: "Idioma" })).toHaveTextContent("English")
  })

  it("keeps Edition/Architecture/Media inside Opções avançadas and persists dual offline x86 choice", async () => {
    const user = userEvent.setup()
    const client = createMockClient()
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Office 2024" })).toBeInTheDocument()
    })

    // Opções avançadas collapsed initially
    expect(screen.queryByText("Tipo de ficheiro")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /Opções avançadas/i }))
    expect(screen.getByText("Tipo de ficheiro")).toBeInTheDocument()

    await user.click(screen.getByRole("combobox", { name: "Tipo de ficheiro" }))
    await user.click(await screen.findByRole("option", { name: /Imagem offline/i }))

    await user.click(screen.getByRole("combobox", { name: "Arquitetura" }))
    await user.click(await screen.findByRole("option", { name: /32 bits/i }))

    await user.click(screen.getByRole("button", { name: /Descarregar/i }))
    expect(client.startDownload).toHaveBeenCalledWith("v-offline-pt-dual", "x86")
  })

  it("navigates to slashed product ids from Library, hides download form when installed, keeps real app names, and locks single-option selects", async () => {
    const user = userEvent.setup()
    const view = makeCatalogView()
    const snap = view.snapshot!
    snap.locales["pt-pt"] = "Portuguese (Portugal) [pt-PT]"
    snap.products["office/365"] = { id: "office/365", family: "Office", generation: "365" }
    snap.editions["office/365/o365proplusretail/retail"] = {
      id: "office/365/o365proplusretail/retail",
      product_id: "office/365",
      sku: "O365ProPlusRetail",
      channel: "Retail",
      included_apps: ["Word", "Excel"],
      locales: ["pt-pt"],
    }
    snap.variants["v-o365-pt-x64"] = {
      id: "v-o365-pt-x64",
      edition_id: "office/365/o365proplusretail/retail",
      locale: "pt-pt",
      architecture: "x64",
      media: "online",
      url: "https://c2rsetup.officeapps.live.com/c2r/download.aspx?ProductreleaseID=O365ProPlusRetail",
      source_sha256: "a".repeat(64),
    }

    snap.products["visio/365"] = { id: "visio/365", family: "Visio", generation: "365" }
    snap.editions["visio/365/visioproretail/retail"] = {
      id: "visio/365/visioproretail/retail",
      product_id: "visio/365",
      sku: "VisioProRetail",
      channel: "Retail",
      included_apps: ["Visio", "OneDrive"],
      locales: ["pt-pt"],
    }
    snap.variants["v-visio365-pt-x64"] = {
      id: "v-visio365-pt-x64",
      edition_id: "visio/365/visioproretail/retail",
      locale: "pt-pt",
      architecture: "x64",
      media: "online",
      url: "https://c2rsetup.officeapps.live.com/c2r/download.aspx?ProductreleaseID=VisioProRetail",
      source_sha256: "a".repeat(64),
    }

    snap.products["word/2013"] = { id: "word/2013", family: "Word", generation: "2013" }
    snap.editions["word/2013/wordretail/retail"] = {
      id: "word/2013/wordretail/retail",
      product_id: "word/2013",
      sku: "WordRetail",
      channel: "Retail",
      included_apps: ["Word"],
      locales: ["pt-pt"],
    }
    snap.variants["v-word13-pt-x64"] = {
      id: "v-word13-pt-x64",
      edition_id: "word/2013/wordretail/retail",
      locale: "pt-pt",
      architecture: "x64",
      media: "online",
      url: "https://c2rsetup.officeapps.live.com/c2r/download.aspx?ProductreleaseID=WordRetail",
      source_sha256: "a".repeat(64),
    }

    const client = createMockClient({
      getCatalog: vi.fn(async () => view),
      listDownloads: vi.fn(async () => [
        {
          id: "dl-visio",
          variantId: "v-visio365-pt-x64",
          productId: "visio/365",
          editionId: "visio/365/visioproretail/retail",
          installArchitecture: "x64",
          variant: snap.variants["v-visio365-pt-x64"],
          catalogRevision: snap.source,
          jobDir: "job-dl-visio",
          fileName: "OfficeSetup.exe",
          phase: "completed",
          downloadedBytes: 100,
          totalBytes: 100,
          bytesPerSec: null,
          etag: null,
          lastModified: null,
          error: null,
          createdAt: 100,
          updatedAt: 100,
        },
      ]),
      getInventory: vi.fn(async () => ({
        observedAt: 100,
        products: [
          {
            productId: "office/365",
            editionId: "office/365/o365proplusretail/retail",
            sku: "O365ProPlusRetail",
            architecture: "x64",
            locale: "pt-pt",
            installPath: "C:\\Program Files\\Microsoft Office",
            packageVersion: "16.0.20625.20108",
            versionToReport: "16.0.20625.20108",
            includedInSuite: null,
            installation: "confirmed",
            license: "confirmed",
            evidence: ["HKLM\\C2R: O365ProPlusRetail"],
          },
          {
            productId: "word/2013",
            editionId: null,
            sku: null,
            architecture: "x64",
            locale: "pt-pt",
            installPath: "C:\\Program Files\\Microsoft Office",
            packageVersion: "16.0.20625.20108",
            versionToReport: "16.0.20625.20108",
            includedInSuite: "O365ProPlusRetail",
            installation: "confirmed",
            license: "confirmed",
            evidence: ["Incluído na suite O365ProPlusRetail"],
          },
        ],
        windows: null,
      })),
    })

    render(<AppRoot client={client} initialRoute="/activation" />)

    // Active download must NOT add Visio 365 to Biblioteca before installation
    const libLink = await screen.findByRole("link", { name: "Office 365" })
    expect(screen.queryByRole("link", { name: /Visio 365/i })).not.toBeInTheDocument()

    await user.click(libLink)
    expect(await screen.findByRole("heading", { name: "Office 365" })).toBeInTheDocument()
    expect(screen.queryByText("Preparar o download")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Reativar" })).toBeInTheDocument()

    // Catalog shows "Instalado" only for installed suite (never "Ativado" or "Word 2013"),
    // and classifies Visio 365 / Publisher 2021 under "Aplicações" (not "Pacotes Office")
    await user.click(screen.getByRole("link", { name: "Catálogo" }))
    expect(await screen.findByText("Instalado")).toBeInTheDocument()
    expect(screen.queryByText("Ativado")).not.toBeInTheDocument()

    await user.click(screen.getByRole("tab", { name: "Pacotes Office" }))
    expect(screen.queryByRole("link", { name: "Visio 365" })).not.toBeInTheDocument()
    await user.click(screen.getByRole("tab", { name: "Aplicações" }))

    const visioLinks = await screen.findAllByRole("link", { name: "Visio 365" })
    await user.click(visioLinks[0])
    expect(await screen.findByRole("heading", { name: "Visio 365" })).toBeInTheDocument()
    expect(screen.getByText("OneDrive")).toBeInTheDocument()
    expect(screen.queryByText(/^office$/i)).not.toBeInTheDocument()

    const langCombo = screen.getByRole("combobox", { name: "Idioma" })
    expect(langCombo).toHaveTextContent("Portuguese (Portugal)")
    expect(langCombo).not.toHaveTextContent("[pt-PT]")
    expect(langCombo).toBeDisabled()

    expect(existsSync(resolve(process.cwd(), "public/products/publisher.svg"))).toBe(true)
    expect(existsSync(resolve(process.cwd(), "public/products/onedrive.svg"))).toBe(true)
  })
})
