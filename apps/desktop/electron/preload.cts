import { contextBridge, ipcRenderer } from "electron"

contextBridge.exposeInMainWorld("mvryks", {
  invoke: (channel: string, payload?: unknown) => ipcRenderer.invoke(channel, payload),
  openDocumentInOs: (payload: { actor: string; documentId: string }) =>
    ipcRenderer.invoke("mvryks:document:openOs", payload),
  pickDocumentFile: () => ipcRenderer.invoke("mvryks:dialog:pickFile"),
  openEditor: (payload: {
    actor: string
    documentId: string
    readOnly?: boolean
    mode?: "view" | "edit"
    approvalId?: string
  }) => ipcRenderer.invoke("mvryks:editor:open", payload),
  getEditorBinary: (payload: { token: string }) =>
    ipcRenderer.invoke("mvryks:editor:getBinary", payload),
  saveEditor: (payload: {
    token: string
    actor: string
    documentId: string
    expectedSha256: string
    bytes: Uint8Array
    approvalId?: string
  }) => ipcRenderer.invoke("mvryks:editor:save", payload),
  closeEditor: (payload: { token: string }) =>
    ipcRenderer.invoke("mvryks:editor:close", payload),
  fetchUrlBytes: (payload: { url: string }) =>
    ipcRenderer.invoke("mvryks:browser:fetchUrlBytes", payload),
  onAguiEvent: (listener: (event: unknown) => void) => {
    const handler = (_event: unknown, data: unknown) => listener(data)
    ipcRenderer.on("mvryks:agui:event", handler)
    return () => ipcRenderer.removeListener("mvryks:agui:event", handler)
  }
})
