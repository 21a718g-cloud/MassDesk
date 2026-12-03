import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { AppRoot } from "@/App"
import type { DownloadJob } from "@/lib/contracts"
import { createMockClient } from "./mock-client"
import { installedProduct, makeMultiVersionCatalog } from "./catalog-fixtures"

describe("Catalog edge cases", () => {
  it("retains offline language and architecture using another destination edition", async () => {
    const user = userEvent.setup()
    const view = makeMultiVersionCatalog()
    const snapshot = view.snapshot!
    snapshot.editions = {
      basic: {
        ...snapshot.editions["office/365/proplus/retail"]!,
        id: "basic",
        sku: "O365AppsBasicRetail",
      },
      ...snapshot.editions,
    }
    snapshot.variants["basic-en"] = {
      ...snapshot.variants["office/365/v-online-en-x64"]!,
      id: "basic-en",
      edition_id: "basic",
    }
    snapshot.variants["offline-en"] = {
      ...snapshot.variants["v-offline-pt-dual"]!,
      id: "offline-en",
      locale: "en-us",
    }
    snapshot.variants["365-offline-en"] = {
      ...snapshot.variants["offline-en"]!,
      id: "365-offline-en",
      edition_id: "office/365/proplus/retail",
    }
    const client = createMockClient({ getCatalog: vi.fn(async () => view) })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await user.click(await screen.findByRole("combobox", { name: "Idioma" }, { timeout: 5000 }))
    await user.click(screen.getByRole("option", { name: "English", exact: true }))
    await user.click(screen.getByRole("button", { name: /Opções avançadas/ }))
    await user.click(screen.getByRole("radio", { name: /Imagem offline/ }))
    await user.click(screen.getByRole("radio", { name: /32 bits/ }))
    await user.click(screen.getByRole("radio", { name: "365", exact: true }))

    expect(await screen.findByRole("heading", { name: "Office 365" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Opções avançadas", exact: true }))
    expect(screen.getByRole("radio", { name: /32 bits/ })).toBeChecked()
    expect(screen.getByRole("radio", { name: /Imagem offline/ })).toBeChecked()
    await user.click(screen.getByRole("button", { name: "Descarregar", exact: true }))
    expect(client.startDownload).toHaveBeenCalledWith("365-offline-en", "x86")
  }, 10_000)

  it("offers download for an app that is only included in an Office installation", async () => {
    const view = makeMultiVersionCatalog()
    const snapshot = view.snapshot!
    snapshot.products["word/2024"] = { id: "word/2024", family: "Word", generation: "2024" }
    snapshot.editions["word-edition"] = {
      id: "word-edition",
      product_id: "word/2024",
      sku: "Word2024Retail",
      channel: "retail",
      included_apps: ["Word"],
      locales: ["pt-pt"],
    }
    snapshot.variants["word-variant"] = {
      ...snapshot.variants["v-online-pt-x64"]!,
      id: "word-variant",
      edition_id: "word-edition",
    }
    const client = createMockClient({
      getCatalog: vi.fn(async () => view),
      getInventory: vi.fn(async () => ({
        observedAt: 100,
        products: [installedProduct("word/2024", { includedInSuite: "O365ProPlusRetail" })],
        windows: null,
      })),
    })
    render(<AppRoot client={client} initialRoute="/product/word/2024" />)

    await screen.findByRole("group", { name: "Versão" }, { timeout: 5000 })
    expect(screen.getByRole("button", { name: "Descarregar", exact: true })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Reativar" })).not.toBeInTheDocument()
  })

  it("shows the confirmed installed edition instead of the first catalog edition", async () => {
    const view = makeMultiVersionCatalog()
    const snapshot = view.snapshot!
    snapshot.editions["home-student"] = {
      ...snapshot.editions["office-2024-proplus"]!,
      id: "home-student",
      sku: "HomeStudent2024Retail",
      included_apps: ["Word"],
    }
    snapshot.variants["home-student-pt"] = {
      ...snapshot.variants["v-online-pt-x64"]!,
      id: "home-student-pt",
      edition_id: "home-student",
    }
    const client = createMockClient({
      getCatalog: vi.fn(async () => view),
      getInventory: vi.fn(async () => ({
        observedAt: 100,
        products: [
          installedProduct("office-2024", {
            editionId: "home-student",
            sku: "HomeStudent2024Retail",
          }),
        ],
        windows: null,
      })),
    })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await screen.findByRole("button", { name: "Reativar" }, { timeout: 5000 })
    expect(screen.getByText("Home & Student", { exact: true })).toBeInTheDocument()
    expect(screen.getByText("Word", { exact: true })).toBeInTheDocument()
    expect(screen.queryByText("Excel", { exact: true })).not.toBeInTheDocument()
  })

  it("does not invent included apps when the installed edition cannot be identified", async () => {
    const client = createMockClient({
      getCatalog: vi.fn(async () => makeMultiVersionCatalog()),
      getInventory: vi.fn(async () => ({
        observedAt: 100,
        products: [installedProduct("office-2024")],
        windows: null,
      })),
    })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await screen.findByRole("button", { name: "Reativar" }, { timeout: 5000 })
    expect(screen.queryByText("Word", { exact: true })).not.toBeInTheDocument()
    expect(screen.getByText(/Edição instalada não identificada/)).toBeInTheDocument()
  })

  it.each([
    { phase: "paused" as const, label: "Em pausa" },
    { phase: "completed" as const, label: "Pronto a instalar" },
  ])(
    "retains a $phase download with its specific version on the product card",
    async ({ phase, label }) => {
      const user = userEvent.setup()
      const view = makeMultiVersionCatalog()
      const variant = view.snapshot!.variants["office/2021/v-online-pt-x64"]!
      const job: DownloadJob = {
        id: "job-2021",
        variantId: variant.id,
        productId: "office/2021",
        editionId: variant.edition_id,
        installArchitecture: "x64",
        variant,
        catalogRevision: view.snapshot!.source,
        jobDir: "job-2021",
        fileName: "OfficeSetup.exe",
        phase,
        downloadedBytes: 100,
        totalBytes: 100,
        bytesPerSec: null,
        etag: null,
        lastModified: null,
        error: null,
        createdAt: 100,
        updatedAt: 100,
      }
      const client = createMockClient({
        getCatalog: vi.fn(async () => view),
        listDownloads: vi.fn(async () => [job]),
      })
      render(<AppRoot client={client} initialRoute="/catalog" />)

      const card = await screen.findByRole(
        "article",
        { name: "Office", exact: true },
        { timeout: 5000 },
      )
      const transfer = within(card).getByRole("link", { name: new RegExp("Office 2021.*" + label) })
      expect(transfer).toHaveAttribute("href", "/downloads")
      expect(transfer).not.toHaveTextContent("Office 2021")
      await user.click(transfer)
      expect(
        await screen.findByRole("heading", { name: "Transferências", exact: true }),
      ).toBeInTheDocument()
    },
  )
})
