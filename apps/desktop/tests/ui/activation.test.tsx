import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { AppRoot } from "@/App"
import { createMockClient } from "./mock-client"
import type { Change, Inventory } from "@/lib/contracts"

describe("Activation and Library status contracts", () => {
  it("shows Por ativar in Library, keeps unknown diagnostics explicit, and updates when inventory changes", async () => {
    const user = userEvent.setup()
    let emitInventory: ((c: Change<Inventory>) => void) | undefined
    const client = createMockClient({
      getInventory: vi.fn(async () => ({
        observedAt: 1_700_000_000,
        products: [
          {
            productId: "office-2024",
            editionId: "office-2024-proplus",
            sku: "ProPlus2024Retail",
            architecture: "x64",
            locale: "pt-pt",
            installPath: "C:\\Program Files\\Microsoft Office",
            packageVersion: "16.0.17928.20156",
            versionToReport: "16.0.17928.20114",
            includedInSuite: null,
            installation: "confirmed",
            license: "unknown",
            evidence: ["HKLM\\C2R: ProPlus2024Retail"],
          },
        ],
        windows: {
          productName: "Windows 11 Pro",
          editionId: "Professional",
          displayVersion: "23H2",
          buildNumber: "22631",
        },
      })),
      getLatestDiagnostic: vi.fn(async () => ({
        id: "diag-1",
        artifactId: "cas-powershell",
        commit: "5d2f48b18af15719a289c3de860af87ce2063838",
        adapterVersion: 1,
        processOutcome: "exited",
        exitCode: 0,
        overallLicense: "unknown",
        windowsLicense: "unknown",
        officeLicense: "unknown",
        methodEvidence: {
          ohookDetected: false,
          hwidDetected: false,
          vnextDetected: false,
          notes: [],
        },
        installations: [],
        warnings: ["Formato desconhecido"],
        observedAt: 1_700_000_010,
        reportRef: "reports/cas-1.txt",
        rawExcerpt: "Unknown output",
      })),
      onInventoryChanged: vi.fn(async (cb) => {
        emitInventory = cb
        return () => {}
      }),
    })

    render(<AppRoot client={client} initialRoute="/activation" />)

    // Library badge shows "Por ativar"
    await waitFor(() => {
      expect(screen.getAllByText("Por ativar").length).toBeGreaterThan(0)
    })

    // Unknown diagnostic shows explicit Word manual guidance without false activated state
    expect(await screen.findByText(/Abre o Word/i)).toBeInTheDocument()
    expect(screen.getByText("Windows 11 Pro")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Detalhes técnicos/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Origem dos motores/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Estado observado do Office e do Windows neste computador/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/O Windows vai pedir permissão de Administrador antes de continuar/i)).not.toBeInTheDocument()

    // External inventory update changes Library status to Ativado
    emitInventory?.({
      revision: 1,
      timestamp: 1_700_000_200,
      data: {
        observedAt: 1_700_000_200,
        products: [
          {
            productId: "office-2024",
            editionId: "office-2024-proplus",
            sku: "ProPlus2024Retail",
            architecture: "x64",
            locale: "pt-pt",
            installPath: "C:\\Program Files\\Microsoft Office",
            packageVersion: "16.0.17928.20156",
            versionToReport: "16.0.17928.20114",
            includedInSuite: null,
            installation: "confirmed",
            license: "confirmed",
            evidence: ["Ohook"],
          },
        ],
        windows: {
          productName: "Windows 11 Pro",
          editionId: "Professional",
          displayVersion: "23H2",
          buildNumber: "22631",
        },
      },
    })

    await waitFor(() => {
      expect(screen.getByText("Ativado")).toBeInTheDocument()
    })
    expect(screen.getByRole("button", { name: "Reativar" })).toBeInTheDocument()
  })
})
