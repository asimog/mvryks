import { describe, expect, it } from "@effect/vitest"
import { spawn, type ChildProcess } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import * as Effect from "effect/Effect"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import { HttpApiClient } from "effect/http-api"
import { FileConflict, NotFound, Unauthorized } from "../src/domain/errors.ts"
import { MvryksApi, type MvryksServerEvent } from "../src/transport/ApiContract.ts"
import { makeMvryksTransportClient } from "../src/transport/Client.ts"
import { readRuntimeDiscovery, type RuntimeDiscoveryInfo } from "../src/transport/Discovery.ts"

const SERVICE_BIN = path.resolve("src/service/bin.ts")

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-stage4-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace"),
    runtimeFile: path.join(baseDir, "runtime.json"),
    fontsDir: path.join(baseDir, "fonts-cache"),
    agentDir: path.join(baseDir, "maverick-agent")
  }
}

const waitForRuntime = async (
  runtimeFile: string,
  child: ChildProcess,
  stderrRef: { text: string }
): Promise<RuntimeDiscoveryInfo> => {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`mvryks daemon exited prematurely (${child.exitCode}): ${stderrRef.text}`)
    }
    const info = readRuntimeDiscovery(runtimeFile)
    if (info) return info
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`Timed out waiting for runtime discovery file "${runtimeFile}". Stderr: ${stderrRef.text}`)
}

const waitForExit = (child: ChildProcess, timeoutMs = 10_000): Promise<number | null> =>
  new Promise((resolve, reject) => {
    if (child.exitCode !== null) {
      resolve(child.exitCode)
      return
    }
    const timer = setTimeout(() => {
      child.kill("SIGKILL")
      reject(new Error("Timed out waiting for mvryks daemon to exit"))
    }, timeoutMs)
    child.once("exit", (code) => {
      clearTimeout(timer)
      resolve(code)
    })
  })

const spawnDaemon = (envVars: Record<string, string>) => {
  const stderrRef = { text: "" }
  const child = spawn(process.execPath, [SERVICE_BIN], {
    cwd: path.resolve("."),
    env: { ...process.env, ...envVars },
    stdio: ["ignore", "pipe", "pipe"]
  })
  child.stderr?.on("data", (d) => {
    stderrRef.text += String(d)
  })
  return { child, stderrRef }
}

describe("Stage 4 — Typed HttpApi Transport, SSE Events & Electron Decoupling", () => {
  it("supports typed HttpApiClient capability calls, domain error mapping, editor binary round-trip, and /events SSE", async () => {
    const env = makeTempEnv()
    fs.mkdirSync(env.agentDir, { recursive: true })

    // Create a tiny stub Maverick HTTP+SSE runtime control script that emits an agent event on run
    const stubMaverick = path.join(env.baseDir, "stub-maverick.mjs")
    fs.writeFileSync(
      stubMaverick,
      [
        'import * as http from "node:http"',
        'const sseClients = new Set()',
        'const sendSse = (ev) => {',
        '  const frame = `data: ${JSON.stringify(ev)}\\n\\n`',
        '  for (const res of sseClients) res.write(frame)',
        '}',
        'const server = http.createServer((req, res) => {',
        '  const url = req.url ?? "/"',
        '  if (req.method === "GET" && url === "/health") {',
        '    res.writeHead(200, { "content-type": "application/json" })',
        '    res.end(JSON.stringify({ ok: true, status: "ready" }))',
        '    return',
        '  }',
        '  if (req.method === "GET" && url.startsWith("/events")) {',
        '    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })',
        '    res.write(": connected\\n\\n")',
        '    sseClients.add(res)',
        '    req.on("close", () => sseClients.delete(res))',
        '    return',
        '  }',
        '  if (req.method === "POST" && url === "/sessions") {',
        '    res.writeHead(200, { "content-type": "application/json" })',
        '    res.end(JSON.stringify({',
        '      ok: true,',
        '      data: {',
        '        sessionId: "s4-sess",',
        '        state: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "all", sessionId: "s4-sess", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 }',
        '      }',
        '    }))',
        '    return',
        '  }',
        '  if (req.method === "POST" && url.endsWith("/runs")) {',
        '    sendSse({ type: "agent_session_event", sessionId: "s4-sess", data: { type: "agent_start" } })',
        '    res.writeHead(200, { "content-type": "application/json" })',
        '    res.end(JSON.stringify({ ok: true, data: { runId: "run_s4", sessionId: "s4-sess", status: "running", prompt: "Ping", error: null, startedAt: new Date().toISOString(), finishedAt: null } }))',
        '    return',
        '  }',
        '  if (req.method === "POST" && url === "/shutdown") {',
        '    res.writeHead(200, { "content-type": "application/json" })',
        '    res.end(JSON.stringify({ ok: true, data: { shuttingDown: true } }))',
        '    server.close(() => process.exit(0))',
        '    return',
        '  }',
        '  res.writeHead(404)',
        '  res.end()',
        '})',
        'server.listen(0, "127.0.0.1", () => {',
        '  const addr = server.address()',
        '  const port = typeof addr === "object" && addr ? addr.port : 0',
        '  process.stdout.write(JSON.stringify({ type: "maverick_control_ready", baseUrl: `http://127.0.0.1:${port}` }) + "\\n")',
        '})'
      ].join("\n"),
      "utf8"
    )

    const { child, stderrRef } = spawnDaemon({
      MVRYKS_DB: env.dbPath,
      MVRYKS_RUNTIME_FILE: env.runtimeFile,
      MVRYKS_PORT: "0",
      MVRYKS_MAVERICK_CLI: stubMaverick
    })

    try {
      const runtime = await waitForRuntime(env.runtimeFile, child, stderrRef)
      const baseUrl = `http://127.0.0.1:${runtime.port}`
      const client = makeMvryksTransportClient({ baseUrl, token: runtime.token })
      const unauthClient = makeMvryksTransportClient({ baseUrl, token: "wrong-token" })

      // 1. Health + direct HttpApiClient check
      const health = await client.promise.health()
      expect(health.ok).toBe(true)
      expect(health.pid).toBe(child.pid)

      const directApiRes = await Effect.runPromise(
        Effect.gen(function*() {
          const api = yield* HttpApiClient.make(MvryksApi, {
            baseUrl,
            transformClient: (c) => c.pipe(HttpClient.mapRequest(HttpClientRequest.bearerToken(runtime.token)))
          })
          return yield* api.system.health()
        }).pipe(Effect.provide(FetchHttpClient.layer))
      )
      expect(directApiRes.port).toBe(runtime.port)

      // 2. Unauthorized (401 bearer) mapped to Unauthorized domain error
      const unauthErr = await Effect.runPromise(
        Effect.flip(unauthClient.listCapabilities())
      )
      expect(unauthErr).toBeInstanceOf(Unauthorized)

      // 3. Init workspace, create staff, open matter via typed Client
      await client.promise.executeCapability({
        capability: "workspace.init",
        payload: {
          firmName: "Transport Chambers",
          rootPath: env.rootPath,
          ownerHandle: "owner",
          ownerDisplayName: "Owner"
        }
      })
      await client.promise.executeCapability({
        capability: "actor.createStaff",
        actor: "owner",
        payload: { handle: "asha", displayName: "Asha" }
      })

      const matter = (await client.promise.executeCapability({
        capability: "matter.open",
        actor: "owner",
        payload: { title: "Transport Matter" }
      })) as { readonly id: string }

      // 4. Domain error mapping: Unauthorized (403) & NotFound (404)
      const staffDenied = await Effect.runPromise(
        Effect.flip(client.describeCapability("audit.listRecent", { actor: "asha" }))
      )
      expect(staffDenied).toBeInstanceOf(Unauthorized)

      const missingMatterErr = await Effect.runPromise(
        Effect.flip(
          client
            .executeCapability({
              capability: "matter.get",
              actor: "owner",
              payload: { matterId: "mat_does_not_exist" }
            })
            .pipe(Effect.asVoid)
        )
      )
      expect(missingMatterErr).toBeInstanceOf(NotFound)

      // 5. Editor round-trip over HTTP: register DOCX -> open -> info -> bin -> FileConflict -> save -> close -> fonts
      const reg = (await client.promise.executeCapability({
        capability: "document.register",
        actor: "owner",
        payload: {
          matterId: matter.id,
          relativePath: "Drafts/transport.docx",
          title: "Transport Pleading",
          docType: "pleading",
          template: "docx"
        }
      })) as {
        readonly document: { readonly id: string }
        readonly versions: ReadonlyArray<{ readonly sha256: string; readonly versionNo: number }>
      }

      const opened = await client.promise.openEditor({
        actor: "owner",
        documentId: reg.document.id
      })
      expect(opened.kind).toBe("word")
      expect(opened.readOnly).toBe(false)

      const info = await client.promise.getEditorInfo(opened.token)
      expect(info.documentId).toBe(reg.document.id)
      expect(info.name).toBe("transport.docx")

      const binBytes = await client.promise.downloadEditorBinary(opened.token)
      expect(binBytes).toBeInstanceOf(Uint8Array)
      expect(binBytes.byteLength).toBeGreaterThan(100)

      // Stale sha256 must map cleanly to FileConflict
      const conflictErr = await Effect.runPromise(
        Effect.flip(
          client.saveEditor({
            actor: "owner",
            token: opened.token,
            documentId: reg.document.id,
            expectedSha256: "0".repeat(64),
            bytes: binBytes
          })
        )
      )
      expect(conflictErr).toBeInstanceOf(FileConflict)

      const savedV2 = await client.promise.saveEditor({
        actor: "owner",
        token: opened.token,
        documentId: reg.document.id,
        expectedSha256: opened.baseSha256,
        bytes: binBytes
      })
      expect(savedV2.versionNo).toBe(2)

      const closed = await client.promise.closeEditor(opened.token)
      expect(closed.closed).toBe(true)

      const afterCloseErr = await Effect.runPromise(
        Effect.flip(client.getEditorInfo(opened.token))
      )
      expect(afterCloseErr).toBeInstanceOf(NotFound)

      const fonts = await client.promise.ensureEditorFonts(env.fontsDir)
      expect(fonts.files.length).toBeGreaterThan(0)
      expect(fonts.allFontsJsContent).toContain("__fonts_files")
      const allFontsJs = await client.promise.getAllFontsJs(env.fontsDir)
      expect(allFontsJs).toBe(fonts.allFontsJsContent)

      // 6. Subscribe to /events SSE and verify both JobService and Maverick events arrive
      const receivedEvents: Array<MvryksServerEvent> = []
      let sseOpened = false
      const unsub = client.subscribeEvents(
        (ev) => {
          receivedEvents.push(ev)
        },
        {
          onOpen: () => {
            sseOpened = true
          }
        }
      )

      const openDeadline = Date.now() + 5_000
      while (!sseOpened && Date.now() < openDeadline) {
        await new Promise((r) => setTimeout(r, 25))
      }
      expect(sseOpened).toBe(true)

      // Trigger job events via jobs.submit (document.exportPdf)
      const submittedJob = (await client.promise.executeCapability({
        capability: "jobs.submit",
        actor: "owner",
        payload: { kind: "document.exportPdf", documentId: reg.document.id }
      })) as { readonly id: string }

      // Trigger Maverick event via agentStart + agentPrompt
      await client.promise.agentStart({
        actor: "owner",
        workspaceCwd: env.baseDir,
        matterId: matter.id
      })
      const promptRes = await client.promise.agentPrompt("Ping")
      expect(promptRes.disposition).toBe("running")

      const eventDeadline = Date.now() + 15_000
      while (Date.now() < eventDeadline) {
        const hasSucceededJob = receivedEvents.some(
          (e) => e.channel === "job" && e.job.id === submittedJob.id && e.job.status === "succeeded"
        )
        const hasMaverickEvent = receivedEvents.some((e) => e.channel === "maverick")
        if (hasSucceededJob && hasMaverickEvent) break
        await new Promise((r) => setTimeout(r, 50))
      }

      unsub()

      expect(
        receivedEvents.some(
          (e) => e.channel === "job" && e.job.id === submittedJob.id && e.job.status === "succeeded"
        )
      ).toBe(true)
      expect(receivedEvents.some((e) => e.channel === "maverick")).toBe(true)

      // 7. Shutdown cleanly
      const shutdown = await client.promise.shutdown()
      expect(shutdown.shuttingDown).toBe(true)
      const exitCode = await waitForExit(child)
      expect(exitCode).toBe(0)
      expect(fs.existsSync(env.runtimeFile)).toBe(false)
    } finally {
      if (child.exitCode === null) {
        child.kill("SIGKILL")
        await waitForExit(child).catch(() => undefined)
      }
      try {
        fs.rmSync(env.baseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
      } catch {
        // Best-effort temp cleanup on Windows
      }
    }
  }, 45_000)

  it("decouples Electron Main and EditorHost from SQLite, AppLayer, and MaverickSupervisor", () => {
    const mainSrc = fs.readFileSync(path.resolve("apps/desktop/electron/main.ts"), "utf8")
    const editorHostSrc = fs.readFileSync(path.resolve("apps/desktop/electron/editor-host.ts"), "utf8")
    const oxlintCfg = JSON.parse(fs.readFileSync(path.resolve(".oxlintrc.json"), "utf8")) as {
      readonly rules?: Record<string, string>
    }
    const pluginSrc = fs.readFileSync(path.resolve("tools/oxlint-mvryks-plugin.mjs"), "utf8")

    const forbiddenPatterns = [
      "makeAppLayer",
      "ManagedRuntime",
      "MaverickSupervisor",
      "ConverterService",
      "DocumentService",
      "EditorSessionService",
      "ActorService",
      "src/db/",
      "src/desktop/bridge",
      "src/service/Server"
    ]

    for (const pattern of forbiddenPatterns) {
      expect(mainSrc).not.toContain(pattern)
      expect(editorHostSrc).not.toContain(pattern)
    }

    // Electron main uses ensureMvryksService + Client.ts + hardened BrowserWindow flags
    expect(mainSrc).toContain("ensureMvryksService")
    expect(mainSrc).toContain("makeMvryksTransportClient")
    expect(mainSrc).toContain("subscribeEvents")
    expect(mainSrc).toContain("contextIsolation: true")
    expect(mainSrc).toContain("nodeIntegration: false")
    expect(mainSrc).toContain("sandbox: true")

    // EditorHost delegates via Client.ts
    expect(editorHostSrc).toContain("MvryksTransportClient")
    expect(editorHostSrc).toContain("openEditor")
    expect(editorHostSrc).toContain("saveEditor")
    expect(editorHostSrc).toContain("downloadEditorBinary")

    // Architectural lint boundary is configured
    expect(oxlintCfg.rules?.["mvryks/no-backend-in-desktop"]).toBe("error")
    expect(pluginSrc).toContain("no-backend-in-desktop")
  })
})
