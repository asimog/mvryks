import { app, BrowserWindow, ipcMain, shell } from "electron"
import * as Layer from "effect/Layer"
import * as ManagedRuntime from "effect/ManagedRuntime"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { desktopChannels, invokeDesktopChannel } from "../../../src/desktop/bridge.ts"
import { makeAppLayer } from "../../../src/services/AppLayer.ts"
import { MaverickSupervisor } from "../../../src/services/MaverickSupervisor.ts"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const resolveDbPath = (): string =>
  process.env.MVRYKS_DB || path.join(os.homedir(), ".mvryks", "mvryks.db")

let mainWindow: BrowserWindow | null = null

const createMainWindow = (preloadPath: string): BrowserWindow => {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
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
