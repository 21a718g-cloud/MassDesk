import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { AppRoot } from "@/App"
import { createMockClient } from "./mock-client"
import { installedProduct, makeMultiVersionCatalog } from "./catalog-fixtures"

describe("Browsing product families", () => {
  it("explains a blocked connection while keeping the cached catalog usable", async () => {
    const view = makeMultiVersionCatalog()
    view.source.error = "catalog request failed: error sending request for url (https://massgrave.dev/office_c2r_links)"
    const client = createMockClient({ getCatalog: vi.fn(async () => view) })
    render(<AppRoot client={client} initialRoute="/catalog" />)

    const alert = await screen.findByRole("alert", {}, { timeout: 5000 })
    expect(alert).toHaveTextContent("A rede pode estar a bloquear a ligação")
    expect(alert).not.toHaveTextContent("error sending request")
    expect(screen.getByRole("link", { name: "Office", exact: true })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Atualizar catálogo" })).toBeEnabled()
  })

  it("keeps the Office 365 highlight visible while searching and filtering", async () => {
    const user = userEvent.setup()
    const client = createMockClient({ getCatalog: vi.fn(async () => makeMultiVersionCatalog()) })
    render(<AppRoot client={client} initialRoute="/catalog" />)
    const highlight = await screen.findByRole("region", { name: "Office 365", exact: true }, { timeout: 5000 })
    expect(within(highlight).getByRole("link", { name: "Ver Office 365" })).toHaveAttribute("href", "/product/office/365")
    await user.type(screen.getByRole("searchbox", { name: "Pesquisar produtos" }), "Visio")
    expect(highlight).toBeVisible()
    await user.click(screen.getByRole("button", { name: "Aplicações", exact: true }))
    expect(highlight).toBeVisible()
    await user.click(screen.getByRole("button", { name: "Pacotes Office", exact: true }))
    expect(highlight).toBeVisible()
  })

  it("keeps search and filters when returning through the sidebar", async () => {
    const user = userEvent.setup()
    const client = createMockClient({ getCatalog: vi.fn(async () => makeMultiVersionCatalog()) })
    render(<AppRoot client={client} initialRoute="/catalog" />)

    await user.type(
      await screen.findByRole("searchbox", { name: "Pesquisar produtos" }, { timeout: 5000 }),
      "Office 2021",
    )
    await user.click(screen.getByRole("button", { name: "Pacotes Office" }))
    await user.click(screen.getByRole("link", { name: "Office", exact: true }))
    await screen.findByRole("heading", { name: "Office 2021" })
    await user.click(screen.getByRole("link", { name: "Catálogo", exact: true }))

    expect(await screen.findByRole("searchbox", { name: "Pesquisar produtos" })).toHaveValue(
      "Office 2021",
    )
    expect(screen.getByRole("button", { name: "Pacotes Office" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  it("shows one card per product and opens the installed version", async () => {
    const user = userEvent.setup()
    const view = makeMultiVersionCatalog()
    const client = createMockClient({
      getCatalog: vi.fn(async () => view),
      getInventory: vi.fn(async () => ({
        observedAt: 100,
        products: [installedProduct("office/2021")],
        windows: null,
      })),
    })
    render(<AppRoot client={client} initialRoute="/catalog" />)

    await screen.findByRole("group", { name: "Tipo de produto" }, { timeout: 5000 })
    expect(screen.getAllByRole("heading", { name: "Office", exact: true })).toHaveLength(1)
    const card = screen.getByRole("article", { name: "Office", exact: true })
    expect(within(card).getByText("Instalado")).toBeInTheDocument()
    expect(within(card).getByText("Office 2021")).toBeInTheDocument()
    expect(screen.queryByText(/Professional Plus/)).not.toBeInTheDocument()
    await user.click(within(card).getByRole("link", { name: "Office", exact: true }))
    expect(await screen.findByRole("heading", { name: "Office 2021" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "2021", exact: true })).toBeChecked()
  })

  it("opens a searched version even when a sibling is installed", async () => {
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
    render(<AppRoot client={client} initialRoute="/catalog" />)

    await user.type(
      await screen.findByRole("searchbox", { name: "Pesquisar produtos" }, { timeout: 5000 }),
      "Office 2021",
    )
    expect(screen.queryByRole("link", { name: "Visio", exact: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole("link", { name: "Office", exact: true }))
    expect(await screen.findByRole("heading", { name: "Office 2021" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Descarregar", exact: true })).toBeInTheDocument()
    expect(screen.queryByText("Ativado")).not.toBeInTheDocument()
  })

  it("clears a search with no results and retains products on refresh failure", async () => {
    const user = userEvent.setup()
    const view = makeMultiVersionCatalog()
    const client = createMockClient({
      getCatalog: vi.fn(async () => view),
      refreshCatalog: vi.fn(async () => {
        throw new Error("Sem ligação")
      }),
    })
    render(<AppRoot client={client} initialRoute="/catalog" />)

    await user.type(
      await screen.findByRole("searchbox", { name: "Pesquisar produtos" }, { timeout: 5000 }),
      "inexistente",
    )
    expect(screen.getByText("Nenhum produto encontrado")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }))
    expect(screen.getByRole("link", { name: "Office", exact: true })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Atualizar catálogo" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem ligação")
    expect(screen.getByRole("link", { name: "Office", exact: true })).toBeInTheDocument()
  })

  it("restores the search and selected filter when returning from a product", async () => {
    const user = userEvent.setup()
    const client = createMockClient({ getCatalog: vi.fn(async () => makeMultiVersionCatalog()) })
    render(<AppRoot client={client} initialRoute="/catalog" />)

    const search = await screen.findByRole(
      "searchbox",
      { name: "Pesquisar produtos" },
      { timeout: 5000 },
    )
    await user.type(search, "Office 2021")
    await user.click(screen.getByRole("button", { name: "Pacotes Office" }))
    await user.click(screen.getByRole("link", { name: "Office", exact: true }))
    await user.click(await screen.findByRole("link", { name: "Voltar ao catálogo" }))
    expect(screen.getByRole("searchbox", { name: "Pesquisar produtos" })).toHaveValue("Office 2021")
    expect(screen.getByRole("button", { name: "Pacotes Office" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.queryByRole("link", { name: "Visio", exact: true })).not.toBeInTheDocument()
  })
})
