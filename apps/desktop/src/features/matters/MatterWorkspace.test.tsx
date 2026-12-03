// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { App } from "../../App"
import { capabilityChannel } from "../../../shared/channels"
import { createFakeBridge } from "../../test/fakeBridge"

afterEach(() => {
  cleanup()
})

describe("Step 4: MatterWorkspace, Documents, Editor and ReviewTables features", () => {
  it("handles documents draft/import/history/export and knowledge status inside a matter", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    const matterBtn = await screen.findByRole("button", { name: /Acme v Beta.*acme-v-beta/ })
    fireEvent.click(matterBtn)
    await screen.findByRole("button", { name: "Files & Documents" })

    fireEvent.click(screen.getByRole("button", { name: "Files & Documents" }))
    await screen.findByText("Motion.docx")
    fireEvent.click(screen.getByRole("button", { name: "History" }))
    await screen.findByText(/Versions: Motion\.docx/)

    fireEvent.change(screen.getByPlaceholderText("New draft title"), { target: { value: "Written Submissions" } })
    fireEvent.click(screen.getByRole("button", { name: "+ New draft" }))

    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("document.register"))).toBe(true)
      expect(calls.some((call) => call.channel === "editor:open")).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: "Files & Documents" }))
    fireEvent.click(screen.getByRole("button", { name: "Import file…" }))
    await waitFor(() => {
      expect(calls.filter((call) => call.channel === capabilityChannel("document.register"))).toHaveLength(2)
    })

    await waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: "Files & Documents" }))
      fireEvent.click(screen.getByRole("button", { name: "PDF" }))
      expect(calls.some((call) => call.channel === capabilityChannel("document.exportPdf"))).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: "Knowledge" }))
    fireEvent.click(screen.getByRole("button", { name: "Check index status" }))
    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("knowledge.status"))).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: "Overview" }))
    fireEvent.click(screen.getByRole("button", { name: "CaseManager" }))
    await screen.findByText(/Signed on Jan 1/)
    fireEvent.click(screen.getByRole("button", { name: "Propose summary" }))
    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("memory.propose"))).toBe(true)
    })
  })

  it("creates, edits rows, and approves review tables", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    const matterBtn = await screen.findByRole("button", { name: /Acme v Beta.*acme-v-beta/ })
    fireEvent.click(matterBtn)
    await screen.findByRole("button", { name: "Review Tables" })
    fireEvent.click(screen.getByRole("button", { name: "Review Tables" }))

    await screen.findByText("Diligence grid")
    fireEvent.change(screen.getByPlaceholderText("Table title"), { target: { value: "Closing checklist" } })
    fireEvent.click(screen.getByRole("button", { name: "Create table" }))
    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("reviewTable.create"))).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: "Add row" }))
    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("reviewTable.addRow"))).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: "Approve table (owner)" }))
    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("reviewTable.approve"))).toBe(true)
    })
  })
})
