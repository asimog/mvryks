// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { App } from "../App"
import { AGENT_CHANNELS, capabilityChannel } from "../../shared/channels"
import { createFakeBridge } from "../test/fakeBridge"

afterEach(() => {
  cleanup()
})

describe("Step 4: AppShell, init gate, SSE events and area routing", () => {
  it("renders workspace init gate when uninitialized and bootstraps after init", async () => {
    const { bridge, calls } = createFakeBridge({ needsInit: true })
    render(<App bridge={bridge} />)

    await screen.findByText("Initialize workspace")
    fireEvent.click(screen.getByRole("button", { name: "Initialize" }))

    await screen.findByText("Test Chambers")
    expect(calls.some((call) => call.channel === capabilityChannel("workspace.init"))).toBe(true)
  })

  it("streams AG-UI SSE events into the matching chat scope and routes areas", async () => {
    const { bridge, calls, emitAgui } = createFakeBridge()
    render(<App bridge={bridge} />)

    await screen.findByText("What would you like to work on?")
    const input = screen.getByPlaceholderText("Ask Maverick...")
    fireEvent.change(input, { target: { value: "Check deadlines" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))

    await waitFor(() => {
      expect(calls.some((call) => call.channel === AGENT_CHANNELS.start)).toBe(true)
      expect(calls.some((call) => call.channel === AGENT_CHANNELS.submitRun)).toBe(true)
    })

    emitAgui({ type: "RUN_STARTED", assignmentId: "asg_1" })
    emitAgui({ type: "TEXT_MESSAGE_CONTENT", delta: "Three deadlines found.", assignmentId: "asg_1" })
    emitAgui({ type: "RUN_FINISHED", assignmentId: "asg_1" })

    await screen.findByText(/Three deadlines found\./)
    expect(screen.getByText("Agent: idle")).toBeTruthy()
  })

  it("opens editor from matter documents, handles postMessage dirty/save, and closes on matter switch", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    const matterBtn = await screen.findByRole("button", { name: /Acme v Beta.*acme-v-beta/ })
    fireEvent.click(matterBtn)
    await screen.findByRole("button", { name: "Files & Documents" })
    fireEvent.click(screen.getByRole("button", { name: "Files & Documents" }))
    await screen.findByText("Motion.docx")
    fireEvent.click(screen.getByRole("button", { name: "Edit" }))

    await screen.findByRole("button", { name: "Save version" })
    window.dispatchEvent(new MessageEvent("message", { data: { type: "mvryks-eo/dirty", doc: "tok_1", modified: true } }))
    await screen.findByText(/unsaved/)

    const bytes = new Uint8Array([1, 2, 3]).buffer
    window.dispatchEvent(new MessageEvent("message", { data: { type: "mvryks-eo/save-request", doc: "tok_1", bytes } }))

    await waitFor(() => {
      expect(calls.some((call) => call.channel === "editor:save")).toBe(true)
    })
    await screen.findByText(/v2/)

    fireEvent.click(screen.getByRole("button", { name: /Delta Matter.*delta-matter/ }))
    await waitFor(() => {
      expect(calls.some((call) => call.channel === "editor:close")).toBe(true)
    })
  })

  it("toggles Home scope checkboxes, switches actor, persists RightPane browser URL, and dismisses errors", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    await screen.findByText("What would you like to work on?")
    const checkbox = screen.getByLabelText("Acme v Beta")
    fireEvent.click(checkbox)
    expect((await screen.findAllByText("Scope: Acme v Beta")).length).toBeGreaterThanOrEqual(1)

    const actorSelect = screen.getByLabelText("Acting as")
    fireEvent.change(actorSelect, { target: { value: "owner" } })
    await waitFor(() => {
      expect(calls.filter((call) => call.channel === capabilityChannel("matter.list")).length).toBeGreaterThanOrEqual(2)
    })

    const matterBtn = await screen.findByRole("button", { name: /Acme v Beta.*acme-v-beta/ })
    fireEvent.click(matterBtn)
    await screen.findByText("Right pane")
    const rightPaneSelect = screen.getByDisplayValue("context")
    fireEvent.change(rightPaneSelect, { target: { value: "browser" } })
    const urlInput = await screen.findByPlaceholderText("https://...")
    fireEvent.change(urlInput, { target: { value: "https://example.org" } })

    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("workspaceSession.update"))).toBe(true)
    })

    // Trigger an invalid JSON row in ReviewTables to exercise error banner & Dismiss
    fireEvent.click(screen.getByRole("button", { name: "Review Tables" }))
    await screen.findByText("Diligence grid")
    const rowInput = screen.getByDisplayValue('{"item":"","source":""}')
    fireEvent.change(rowInput, { target: { value: "{bad json" } })
    fireEvent.click(screen.getByRole("button", { name: "Add row" }))

    const dismissBtn = await screen.findByRole("button", { name: "Dismiss" })
    fireEvent.click(dismissBtn)
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull()
  })
})
