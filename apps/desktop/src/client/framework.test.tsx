// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"
import {
  createCardRegistry,
  createClientContext,
  createEventBus,
  createStore,
  defineCommand,
  defineEmptyCommand,
  useStore,
  useStoreSelector,
  type Store
} from "@mvryks/client-framework"

afterEach(() => {
  cleanup()
})

describe("Step 4: @mvryks/client-framework primitives", () => {
  it("supports createStore, useStore, useStoreSelector across store changes, and reset", () => {
    const storeA = createStore({ count: 1, label: "a" })
    const storeB = createStore({ count: 99, label: "b" })

    function Counter(props: { readonly store: Store<{ readonly count: number; readonly label: string }> }) {
      const full = useStore(props.store)
      const countOnly = useStoreSelector(props.store, (s) => s.count)
      return <div data-testid="val">{`${full.label}:${countOnly}`}</div>
    }

    const { rerender } = render(<Counter store={storeA} />)
    expect(screen.getByTestId("val").textContent).toBe("a:1")

    act(() => {
      storeA.setState((prev) => ({ ...prev, count: 2 }))
    })
    expect(screen.getByTestId("val").textContent).toBe("a:2")

    rerender(<Counter store={storeB} />)
    expect(screen.getByTestId("val").textContent).toBe("b:99")

    act(() => {
      storeA.reset()
    })
    expect(storeA.getSnapshot()).toEqual({ count: 1, label: "a" })
  })

  it("dispatches typed commands, events, context, and conversation cards", async () => {
    const calls: Array<{ readonly channel: string; readonly payload: unknown }> = []
    const transport = {
      invoke: async (channel: string, payload?: unknown) => {
        calls.push({ channel, payload })
        return { ok: true }
      }
    }

    const ping = defineEmptyCommand(transport, "ping")
    const echo = defineCommand<"echo", { readonly text: string }, { readonly ok: boolean }>(transport, "echo")
    expect(await ping()).toEqual({ ok: true })
    expect(await echo({ text: "hi" })).toEqual({ ok: true })
    expect(calls).toEqual([
      { channel: "ping", payload: undefined },
      { channel: "echo", payload: { text: "hi" } }
    ])

    const bus = createEventBus<string>()
    const seen: Array<string> = []
    const unsub = bus.subscribe((msg) => seen.push(msg))
    bus.emit("one")
    unsub()
    bus.emit("two")
    expect(seen).toEqual(["one"])

    const registry = createCardRegistry()
    registry.register("doc", (card) => <span>{`doc:${card.id}`}</span>)
    expect(registry.kinds()).toEqual(["doc"])
    expect(
      registry.render({ id: "c1", feature: "documents", kind: "unknown", payload: {}, actions: [] }, (c) => (
        <span>{`fallback:${c.id}`}</span>
      ))
    ).toBeTruthy()

    const Ctx = createClientContext<{ readonly name: string }>()
    function Probe() {
      const client = Ctx.useClient()
      return <span>{client.name}</span>
    }
    render(
      <Ctx.Provider client={{ name: "mvryks" }}>
        <Probe />
      </Ctx.Provider>
    )
    expect(screen.getByText("mvryks")).toBeTruthy()
  })
})
