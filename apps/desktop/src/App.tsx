import { useState } from "react"
import type { MvryksBridge } from "../shared/ipc"
import { createDesktopRuntime, DesktopClientProvider } from "./client/context"
import { ClientEventBridge } from "./client/events"
import { AppShell } from "./shell/AppShell"

export function App(props: { readonly bridge?: MvryksBridge }) {
  const [runtime] = useState(() => createDesktopRuntime(props.bridge ?? window.mvryks))

  return (
    <DesktopClientProvider runtime={runtime}>
      <ClientEventBridge client={runtime.client} session={runtime.session} />
      <AppShell />
    </DesktopClientProvider>
  )
}
