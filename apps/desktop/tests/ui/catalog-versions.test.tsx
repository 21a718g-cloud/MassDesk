import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { AppRoot } from "@/App"
import { createMockClient } from "./mock-client"
import { installedProduct, makeMultiVersionCatalog } from "./catalog-fixtures"

describe("Product version selection", () => {
  it("keeps keyboard focus while moving between versions", async () => {
    const user = userEvent.setup()
    const client = createMockClient({ getCatalog: vi.fn(async () => makeMultiVersionCatalog()) })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)
    const current = await screen.findByRole("radio", { name: "2024", exact: true }, { timeout: 5000 })
    current.focus()
    await user.keyboard("{ArrowRight}")
    expect(await screen.findByRole("heading", { name: "Office 2021" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "2021", exact: true })).toHaveFocus()
    await user.keyboard("{ArrowLeft}")
    expect(await screen.findByRole("heading", { name: "Office 2024" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "2024", exact: true })).toHaveFocus()
  })

  it("shows only apps included in the selected edition", async () => {
    const user = userEvent.setup()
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
    const client = createMockClient({ getCatalog: vi.fn(async () => view) })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await user.click(
      await screen.findByRole("button", { name: /Opções avançadas/ }, { timeout: 5000 }),
    )
    await user.click(screen.getByRole("combobox", { name: "Edição" }))
    await user.click(screen.getByRole("option", { name: "Home & Student", exact: true }))
    expect(screen.getByText("Word", { exact: true })).toBeInTheDocument()
    expect(screen.queryByText("Excel", { exact: true })).not.toBeInTheDocument()
    expect(screen.queryByText("PowerPoint", { exact: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Descarregar", exact: true }))
    expect(client.startDownload).toHaveBeenCalledWith("home-student-pt", "x64")
  })

  it("keeps the language when changing a version and downloads the chosen product", async () => {
    const user = userEvent.setup()
    const view = makeMultiVersionCatalog()
    const client = createMockClient({ getCatalog: vi.fn(async () => view) })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await screen.findByRole("group", { name: "Versão" }, { timeout: 5000 })
    await user.click(screen.getByRole("combobox", { name: "Idioma" }))
    await user.click(screen.getByRole("option", { name: "English", exact: true }))
    await user.click(screen.getByRole("radio", { name: "2021", exact: true }))

    expect(await screen.findByRole("heading", { name: "Office 2021" })).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Idioma" })).toHaveTextContent("English")
    expect(screen.queryByText("PowerPoint")).not.toBeInTheDocument()
    expect(client.startDownload).not.toHaveBeenCalled()
    await user.click(screen.getByRole("button", { name: "Descarregar", exact: true }))
    expect(client.startDownload).toHaveBeenCalledWith("office/2021/v-online-en-x64", "x64")
  })

  it("retains an available offline 32-bit choice across versions", async () => {
    const user = userEvent.setup()
    const view = makeMultiVersionCatalog()
    const client = createMockClient({ getCatalog: vi.fn(async () => view) })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await screen.findByRole("group", { name: "Versão" }, { timeout: 5000 })
    await user.click(screen.getByRole("button", { name: /Opções avançadas/ }))
    await user.click(screen.getByRole("radio", { name: /Imagem offline/ }))
    await user.click(screen.getByRole("radio", { name: /32 bits/ }))
    await user.click(screen.getByRole("radio", { name: "2021", exact: true }))

    await user.click(await screen.findByRole("button", { name: "Opções avançadas", exact: true }))
    expect(screen.getByRole("radio", { name: /32 bits/ })).toBeChecked()
    expect(screen.getByRole("radio", { name: /Imagem offline/ })).toBeChecked()
    await user.click(screen.getByRole("button", { name: "Descarregar", exact: true }))
    expect(client.startDownload).toHaveBeenCalledWith("office/2021/v-offline-pt-dual", "x86")
  })

  it("shows the actual fallback format when the next version lacks the previous format", async () => {
    const user = userEvent.setup()
    const view = makeMultiVersionCatalog()
    delete view.snapshot!.variants["office/365/v-offline-pt-dual"]
    const client = createMockClient({ getCatalog: vi.fn(async () => view) })
    render(<AppRoot client={client} initialRoute="/product/office-2024" />)

    await screen.findByRole("group", { name: "Versão" }, { timeout: 5000 })
    await user.click(screen.getByRole("button", { name: /Opções avançadas/ }))
    await user.click(screen.getByRole("radio", { name: /Imagem offline/ }))
    await user.click(screen.getByRole("radio", { name: "365", exact: true }))

    await user.click(await screen.findByRole("button", { name: "Opções avançadas", exact: true }))
    expect(screen.getByText("64 bits (x64)")).toBeInTheDocument()
    expect(screen.getByText("Instalador online (.exe)")).toBeInTheDocument()
    expect(screen.queryByRole("radio", { name: /Imagem offline/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Descarregar", exact: true }))
    expect(client.startDownload).toHaveBeenCalledWith("office/365/v-online-pt-x64", "x64")
  })

  it("keeps installation state specific to the selected version", async () => {
    const user = userEvent.setup()
    const view = makeMultiVersionCatalog()
    const client = createMockClient({
      getCatalog: vi.fn(async () => view),
      getInventory: vi.fn(async () => ({
        observedAt: 100,
        products: [installedProduct("office/365")],
        windows: null,
      })),
    })
    render(<AppRoot client={client} initialRoute="/product/office/365" />)

    expect(
      await screen.findByRole("button", { name: "Reativar" }, { timeout: 5000 }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("radio", { name: "2024", exact: true }))
    expect(await screen.findByRole("heading", { name: "Office 2024" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Descarregar", exact: true })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Reativar" })).not.toBeInTheDocument()
  })
})
