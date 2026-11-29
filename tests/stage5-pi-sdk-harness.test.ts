import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { createMaverickSessionHost } from "@mvryks/maverick-runtime"
import { ActorService } from "../src/services/ActorService.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const waitForTools = async (
  getNames: () => ReadonlyArray<string>,
  predicate: (names: ReadonlyArray<string>) => boolean,
  timeoutMs = 15_000
): Promise<ReadonlyArray<string>> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const names = getNames()
    if (predicate(names)) {
      return names
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return getNames()
}

describe("Stage 5 — Maverick Pi SDK 1.7.0 Harness", () => {
  it.effect(
    "embeds Pi SDK in-process outside repo CWD, loads extensions/skills/AGENTS.md, connects MCP, and guards tools",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s5-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "workspace")
        const agentDir = path.join(baseDir, "agent-appdata")
        fs.mkdirSync(agentDir, { recursive: true })

        const coreLayer = makeCoreAppLayer(dbPath)
        const setup = yield* Effect.gen(function*() {
          const ws = yield* WorkspaceService
          const actors = yield* ActorService
          const matters = yield* MatterService

          yield* ws.initWorkspace({
            firmName: "Stage 5 Chambers",
            rootPath,
            ownerHandle: "rahul",
            ownerDisplayName: "Rahul"
          })
          const owner = yield* actors.resolveActor("rahul")
          const matter = yield* matters.openMatter(owner, {
            title: "Pi SDK Harness Matter",
            summary: "Matter outside repo CWD"
          })
          const folder = yield* matters.resolveMatterFolder(owner, matter.id)
          return { owner, matter, folder }
        }).pipe(Effect.provide(coreLayer))

        fs.writeFileSync(
          path.join(setup.folder, "AGENTS.md"),
          "# Matter Specific Rules\nAlways cite document SHA-256 hashes.\n",
          "utf8"
        )

        const host = yield* Effect.promise(() =>
          createMaverickSessionHost({
            actorHandle: "rahul",
            actorRole: "owner",
            dbPath,
            workspaceCwd: setup.folder,
            matterId: setup.matter.id,
            agentDir,
            mcpExposure: "direct"
          })
        )

        try {
          const extNames = host.getLoadedExtensionNames()
          expect(extNames.some((n) => n.includes("codemode"))).toBe(true)
          expect(extNames.some((n) => n.includes("tool-search"))).toBe(true)
          expect(extNames.some((n) => n.includes("mcp"))).toBe(true)
          expect(extNames.length).toBeGreaterThanOrEqual(5)

          const contextFiles = host.getContextFiles()
          expect(contextFiles.some((f) => f.content.includes("Matter Specific Rules"))).toBe(true)

          const skillNames = host.getSkills().map((s) => s.name)
          expect(skillNames).toContain("matter-briefing")
          expect(skillNames).toContain("matter-intake")

          const activeTools = host.getActiveToolNames()
          expect(activeTools).not.toContain("bash")
          expect(activeTools).not.toContain("write")
          expect(activeTools).not.toContain("edit")
          expect(activeTools).not.toContain("read")

          const registeredNames = yield* Effect.promise(() =>
            waitForTools(
              () => host.getRegisteredTools().map((t) => t.name),
              (names) =>
                names.includes("codemode") &&
                names.includes("tool_search") &&
                names.includes("mcp__mvryks__matter_list")
            )
          )
          expect(registeredNames).toContain("codemode")
          expect(registeredNames).toContain("tool_search")
          expect(registeredNames).toContain("mcp__mvryks__matter_list")
          expect(registeredNames).toContain("mcp__mvryks__matter_get_context")

          // Verify mvryks-guard extension blocks bypass tool calls at tool_call hook
          const guardResult = yield* Effect.promise(() =>
            host.session.extensionRunner.emitToolCall({
              type: "tool_call",
              toolCallId: "tc_guard_1",
              toolName: "bash",
              input: { command: "whoami" }
            } as never)
          )
          expect(guardResult?.block).toBe(true)

          // Verify SessionManager persists inside agentDir (not inside Matter folder)
          const details = host.getSessionDetails()
          expect(details.file).toBeTruthy()
          expect(path.resolve(details.file!).startsWith(path.resolve(agentDir))).toBe(true)
          expect(path.resolve(details.file!).startsWith(path.resolve(setup.folder))).toBe(false)

          // Verify session listing and fork
          host.session.sessionManager.appendMessage({
            role: "user",
            content: [{ type: "text", text: "Summarize this matter" }],
            timestamp: Date.now()
          })
          const sessionsBeforeFork = yield* Effect.promise(() => host.listSessions())
          expect(sessionsBeforeFork.some((s) => s.id === details.id)).toBe(true)

          const forked = yield* Effect.promise(() => host.forkSession())
          expect(forked.cancelled).toBe(false)
          expect(forked.id).not.toBe(details.id)
          expect(forked.file).toBeTruthy()
          expect(path.resolve(forked.file!).startsWith(path.resolve(agentDir))).toBe(true)

          // Resume original session by ID
          const resumedHost = yield* Effect.promise(() =>
            createMaverickSessionHost({
              actorHandle: "rahul",
              actorRole: "owner",
              dbPath,
              workspaceCwd: setup.folder,
              matterId: setup.matter.id,
              agentDir,
              sessionId: details.id,
              mcpExposure: "codemode"
            })
          )
          try {
            expect(resumedHost.getSessionDetails().id).toBe(details.id)
            const resumedTools = yield* Effect.promise(() =>
              waitForTools(
                () => resumedHost.getActiveToolNames(),
                (names) => names.includes("codemode")
              )
            )
            expect(resumedTools).toContain("codemode")
          } finally {
            yield* Effect.promise(() => resumedHost.dispose())
          }
        } finally {
          yield* Effect.promise(() => host.dispose())
        }
      }),
    30_000
  )
})
