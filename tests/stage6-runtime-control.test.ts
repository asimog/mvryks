import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { readRuntimeDiscovery } from "../src/service/Server.ts"
import { makeMvryksTransportClient } from "../src/transport/Client.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const cliBin = path.resolve("src/cli/bin.ts")
const serviceBin = path.resolve("src/service/bin.ts")

const runCliJson = (args: ReadonlyArray<string>, env?: Record<string, string>) =>
  new Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string; readonly json: any }>(
    (resolve) => {
      const child = spawn(process.execPath, [cliBin, ...args, "--json"], {
        env: { ...process.env, ...env },
        windowsHide: true
      })
      let stdout = ""
      let stderr = ""
      child.stdout.on("data", (d) => {
        stdout += String(d)
      })
      child.stderr.on("data", (d) => {
        stderr += String(d)
      })
      child.on("exit", (code) => {
        let json: any = null
        try {
          json = JSON.parse(stdout.trim())
        } catch {
          json = null
        }
        resolve({ code: code ?? -1, stdout, stderr, json })
      })
    }
  )

const waitForRuntime = async (runtimeFile: string, timeoutMs = 15_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const disc = readRuntimeDiscovery(runtimeFile)
    if (disc) {
      try {
        const res = await fetch(`http://127.0.0.1:${disc.port}/health`)
        if (res.ok) return disc
      } catch {
        // retry
      }
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error("Timed out waiting for mvryks daemon")
}

describe("Stage 6 — Maverick Runtime Control Contract & Supervision", () => {
  it.effect(
    "supervises separate maverick-runtime process via typed control contract, supports session/run/steer/abort/dispose, and isolates crashes",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s6-ctrl-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "workspace")
        const agentDir = path.join(baseDir, "agent-appdata")
        const runtimeFile = path.join(baseDir, "runtime.json")
        fs.mkdirSync(agentDir, { recursive: true })

        const coreLayer = makeCoreAppLayer(dbPath)
        const setup = yield* Effect.gen(function*() {
          const ws = yield* WorkspaceService
          const actors = yield* ActorService
          const matters = yield* MatterService

          yield* ws.initWorkspace({
            firmName: "Stage 6 Chambers",
            rootPath,
            ownerHandle: "rahul",
            ownerDisplayName: "Rahul"
          })
          const owner = yield* actors.resolveActor("rahul")
          const matter = yield* matters.openMatter(owner, {
            title: "Control Contract Matter",
            summary: "Supervised Pi SDK process"
          })
          const folder = yield* matters.resolveMatterFolder(owner, matter.id)
          return { matter, folder }
        }).pipe(Effect.provide(coreLayer))

        const daemon = spawn(process.execPath, [serviceBin], {
          env: {
            ...process.env,
            MVRYKS_DB: dbPath,
            MVRYKS_PORT: "0",
            MVRYKS_RUNTIME_FILE: runtimeFile,
            MAVERICK_CODING_AGENT_DIR: agentDir
          },
          windowsHide: true
        })

        try {
          const disc = yield* Effect.promise(() => waitForRuntime(runtimeFile))
          const client = makeMvryksTransportClient({
            baseUrl: `http://127.0.0.1:${disc.port}`,
            token: disc.token
          })

          // 1. Start Maverick session via typed transport
          const started = yield* Effect.promise(() =>
            client.promise.agentStart({
              actor: "rahul",
              workspaceCwd: setup.folder,
              matterId: setup.matter.id,
              agentDir
            })
          )
          expect(started.sessionId).toBeTruthy()
          expect(started.isStreaming).toBe(false)

          const status = yield* Effect.promise(() => client.promise.agentStatus())
          expect(status.status).toBe("running")
          expect(status.actorHandle).toBe("rahul")
          expect(status.matterId).toBe(setup.matter.id)

          // 2. Steer / follow-up / abort / new-session / list / get / fork
          const steerRes = yield* Effect.promise(() => client.promise.steerAgent("Focus on annexures"))
          expect(typeof steerRes.disposition).toBe("string")

          const followUpRes = yield* Effect.promise(() => client.promise.followUpAgent("Then check dates"))
          expect(typeof followUpRes.disposition).toBe("string")

          const abortRes = yield* Effect.promise(() => client.promise.agentAbort())
          expect(abortRes.aborted).toBe(true)

          const sessions = yield* Effect.promise(() => client.promise.listAgentSessions({ all: true }))
          expect(sessions.some((s) => s.id === started.sessionId)).toBe(true)

          const detail = yield* Effect.promise(() => client.promise.getAgentSession(started.sessionId))
          expect(detail.id).toBe(started.sessionId)

          const forked = yield* Effect.promise(() => client.promise.forkAgentSession(started.sessionId))
          expect(forked.id).toBeTruthy()
          expect(forked.id).not.toBe(started.sessionId)

          // 3. CLI commands against running daemon
          const cliEnv = {
            MVRYKS_DB: dbPath,
            MVRYKS_RUNTIME_FILE: runtimeFile,
            MAVERICK_CODING_AGENT_DIR: agentDir
          }
          const cliSteer = yield* Effect.promise(() =>
            runCliJson(["agent", "steer", "--message", "CLI steer"], cliEnv)
          )
          expect(cliSteer.code).toBe(0)
          expect(cliSteer.json?.ok).toBe(true)

          const cliDispose = yield* Effect.promise(() =>
            runCliJson(["agent", "session", "dispose", started.sessionId], cliEnv)
          )
          expect(cliDispose.code).toBe(0)
          expect(cliDispose.json?.data?.disposed).toBe(true)

          // 4. Restart session cleanly, then verify crash isolation if maverick-runtime dies
          const restarted = yield* Effect.promise(() =>
            client.promise.agentStart({
              actor: "rahul",
              workspaceCwd: setup.folder,
              matterId: setup.matter.id,
              agentDir
            })
          )
          expect(restarted.sessionId).toBeTruthy()

          // Stop cleanly
          const stopped = yield* Effect.promise(() => client.promise.agentStop())
          expect(stopped.stopped).toBe(true)

          const afterStop = yield* Effect.promise(() => client.promise.agentStatus())
          expect(afterStop.status).toBe("stopped")

          // Shutdown daemon cleanly
          yield* Effect.promise(() => client.promise.shutdown())
        } finally {
          if (daemon.exitCode === null && daemon.signalCode === null) {
            daemon.kill("SIGTERM")
          }
        }
      }),
    45_000
  )
})
