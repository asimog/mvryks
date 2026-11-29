import { describe, expect, it } from "@effect/vitest"
import { spawn, type ChildProcess } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { readRuntimeDiscovery, type RuntimeDiscoveryInfo } from "../src/service/Server.ts"

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-stage1c-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace"),
    runtimeFile: path.join(baseDir, "runtime.json"),
    agentDir: path.join(baseDir, "maverick-agent")
  }
}

const waitForRuntime = async (runtimeFile: string, child: ChildProcess, stderrRef: { text: string }): Promise<RuntimeDiscoveryInfo> => {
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
  const child = spawn(process.execPath, [path.resolve("src/service/bin.ts")], {
    cwd: path.resolve("."),
    env: { ...process.env, ...envVars },
    stdio: ["ignore", "pipe", "pipe"]
  })
  child.stderr?.on("data", (d) => {
    stderrRef.text += String(d)
  })
  return { child, stderrRef }
}

describe("Stage 1C — Long-Lived Headless mvryks Daemon", () => {
  it("runs headless over HTTP, serves /health & sequential capabilities, supervises Maverick, and cleans up on shutdown", async () => {
    const env = makeTempEnv()
    fs.mkdirSync(env.agentDir, { recursive: true })
    const { child, stderrRef } = spawnDaemon({
      MVRYKS_DB: env.dbPath,
      MVRYKS_RUNTIME_FILE: env.runtimeFile,
      MVRYKS_PORT: "0"
    })

    try {
      const runtime = await waitForRuntime(env.runtimeFile, child, stderrRef)
      expect(runtime.pid).toBe(child.pid)
      expect(runtime.port).toBeGreaterThan(0)
      expect(runtime.dbPath).toBe(env.dbPath)
      expect(runtime.token.length).toBeGreaterThanOrEqual(32)

      const baseUrl = `http://127.0.0.1:${runtime.port}`

      // 1. /health is open and never leaks token
      const healthRes = await fetch(`${baseUrl}/health`)
      expect(healthRes.status).toBe(200)
      const healthJson = (await healthRes.json()) as {
        readonly ok: boolean
        readonly pid: number
        readonly port: number
        readonly token?: string
        readonly maverick: { readonly status: string }
      }
      expect(healthJson.ok).toBe(true)
      expect(healthJson.pid).toBe(child.pid)
      expect(healthJson.port).toBe(runtime.port)
      expect(healthJson.token).toBeUndefined()
      expect(healthJson.maverick.status).toBe("stopped")

      // 2. Bearer token required on control/capability endpoints
      const unauthRes = await fetch(`${baseUrl}/capability`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capability: "workspace.status" })
      })
      expect(unauthRes.status).toBe(401)

      const authHeaders = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${runtime.token}`
      }

      // 3. Sequential capability requests against single long-lived service
      const initRes = await fetch(`${baseUrl}/capability`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          capability: "workspace.init",
          payload: {
            firmName: "Daemon Chambers",
            rootPath: env.rootPath,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })
      })
      expect(initRes.status).toBe(200)
      const initBody = (await initRes.json()) as { readonly ok: boolean }
      expect(initBody.ok).toBe(true)

      const openRes = await fetch(`${baseUrl}/capability`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          capability: "matter.open",
          actor: "owner",
          payload: { title: "Long-Lived Matter" }
        })
      })
      expect(openRes.status).toBe(200)
      const openBody = (await openRes.json()) as { readonly ok: boolean; readonly data: { readonly id: string; readonly title: string } }
      expect(openBody.ok).toBe(true)
      expect(openBody.data.title).toBe("Long-Lived Matter")

      const listRes = await fetch(`${baseUrl}/capability`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          capability: "matter.list",
          actor: "owner"
        })
      })
      expect(listRes.status).toBe(200)
      const listBody = (await listRes.json()) as { readonly ok: boolean; readonly data: ReadonlyArray<{ readonly id: string }> }
      expect(listBody.data.map((m) => m.id)).toContain(openBody.data.id)

      // 4. Maverick lifecycle via /agent/* endpoints
      const startRes = await fetch(`${baseUrl}/agent/start`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          actor: "owner",
          workspaceCwd: env.baseDir,
          matterId: openBody.data.id,
          agentDir: env.agentDir,
          noExtensions: true,
          noSession: true
        })
      })
      expect(startRes.status).toBe(200)
      const startBody = (await startRes.json()) as { readonly ok: boolean; readonly data: { readonly sessionId: string } }
      expect(startBody.ok).toBe(true)
      expect(typeof startBody.data.sessionId).toBe("string")

      const statusRes = await fetch(`${baseUrl}/agent/status`, { headers: authHeaders })
      expect(statusRes.status).toBe(200)
      const statusBody = (await statusRes.json()) as {
        readonly ok: boolean
        readonly data: { readonly status: string; readonly actorHandle: string; readonly matterId: string }
      }
      expect(statusBody.data.status).toBe("running")
      expect(statusBody.data.actorHandle).toBe("owner")
      expect(statusBody.data.matterId).toBe(openBody.data.id)

      const stopRes = await fetch(`${baseUrl}/agent/stop`, { method: "POST", headers: authHeaders })
      expect(stopRes.status).toBe(200)

      // 5. Graceful shutdown cleans up runtime.json and exits 0
      const shutdownRes = await fetch(`${baseUrl}/shutdown`, { method: "POST", headers: authHeaders })
      expect(shutdownRes.status).toBe(200)

      const exitCode = await waitForExit(child)
      expect(exitCode).toBe(0)
      expect(fs.existsSync(env.runtimeFile)).toBe(false)
    } finally {
      if (child.exitCode === null) {
        child.kill("SIGKILL")
        await waitForExit(child)
      }
      fs.rmSync(env.baseDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    }
  }, 30_000)

  it("isolates Maverick child crashes without crashing the mvryks service daemon", async () => {
    const env = makeTempEnv()
    const crashingStub = path.join(env.baseDir, "crashing-maverick.mjs")
    fs.writeFileSync(
      crashingStub,
      [
        'import * as http from "node:http"',
        'const server = http.createServer((req, res) => {',
        '  const url = req.url ?? "/"',
        '  if (req.method === "GET" && url === "/health") {',
        '    res.writeHead(200, { "content-type": "application/json" })',
        '    res.end(JSON.stringify({ ok: true, status: "ready" }))',
        '    return',
        '  }',
        '  if (req.method === "GET" && url.startsWith("/events")) {',
        '    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })',
        '    res.write(": ready\\n\\n")',
        '    return',
        '  }',
        '  if (req.method === "POST" && url === "/sessions") {',
        '    res.writeHead(200, { "content-type": "application/json" })',
        '    res.end(JSON.stringify({',
        '      ok: true,',
        '      data: {',
        '        sessionId: "stub-sess",',
        '        state: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "all", sessionId: "stub-sess", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 }',
        '      }',
        '    }))',
        '    return',
        '  }',
        '  if (req.method === "POST" && url.endsWith("/runs")) {',
        '    process.exit(1)',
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
      MVRYKS_MAVERICK_CLI: crashingStub
    })

    try {
      const runtime = await waitForRuntime(env.runtimeFile, child, stderrRef)
      const baseUrl = `http://127.0.0.1:${runtime.port}`
      const authHeaders = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${runtime.token}`
      }

      // Initialize workspace
      const initRes = await fetch(`${baseUrl}/capability`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          capability: "workspace.init",
          payload: {
            firmName: "Resilient Chambers",
            rootPath: env.rootPath,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })
      })
      expect(initRes.status).toBe(200)

      // Start stub Maverick
      const startRes = await fetch(`${baseUrl}/agent/start`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          actor: "owner",
          workspaceCwd: env.baseDir
        })
      })
      expect(startRes.status).toBe(200)

      // Trigger Maverick crash via /agent/prompt
      const promptRes = await fetch(`${baseUrl}/agent/prompt`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ message: "crash now" })
      })
      expect(promptRes.status).toBe(500)
      const promptErr = (await promptRes.json()) as { readonly ok: boolean; readonly error: { readonly tag: string } }
      expect(promptErr.ok).toBe(false)
      expect(promptErr.error.tag).toBe("StorageError")

      // Daemon itself must still be alive, /health 200, Maverick status "degraded", and capabilities still work
      const healthRes = await fetch(`${baseUrl}/health`)
      expect(healthRes.status).toBe(200)
      const health = (await healthRes.json()) as { readonly ok: boolean; readonly maverick: { readonly status: string } }
      expect(health.ok).toBe(true)
      expect(health.maverick.status).toBe("degraded")

      const statusRes = await fetch(`${baseUrl}/agent/status`, { headers: authHeaders })
      expect(statusRes.status).toBe(200)
      const status = (await statusRes.json()) as { readonly data: { readonly status: string; readonly lastError: string | null } }
      expect(status.data.status).toBe("degraded")
      expect(status.data.lastError).toMatch(/exited|closed|failed/i)

      const capRes = await fetch(`${baseUrl}/capability`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ capability: "workspace.status" })
      })
      expect(capRes.status).toBe(200)

      // Graceful shutdown still works cleanly
      const shutdownRes = await fetch(`${baseUrl}/shutdown`, { method: "POST", headers: authHeaders })
      expect(shutdownRes.status).toBe(200)
      const exitCode = await waitForExit(child)
      expect(exitCode).toBe(0)
      expect(fs.existsSync(env.runtimeFile)).toBe(false)
    } finally {
      if (child.exitCode === null) {
        child.kill("SIGKILL")
        await waitForExit(child)
      }
      fs.rmSync(env.baseDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    }
  }, 30_000)
})
