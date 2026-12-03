import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach } from "vitest"
import { toRuntimeEvents } from "../packages/maverick-runtime/src/agui-adapter.ts"
import { startMaverickControlServer } from "../packages/maverick-runtime/src/control-server.ts"
import { createMvryksContextExtension } from "../packages/maverick-runtime/src/extensions/mvryks-context.ts"
import { createMvryksGuardExtension } from "../packages/maverick-runtime/src/extensions/mvryks-guard.ts"
import * as generatedRules from "../packages/maverick-runtime/src/generated/policy-rules.generated.ts"
import { createMaverickSessionHost } from "../packages/maverick-runtime/src/sdk-host.ts"
import {
  ALWAYS_DENIED_FOR_AGENTS,
  BLOCKED_BYPASS_TOOLS,
  CODEMODE_READ_ALLOWED_PREFIXES,
  CREATOR_ALLOWED_DEV_TOOLS
} from "../src/domain/policyRules.ts"
import { asAssignmentId, asMatterId, asUserId, asWorkerId, asWorkspaceId } from "../src/domain/ids.ts"
import type { TrustedAssignmentContext } from "../src/domain/assignment.ts"
import { runtimeEventToAguiEvents } from "../src/runtime/agui.ts"
import { parseRuntimeEventJson } from "../src/runtime/client.ts"
import { runServiceDaemon } from "../src/service/Server.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { ContextAssembler } from "../src/features/context/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { evaluatePolicyDecision } from "../src/services/PolicyService.ts"
import { resolveMaverickRuntimeRoot } from "../src/services/RuntimePaths.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"
import { makeMvryksTransportClient } from "../src/transport/Client.ts"
import { readRuntimeDiscovery } from "../src/transport/Discovery.ts"

const tempDirs: Array<string> = []
const makeTempDir = (prefix = "mvryks-step5-"): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

const waitFor = async <T>(fn: () => T | null | undefined, timeoutMs = 10_000): Promise<T> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const val = fn()
    if (val !== null && val !== undefined) return val
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error("Timed out waiting for condition")
}

describe("Step 5: Agent Boundary, Runtime Control Contract & Tool Loadout", () => {
  it("single policy source of truth matches generated runtime rules and ALWAYS_DENIED_FOR_AGENTS blocks all sensitive caps", () => {
    expect(generatedRules.CODEMODE_READ_ALLOWED_PREFIXES).toEqual(CODEMODE_READ_ALLOWED_PREFIXES)
    expect(generatedRules.ALWAYS_DENIED_FOR_AGENTS).toEqual(ALWAYS_DENIED_FOR_AGENTS)
    expect(generatedRules.BLOCKED_BYPASS_TOOLS).toEqual(BLOCKED_BYPASS_TOOLS)
    expect(generatedRules.CREATOR_ALLOWED_DEV_TOOLS).toEqual(CREATOR_ALLOWED_DEV_TOOLS)

    const assignment: TrustedAssignmentContext = {
      actorId: asUserId("usr_staff"),
      actorHandle: "asha",
      actorRole: "staff",
      assignmentId: asAssignmentId("asg_policy_test"),
      workerId: asWorkerId("wrk_policy_test"),
      profileId: "maverick-legal",
      workspaceId: asWorkspaceId("wsp_1"),
      matterIds: [asMatterId("mat_alpha")],
      capabilities: ["*"],
      policyVersion: "legal-default-v1",
      correlationId: "cor_policy",
      issuedAt: new Date().toISOString()
    }
    const agentActor = {
      userId: asUserId("usr_staff"),
      handle: "asha",
      displayName: "Asha",
      role: "staff" as const,
      performerKind: "agent" as const
    }

    let guardHandler: ((event: unknown) => unknown) | undefined
    const fakePi = {
      on(event: string, fn: (e: unknown) => unknown) {
        if (event === "tool_call") guardHandler = fn
      }
    }
    void createMvryksGuardExtension({
      profileId: "maverick-legal",
      assignmentId: assignment.assignmentId,
      allowedCapabilities: ["*"]
    })(fakePi as never)
    expect(guardHandler).toBeDefined()

    for (const deniedCap of ALWAYS_DENIED_FOR_AGENTS) {
      const serverDecision = evaluatePolicyDecision({
        assignment,
        actor: agentActor,
        capability: deniedCap,
        action: deniedCap
      })
      expect(serverDecision.decision).toBe("DENY")

      const guardResult = guardHandler!({
        toolName: "mvryks_capability",
        input: { capability: deniedCap }
      }) as { block?: boolean } | undefined
      expect(guardResult?.block).toBe(true)
    }

    // assignments-isolation: cross-matter access is denied for legal worker
    const crossMatter = evaluatePolicyDecision({
      assignment,
      actor: agentActor,
      capability: "matter.get",
      action: "matter.get",
      resource: { kind: "Matter", id: "mat_beta", matterId: "mat_beta" }
    })
    expect(crossMatter.decision).toBe("DENY")
    expect(crossMatter.ruleId).toBe("assignment.cross_matter_denied")
  })

  it("typed Runtime Control Contract validates bodies, protects /credentials on workers, and isolates session paths", async () => {
    const baseDir = makeTempDir("mvryks-ctl-contract-")
    const agentDir = path.join(baseDir, "agent")
    const sharedDir = path.join(baseDir, "shared")
    fs.mkdirSync(path.join(agentDir, "sessions"), { recursive: true })
    fs.mkdirSync(sharedDir, { recursive: true })

    // 1. Isolated worker control server (allowCredentialWrite = false)
    const workerCtl = await startMaverickControlServer({
      port: 0,
      token: "worker-ctl-tok",
      agentDir,
      sharedAgentDir: sharedDir,
      allowCredentialWrite: false
    })
    try {
      const badCreate = await fetch(`${workerCtl.baseUrl}/sessions`, {
        method: "POST",
        headers: {
          Authorization: "Bearer worker-ctl-tok",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ actorHandle: "" })
      })
      expect(badCreate.status).toBe(400)

      const workerCredList = await fetch(`${workerCtl.baseUrl}/credentials`, {
        headers: { Authorization: "Bearer worker-ctl-tok" }
      })
      expect(workerCredList.status).toBe(403)

      const workerCredPut = await fetch(`${workerCtl.baseUrl}/credentials/openai`, {
        method: "PUT",
        headers: {
          Authorization: "Bearer worker-ctl-tok",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ apiKey: "sk-evil" })
      })
      expect(workerCredPut.status).toBe(403)
    } finally {
      await workerCtl.close()
    }

    // 2. Utility control server (allowCredentialWrite = true) owns auth.json
    const utilCtl = await startMaverickControlServer({
      port: 0,
      token: "util-ctl-tok",
      agentDir,
      sharedAgentDir: sharedDir,
      allowCredentialWrite: true
    })
    try {
      const putRes = await fetch(`${utilCtl.baseUrl}/credentials/anthropic`, {
        method: "PUT",
        headers: {
          Authorization: "Bearer util-ctl-tok",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ apiKey: "sk-ant-test-123" })
      })
      expect(putRes.status).toBe(200)
      expect(fs.existsSync(path.join(sharedDir, "auth.json"))).toBe(true)

      const listRes = await fetch(`${utilCtl.baseUrl}/credentials`, {
        headers: { Authorization: "Bearer util-ctl-tok" }
      })
      const listJson = (await listRes.json()) as {
        ok: boolean
        data: { credentials: ReadonlyArray<{ providerId: string; configured: boolean; source: string }> }
      }
      expect(listJson.ok).toBe(true)
      const anthropic = listJson.data.credentials.find((c) => c.providerId === "anthropic")
      expect(anthropic?.configured).toBe(true)
      expect(anthropic?.source).toBe("auth.json")
    } finally {
      await utilCtl.close()
    }
  })

  it("mvryks-context injects sections and selectedTools without setting customPrompt", () => {
    let handler: ((event: unknown) => unknown) | undefined
    const fakePi = {
      on(event: string, fn: (e: unknown) => unknown) {
        if (event === "before_agent_start") handler = fn
      }
    }
    void createMvryksContextExtension(() => ({
      actorHandle: "owner",
      actorRole: "owner",
      profileId: "maverick-legal",
      assignmentId: "asg_ctx_1",
      matterId: "mat_1",
      promptSections: {
        mvryks_identity: "Canonical assembler preamble",
        matter_scope: "Matter Alpha",
        legal_context: "Jurisdiction: IN",
        tool_loadout: "Active: reviewTable.list"
      },
      getSelectedToolNames: () => ["codemode", "mvryks_capability", "mvryks_expand_tools"]
    }))(fakePi as never)

    const systemPromptOptions: {
      customPrompt?: string
      selectedTools?: string[]
      sections: Record<string, string>
    } = {
      sections: {}
    }
    handler!({ systemPromptOptions })
    expect(systemPromptOptions.customPrompt).toBeUndefined()
    expect(systemPromptOptions.selectedTools).toEqual(["codemode", "mvryks_capability", "mvryks_expand_tools"])
    expect(systemPromptOptions.sections.mvryks_identity).toContain("Canonical assembler preamble")
    expect(systemPromptOptions.sections.tool_loadout).toBe("Active: reviewTable.list")
  })

  it("sdk-host applies ContextAssembler active tool loadout and expandCapabilities unlocks only allowed capabilities", async () => {
    const baseDir = makeTempDir("mvryks-sdk-loadout-")
    const agentDir = path.join(baseDir, "agent")
    const wsDir = path.join(baseDir, "workspace")
    fs.mkdirSync(agentDir, { recursive: true })
    fs.mkdirSync(wsDir, { recursive: true })

    const host = await createMaverickSessionHost({
      actorHandle: "owner",
      actorRole: "owner",
      workspaceCwd: wsDir,
      agentDir,
      profileId: "maverick-legal",
      assignmentId: "asg_loadout_1",
      noExtensions: true,
      noSession: true,
      assembledContext: {
        profileId: "maverick-legal",
        allowedCapabilities: ["matter.list", "reviewTable.list", "note.list"],
        recommendedCapabilities: ["reviewTable.list"],
        promptSections: {
          mvryks_identity: "Authoritative identity",
          tool_loadout: "Active: reviewTable.list"
        }
      }
    })

    try {
      expect(host.getActiveCapabilities()).toEqual(["reviewTable.list", "capabilities.*"])
      expect(host.getAllowedCapabilities()).toEqual(["matter.list", "reviewTable.list", "note.list"])
      expect(host.getActiveToolNames()).not.toContain("bash")
      expect(host.getActiveToolNames()).not.toContain("read")

      // Attempt to expand both an allowed capability ("note.list") and an unallowed/denied capability ("approval.decide")
      const expanded = host.expandCapabilities(["note.list", "approval.decide", "matter.open"])
      expect(expanded.expanded).toEqual(["note.list"])
      expect(expanded.activeCapabilities).toContain("note.list")
      expect(expanded.activeCapabilities).not.toContain("approval.decide")
      expect(expanded.activeCapabilities).not.toContain("matter.open")
    } finally {
      await host.dispose()
    }
  })

  it("typed RuntimeEvent -> AG-UI maps text deltas cleanly and handles approval_required / run_resumed without casts", () => {
    const rawPi = {
      type: "message_update",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Cumulative huge text" }]
      },
      assistantMessageEvent: {
        type: "text_delta",
        contentIndex: 0,
        delta: "next-token",
        partial: { role: "assistant", content: [{ type: "text", text: "Cumulative huge text" }] }
      }
    }
    const runtimeEvents = toRuntimeEvents(rawPi, { assignmentId: "asg_stream_1" })
    expect(runtimeEvents).toEqual([{ type: "text_delta", delta: "next-token", assignmentId: "asg_stream_1" }])
    expect(JSON.stringify(runtimeEvents)).not.toContain("Cumulative huge text")

    const parsed = parseRuntimeEventJson(JSON.stringify(runtimeEvents[0]))
    expect(parsed).toEqual(runtimeEvents[0])
    expect(runtimeEventToAguiEvents(parsed!)).toEqual([
      { type: "TEXT_MESSAGE_CONTENT", delta: "next-token", assignmentId: "asg_stream_1" }
    ])

    const interruptEvents = runtimeEventToAguiEvents({
      type: "approval_required",
      interruptId: "intr_1",
      capability: "document.saveBytes",
      action: "document.modify_approved",
      subjectKind: "Document",
      subjectId: "doc_1",
      assignmentId: "asg_stream_1"
    })
    expect(interruptEvents).toEqual([
      {
        type: "INTERRUPT",
        interruptId: "intr_1",
        reason: "Approval required for document.saveBytes (document.modify_approved)",
        capability: "document.saveBytes",
        action: "document.modify_approved",
        subjectKind: "Document",
        subjectId: "doc_1",
        assignmentId: "asg_stream_1"
      }
    ])
  })

  it.effect(
    "ContextAssembler preserves agent performerKind for assignment runs and builds authoritative tool_loadout",
    () => {
      const baseDir = makeTempDir("mvryks-ctx-agent-")
      const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))
      return Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const actors = yield* ActorService
        const matters = yield* MatterService
        const assembler = yield* ContextAssembler
        const audit = yield* AuditService

        yield* ws.initWorkspace({
          firmName: "Context Boundary Chambers",
          rootPath: path.join(baseDir, "firm"),
          ownerHandle: "owner",
          ownerDisplayName: "Owner"
        })
        const owner = yield* actors.resolveActor("owner")
        const matter = yield* matters.openMatter(owner, { title: "Boundary Matter" })

        const assembled = yield* assembler.assemble({
          actorHandle: "owner",
          purpose: "review",
          matterIds: [matter.id],
          assignment: {
            actorId: owner.userId,
            actorHandle: owner.handle,
            actorRole: owner.role,
            assignmentId: asAssignmentId("asg_ctx_agent"),
            workerId: asWorkerId("wrk_ctx_agent"),
            profileId: "maverick-legal",
            workspaceId: asWorkspaceId("wsp_1"),
            matterIds: [matter.id],
            capabilities: ["reviewTable.list", "reviewTable.get", "matter.get"],
            policyVersion: "legal-default-v1",
            correlationId: "cor_ctx",
            issuedAt: new Date().toISOString()
          }
        })

        expect(assembled.allowedCapabilities).toEqual(["reviewTable.list", "reviewTable.get", "matter.get"])
        expect(assembled.recommendedCapabilities).toEqual(["reviewTable.list", "reviewTable.get"])
        expect(assembled.activeCapabilities).toEqual(["reviewTable.list", "reviewTable.get", "capabilities.*"])
        expect(assembled.promptSections.tool_loadout).toContain("reviewTable.list")

        const recent = yield* audit.listRecent(10)
        const ctxAudit = recent.find((e) => e.action === "context.assembled")
        expect(ctxAudit?.performerKind).toBe("agent")
      }).pipe(Effect.provide(layer))
    }
  )

  it(
    "end-to-end daemon boundary: lazy utility sidecar owns auth.json & sessions, single worker-start path enforces credentials & emits AG-UI INTERRUPT/RUN_RESUMED",
    { timeout: 45_000 },
    async () => {
      const baseDir = makeTempDir("mvryks-step5-e2e-")
      const firmRoot = path.join(baseDir, "firm")
      const sharedAgentDir = path.join(baseDir, "shared-agent")
      const dbPath = path.join(baseDir, "mvryks.sqlite")
      const runtimeFile = path.join(baseDir, "runtime.json")
      const masterToken = "step5-master-token"

      const prevShared = process.env.MVRYKS_SHARED_AGENT_DIR
      const prevAllow = process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
      process.env.MVRYKS_SHARED_AGENT_DIR = sharedAgentDir
      process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = "1"

      const capturedWorkerEnvPath = path.join(baseDir, "worker-env.json")
      const realRuntimeBin = path.join(resolveMaverickRuntimeRoot(), "dist", "bin.js")
      const wrapperBin = path.join(baseDir, "runtime-wrapper.mjs")
      fs.writeFileSync(
        wrapperBin,
        `import fs from "node:fs";
import { pathToFileURL } from "node:url";
if (process.env.MVRYKS_MCP_TOKEN) {
  fs.writeFileSync(${JSON.stringify(capturedWorkerEnvPath)}, JSON.stringify({
    MVRYKS_MCP_TOKEN: process.env.MVRYKS_MCP_TOKEN,
    MVRYKS_MCP_URL: process.env.MVRYKS_MCP_URL ?? null,
    MVRYKS_SERVICE_TOKEN: process.env.MVRYKS_SERVICE_TOKEN ?? null,
    MVRYKS_USER_TOKEN: process.env.MVRYKS_USER_TOKEN ?? null,
    MVRYKS_GUARD: process.env.MVRYKS_GUARD ?? null,
    MAVERICK_ALLOW_CREDENTIAL_WRITE: process.env.MAVERICK_ALLOW_CREDENTIAL_WRITE ?? null
  }), "utf8");
}
await import(pathToFileURL(${JSON.stringify(realRuntimeBin)}).href);
`,
        "utf8"
      )

      const daemonFiber = Effect.runFork(
        runServiceDaemon({
          dbPath,
          port: 0,
          runtimeFile,
          token: masterToken,
          maverickCliPath: wrapperBin
        })
      )

      try {
        const discovery = await waitFor(() => readRuntimeDiscovery(runtimeFile))
        const baseUrl = `http://127.0.0.1:${discovery.port}`
        const bootstrapClient = makeMvryksTransportClient({ baseUrl, token: masterToken })

        await bootstrapClient.promise.executeCapability({
          capability: "workspace.init",
          payload: {
            firmName: "Step 5 Chambers",
            rootPath: firmRoot,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })

        const ownerToken = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
        const ownerClient = makeMvryksTransportClient({ baseUrl, token: ownerToken })

        // 1. Provider credentials written & read solely via maverick-runtime lazy utility sidecar
        const setCred = (await ownerClient.promise.executeCapability({
          capability: "provider.credentials.set",
          payload: {
            providerId: "openai",
            apiKey: "sk-step5-test-key"
          }
        })) as { configured: boolean; sharedAgentDir: string }
        expect(setCred.configured).toBe(true)
        expect(fs.existsSync(path.join(sharedAgentDir, "auth.json"))).toBe(true)

        const listCred = (await ownerClient.promise.executeCapability({
          capability: "provider.credentials.list",
          payload: {}
        })) as { credentials: ReadonlyArray<{ providerId: string; configured: boolean; source: string }> }
        expect(listCred.credentials.find((c) => c.providerId === "openai")?.configured).toBe(true)

        // 2. Session listing works when no worker is active via utility sidecar
        const offlineSessions = await ownerClient.promise.listAgentSessions({ all: true })
        expect(Array.isArray(offlineSessions)).toBe(true)

        // 3. Create matter & approved document so worker hits ApprovalRequired when modifying it
        const matter = (await ownerClient.promise.executeCapability({
          capability: "matter.open",
          payload: { title: "Step 5 Boundary Case" }
        })) as { id: string }

        const createdDoc = (await ownerClient.promise.executeCapability({
          capability: "document.register",
          payload: {
            matterId: matter.id,
            relativePath: "Drafts/brief.txt",
            title: "Brief",
            docType: "pleading",
            content: "Initial approved brief"
          }
        })) as { document: { id: string }; versions: ReadonlyArray<{ sha256: string }> }
        const docSha = createdDoc.versions[0]!.sha256

        await ownerClient.promise.executeCapability({
          capability: "document.approve",
          payload: {
            documentId: createdDoc.document.id,
            expectedSha256: docSha,
            rationale: "Lock brief"
          }
        })

        // 4. Start worker through the single agent.assign capability path (HTTP MCP + assignment token)
        const assigned = (await ownerClient.promise.executeCapability({
          capability: "agent.assign",
          payload: {
            profileId: "maverick-legal",
            matterIds: [matter.id],
            capabilities: ["matter.get", "document.list", "document.saveBytes", "note.list", "approval.request"],
            startWorker: true,
            enforceOsIsolation: false,
            noExtensions: true
          }
        })) as {
          context: { assignmentId: string }
          worker: { assignmentId: string; status: string; session: { sessionId: string } }
        }
        expect(assigned.worker.status).toBe("running")
        const assignmentId = assigned.context.assignmentId

        const capturedEnv = JSON.parse(fs.readFileSync(capturedWorkerEnvPath, "utf8")) as Record<string, string | null>
        const workerToken = capturedEnv.MVRYKS_MCP_TOKEN!
        expect(workerToken.startsWith("mvrkw_")).toBe(true)
        expect(capturedEnv.MVRYKS_MCP_URL).toBe(`${baseUrl}/mcp`)
        expect(capturedEnv.MVRYKS_SERVICE_TOKEN).toBeNull()
        expect(capturedEnv.MVRYKS_USER_TOKEN).toBeNull()
        expect(capturedEnv.MVRYKS_GUARD).toBeNull()
        expect(capturedEnv.MAVERICK_ALLOW_CREDENTIAL_WRITE).toBe("0")

        // 4b. /worker/* and /mcp derive assignment identity from mvrkw_ token without x-mvryks-assignment header
        const workerCapNoHeader = await fetch(`${baseUrl}/worker/capabilities/execute`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${workerToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ capability: "matter.get", payload: { matterId: matter.id } })
        })
        expect(workerCapNoHeader.status).toBe(200)

        const mcpNoHeader = await fetch(`${baseUrl}/mcp`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${workerToken}`,
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream"
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-03-26",
              capabilities: {},
              clientInfo: { name: "step5-test", version: "1.0.0" }
            }
          })
        })
        expect(mcpNoHeader.status).toBe(200)

        const expandRes = await fetch(`${baseUrl}/worker/tools/expand`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${workerToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ capabilities: ["note.list", "approval.decide"], reason: "Need note listing" })
        })
        expect(expandRes.status).toBe(200)
        const expandJson = (await expandRes.json()) as {
          expanded: ReadonlyArray<string>
          activeCapabilities: ReadonlyArray<string>
          allowedCapabilities: ReadonlyArray<string>
        }
        expect(expandJson.activeCapabilities).toContain("note.list")
        expect(expandJson.activeCapabilities).not.toContain("approval.decide")

        // 5. Subscribe to /events SSE and verify ApprovalRequired emits AG-UI INTERRUPT and approval.decide emits RUN_RESUMED
        const sseController = new AbortController()
        const sseRes = await fetch(`${baseUrl}/events`, {
          headers: { Authorization: `Bearer ${ownerToken}` },
          signal: sseController.signal
        })
        expect(sseRes.status).toBe(200)
        const reader = sseRes.body!.getReader()
        const decoder = new TextDecoder()
        const collectedEvents: Array<Record<string, unknown>> = []
        let sseConnected = false
        const pumpPromise = (async () => {
          let buf = ""
          while (!sseController.signal.aborted) {
            const { value, done } = await reader.read()
            if (done) break
            buf += decoder.decode(value, { stream: true })
            if (buf.includes(": connected")) {
              sseConnected = true
            }
            const frames = buf.split(/\r?\n\r?\n/)
            buf = frames.pop() ?? ""
            for (const frame of frames) {
              for (const line of frame.split(/\r?\n/)) {
                if (!line.startsWith("data:")) continue
                try {
                  const parsed = JSON.parse(line.slice(5).trim()) as {
                    channel?: string
                    event?: Record<string, unknown>
                  }
                  if (parsed.channel === "agui" && parsed.event) {
                    collectedEvents.push(parsed.event)
                  }
                } catch {
                  // ignore
                }
              }
            }
          }
        })().catch(() => undefined)
        await waitFor(() => (sseConnected ? true : null))

        // Issue a worker token directly via AuthService? No, test with an actual worker token issued for this assignment
        // by calling /worker/capabilities/execute without x-mvryks-assignment using a freshly minted worker token?
        // Even better: verify session listing/showing through the live worker runtime & remove credential cleanup!
        const liveSessions = await ownerClient.promise.listAgentSessions({ all: true })
        expect(liveSessions.length).toBeGreaterThanOrEqual(1)
        const shown = (await ownerClient.promise.getAgentSession(assigned.worker.session.sessionId)) as { id: string }
        expect(shown.id).toBe(assigned.worker.session.sessionId)

        // Trigger ApprovalRequired on /mcp (direct channel) -> verify AG-UI INTERRUPT on /events SSE
        const mcpSessionId = mcpNoHeader.headers.get("mcp-session-id")
        const mcpHeaders: Record<string, string> = {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(mcpSessionId ? { "mcp-session-id": mcpSessionId } : {})
        }
        await fetch(`${baseUrl}/mcp`, {
          method: "POST",
          headers: mcpHeaders,
          body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })
        })
        const mcpApprovalHit = await fetch(`${baseUrl}/mcp`, {
          method: "POST",
          headers: mcpHeaders,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "document_save_bytes",
              arguments: {
                documentId: createdDoc.document.id,
                expectedSha256: docSha,
                bytesBase64: Buffer.from("Amended brief").toString("base64")
              }
            }
          })
        })
        expect(mcpApprovalHit.status).toBe(200)
        const mcpApprovalText = await mcpApprovalHit.text()
        expect(mcpApprovalText).toContain("ApprovalRequired")
        const interruptEvt = await waitFor(() =>
          collectedEvents.find((e) => e.type === "INTERRUPT" && e.capability === "document.saveBytes")
        )
        expect(interruptEvt.assignmentId).toBe(assignmentId)
        expect(interruptEvt.subjectId).toBe(createdDoc.document.id)

        // Worker requests hash-bound approval (scoped to assignmentId) -> human owner decides via ApprovalService -> RUN_RESUMED emitted on /events
        const workerApprovalReqRes = await fetch(`${baseUrl}/worker/capabilities/execute`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${workerToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            capability: "approval.request",
            payload: {
              matterId: matter.id,
              resource: `document:${createdDoc.document.id}`,
              operation: "document.modify_approved",
              targetDocId: createdDoc.document.id,
              contentHash: docSha
            }
          })
        })
        expect(workerApprovalReqRes.status).toBe(200)
        const approvalReq = (await workerApprovalReqRes.json()) as { id: string; assignmentId: string | null }
        expect(approvalReq.assignmentId).toBe(assignmentId)

        await ownerClient.promise.executeCapability({
          capability: "approval.decide",
          payload: {
            approvalId: approvalReq.id,
            decision: "approved",
            rationale: "Approved for Step 5 test"
          }
        })

        const resumed = await waitFor(() =>
          collectedEvents.find((e) => e.type === "RUN_RESUMED" && e.approvalId === approvalReq.id)
        )
        expect(resumed.decision).toBe("approved")
        expect(resumed.assignmentId).toBe(assignmentId)

        sseController.abort()
        await pumpPromise

        // Clean up credential via runtime
        await ownerClient.promise.executeCapability({
          capability: "provider.credentials.remove",
          payload: { providerId: "openai" }
        })
        const afterRemove = (await ownerClient.promise.executeCapability({
          capability: "provider.credentials.list",
          payload: {}
        })) as { credentials: ReadonlyArray<{ providerId: string; source: string }> }
        expect(afterRemove.credentials.find((c) => c.providerId === "openai")?.source).not.toBe("auth.json")
      } finally {
        if (prevShared === undefined) delete process.env.MVRYKS_SHARED_AGENT_DIR
        else process.env.MVRYKS_SHARED_AGENT_DIR = prevShared
        if (prevAllow === undefined) delete process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
        else process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = prevAllow
        await Effect.runPromise(Fiber.interrupt(daemonFiber))
      }
    }
  )

  it(
    "submitRun surfaces per-turn context assembly/push failures instead of ignoring them",
    { timeout: 20_000 },
    async () => {
      const baseDir = makeTempDir("mvryks-step5-ctx-fail-")
      const firmRoot = path.join(baseDir, "firm")
      const dbPath = path.join(baseDir, "mvryks.sqlite")
      const runtimeFile = path.join(baseDir, "runtime.json")
      const masterToken = "step5-ctx-fail-master"
      const failingRuntimePath = path.join(baseDir, "failing-ctx-runtime.mjs")

      fs.writeFileSync(
        failingRuntimePath,
        `import * as http from "node:http";
const token = process.env.MAVERICK_CONTROL_TOKEN || "";
const server = http.createServer(async (req, res) => {
  if ((req.headers.authorization || "") !== "Bearer " + token) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: { tag: "Unauthorized", reason: "bad token" } }));
    return;
  }
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(": connected\\n\\n");
    return;
  }
  if (req.method === "POST" && url.pathname === "/sessions") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: { sessionId: "sess_ctx_fail", state: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", sessionId: "sess_ctx_fail", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 } } }));
    return;
  }
  if (req.method === "POST" && /^\\/sessions\\/[^/]+\\/context$/.test(url.pathname)) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: { tag: "StorageError", reason: "Context push rejected" } }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/shutdown") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, shuttingDown: true }));
    setTimeout(() => process.exit(0), 20);
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, session: null }));
});
server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  process.stdout.write(JSON.stringify({ type: "maverick_control_ready", pid: process.pid, port, baseUrl: "http://127.0.0.1:" + port }) + "\\n");
});
`,
        "utf8"
      )

      const prevAllow = process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
      process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = "1"
      const daemonFiber = Effect.runFork(
        runServiceDaemon({
          dbPath,
          port: 0,
          runtimeFile,
          token: masterToken,
          maverickCliPath: failingRuntimePath
        })
      )

      try {
        const discovery = await waitFor(() => readRuntimeDiscovery(runtimeFile))
        const baseUrl = `http://127.0.0.1:${discovery.port}`
        const bootstrapClient = makeMvryksTransportClient({ baseUrl, token: masterToken })
        await bootstrapClient.promise.executeCapability({
          capability: "workspace.init",
          payload: {
            firmName: "Fail Ctx Chambers",
            rootPath: firmRoot,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })
        const ownerToken = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
        const ownerClient = makeMvryksTransportClient({ baseUrl, token: ownerToken })
        const started = (await ownerClient.promise.agentStart({
          actor: "owner",
          workspaceCwd: firmRoot,
          enforceOsIsolation: false
        })) as { assignment: { assignmentId: string } }

        await expect(
          ownerClient.promise.submitAgentRun({
            prompt: "Should fail before run",
            assignmentId: started.assignment.assignmentId
          })
        ).rejects.toThrow(/Context push rejected/i)
      } finally {
        if (prevAllow === undefined) delete process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
        else process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = prevAllow
        await Effect.runPromise(Fiber.interrupt(daemonFiber))
      }
    }
  )

  it(
    "expandTools enforces role policy rules, POST /capabilities/execute emits RUN_RESUMED, and staff session ownership persists across daemon restarts",
    { timeout: 45_000 },
    async () => {
      const baseDir = makeTempDir("mvryks-step5-persist-")
      const firmRoot = path.join(baseDir, "firm")
      const sharedAgentDir = path.join(baseDir, "shared-agent")
      const dbPath = path.join(baseDir, "mvryks.sqlite")
      const runtimeFile = path.join(baseDir, "runtime.json")
      const masterToken = "step5-persist-master"
      const capturedTokenPath = path.join(baseDir, "admin-worker-token.txt")
      const realRuntimeBin = path.join(resolveMaverickRuntimeRoot(), "dist", "bin.js")
      const wrapperBin = path.join(baseDir, "wrapper.mjs")

      fs.writeFileSync(
        wrapperBin,
        `import fs from "node:fs";
import { pathToFileURL } from "node:url";
if (process.env.MVRYKS_MCP_TOKEN) {
  fs.writeFileSync(${JSON.stringify(capturedTokenPath)}, process.env.MVRYKS_MCP_TOKEN, "utf8");
}
await import(pathToFileURL(${JSON.stringify(realRuntimeBin)}).href);
`,
        "utf8"
      )

      const prevShared = process.env.MVRYKS_SHARED_AGENT_DIR
      const prevAllow = process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
      process.env.MVRYKS_SHARED_AGENT_DIR = sharedAgentDir
      process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = "1"

      let sessionId = ""
      let assignmentId = ""
      let matterId = ""
      let ashaToken = ""
      let bobToken = ""
      let ownerToken = ""

      // Boot #1: register custom wildcard admin profile, start admin worker as staff (asha), test expandTools & canonical POST /capabilities/execute
      const daemon1 = Effect.runFork(
        runServiceDaemon({
          dbPath,
          port: 0,
          runtimeFile,
          token: masterToken,
          maverickCliPath: wrapperBin
        })
      )
      try {
        const discovery1 = await waitFor(() => readRuntimeDiscovery(runtimeFile))
        const baseUrl1 = `http://127.0.0.1:${discovery1.port}`
        const bootstrap1 = makeMvryksTransportClient({ baseUrl: baseUrl1, token: masterToken })
        await bootstrap1.promise.executeCapability({
          capability: "workspace.init",
          payload: {
            firmName: "Persist Chambers",
            rootPath: firmRoot,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })
        ownerToken = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
        const owner1 = makeMvryksTransportClient({ baseUrl: baseUrl1, token: ownerToken })

        await owner1.promise.executeCapability({
          capability: "actor.createStaff",
          payload: { handle: "asha", displayName: "Asha" }
        })
        await owner1.promise.executeCapability({
          capability: "actor.createStaff",
          payload: { handle: "bob", displayName: "Bob" }
        })
        ashaToken = (
          (await owner1.promise.executeCapability({
            capability: "auth.token.create",
            payload: { userHandle: "asha", name: "asha" }
          })) as { token: string }
        ).token
        bobToken = (
          (await owner1.promise.executeCapability({
            capability: "auth.token.create",
            payload: { userHandle: "bob", name: "bob" }
          })) as { token: string }
        ).token

        const matter = (await owner1.promise.executeCapability({
          capability: "matter.open",
          payload: { title: "Staff Persist Case" }
        })) as { id: string }
        matterId = matter.id
        await owner1.promise.executeCapability({
          capability: "matter.assign",
          payload: { matterId, user: "asha" }
        })

        // Custom admin profile with wildcard allowlist so only PolicyService role rules block confidential matter reads
        await owner1.promise.executeCapability({
          capability: "agent.profile.register",
          payload: {
            profileId: "custom-admin-wide",
            displayName: "Wide Admin",
            description: "Tests role-level policy filtering in expandTools",
            workspaceMode: "firm-crm",
            capabilityAllowlist: ["*"],
            policyRuleset: "firm-crm-v1"
          }
        })

        const ashaClient1 = makeMvryksTransportClient({ baseUrl: baseUrl1, token: ashaToken })
        const assigned = (await ashaClient1.promise.executeCapability({
          capability: "agent.assign",
          payload: {
            profileId: "custom-admin-wide",
            matterIds: [matterId],
            startWorker: true,
            enforceOsIsolation: false,
            noExtensions: true
          }
        })) as {
          context: { assignmentId: string }
          worker: { session: { sessionId: string } }
        }
        sessionId = assigned.worker.session.sessionId
        assignmentId = assigned.context.assignmentId
        const adminWorkerToken = fs.readFileSync(capturedTokenPath, "utf8").trim()

        // expandTools must strip confidential matter capabilities denied by firm-crm role rules even when allowlist is ["*"]
        const expandRes = await fetch(`${baseUrl1}/worker/tools/expand`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminWorkerToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            capabilities: ["matter.read_evidence", "client.list"],
            reason: "Check role enforcement"
          })
        })
        expect(expandRes.status).toBe(200)
        const expandData = (await expandRes.json()) as {
          expanded: ReadonlyArray<string>
          activeCapabilities: ReadonlyArray<string>
        }
        expect(expandData.activeCapabilities).not.toContain("matter.read_evidence")
        expect(expandData.activeCapabilities).toContain("client.list")

        // Verify the canonical POST /capabilities/execute emits RUN_RESUMED on approval.decide
        const sseCtrl = new AbortController()
        const sseRes = await fetch(`${baseUrl1}/events`, {
          headers: { Authorization: `Bearer ${ashaToken}` },
          signal: sseCtrl.signal
        })
        const reader = sseRes.body!.getReader()
        const decoder = new TextDecoder()
        const events: Array<Record<string, unknown>> = []
        let connected = false
        const pump = (async () => {
          let buf = ""
          while (!sseCtrl.signal.aborted) {
            const { value, done } = await reader.read()
            if (done) break
            buf += decoder.decode(value, { stream: true })
            if (buf.includes(": connected")) connected = true
            const frames = buf.split(/\r?\n\r?\n/)
            buf = frames.pop() ?? ""
            for (const f of frames) {
              for (const line of f.split(/\r?\n/)) {
                if (!line.startsWith("data:")) continue
                try {
                  const p = JSON.parse(line.slice(5).trim()) as {
                    channel?: string
                    event?: Record<string, unknown>
                  }
                  if (p.channel === "agui" && p.event) events.push(p.event)
                } catch {
                  // ignore
                }
              }
            }
          }
        })().catch(() => undefined)
        await waitFor(() => (connected ? true : null))

        const reqRes = await fetch(`${baseUrl1}/worker/capabilities/execute`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminWorkerToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            capability: "approval.request",
            payload: {
              matterId,
              resource: `matter:${matterId}`,
              operation: "engagement.approve",
              contentHash: "abc123"
            }
          })
        })
        expect(reqRes.status).toBe(200)
        const approval = (await reqRes.json()) as { id: string }

        const decideRes = await fetch(`${baseUrl1}/capabilities/execute`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${ownerToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            capability: "approval.decide",
            payload: { approvalId: approval.id, decision: "approved", rationale: "Canonical route parity" }
          })
        })
        expect(decideRes.status).toBe(200)
        const resumed = await waitFor(() =>
          events.find((e) => e.type === "RUN_RESUMED" && e.approvalId === approval.id)
        )
        expect(resumed.assignmentId).toBe(assigned.context.assignmentId)
        sseCtrl.abort()
        await pump
      } finally {
        await Effect.runPromise(Fiber.interrupt(daemon1))
      }

      // Boot #2: new daemon instance on the SAME dbPath (empty in-memory sessionOwners!)
      const runtimeFile2 = path.join(baseDir, "runtime2.json")
      const daemon2 = Effect.runFork(
        runServiceDaemon({
          dbPath,
          port: 0,
          runtimeFile: runtimeFile2,
          token: masterToken
        })
      )
      try {
        const discovery2 = await waitFor(() => readRuntimeDiscovery(runtimeFile2))
        const baseUrl2 = `http://127.0.0.1:${discovery2.port}`
        const ownerToken2 = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
        const bobClient2 = makeMvryksTransportClient({ baseUrl: baseUrl2, token: bobToken })
        const ownerClient2 = makeMvryksTransportClient({ baseUrl: baseUrl2, token: ownerToken2 })

        // Asha still owns her pre-restart session via SQLite agent_sessions
        const assignmentDirSessions = path.join(firmRoot, "MaverickData", "workers")
        const workerDir = fs.readdirSync(assignmentDirSessions)[0]!
        const agentDir = path.join(assignmentDirSessions, workerDir, "agent")
        const sessionCwd = path.join(firmRoot, "MaverickData", "admin", assignmentId)
        const sessionBucketDir = path.join(agentDir, "sessions")
        fs.mkdirSync(sessionBucketDir, { recursive: true })
        fs.writeFileSync(
          path.join(sessionBucketDir, `2026-12-02T00-00-00-000Z_${sessionId}.jsonl`),
          [
            JSON.stringify({
              type: "session",
              version: 3,
              id: sessionId,
              timestamp: new Date().toISOString(),
              cwd: sessionCwd
            }),
            JSON.stringify({
              type: "message",
              id: "msg_1",
              parentId: null,
              timestamp: new Date().toISOString(),
              message: {
                role: "user",
                content: [{ type: "text", text: "Persisted staff chat" }],
                timestamp: Date.now()
              }
            })
          ].join("\n") + "\n",
          "utf8"
        )

        const ashaShowRes = await fetch(`${baseUrl2}/agent/sessions/${encodeURIComponent(sessionId)}`, {
          headers: { Authorization: `Bearer ${ashaToken}` }
        })
        // Ownership check MUST pass (not 403!)
        expect(ashaShowRes.status).not.toBe(403)

        // Bob MUST get 403 Unauthorized on Asha's persisted session
        const bobShowRes = await fetch(`${baseUrl2}/agent/sessions/${encodeURIComponent(sessionId)}`, {
          headers: { Authorization: `Bearer ${bobToken}` }
        })
        expect(bobShowRes.status).toBe(403)

        // Owner can fork Asha's persisted session offline via utility sidecar
        const listed = (await ownerClient2.promise.listAgentSessions({ agentDir, all: true })) as ReadonlyArray<{
          id: string
          cwd: string
        }>
        const targetSess = listed.find((s) => s.id === sessionId)
        expect(targetSess).toBeDefined()
        const forkedReal = (await ownerClient2.promise.forkAgentSession(sessionId, {
          agentDir,
          cwd: targetSess!.cwd
        })) as { id: string; sourceSessionId: string }
        expect(forkedReal.id).toBeTruthy()
        expect(forkedReal.id).not.toBe(sessionId)

        // Newly forked session inherited Asha's persisted ownership in SQLite (so Bob still gets 403, Asha does not)
        await expect(bobClient2.promise.getAgentSession(forkedReal.id)).rejects.toThrow(/Unauthorized|403/i)
        const ashaForkCheck = await fetch(`${baseUrl2}/agent/sessions/${encodeURIComponent(forkedReal.id)}`, {
          headers: { Authorization: `Bearer ${ashaToken}` }
        })
        expect(ashaForkCheck.status).not.toBe(403)
      } finally {
        if (prevShared === undefined) delete process.env.MVRYKS_SHARED_AGENT_DIR
        else process.env.MVRYKS_SHARED_AGENT_DIR = prevShared
        if (prevAllow === undefined) delete process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
        else process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = prevAllow
        await Effect.runPromise(Fiber.interrupt(daemon2))
      }
    }
  )
})
