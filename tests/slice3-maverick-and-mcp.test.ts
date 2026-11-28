import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as McpTest from "effect/ai/McpTest"
import { RpcClient } from "maverick/rpc-client"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { MVRYKS_MCP_PROTOCOLS, makeMvryksMcpRegistrations } from "../src/mcp/server.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s3-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace"),
    agentDir: path.join(baseDir, "maverick-agent")
  }
}

describe("Slice 3 — Maverick Harness & Matter Context", () => {
  it.effect("exposes Effect McpServer tools with actor-scoped permissions and agent audit trail", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const appLayer = makeAppLayer(env.dbPath)

      const setup = yield* Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const actors = yield* ActorService
        const matters = yield* MatterService

        yield* ws.initWorkspace({
          firmName: "Chambers MCP",
          rootPath: env.rootPath,
          ownerHandle: "rahul",
          ownerDisplayName: "Rahul"
        })
        const owner = yield* actors.resolveActor("rahul")
        yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
        const secretMatter = yield* matters.openMatter(owner, {
          title: "Confidential Arbitration",
          summary: "Owner-only matter"
        })
        return { secretMatter }
      }).pipe(Effect.provide(appLayer))

      const ownerRegs = makeMvryksMcpRegistrations("rahul").pipe(Layer.provide(appLayer))
      const ownerOut = yield* Effect.gen(function*() {
        const client = yield* McpTest.makeClient(ownerRegs, { protocols: MVRYKS_MCP_PROTOCOLS })
        const tools = yield* client.listTools()
        const opened = yield* client.callTool({
          name: "matter_open",
          arguments: { title: "Agent Intake Matter", summary: "Opened via MCP" }
        })
        const summary = yield* client.callTool({
          name: "matter_summarize",
          arguments: { matterId: setup.secretMatter.id }
        })
        return { tools, opened, summary }
      }).pipe(Effect.scoped)

      expect(ownerOut.tools.tools.map((t) => t.name)).toContain("matter_get_context")
      expect(ownerOut.opened.isError).not.toBe(true)
      expect(ownerOut.summary.isError).not.toBe(true)

      const staffRegs = makeMvryksMcpRegistrations("asha").pipe(Layer.provide(appLayer))
      const staffDenied = yield* Effect.gen(function*() {
        const client = yield* McpTest.makeClient(staffRegs, { protocols: MVRYKS_MCP_PROTOCOLS })
        return yield* client.callTool({
          name: "matter_get_context",
          arguments: { matterId: setup.secretMatter.id }
        })
      }).pipe(Effect.scoped)

      expect(staffDenied.isError).toBe(true)

      const auditEvents = yield* AuditService.use((a) => a.listRecent(10)).pipe(Effect.provide(appLayer))
      expect(auditEvents.some((e) => e.action === "matter.opened" && e.performerKind === "agent")).toBe(true)
    }))

  it("launches pure Pi 1.7.0 maverick binary in --mode rpc and responds to getState", async () => {
    const env = makeTempEnv()
    fs.mkdirSync(env.agentDir, { recursive: true })
    const maverickCli = path.resolve("packages/maverick/dist/cli.js")

    const client = new RpcClient({
      cliPath: maverickCli,
      cwd: env.baseDir,
      args: ["--no-builtin-tools", "--no-extensions", "--no-session"],
      env: {
        MAVERICK_CODING_AGENT_DIR: env.agentDir
      }
    })

    await client.start()
    try {
      const state = await client.getState()
      expect(state.isStreaming).toBe(false)
      expect(typeof state.sessionId).toBe("string")
    } finally {
      await client.stop()
    }
  })
})
