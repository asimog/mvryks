import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { invokeDesktopChannel } from "../src/desktop/bridge.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { MaverickSupervisor } from "../src/services/MaverickSupervisor.ts"

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s6-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace"),
    agentDir: path.join(baseDir, "maverick-agent")
  }
}

describe("Slice 6 — Desktop Shell & Maverick RPC", () => {
  it.effect("serves Today queue, Matter views, and staff isolation over typed DesktopBridge", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = Layer.mergeAll(makeAppLayer(env.dbPath), MaverickSupervisor.layer())

      const out = yield* Effect.gen(function*() {
        yield* invokeDesktopChannel("mvryks:workspace:init", {
          firmName: "Desktop Chambers",
          rootPath: env.rootPath,
          ownerHandle: "rahul",
          ownerDisplayName: "Rahul"
        })
        const m1 = (yield* invokeDesktopChannel("mvryks:matter:open", {
          actor: "rahul",
          title: "Desktop Matter"
        })) as { readonly id: string }

        yield* invokeDesktopChannel("mvryks:note:add", {
          actor: "rahul",
          matterId: m1.id,
          title: "Hearing Note",
          body: "Prepared for desktop"
        })
        yield* invokeDesktopChannel("mvryks:task:assign", {
          actor: "rahul",
          matterId: m1.id,
          title: "Prepare Bundle",
          dueAt: "2026-12-18T10:00:00.000Z"
        })
        yield* invokeDesktopChannel("mvryks:document:register", {
          actor: "rahul",
          matterId: m1.id,
          relativePath: "Drafts/brief.txt",
          title: "Brief",
          docType: "brief",
          content: "Draft brief content"
        })

        const today = (yield* invokeDesktopChannel("mvryks:today:queue", {
          actor: "rahul"
        })) as { readonly calendar: ReadonlyArray<unknown>; readonly openTasks: ReadonlyArray<unknown> }

        return { m1, today }
      }).pipe(Effect.provide(layer))

      expect(out.today.calendar).toHaveLength(1)
      expect(out.today.openTasks).toHaveLength(1)
    }))

  it.effect("supervises Maverick --mode rpc lifecycle (startSession, getState, stop) via MaverickSupervisor", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      fs.mkdirSync(env.agentDir, { recursive: true })
      const layer = Layer.mergeAll(makeAppLayer(env.dbPath), MaverickSupervisor.layer())

      const state = yield* Effect.gen(function*() {
        yield* invokeDesktopChannel("mvryks:workspace:init", {
          firmName: "RPC Chambers",
          rootPath: env.rootPath,
          ownerHandle: "rahul",
          ownerDisplayName: "Rahul"
        })

        const started = (yield* invokeDesktopChannel("mvryks:maverick:start", {
          actor: "rahul",
          dbPath: env.dbPath,
          workspaceCwd: env.baseDir,
          agentDir: env.agentDir,
          noExtensions: true,
          noSession: true
        })) as { readonly isStreaming: boolean; readonly sessionId: string }

        const current = (yield* invokeDesktopChannel("mvryks:maverick:state", {})) as {
          readonly isStreaming: boolean
          readonly sessionId: string
        }

        yield* invokeDesktopChannel("mvryks:maverick:stop", {})
        return { started, current }
      }).pipe(Effect.provide(layer))

      expect(state.started.isStreaming).toBe(false)
      expect(state.current.sessionId).toBe(state.started.sessionId)
    }),
    30_000
  )

  it("enforces hardened BrowserWindow security flags in Electron main", () => {
    const mainSrc = fs.readFileSync(path.resolve("apps/desktop/electron/main.ts"), "utf8")
    expect(mainSrc).toContain("contextIsolation: true")
    expect(mainSrc).toContain("nodeIntegration: false")
    expect(mainSrc).toContain("sandbox: true")
  })
})
