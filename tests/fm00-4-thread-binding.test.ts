import { describe, expect, it } from "@effect/vitest"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { executeCapability } from "../src/capabilities/catalogue.ts"
import type { DomainError } from "../src/domain/errors.ts"
import type { AppServices } from "../src/services/AppLayer.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { AgentApprovalCoordinator } from "../src/services/AgentApprovalCoordinator.ts"
import { ApprovalService } from "../src/services/ApprovalService.ts"
import { AssignmentProfileService } from "../src/services/AssignmentProfileService.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { PolicyService } from "../src/services/PolicyService.ts"
import { ThreadService } from "../src/services/ThreadService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"
import { WorkspaceSessionService } from "../src/services/WorkspaceSessionService.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { DocumentService } from "../src/features/documents/public.ts"

const makeTempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix))
const cleanup = (directory: string) =>
  Effect.sync(() => fs.rmSync(directory, { recursive: true, force: true }))

const capabilityFailure = (effect: Effect.Effect<unknown, DomainError, AppServices>) =>
  Effect.gen(function*() {
    const result = yield* Effect.result(effect)
    if (result._tag !== "Failure") {
      return yield* Effect.die(new Error("Expected capability to fail"))
    }
    return result.failure
  })

const initWorkspace = (baseDir: string, firmName: string) =>
  Effect.gen(function*() {
    const workspace = yield* WorkspaceService
    const actors = yield* ActorService
    yield* workspace.initWorkspace({
      firmName,
      rootPath: path.join(baseDir, "firm"),
      ownerHandle: "owner",
      ownerDisplayName: "Owner"
    })
    const owner = yield* actors.resolveActor("owner", "human")
    return { workspace, actors, owner }
  })

const openMatter = (title: string) =>
  Effect.gen(function*() {
    const owner = yield* ActorService.use((actors) => actors.resolveActor("owner", "human"))
    const matter = (yield* executeCapability("matter.open", "owner", { title })) as {
      readonly id: string
      readonly title: string
    }
    return { owner, matter }
  })

const hasAudit = (audit: Context.Service.Shape<typeof AuditService>, action: string, detail: Record<string, unknown>) =>
  Effect.gen(function*() {
    const recent = yield* audit.listRecent(200)
    return recent.some((event) => {
      if (event.action !== action) return false
      const eventDetail = JSON.parse(event.detailJson) as Record<string, unknown>
      return Object.entries(detail).every(([key, value]) => eventDetail[key] === value)
    })
  })

describe("FM-00.4 case manager", () => {
  it.effect("creates one idempotent planning thread and enforces matter access", () => {
    const baseDir = makeTempDir("mvryks-fm00-4-case-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const actors = yield* ActorService
      const matters = yield* MatterService
      const threads = yield* ThreadService
      const audit = yield* AuditService
      const { owner } = yield* initWorkspace(baseDir, "Case Chambers")

      const opened = yield* openMatter("Case Matter")
      const first = (yield* executeCapability("matter.caseManager", "owner", {
        matterId: opened.matter.id
      })) as {
        readonly threadId: string
        readonly purpose: string
        readonly active: boolean
        readonly sessionId: string | null
      }
      expect(first.purpose).toBe("planning")
      expect(first.active).toBe(true)
      expect(first.sessionId).toBeNull()

      const second = (yield* executeCapability("matter.caseManager", "owner", {
        matterId: opened.matter.id
      })) as { readonly threadId: string }
      expect(second.threadId).toBe(first.threadId)
      expect(yield* hasAudit(audit, "matter.case_manager_created", { matterId: opened.matter.id })).toBe(true)

      const legacy = yield* matters.openMatter(owner, { title: "Legacy Matter" })
      const legacyCase = (yield* executeCapability("matter.caseManager", "owner", {
        matterId: legacy.id
      })) as { readonly threadId: string }
      expect(legacyCase.threadId.length).toBeGreaterThan(0)

      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      yield* matters.assignStaff(owner, opened.matter.id, "asha")
      const staffCase = (yield* executeCapability("matter.caseManager", "asha", {
        matterId: opened.matter.id
      })) as { readonly threadId: string }
      expect(staffCase.threadId).toBe(first.threadId)

      const other = yield* matters.openMatter(owner, { title: "Other Matter" })
      const denied = yield* capabilityFailure(
        executeCapability("matter.caseManager", "asha", { matterId: other.id })
      )
      expect(denied._tag).toBe("Unauthorized")

      yield* threads.close(owner, first.threadId)
      const rebound = (yield* executeCapability("matter.caseManager", "owner", {
        matterId: opened.matter.id
      })) as { readonly threadId: string }
      expect(rebound.threadId).not.toBe(first.threadId)
      expect(yield* hasAudit(audit, "matter.case_manager_rebound", { matterId: opened.matter.id })).toBe(true)
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })

  it.effect("binds thread sessions and workspace active threads", () => {
    const baseDir = makeTempDir("mvryks-fm00-4-session-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const threads = yield* ThreadService
      const sessions = yield* WorkspaceSessionService
      const audit = yield* AuditService
      const { owner } = yield* initWorkspace(baseDir, "Session Chambers")
      const opened = yield* openMatter("Session Matter")
      const binding = yield* threads.caseManager(owner, opened.matter.id)

      const bound = yield* threads.bindSession(owner, {
        threadId: binding.thread.id,
        sessionId: "ses_first"
      })
      expect(bound.sessionId).toBe("ses_first")
      const rebound = yield* threads.bindSession(owner, {
        threadId: binding.thread.id,
        sessionId: "ses_second"
      })
      expect(rebound.sessionId).toBe("ses_second")
      expect(
        yield* hasAudit(audit, "thread.session_bound", {
          sessionId: "ses_second"
        })
      ).toBe(true)

      const empty = yield* Effect.flip(
        threads.bindSession(owner, { threadId: binding.thread.id, sessionId: " " })
      )
      expect(empty._tag).toBe("ValidationFailed")

      const created = yield* sessions.create(owner, {
        matterId: opened.matter.id,
        activeThreadId: binding.thread.id,
        selectedView: "overview"
      })
      expect(created.activeThreadId).toBe(binding.thread.id)
      const cleared = yield* sessions.update(owner, { sessionId: created.id, activeThreadId: null })
      expect(cleared.activeThreadId).toBeNull()
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.4 assignment and approval binding", () => {
  it.effect("persists the assignment thread and resumes the same thread/session after restart", () => {
    const baseDir = makeTempDir("mvryks-fm00-4-restart-")
    const dbPath = path.join(baseDir, "mvryks.db")
    const firstLayer = makeCoreAppLayer(dbPath)
    const secondLayer = makeCoreAppLayer(dbPath)

    let approvalId = ""
    let threadId = ""
    let assignmentId = ""
    let documentId = ""
    let documentSha = ""

    const first = Effect.gen(function*() {
      const profiles = yield* AssignmentProfileService
      const policy = yield* PolicyService
      const threads = yield* ThreadService
      const coordinator = yield* AgentApprovalCoordinator
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const { owner } = yield* initWorkspace(baseDir, "Restart Chambers")
      const opened = yield* openMatter("Restart Matter")
      const binding = yield* threads.caseManager(owner, opened.matter.id)
      threadId = binding.thread.id
      yield* threads.bindSession(owner, { threadId, sessionId: "ses_restart" })

      const document = yield* docs.registerDocument(owner, {
        matterId: opened.matter.id,
        relativePath: "Drafts/restart.txt",
        title: "Restart Draft",
        docType: "note",
        content: "v1"
      })
      documentId = document.document.id
      documentSha = document.versions[0]!.sha256
      yield* matters.getLegalContext(owner, opened.matter.id)

      const assigned = yield* profiles.assignWorker({
        actorHandle: "owner",
        profileId: "maverick-legal",
        matterIds: [opened.matter.id],
        threadId,
        startWorker: false
      })
      assignmentId = assigned.context.assignmentId
      const resolved = yield* policy.resolveTrustedAssignment(assignmentId)
      expect(resolved.threadId).toBe(threadId)
      expect(assigned.context.threadId).toBe(threadId)

      const registered = yield* coordinator.registerInterrupt({
        assignment: assigned.context,
        capability: "document.saveBytes",
        payload: {
          documentId,
          expectedSha256: documentSha,
          bytesBase64: Buffer.from("v2").toString("base64")
        },
        channel: "direct",
        action: "document.saveBytes",
        subjectKind: "Document",
        subjectId: documentId,
        targetDocId: documentId
      })
      expect(registered.threadId).toBe(threadId)
      expect(registered.sessionId).toBe("ses_restart")
      if (registered.approvalId === null) throw new Error("missing approval")
      approvalId = registered.approvalId
    }).pipe(Effect.provide(firstLayer))

    const second = Effect.gen(function*() {
      const audits = yield* AuditService
      const docs = yield* DocumentService
      const threads = yield* ThreadService
      const actors = yield* ActorService
      const owner = yield* actors.resolveActor("owner", "human")
      expect(assignmentId.length).toBeGreaterThan(0)
      expect(approvalId.length).toBeGreaterThan(0)
      yield* executeCapability("approval.decide", "owner", {
        approvalId,
        decision: "approved",
        rationale: "Approved across restart"
      })
      const bytes = yield* docs.readDocumentBytes(owner, documentId)
      expect(new TextDecoder().decode(bytes.bytes)).toBe("v2")
      const thread = yield* threads.get(owner, threadId)
      expect(thread.sessionId).toBe("ses_restart")
      expect(yield* hasAudit(audits, "approval.resume_deferred", { approvalId, threadId })).toBe(true)
    }).pipe(Effect.provide(secondLayer))

    return first.pipe(
      Effect.andThen(second),
      Effect.ensuring(cleanup(baseDir))
    )
  })

  it.effect("stores thread ids on approvals and can reject without re-invoking", () => {
    const baseDir = makeTempDir("mvryks-fm00-4-approvals-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const approvals = yield* ApprovalService
      const matters = yield* MatterService
      const coordinator = yield* AgentApprovalCoordinator
      const { owner } = yield* initWorkspace(baseDir, "Approval Chambers")
      const opened = yield* openMatter("Approval Matter")
      const thread = yield* ThreadService.use((threads) => threads.caseManager(owner, opened.matter.id))

      const approval = yield* approvals.requestApproval(owner, {
        assignmentId: "asg_test",
        matterId: opened.matter.id,
        resource: "MatterLegalContext",
        operation: "matter.setLegalContext",
        contentHash: "hash",
        interruptId: "intr_1",
        runId: "run_1",
        capability: "matter.setLegalContext",
        payloadJson: JSON.stringify({ matterId: opened.matter.id, jurisdictions: ["IN"] }),
        channel: "direct",
        threadId: thread.thread.id
      })
      expect(approval.threadId).toBe(thread.thread.id)
      const interrupt = yield* approvals.getInterruptContext(approval.id)
      expect(interrupt?.threadId).toBe(thread.thread.id)

      yield* matters.setLegalContext(owner, { matterId: opened.matter.id, jurisdictions: ["CA"] })
      const decision = yield* coordinator.decisionContext(owner, approval.id)
      expect(decision?.threadId).toBe(thread.thread.id)
      expect(decision?.capability).toBe("matter.setLegalContext")

      yield* executeCapability("approval.decide", "owner", {
        approvalId: approval.id,
        decision: "rejected",
        rationale: "Not applicable"
      })
      const context = yield* matters.getLegalContext(owner, opened.matter.id)
      expect(context.jurisdictions).toEqual(["CA"])
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})
