import { useEffect } from "react"
import type { MvryksBridge } from "../../shared/ipc"
import type { SessionModel } from "./session"

/**
 * Allowlisted effect #1: subscribes to the daemon's AG-UI SSE stream through the
 * preload bridge and triggers initial workspace bootstrap once on mount.
 */
export function ClientEventBridge(props: {
  readonly bridge: MvryksBridge
  readonly session: SessionModel
}) {
  const { bridge, session } = props

  useEffect(() => {
    const unsub = bridge.onAguiEvent((event) => {
      session.handleAguiEvent(event)
    })
    void session.bootstrap()
    return () => {
      unsub()
    }
  }, [bridge, session])

  return null
}