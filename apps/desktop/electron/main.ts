import { app, BrowserWindow, dialog, ipcMain, shell } from "electron"
import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { resolveEuroOfficeRoot } from "../../../src/services/EuroOfficePlatform.ts"
import {
  makeMvryksTransportClient,
  type MvryksTransportClient
} from "../../../src/transport/Client.ts"
import {
  CAPABILITY_CHANNEL_MAP,
  type DesktopChannel,
  desktopChannels,
  isCapabilityDesktopChannel
} from "../../../src/transport/DesktopChannels.ts"
import { buildDesktopAgentStartPayload } from "../../../src/transport/DesktopStartPayload.ts"
import {
  pathsMatch,
  readRuntimeDiscovery,
  resolveRuntimeFilePath
} from "../../../src/transport/Discovery.ts"
import { EditorHost, registerEditorScheme } from "./editor-host.ts"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

registerEditorScheme()

const resolveDbPath = (): string =>
  path.resolve(process.env.MVRYKS_DB?.trim() || path.join(os.homedir(), ".mvryks", "mvryks.db"))

const resolveUserToken = (dbPath: string): string | undefined => {
  const fromEnv = process.env.MVRYKS_USER_TOKEN?.trim()
  if (fromEnv) return fromEnv
  const tokenFile = path.join(path.dirname(dbPath), "user.token")
  try {
    return fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, "utf8").trim() || undefined : undefined
  } catch {
    return undefined
  }
}

const resolveAuthClient = (client: MvryksTransportClient, dbPath: string): MvryksTransportClient => {
  const userToken = resolveUserToken(dbPath)
  return userToken !== undefined && userToken !== client.token
    ? makeMvryksTransportClient({ baseUrl: client.baseUrl, token: userToken })
    : client
}

const resolveServiceBinPath = (): string => {
  const override = process.env.MVRYKS_SERVICE_BIN?.trim()
  if (override) return path.resolve(override)
  const candidates = [
    path.resolve(__dirname, "../../../../../../src/service/bin.ts"),
    path.resolve(__dirname, "../../../../src/service/bin.ts"),
    path.resolve(process.cwd(), "src/service/bin.ts")
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return candidates[0]!
}

const probeHealth = async (baseUrl: string, token?: string): Promise<boolean> => {
  try {
    const client = makeMvryksTransportClient({ baseUrl, ...(token ? { token } : {}) })
    const health = await client.promise.health()
    return health.ok === true
  } catch {
    return false
  }
}

export interface EnsuredMvryksService {
  readonly client: MvryksTransportClient
  readonly baseUrl: string
  readonly spawnedByElectron: boolean
}

export const ensureMvryksService = async (options: {
  readonly dbPath: string
  readonly runtimeFile?: string
}): Promise<EnsuredMvryksService> => {
  const runtimeFile = resolveRuntimeFilePath(options.runtimeFile)
  const existing = readRuntimeDiscovery(runtimeFile)

  if (existing && pathsMatch(existing.dbPath, options.dbPath)) {
    const baseUrl = `http://127.0.0.1:${existing.port}`
    if (await probeHealth(baseUrl, existing.token)) {
      return {
        client: makeMvryksTransportClient({ baseUrl, token: existing.token }),
        baseUrl,
        spawnedByElectron: false
      }
    }
  }

  fs.mkdirSync(path.dirname(options.dbPath), { recursive: true })
  const serviceBinPath = resolveServiceBinPath()
  const nodeBin = process.env.MVRYKS_NODE_BIN?.trim() || "node"

  const child = spawn(nodeBin, [serviceBinPath], {
    cwd: path.dirname(path.dirname(path.dirname(serviceBinPath))),
    env: {
      ...process.env,
      MVRYKS_DB: options.dbPath,
      MVRYKS_RUNTIME_FILE: runtimeFile,
      MVRYKS_PORT: "0"
    },
    detached: true,
    stdio: "ignore",
    windowsHide: true
  })
  child.unref()

  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`mvryks service exited prematurely with code ${child.exitCode}`)
    }
    const discovery = readRuntimeDiscovery(runtimeFile)
    if (discovery && pathsMatch(discovery.dbPath, options.dbPath)) {
      const baseUrl = `http://127.0.0.1:${discovery.port}`
      if (await probeHealth(baseUrl, discovery.token)) {
        return {
          client: makeMvryksTransportClient({ baseUrl, token: discovery.token }),
          baseUrl,
          spawnedByElectron: true
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  throw new Error(`Timed out waiting for mvryks service runtime file "${runtimeFile}"`)
}

const isRecord = (u: unknown): u is Record<string, unknown> =>
  typeof u === "object" && u !== null && !Array.isArray(u)

const invokeDesktopChannelViaTransport = async (
  client: MvryksTransportClient,
  dbPath: string,
  channel: DesktopChannel,
  rawPayload: unknown
): Promise<unknown> => {
  const transport = resolveAuthClient(client, dbPath)
  if (isCapabilityDesktopChannel(channel)) {
    const mapping = CAPABILITY_CHANNEL_MAP[channel]
    const obj = isRecord(rawPayload) ? rawPayload : {}
    const actorInput =
      mapping.actorRequired && typeof obj.actor === "string"
        ? obj.actor
        : undefined
    if (mapping.actorRequired && (!actorInput || actorInput.trim().length === 0)) {
      throw new Error(`ValidationFailed: missing actor for channel "${channel}"`)
    }
    return await transport.promise.executeCapability({
      capability: mapping.capability,
      ...(actorInput !== undefined ? { actor: actorInput } : {}),
      payload: mapping.emptyPayload ? {} : rawPayload
    })
  }

  const obj = isRecord(rawPayload) ? rawPayload : {}
  switch (channel) {
    case "mvryks:maverick:start": {
      return await transport.promise.agentStart(buildDesktopAgentStartPayload(rawPayload, dbPath))
    }

    case "mvryks:maverick:prompt": {
      const message = typeof obj.message === "string" ? obj.message : ""
      const assignmentId = typeof obj.assignmentId === "string" ? obj.assignmentId : undefined
      if (assignmentId) {
        return await transport.promise.submitAgentRun({
          prompt: message,
          assignmentId,
          ...(typeof obj.sessionId === "string" ? { sessionId: obj.sessionId } : {}),
          wait: false
        })
      }
      const res = await transport.promise.agentPrompt(message)
      return res.disposition
    }

    case "mvryks:agent:submitRun": {
      const prompt = typeof obj.prompt === "string" ? obj.prompt : ""
      return await transport.promise.submitAgentRun({
        prompt,
        ...(typeof obj.assignmentId === "string" ? { assignmentId: obj.assignmentId } : {}),
        ...(typeof obj.sessionId === "string" ? { sessionId: obj.sessionId } : {}),
        ...(typeof obj.wait === "boolean" ? { wait: obj.wait } : {})
      })
    }

    case "mvryks:agent:abortRun": {
      const runId = typeof obj.runId === "string" ? obj.runId : ""
      return await transport.promise.abortAgentRun(runId)
    }

    case "mvryks:maverick:abort":
      return await transport.promise.agentAbort()

    case "mvryks:maverick:newSession": {
      const res = await transport.promise.agentNewSession()
      return res.started
    }

    case "mvryks:maverick:state": {
      const status = await transport.promise.agentStatus()
      return status.session
    }

    case "mvryks:maverick:stop":
      return await transport.promise.agentStop()
  }
}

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
  const runtimeFile = process.env.MVRYKS_RUNTIME_FILE?.trim()
  const service = await ensureMvryksService({
    dbPath,
    ...(runtimeFile ? { runtimeFile } : {})
  })
  const { client, spawnedByElectron } = service

  const editorHost = new EditorHost({
    eoRoot: resolveEuroOfficeRoot(),
    hostDir: path.resolve(__dirname, "../../../../editor-host"),
    fontDataDir: path.join(app.getPath("userData"), "euro-office-fonts"),
    logFile: path.join(app.getPath("userData"), "logs", "euro-office.log")
  })
  editorHost.register(() => resolveAuthClient(client, dbPath))

  let unsubEvents: (() => void) | null = null
  const reconnectEventStream = () => {
    unsubEvents?.()
    unsubEvents = null
    if (!resolveUserToken(dbPath)) return
    const authClient = resolveAuthClient(client, dbPath)
    unsubEvents = authClient.subscribeEvents((serverEvent) => {
      if (serverEvent.channel === "agui" && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("mvryks:agui:event", serverEvent.event)
      }
    })
  }
  reconnectEventStream()

  for (const channel of desktopChannels) {
    ipcMain.handle(channel, async (_event, payload: unknown) => {
      const result = await invokeDesktopChannelViaTransport(client, dbPath, channel, payload)
      if (channel === "mvryks:workspace:init") {
        reconnectEventStream()
      }
      return result
    })
  }

  ipcMain.handle(
    "mvryks:editor:open",
    async (
      _event,
      payload: {
        actor: string
        documentId: string
        readOnly?: boolean
        mode?: "view" | "edit"
        approvalId?: string
      }
    ) => editorHost.openDocument(resolveAuthClient(client, dbPath), payload)
  )

  ipcMain.handle("mvryks:editor:getBinary", async (_event, payload: { token: string }) =>
    editorHost.getSessionBinary(resolveAuthClient(client, dbPath), payload.token)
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
        approvalId?: string
      }
    ) => editorHost.saveSessionBytes(resolveAuthClient(client, dbPath), payload)
  )

  ipcMain.handle("mvryks:editor:close", async (_event, payload: { token: string }) => {
    await editorHost.closeSession(resolveAuthClient(client, dbPath), payload.token)
  })

  ipcMain.handle("mvryks:browser:fetchUrlBytes", async (_event, payload: { url: string }) => {
    const parsed = new URL(payload.url)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error(`Unsupported URL protocol "${parsed.protocol}"`)
    }
    const res = await fetch(parsed.toString())
    if (!res.ok) {
      throw new Error(`Failed to fetch URL (${res.status})`)
    }
    const contentType = res.headers.get("content-type") ?? "application/octet-stream"
    const ab = await res.arrayBuffer()
    return { contentType, bytes: new Uint8Array(ab) }
  })

  ipcMain.handle("mvryks:dialog:pickFile", async () => {
    const res = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [
        { name: "Legal Documents", extensions: ["docx", "pdf", "xlsx", "doc", "xls", "odt", "rtf", "txt"] },
        { name: "All Files", extensions: ["*"] }
      ]
    })
    const chosen = res.canceled ? undefined : res.filePaths[0]
    if (!chosen) return null
    const bytes = fs.readFileSync(chosen)
    return {
      fileName: path.basename(chosen),
      bytesBase64: bytes.toString("base64")
    }
  })

  ipcMain.handle("mvryks:document:openOs", async (_event, payload: { actor: string; documentId: string }) => {
    const absPath = String(
      await invokeDesktopChannelViaTransport(client, dbPath, "mvryks:document:resolvePath", payload)
    )
    const err = await shell.openPath(absPath)
    return { absPath, error: err || null }
  })

  const preloadPath = path.resolve(__dirname, "../../../../dist-electron/preload.cjs")
  mainWindow = createMainWindow(preloadPath)

  let shuttingDown = false
  app.on("before-quit", (event) => {
    unsubEvents?.()
    unsubEvents = null
    if (spawnedByElectron && !shuttingDown) {
      shuttingDown = true
      event.preventDefault()
      void client.promise
        .shutdown()
        .catch(() => undefined)
        .finally(() => {
          app.quit()
        })
    }
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit()
    }
  })
})
