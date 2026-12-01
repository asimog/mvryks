// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { App } from "../../App"
import { capabilityChannel } from "../../../shared/channels"
import { createFakeBridge } from "../../test/fakeBridge"

afterEach(() => {
  cleanup()
})

describe("Step 4: Firm, Tasks, Threads, Settings and Options features", () => {
  it("creates clients and matters in FirmView", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    await screen.findByText("What would you like to work on?")
    fireEvent.click(screen.getByRole("button", { name: /Firm/ }))
    await screen.findByRole("button", { name: "clients" })

    fireEvent.click(screen.getByRole("button", { name: "clients" }))
    fireEvent.change(screen.getByPlaceholderText("Client name"), { target: { value: "New Client" } })
    fireEvent.click(screen.getByRole("button", { name: "Add client" }))

    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("client.create"))).toBe(true)
    })
  })

  it("creates and updates tasks in TasksView", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    await screen.findByText("What would you like to work on?")
    fireEvent.click(screen.getByRole("button", { name: /Tasks/ }))
    await screen.findByText("Create task")

    fireEvent.change(screen.getByPlaceholderText("Task title"), { target: { value: "Serve notice" } })
    fireEvent.click(screen.getByRole("button", { name: "Create" }))

    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("task.assign"))).toBe(true)
    })

    const statusSelect = screen.getByDisplayValue("open")
    fireEvent.change(statusSelect, { target: { value: "done" } })
    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("task.status"))).toBe(true)
    })
  })

  it("creates threads in ThreadsView and manages credentials/extensions in Settings & Options", async () => {
    const { bridge, calls } = createFakeBridge()
    render(<App bridge={bridge} />)

    await screen.findByText("What would you like to work on?")
    fireEvent.click(screen.getByRole("button", { name: /Recent threads/ }))
    await screen.findByRole("button", { name: "+ drafting" })
    fireEvent.click(screen.getByRole("button", { name: "+ drafting" }))

    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("thread.create"))).toBe(true)
    })

    fireEvent.click(screen.getByRole("button", { name: /Global options/ }))
    await screen.findByText(/India Legal/)

    fireEvent.click(screen.getByRole("button", { name: /Settings/ }))
    await screen.findByText("Shared model provider credentials")
    fireEvent.change(screen.getByPlaceholderText("API key"), { target: { value: "sk-test-123" } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => {
      expect(calls.some((call) => call.channel === capabilityChannel("provider.credentials.set"))).toBe(true)
    })
    await screen.findByText("Saved shared API key for anthropic")
  })
})
