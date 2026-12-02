// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { App } from "../../App"
import { AGENT_CHANNELS, capabilityChannel } from "../../../shared/channels"
import { ConversationCardHost } from "../../shared/ConversationCardHost"
import { createFakeBridge } from "../../test/fakeBridge"

afterEach(() => {
  cleanup()
})

describe("Step 6: D11 ApprovalCard, ConversationCardHost, Verification UI & Anchors/editorRefs", () => {
  it("renders ApprovalCard on AG-UI INTERRUPT, dispatches approval.decide, and updates on RUN_RESUMED", async () => {
    const { bridge, calls, emitAgui } = createFakeBridge()
    render(<App bridge={bridge} />)

    await screen.findByText("What would you like to work on?")
    const input = screen.getByPlaceholderText("Ask Maverick...")
    fireEvent.change(input, { target: { value: "Update approved brief" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))

    await waitFor(() => {
      expect(calls.some((c) => c.channel === AGENT_CHANNELS.start)).toBe(true)
    })

    emitAgui({
      type: "INTERRUPT",
      interruptId: "intr_ui_1",
      approvalId: "apr_ui_1",
      capability: "document.saveBytes",
      action: "document.modify_approved",
      subjectKind: "Document",
      subjectId: "doc_1",
      reason: "Modifying lawyer-approved document requires owner approval",
      assignmentId: "asg_1"
    })

    await screen.findByTestId("approval-card-intr_ui_1")
    expect(screen.getByText("Agent: paused")).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText("Optional rationale"), {
      target: { value: "Looks good" }
    })
    fireEvent.click(screen.getByRole("button", { name: "Approve" }))

    await waitFor(() => {
      expect(
        calls.some(
          (c) =>
            c.channel === capabilityChannel("approval.decide") &&
            (c.payload as { approvalId?: string; decision?: string }).approvalId === "apr_ui_1" &&
            (c.payload as { approvalId?: string; decision?: string }).decision === "approved"
        )
      ).toBe(true)
    })

    emitAgui({
      type: "RUN_RESUMED",
      interruptId: "intr_ui_1",
      approvalId: "apr_ui_1",
      decision: "approved",
      assignmentId: "asg_1"
    })

    await screen.findByText(/approval approved; ready to resume/)
  })

  it("renders safe fallback for malformed or unknown ConversationCards", () => {
    render(
      <div>
        <ConversationCardHost card={{ bad: true }} />
        <ConversationCardHost
          card={{
            id: "c_unknown",
            feature: "other",
            kind: "unknown-kind",
            payload: {},
            actions: []
          }}
        />
      </div>
    )
    expect(screen.getAllByTestId("card-safe-fallback")).toHaveLength(2)
  })

  it("handles Verification lifecycle, Document anchors, and persists editorRefs on open/save/close", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    const matterBtn = await screen.findByRole("button", { name: /Acme v Beta.*acme-v-beta/ })
    fireEvent.click(matterBtn)
    await screen.findByRole("button", { name: "Verification" })

    // Verification tab
    fireEvent.click(screen.getByRole("button", { name: "Verification" }))
    await screen.findByText("Verify filing deadline")
    fireEvent.change(screen.getByPlaceholderText("Verification title"), { target: { value: "Verify NDA term" } })
    fireEvent.click(screen.getByRole("button", { name: "Request verification" }))
    await waitFor(() => {
      expect(calls.some((c) => c.channel === capabilityChannel("verification.request"))).toBe(true)
    })

    fireEvent.change(screen.getByPlaceholderText("Evidence SHA-256"), { target: { value: "a".repeat(64) } })
    fireEvent.click(screen.getByRole("button", { name: "Submit evidence" }))
    await waitFor(() => {
      expect(calls.some((c) => c.channel === capabilityChannel("verification.submitEvidence"))).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: "Mark verified" }))
    await waitFor(() => {
      expect(calls.some((c) => c.channel === capabilityChannel("verification.decide"))).toBe(true)
    })

    // Documents anchors + editorRefs persistence
    fireEvent.click(screen.getByRole("button", { name: "Files & Documents" }))
    await screen.findByText("Motion.docx")
    fireEvent.click(screen.getByRole("button", { name: "Anchors" }))
    await screen.findByText(/Payment clause/)

    fireEvent.change(screen.getByPlaceholderText("Anchor quote text"), { target: { value: "Termination" } })
    fireEvent.click(screen.getByRole("button", { name: "Add anchor" }))
    await waitFor(() => {
      expect(calls.some((c) => c.channel === capabilityChannel("document.anchor.create"))).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: "Edit" }))
    await waitFor(() => {
      expect(
        calls.some(
          (c) =>
            c.channel === capabilityChannel("workspaceSession.update") &&
            Array.isArray((c.payload as { editorRefs?: unknown[] })?.editorRefs) &&
            (c.payload as { editorRefs: unknown[] }).editorRefs.length === 1
        )
      ).toBe(true)
    })
  })
})
