import { useEffect } from "react"
import type { DesktopClient } from "./desktop-client"
import type { SessionModel } from "./session"

/**
 * Allowlisted effect #1: subscribes to the daemon's AG-UI SSE stream through the
 * preload bridge and triggers initial workspace bootstrap once on mount.
 */
export function ClientEventBridge(props: {
  readonly client: DesktopClient
  readonly session: SessionModel
}) {
  const { client, session } = props

  useEffect(() => {
    const unsub = client.events.onAguiEvent((event) => {
      session.handleAguiEvent(event)
    })
    void session.bootstrap()
    return () => {
      unsub()
    }
  }, [client, session])

  return null
}
