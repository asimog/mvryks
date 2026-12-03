import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { CAPABILITY_CATALOGUE, executeCapability } from "../src/capabilities/catalogue.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"
import { MCP_REGISTERED_TOOLS } from "../src/mcp/server.ts"
import { runServiceDaemon } from "../src/service/Server.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { CAPABILITY_DESKTOP_CHANNELS } from "../src/transport/desktop-channels.generated.ts"
import { readRuntimeDiscovery } from "../src/transport/Discovery.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (relative: string): string => fs.readFileSync(path.join(repoRoot, relative), "utf8")
const exists = (relative: string): boolean => fs.existsSync(path.join(repoRoot, relative))

const makeTempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix))

const waitFor = async <T>(fn: () => T | null | undefined, timeoutMs = 10_000): Promise<T> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = fn()
    if (value !== null && value !== undefined) return value
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error("Timed out waiting for condition")
}

describe("FM-01.3 duplicate surface retirement", () => {
  it("keeps one typed HTTP API plus /events", () => {
    const server = read("src/service/Server.ts")
    expect(server.match(/HttpRouter\.route\(/g)?.length ?? 0).toBe(1)
    expect(server).toContain('"/events"')
    for (const retired of [
      '"/capability"',
      '"/agent/newSession"',
      '"/agent/sessions/list"',
      '"/agent/sessions/show"',
      '"/agent/sessions/fork"',
      "makeExtraRoutes",
      "runDomain"
    ]) {
      expect(server).not.toContain(retired)
    }

    const cliRuntime = read("src/cli/runtime.ts")
    for (const retired of ["requestServiceJson", "callLiveAgentEndpoint", "executeAgentSessionOp"]) {
      expect(cliRuntime).not.toContain(retired)
    }
    const cliMain = read("src/cli/main.ts")
    expect(cliMain).not.toContain('"/agent/')
    expect(cliMain).not.toContain('"/capability"')
  })

  it(
    "returns 404 for retired aliases and serves the canonical capability route",
    { timeout: 20_000 },
    async () => {
      const baseDir = makeTempDir("mvryks-fm01-3-http-")
      const runtimeFile = path.join(baseDir, "runtime.json")
      const token = "fm013-master"
      const daemon = Effect.runFork(
        runServiceDaemon({
          dbPath: path.join(baseDir, "mvryks.db"),
          port: 0,
          runtimeFile,
          token
        })
      )
      try {
        const discovery = await waitFor(() => readRuntimeDiscovery(runtimeFile))
        const baseUrl = `http://127.0.0.1:${discovery.port}`
        const headers = {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        }
        const init = await fetch(`${baseUrl}/capabilities/execute`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            capability: "workspace.init",
            payload: {
              firmName: "Retired Alias Chambers",
              rootPath: path.join(baseDir, "firm"),
              ownerHandle: "owner",
              ownerDisplayName: "Owner"
            }
          })
        })
        expect(init.status).toBe(200)

        const legacyCapability = await fetch(`${baseUrl}/capability`, {
          method: "POST",
          headers,
          body: JSON.stringify({ capability: "workspace.status", payload: {} })
        })
        expect(legacyCapability.status).toBe(404)

        const legacySession = await fetch(`${baseUrl}/agent/newSession`, {
          method: "POST",
          headers,
          body: JSON.stringify({})
        })
        expect(legacySession.status).toBe(404)

        const canonical = await fetch(`${baseUrl}/capabilities/execute`, {
          method: "POST",
          headers,
          body: JSON.stringify({ capability: "workspace.status", payload: {} })
        })
        expect(canonical.status).toBe(200)
      } finally {
        await Effect.runPromise(Fiber.interrupt(daemon))
        fs.rmSync(baseDir, { recursive: true, force: true })
      }
    }
  )

  it("folds FileBrokerService into DocumentService", () => {
    expect(exists("src/features/documents/FileBrokerService.ts")).toBe(false)
    expect(read("src/features/documents/public.ts")).not.toContain("FileBrokerService")
    expect(read("src/features/matters/capabilities.ts")).not.toContain("FileBrokerService")
  })

  it("splits MaverickSupervisor into process, session, and credential services", () => {
    expect(exists("src/services/MaverickSupervisor.ts")).toBe(false)
    for (const file of [
      "src/services/MaverickProcessManager.ts",
      "src/services/MaverickSessionCoordinator.ts",
      "src/services/MaverickCredentialBridge.ts"
    ]) {
      const content = read(file)
      expect(content).toContain("Context.Service")
      expect(content).not.toContain("../features/")
    }
    for (const file of [
      "src/service/Server.ts",
      "src/services/AgentApprovalCoordinator.ts",
      "src/features/agents/service.ts"
    ]) {
      expect(read(file)).not.toContain("MaverickSupervisor")
    }
    const appLayer = read("src/services/AppLayer.ts")
    expect(appLayer).toContain("MaverickProcessManager")
    expect(appLayer).toContain("MaverickSessionCoordinator")
    expect(appLayer).toContain("MaverickCredentialBridge")
  })

  it("retires the hand-written desktop facade", () => {
    expect(exists("apps/desktop/src/client/desktop-client.ts")).toBe(false)
    const rendererFiles = [
      "apps/desktop/src/client/context.tsx",
      "apps/desktop/src/client/events.ts",
      "apps/desktop/src/client/session.ts",
      "apps/desktop/src/features/documents/store.ts",
      "apps/desktop/src/features/review-tables/store.ts",
      "apps/desktop/src/features/verification/store.ts"
    ]
    for (const file of rendererFiles) {
      expect(read(file)).not.toContain("desktop-client")
    }
    expect(read("apps/desktop/src/features/documents/store.ts")).toContain("commands.call")
    expect(read("apps/desktop/src/features/review-tables/store.ts")).toContain("commands.call")
    expect(read("apps/desktop/src/features/verification/store.ts")).toContain("commands.call")
    const desktopCommands = read("apps/desktop/src/client/commands.ts")
    expect(desktopCommands).toContain("@generated by tools/generate-capabilities.mjs")
    expect(desktopCommands.match(/^\s+"[^"]+": \{ name:/gm)?.length ?? 0).toBe(85)
  })

  it("keeps the capability surface frozen", () => {
    expect(CAPABILITY_CATALOGUE).toHaveLength(187)
    expect(MCP_REGISTERED_TOOLS).toHaveLength(54)
    expect(CAPABILITY_DESKTOP_CHANNELS).toHaveLength(85)
  })

  it.effect("preserves matter.* file-broker behavior through the folded DocumentService", () => {
    const baseDir = makeTempDir("mvryks-fm01-3-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService

      yield* workspace.initWorkspace({
        firmName: "Surface Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      const matter = yield* matters.openMatter(owner, { title: "Folded Broker Matter" })

      const registered = (yield* executeCapability("document.register", "owner", {
        matterId: matter.id,
        relativePath: "Orders/order.txt",
        title: "Court Order",
        docType: "evidence",
        lifecycleState: "original_evidence",
        content: "Injunction Granted Against Beta Corp"
      })) as { document: { id: string } }

      const files = (yield* executeCapability("matter.list_assigned_files", "owner", {
        matterId: matter.id
      })) as ReadonlyArray<{ documentId: string; relativePath: string }>
      expect(files.some((entry) => entry.documentId === registered.document.id)).toBe(true)

      const evidence = (yield* executeCapability("matter.read_evidence", "owner", {
        matterId: matter.id,
        documentId: registered.document.id
      })) as { content: string }
      expect(evidence.content).toContain("Injunction Granted Against Beta Corp")

      const extracted = (yield* executeCapability("matter.extract_text", "owner", {
        matterId: matter.id,
        documentId: registered.document.id
      })) as { extractedText: string }
      expect(extracted.extractedText).toContain("Injunction Granted Against Beta Corp")
    }).pipe(Effect.provide(layer), Effect.ensuring(Effect.sync(() => fs.rmSync(baseDir, { recursive: true, force: true }))))
  })
})