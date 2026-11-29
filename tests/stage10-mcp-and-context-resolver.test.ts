import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as McpTest from "effect/ai/McpTest"
import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { createMvryksContextExtension } from "../packages/maverick-runtime/src/extensions/mvryks-context.ts"
import { MVRYKS_MCP_PROTOCOLS, makeMvryksMcpRegistrations } from "../src/mcp/server.ts"
import { readRuntimeDiscovery } from "../src/service/Server.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { AssignmentProfileService } from "../src/services/AssignmentProfileService.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { LegalContextResolver } from "../src/services/LegalContextResolver.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const serviceBin = path.resolve("src/service/bin.ts")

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

const mcpJsonRpc = async (options: {
  readonly url: string
  readonly method: string
  readonly params?: unknown
  readonly id?: number
  readonly headers?: Record<string, string> | undefined
  readonly sessionId?: string | undefined
}) => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-11-25",
    ...(options.sessionId ? { "Mcp-Session-Id": options.sessionId } : {}),
    ...options.headers
  }
  const res = await fetch(options.url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(options.id !== undefined ? { id: options.id } : {}),
      method: options.method,
      ...(options.params !== undefined ? { params: options.params } : {})
    })
  })
  const text = await res.text()
  const sessionHeader = res.headers.get("mcp-session-id") ?? undefined
  let parsed: any = null
  if (text.trim().startsWith("{")) {
    parsed = JSON.parse(text)
  } else {
    const dataLine = text
      .split(/\r?\n/)
      .find((l) => l.startsWith("data:"))
      ?.slice(5)
      .trim()
    if (dataLine) parsed = JSON.parse(dataLine)
  }
  return { status: res.status, sessionId: sessionHeader, body: parsed, raw: text }
}

describe("Stage 10 — Scoped MCP Adapter, LegalContextResolver & Progressive Disclosure", () => {
  it.live(
    "filters MCP tools per assignment profile, returns JobId for async PDF export, and fails Unauthorized/ApprovalRequired on restricted calls",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s10a-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "firm-root")
        const layer = makeCoreAppLayer(dbPath)

        try {
          const setup = yield* Effect.gen(function*() {
            const ws = yield* WorkspaceService
            const actors = yield* ActorService
            const matters = yield* MatterService
            const docs = yield* DocumentService
            const profiles = yield* AssignmentProfileService

            yield* ws.initWorkspace({
              firmName: "Stage 10 Legal",
              rootPath,
              ownerHandle: "owner",
              ownerDisplayName: "Owner"
            })
            const owner = yield* actors.resolveActor("owner")
            const matter = yield* matters.openMatter(owner, {
              title: "Ontario SaaS Master Agreement",
              summary: "Enterprise SaaS contract under Ontario law"
            })
            const approvedDoc = yield* docs.registerDocument(owner, {
              matterId: matter.id,
              relativePath: "Approved/msa.txt",
              title: "Executed MSA",
              docType: "contract",
              content: "Executed MSA terms",
              lifecycleState: "lawyer_approved"
            })
            const evDoc = yield* docs.registerDocument(owner, {
              matterId: matter.id,
              relativePath: "Evidence/intake.txt",
              title: "Intake Memo",
              docType: "evidence",
              content: "Initial evidence text"
            })

            const legalAsg = yield* profiles.assignWorker({
              actorHandle: "owner",
              profileId: "maverick-legal",
              matterIds: [matter.id],
              startWorker: false
            })
            const creatorAsg = yield* profiles.assignWorker({
              actorHandle: "owner",
              profileId: "maverick-creator",
              startWorker: false
            })
            const adminAsg = yield* profiles.assignWorker({
              actorHandle: "owner",
              profileId: "maverick-admin",
              startWorker: false
            })
            return { owner, matter, approvedDoc, evDoc, legalAsg, creatorAsg, adminAsg }
          }).pipe(Effect.provide(layer))

          // 1. Legal MCP client discovers matter + broker + job tools, never client_create or approval_decide
          const legalRegs = makeMvryksMcpRegistrations(setup.owner.handle, setup.legalAsg.context).pipe(
            Layer.provide(layer)
          )
          const legalRes = yield* Effect.gen(function*() {
            const client = yield* McpTest.makeClient(legalRegs, { protocols: MVRYKS_MCP_PROTOCOLS })
            const tools = yield* client.listTools()
            const names = tools.tools.map((t) => t.name)
            const selfApprove = yield* client.callTool({
              name: "approval_decide",
              arguments: { approvalId: "apr_dummy", decision: "approved" }
            })
            const modApproved = yield* client.callTool({
              name: "document_save_bytes",
              arguments: {
                documentId: setup.approvedDoc.document.id,
                expectedSha256: setup.approvedDoc.versions[setup.approvedDoc.versions.length - 1]!.sha256,
                bytesBase64: Buffer.from("tamper").toString("base64")
              }
            })
            const pdfJob = yield* client.callTool({
              name: "document_export_pdf_job",
              arguments: { documentId: setup.approvedDoc.document.id }
            })
            return { names, selfApprove, modApproved, pdfJob }
          }).pipe(Effect.scoped)

          expect(legalRes.names).toContain("matter_read_evidence")
          expect(legalRes.names).toContain("matter_resolve_context")
          expect(legalRes.names).toContain("document_export_pdf_job")
          expect(legalRes.names).not.toContain("client_create")
          expect(legalRes.names).not.toContain("approval_decide")

          expect(legalRes.selfApprove.isError).toBe(true)
          expect(JSON.stringify(legalRes.selfApprove.content)).toContain("[Unauthorized]")
          expect(legalRes.modApproved.isError).toBe(true)
          expect(JSON.stringify(legalRes.modApproved.content)).toContain("[ApprovalRequired]")
          expect(legalRes.pdfJob.isError).not.toBe(true)
          expect(JSON.stringify(legalRes.pdfJob.content)).toContain("job_")

          // 2. Creator MCP client sees ONLY minimal dev/workspace status, zero matter/document/client tools
          const creatorRegs = makeMvryksMcpRegistrations(setup.owner.handle, setup.creatorAsg.context).pipe(
            Layer.provide(layer)
          )
          const creatorRes = yield* Effect.gen(function*() {
            const client = yield* McpTest.makeClient(creatorRegs, { protocols: MVRYKS_MCP_PROTOCOLS })
            const tools = yield* client.listTools()
            const readEv = yield* client.callTool({
              name: "matter_read_evidence",
              arguments: { matterId: setup.matter.id, documentId: setup.evDoc.document.id }
            })
            return { names: tools.tools.map((t) => t.name), readEv }
          }).pipe(Effect.scoped)

          expect(creatorRes.names).toEqual(["workspace_status"])
          expect(creatorRes.readEv.isError).toBe(true)
          expect(JSON.stringify(creatorRes.readEv.content)).toContain("[Unauthorized]")

          // 3. Admin MCP client sees CRM/scheduling tools, zero confidential matter docs/evidence
          const adminRegs = makeMvryksMcpRegistrations(setup.owner.handle, setup.adminAsg.context).pipe(
            Layer.provide(layer)
          )
          const adminRes = yield* Effect.gen(function*() {
            const client = yield* McpTest.makeClient(adminRegs, { protocols: MVRYKS_MCP_PROTOCOLS })
            const tools = yield* client.listTools()
            const readDoc = yield* client.callTool({
              name: "matter_read_document",
              arguments: { matterId: setup.matter.id, documentId: setup.evDoc.document.id }
            })
            return { names: tools.tools.map((t) => t.name), readDoc }
          }).pipe(Effect.scoped)

          expect(adminRes.names).toContain("client_list")
          expect(adminRes.names).toContain("matter_open")
          expect(adminRes.names).toContain("hearing_upsert")
          expect(adminRes.names).not.toContain("matter_read_evidence")
          expect(adminRes.names).not.toContain("matter_read_document")
          expect(adminRes.names).not.toContain("document_save_bytes")
          expect(adminRes.readDoc.isError).toBe(true)
          expect(JSON.stringify(adminRes.readDoc.content)).toContain("[Unauthorized]")
        } finally {
          fs.rmSync(baseDir, { recursive: true, force: true })
        }
      }),
    30_000
  )

  it.live(
    "enforces LegalContextResolver 6-tier precedence, never guesses missing governing law, and adapts Streamable HTTP /mcp",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s10b-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "firm-root")
        const runtimeFile = path.join(baseDir, "runtime.json")
        const layer = makeCoreAppLayer(dbPath)

        // Setup LegalContextResolver scenarios
        const out = yield* Effect.gen(function*() {
          const ws = yield* WorkspaceService
          const actors = yield* ActorService
          const matters = yield* MatterService
          const docs = yield* DocumentService
          const profiles = yield* AssignmentProfileService
          const resolver = yield* LegalContextResolver

          yield* ws.initWorkspace({
            firmName: "Resolver Chambers",
            rootPath,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          })
          const owner = yield* actors.resolveActor("owner")

          const ontarioMatter = yield* matters.openMatter(owner, {
            title: "Ontario SaaS Licensing Dispute",
            summary: "Software subscription SLA dispute in Toronto, Ontario"
          })
          const indiaCriminalMatter = yield* matters.openMatter(owner, {
            title: "Delhi Criminal Bail Matter",
            summary: "Bail application under Indian criminal procedure (BNSS)"
          })
          const blankMatter = yield* matters.openMatter(owner, {
            title: "Unclassified Intake File",
            summary: "Preliminary client inquiry without jurisdiction or governing law"
          })
          yield* docs.registerDocument(owner, {
            matterId: ontarioMatter.id,
            relativePath: "Contracts/saas.txt",
            title: "Ontario SaaS Agreement",
            docType: "contract",
            content: "Governing law Ontario Canada",
            lifecycleState: "lawyer_approved"
          })

          // Precedence: legal_records beats matter_config > firm_policies > lawyer_profile > extension_defaults > agent_suggestions
          const precedenceRes = yield* resolver.resolveContext({
            actorHandle: "owner",
            matterId: ontarioMatter.id,
            legalRecords: { governingLaw: "Ontario Provincial Law" },
            matterConfig: { jurisdiction: "Ontario, Canada", practiceArea: "SaaS Commercial Contracts" },
            firmPolicies: { governingLaw: "Federal Canada Law", forum: "Superior Court" },
            lawyerProfile: { practiceArea: "General Corporate" },
            extensionDefaults: { forum: "Default Forum" },
            agentSuggestions: { governingLaw: "Delaware" }
          })

          // Missing governing law: agent_suggestions MUST NOT fill governingLaw silently
          const missingLawRes = yield* resolver.resolveContext({
            actorHandle: "owner",
            matterId: blankMatter.id,
            agentSuggestions: {
              jurisdiction: "New York",
              governingLaw: "New York Law",
              practiceArea: "SaaS Commercial Contracts"
            }
          })

          // Conflicting legal_records vs matter_config
          const conflictRes = yield* resolver.resolveContext({
            actorHandle: "owner",
            matterId: ontarioMatter.id,
            legalRecords: { governingLaw: "Ontario Law" },
            matterConfig: { governingLaw: "New York Law" }
          })

          // Indian criminal scoping
          const indiaRes = yield* resolver.resolveContext({
            actorHandle: "owner",
            matterId: indiaCriminalMatter.id,
            matterConfig: {
              jurisdiction: "India",
              governingLaw: "Bharatiya Nagarik Suraksha Sanhita (BNSS)",
              practiceArea: "Criminal Litigation"
            }
          })

          const legalAsg = yield* profiles.assignWorker({
            actorHandle: "owner",
            profileId: "maverick-legal",
            matterIds: [ontarioMatter.id],
            startWorker: false
          })

          return {
            ontarioMatter,
            precedenceRes,
            missingLawRes,
            conflictRes,
            indiaRes,
            legalAssignmentId: legalAsg.context.assignmentId
          }
        }).pipe(Effect.provide(layer))

        expect(out.precedenceRes.precedenceOrder).toEqual([
          "legal_records",
          "matter_config",
          "firm_policies",
          "lawyer_profile",
          "extension_defaults",
          "agent_suggestions"
        ])
        expect(out.precedenceRes.resolved.governingLaw).toBe("Ontario Provincial Law")
        expect(out.precedenceRes.provenance.governingLaw.sourceTier).toBe("legal_records")
        expect(out.precedenceRes.resolved.jurisdiction).toBe("Ontario, Canada")
        expect(out.precedenceRes.resolved.forum).toBe("Superior Court")
        expect(out.precedenceRes.provenance.forum.sourceTier).toBe("firm_policies")
        expect(out.precedenceRes.recommendedSkills).toContain("ontario-saas-contracts")
        expect(out.precedenceRes.excludedToolPrefixes).toContain("india.criminal.")
        expect(out.precedenceRes.allowedToolPrefixes).not.toContain("india.criminal.")

        expect(out.missingLawRes.resolved.governingLaw).toBeNull()
        expect(out.missingLawRes.resolved.jurisdiction).toBeNull()
        expect(out.missingLawRes.requiresClarification).toBe(true)
        expect(out.missingLawRes.missingContextPrompts.some((p) => p.field === "governingLaw")).toBe(true)

        expect(out.conflictRes.provenance.governingLaw.conflicted).toBe(true)
        expect(out.conflictRes.resolved.governingLaw).toBeNull()
        expect(out.conflictRes.requiresClarification).toBe(true)

        expect(out.indiaRes.recommendedSkills).toContain("india-criminal-procedure")
        expect(out.indiaRes.allowedToolPrefixes).toContain("india.criminal.")
        expect(out.indiaRes.excludedToolPrefixes).toContain("ontario.saas.")

        // Progressive disclosure extension produces minimal core prompt instructing resolveContext + tool_search
        let capturedPrompt = ""
        const ext = createMvryksContextExtension(() => ({
          actorHandle: "owner",
          actorRole: "owner",
          matterId: out.ontarioMatter.id,
          profileId: "maverick-legal",
          assignmentId: out.legalAssignmentId
        }))
        void ext({
          on: (_eventName: string, handler: (ev: any) => any) => {
            const res = handler({ systemPrompt: "CORE_SYSTEM_PROMPT" })
            capturedPrompt = res.systemPrompt
          }
        } as any)
        expect(capturedPrompt).toContain("matter_resolve_context")
        expect(capturedPrompt).toContain(out.legalAssignmentId)

        // Verify live Streamable HTTP /mcp endpoint on daemon enforces auth & assignment scoping
        const token = "stage10-mcp-http-token"
        yield* Effect.tryPromise(async () => {
          const daemon = spawn(process.execPath, [serviceBin], {
            env: {
              ...process.env,
              MVRYKS_DB: dbPath,
              MVRYKS_PORT: "0",
              MVRYKS_RUNTIME_FILE: runtimeFile,
              MVRYKS_SERVICE_TOKEN: token
            },
            windowsHide: true
          })

          try {
            const disc = await waitForRuntime(runtimeFile)
            const mcpUrl = `http://127.0.0.1:${disc.port}/mcp`

            // Initialize Streamable HTTP session with Bearer token + assignment header
            const initHttp = await mcpJsonRpc({
              url: mcpUrl,
              id: 1,
              method: "initialize",
              headers: {
                Authorization: `Bearer ${token}`,
                "x-mvryks-assignment": out.legalAssignmentId
              },
              params: {
                protocolVersion: "2025-11-25",
                capabilities: {},
                clientInfo: { name: "stage10-http-client", version: "1.0.0" }
              }
            })
            expect(initHttp.status).toBe(200)
            expect(initHttp.sessionId).toBeTruthy()

            await mcpJsonRpc({
              url: mcpUrl,
              method: "notifications/initialized",
              sessionId: initHttp.sessionId,
              headers: {
                Authorization: `Bearer ${token}`,
                "x-mvryks-assignment": out.legalAssignmentId
              }
            })

            // List tools scoped by assignment header
            const listHttp = await mcpJsonRpc({
              url: mcpUrl,
              id: 2,
              method: "tools/list",
              sessionId: initHttp.sessionId,
              headers: {
                Authorization: `Bearer ${token}`,
                "x-mvryks-assignment": out.legalAssignmentId
              }
            })
            expect(listHttp.status).toBe(200)
            const httpToolNames = (listHttp.body.result?.tools ?? []).map((t: any) => t.name as string)
            expect(httpToolNames).toContain("matter_resolve_context")
            expect(httpToolNames).toContain("matter_read_evidence")
            expect(httpToolNames).not.toContain("client_create")
            expect(httpToolNames).not.toContain("approval_decide")

            // Call matter_resolve_context over Streamable HTTP MCP
            const resolveHttp = await mcpJsonRpc({
              url: mcpUrl,
              id: 3,
              method: "tools/call",
              sessionId: initHttp.sessionId,
              headers: {
                Authorization: `Bearer ${token}`,
                "x-mvryks-assignment": out.legalAssignmentId
              },
              params: {
                name: "matter_resolve_context",
                arguments: { matterId: out.ontarioMatter.id }
              }
            })
            expect(resolveHttp.status).toBe(200)
            expect(resolveHttp.body.result?.isError).not.toBe(true)
            expect(JSON.stringify(resolveHttp.body.result)).toContain("Ontario, Canada")

            // Unscoped HTTP client (no x-mvryks-assignment) sees ONLY minimal unscopedSafe tools
            const initUnscoped = await mcpJsonRpc({
              url: mcpUrl,
              id: 4,
              method: "initialize",
              headers: { Authorization: `Bearer ${token}` },
              params: {
                protocolVersion: "2025-11-25",
                capabilities: {},
                clientInfo: { name: "stage10-unscoped-client", version: "1.0.0" }
              }
            })
            const listUnscoped = await mcpJsonRpc({
              url: mcpUrl,
              id: 5,
              method: "tools/list",
              sessionId: initUnscoped.sessionId,
              headers: { Authorization: `Bearer ${token}` }
            })
            const unscopedNames = (listUnscoped.body.result?.tools ?? []).map((t: any) => t.name as string)
            expect(unscopedNames).toContain("workspace_status")
            expect(unscopedNames).not.toContain("matter_read_evidence")
            expect(unscopedNames).not.toContain("client_create")
          } finally {
            daemon.kill()
            await new Promise((r) => daemon.once("exit", () => r(undefined)))
            await new Promise((r) => setTimeout(r, 150))
            fs.rmSync(baseDir, { recursive: true, force: true })
          }
        })
      }),
    45_000
  )
})
