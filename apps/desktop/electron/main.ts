import { app, BrowserWindow, dialog, ipcMain, shell } from "electron"
import * as Layer from "effect/Layer"
import * as ManagedRuntime from "effect/ManagedRuntime"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { desktopChannels, invokeDesktopChannel } from "../../../src/desktop/bridge.ts"
import { makeAppLayer } from "../../../src/services/AppLayer.ts"
import { resolveEuroOfficeRoot } from "../../../src/services/EuroOfficePlatform.ts"
import { MaverickSupervisor } from "../../../src/services/MaverickSupervisor.ts"
import { EditorHost, registerEditorScheme } from "./editor-host.ts"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

registerEditorScheme()

const resolveDbPath = (): string =>
  process.env.MVRYKS_DB || path.join(os.homedir(), ".mvryks", "mvryks.db")

let mainWindow: BrowserWindow | null = null

const createMainWindow = (preloadPath: string): BrowserWindow => {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    void win.loadURL(devUrl)
  } else {
    const htmlPath = path.resolve(__dirname, "../../../../dist-renderer/index.html")
    void win.loadFile(htmlPath)
  }

  return win
}

void app.whenReady().then(async () => {
  const dbPath = resolveDbPath()
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })

  const appLayer = makeAppLayer(dbPath)
  const runtimeLayer = Layer.mergeAll(appLayer, MaverickSupervisor.layer())
  const runtime = ManagedRuntime.make(runtimeLayer)

  const editorHost = new EditorHost({
    eoRoot: resolveEuroOfficeRoot(),
    hostDir: path.resolve(__dirname, "../../../../editor-host"),
    fontDataDir: path.join(app.getPath("userData"), "euro-office-fonts"),
    logFile: path.join(app.getPath("userData"), "logs", "euro-office.log")
  })
  editorHost.register(runtime)

  const supervisor = await runtime.runPromise(MaverickSupervisor)
  const unsub = supervisor.subscribe((event) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("mvryks:maverick:event", event)
    }
  })

  for (const channel of desktopChannels) {
    ipcMain.handle(channel, async (_event, payload: unknown) =>
      runtime.runPromise(invokeDesktopChannel(channel, payload))
    )
  }

  ipcMain.handle(
    "mvryks:editor:open",
    async (_event, payload: { actor: string; documentId: string; readOnly?: boolean }) =>
      editorHost.openDocument(runtime, payload)
  )

  ipcMain.handle(
    "mvryks:editor:save",
    async (
      _event,
      payload: {
        token: string
        actor: string
        documentId: string
        expectedSha256: string
        bytes: Uint8Array
      }
    ) => editorHost.saveSessionBytes(runtime, payload)
  )

  ipcMain.handle("mvryks:editor:close", async (_event, payload: { token: string }) => {
    await editorHost.closeSession(runtime, payload.token)
  })

  ipcMain.handle("mvryks:dialog:pickFile", async () => {
    const res = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [
        { name: "Legal Documents", extensions: ["docx", "pdf", "xlsx", "doc", "xls", "odt", "rtf", "txt"] },
        { name: "All Files", extensions: ["*"] }
      ]
    })
    return res.canceled ? null : (res.filePaths[0] ?? null)
  })

  ipcMain.handle("mvryks:document:openOs", async (_event, payload: { actor: string; documentId: string }) => {
    const absPath = await runtime.runPromise(
      invokeDesktopChannel("mvryks:document:resolvePath", payload).pipe(Effect.map((v) => String(v)))
    )
    const err = await shell.openPath(absPath)
    return { absPath, error: err || null }
  })

  const preloadPath = path.resolve(__dirname, "../../../../dist-electron/preload.cjs")
  mainWindow = createMainWindow(preloadPath)

  app.on("before-quit", () => {
    unsub()
    void runtime.dispose()
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit()
    }
  })
})
