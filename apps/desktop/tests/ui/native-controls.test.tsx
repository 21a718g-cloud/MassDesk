import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { AppRoot } from "@/App"
import { createMockClient } from "./mock-client"

describe("Desktop controls", () => {
  it("keeps internal links clickable without native URL dragging", async () => {
    render(<AppRoot client={createMockClient()} initialRoute="/catalog" />)
    const link = await screen.findByRole("link", { name: "Catálogo", exact: true })
    expect(fireEvent.dragStart(link)).toBe(false)
  })

  it("shows a single edition and language as text", async () => {
    render(<AppRoot client={createMockClient()} initialRoute="/product/visio-2024" />)
    fireEvent.click(await screen.findByRole("button", { name: /Opções avançadas/ }, { timeout: 5000 }))
    expect(screen.queryByRole("combobox", { name: "Edição" })).not.toBeInTheDocument()
    expect(screen.queryByRole("combobox", { name: "Idioma" })).not.toBeInTheDocument()
    expect(screen.getAllByText("Visio Professional").length).toBeGreaterThan(0)
    expect(screen.getByText("Portuguese (Portugal)")).toBeInTheDocument()
  })
})
