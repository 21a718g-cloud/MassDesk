import { render, screen, fireEvent } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import App from "@/App"

describe("MassDesk website interactive prototype", () => {
  it("switches language between pt-PT and en across hero, header, and html lang", () => {
    render(<App initialLocale="pt" />)

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Office e Windows, sem complicação/i,
      })
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe("pt-PT")
    expect(
      screen.getByAltText(/Janela da aplicação MassDesk em português/i)
    ).toHaveAttribute("src", "/showcase/massdesk-catalog-dark-pt.png")

    const langButtons = screen.getAllByRole("button", { name: /Switch language/i })
    fireEvent.click(langButtons[0])

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Office and Windows, made simple/i,
      })
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe("en")
    expect(
      screen.getByAltText(/MassDesk application window in English/i)
    ).toHaveAttribute("src", "/showcase/massdesk-catalog-dark-en.png")
  })

  it("enforces exclusive single-open behavior on FAQ accordion items", () => {
    render(<App initialLocale="pt" />)

    const firstQ = screen.getByRole("button", {
      name: /O MassDesk altera ficheiros do Massgrave/i,
    })
    const secondQ = screen.getByRole("button", {
      name: /Preciso de instalar o programa no Windows/i,
    })

    expect(firstQ).toHaveAttribute("aria-expanded", "true")
    expect(secondQ).toHaveAttribute("aria-expanded", "false")

    fireEvent.click(secondQ)

    expect(firstQ).toHaveAttribute("aria-expanded", "false")
    expect(secondQ).toHaveAttribute("aria-expanded", "true")
  })

  it("updates active point when selecting items in SourcesSplit", () => {
    render(<App initialLocale="pt" />)

    const c2rBtn = screen.getByRole("button", {
      name: /Instaladores da Microsoft/i,
    })
    const masBtn = screen.getByRole("button", {
      name: /Ativação com os scripts/i,
    })

    expect(c2rBtn).toHaveAttribute("aria-expanded", "true")
    expect(masBtn).toHaveAttribute("aria-expanded", "false")

    fireEvent.click(masBtn)

    expect(c2rBtn).toHaveAttribute("aria-expanded", "false")
    expect(masBtn).toHaveAttribute("aria-expanded", "true")
    expect(
      screen.getByText(/Massgrave disponibiliza e mantém publicamente/i)
    ).toBeInTheDocument()
  })

  it("starts the direct executable download when clicking primary download button", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null)
    render(<App initialLocale="pt" />)

    const downloadBtn = screen.getByRole("button", {
      name: /Transferir o executável/i,
    })

    fireEvent.click(downloadBtn)

    expect(openSpy).toHaveBeenCalledWith(
      "https://github.com/jauzin23/MassDesk/releases/latest/download/MassDesk.exe",
      "_blank",
      "noopener,noreferrer"
    )
    openSpy.mockRestore()
  })

  it("shows SmartScreen guidance in the FAQ accordion", () => {
    render(<App initialLocale="pt" />)

    const smartScreenQ = screen.getByRole("button", {
      name: /aviso de segurança ao abrir o programa/i,
    })
    fireEvent.click(smartScreenQ)

    expect(smartScreenQ).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByText(/Mais informações/i)).toBeInTheDocument()
  })

  it("opens and closes the mobile navigation drawer with button and Escape key", () => {
    render(<App initialLocale="pt" />)

    const menuToggle = screen.getByRole("button", {
      name: /Abrir menu de navegação/i,
    })
    expect(menuToggle).toHaveAttribute("aria-expanded", "false")

    fireEvent.click(menuToggle)
    expect(menuToggle).toHaveAttribute("aria-expanded", "true")
    expect(
      screen.getByRole("button", { name: /Fechar menu de navegação/i })
    ).toBeInTheDocument()

    fireEvent.keyDown(window, { key: "Escape" })
    expect(
      screen.getByRole("button", { name: /Abrir menu de navegação/i })
    ).toHaveAttribute("aria-expanded", "false")
  })
})
