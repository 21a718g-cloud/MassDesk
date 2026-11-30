import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { AppRoot } from "@/App"
import { createMockClient } from "./mock-client"

describe("Settings page contracts", () => {
  it("switches language between pt-PT and en and triggers native folder picker", async () => {
    const user = userEvent.setup()
    const client = createMockClient({
      chooseDownloadsFolder: vi.fn(async () => ({
        theme: "dark",
        language: "pt-PT",
        downloadsDir: "D:\\MassDeskDownloads",
        customDownloadsOverride: true,
      })),
    })

    render(<AppRoot client={client} initialRoute="/settings" />)

    expect(await screen.findByRole("heading", { name: "Definições" })).toBeInTheDocument()
    expect(
      screen.queryByText(/Os dados e transferências ficam por defeito em AppData/i),
    ).not.toBeInTheDocument()
    expect(screen.getByText("Feito por")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "jauzin23" })).toHaveAttribute(
      "href",
      "https://github.com/jauzin23",
    )

    await user.click(screen.getByRole("button", { name: "Alterar pasta" }))
    await waitFor(() => {
      expect(screen.getByText("D:\\MassDeskDownloads")).toBeInTheDocument()
    })
    expect(screen.getByText("Destino externo")).toBeInTheDocument()

    await user.click(screen.getByRole("combobox", { name: "Idioma" }))
    await user.click(await screen.findByRole("option", { name: "English" }))

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument()
    })
    expect(screen.getByText("Made by")).toBeInTheDocument()
    expect(client.setPreferences).toHaveBeenCalledWith("dark", "en")

    await user.click(screen.getByRole("link", { name: /No active downloads/i }))
    expect(await screen.findByRole("heading", { name: "Downloads" })).toBeInTheDocument()
  })
})
