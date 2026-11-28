import { contextBridge, ipcRenderer } from "electron"

contextBridge.exposeInMainWorld("mvryks", {
  invoke: (channel: string, payload?: unknown) => ipcRenderer.invoke(channel, payload),
  openDocumentInOs: (payload: { actor: string; documentId: string }) =>
    ipcRenderer.invoke("mvryks:document:openOs", payload),
  onMaverickEvent: (listener: (event: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => listener(data)
    ipcRenderer.on("mvryks:maverick:event", handler)
    return () => ipcRenderer.removeListener("mvryks:maverick:event", handler)
  }
})
