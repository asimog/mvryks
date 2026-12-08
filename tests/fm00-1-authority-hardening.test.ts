import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { executeCapability, findCapabilityDefinition } from "../src/capabilities/catalogue.ts"
import type { TrustedAssignmentContext } from "../src/domain/assignment.ts"
import { ALWAYS_DENIED_FOR_AGENTS, LEGAL_ALLOWED_PREFIXES } from "../src/domain/policyRules.ts"
import {
  asAssignmentId,
  asMatterId,
  asUserId,
  asWorkerId,
  asWorkspaceId
} from "../src/domain/ids.ts"
import { DocumentService } from "../src/features/documents/public.ts"
import { EditorSessionService } from "../src/features/editor/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { ReviewTableService } from "../src/features/review-tables/public.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { ApprovalService } from "../src/services/ApprovalService.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { evaluatePolicyDecision } from "../src/services/PolicyService.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"

const makeTempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix))

const cleanup = (directory: string) => Effect.sync(() => fs.rmSync(directory, { recursive: true, force: true }))

describe("FM-00.1 legal context authority", () => {
  it.effect("keeps legal-context writes owner-only and records proposals without writing context", () => {
    const baseDir = makeTempDir("mvryks-fm00-1-legal-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const audit = yield* AuditService

      yield* workspace.initWorkspace({
        firmName: "Authority Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const humanOwner = yield* actors.resolveActor("owner", "human")
      const agentOwner = yield* actors.resolveActor("owner", "agent")
      yield* actors.createStaffUser(humanOwner, { handle: "asha", displayName: "Asha" })
      const staffHuman = yield* actors.resolveActor("asha", "human")
      const matter = yield* matters.openMatter(humanOwner, { title: "Authority Matter" })
      yield* matters.assignStaff(humanOwner, matter.id, "asha")

      const ownerSet = yield* matters.setLegalContext(humanOwner, {
        matterId: matter.id,
        jurisdictions: ["IN"],
        governingLaws: ["Indian Contract Act"]
      })
      expect(ownerSet.jurisdictions).toEqual(["IN"])

      const staffErr = yield* Effect.flip(
        matters.setLegalContext(staffHuman, { matterId: matter.id, jurisdictions: ["IN"] })
      )
      expect(staffErr._tag).toBe("Unauthorized")

      const agentServiceErr = yield* Effect.flip(
        matters.setLegalContext(agentOwner, { matterId: matter.id, jurisdictions: ["IN"] })
      )
      expect(agentServiceErr._tag).toBe("Unauthorized")

      const agentCapabilityResult = yield* Effect.result(
        executeCapability(
          "matter.setLegalContext",
          "owner",
          { matterId: matter.id, jurisdictions: ["IN"] },
          { performerKind: "agent" }
        )
      )
      expect(agentCapabilityResult._tag).toBe("Failure")
      expect(agentCapabilityResult._tag === "Failure" ? agentCapabilityResult.failure._tag : null).toBe(
        "Unauthorized"
      )

      const ownerCapabilitySet = (yield* executeCapability("matter.setLegalContext", "owner", {
        matterId: matter.id,
        jurisdictions: ["SG"],
        governingLaws: ["Singapore Contracts Act"],
        forums: ["Supreme Court"]
      })) as { jurisdictions: ReadonlyArray<string> }
      expect(ownerCapabilitySet.jurisdictions).toEqual(["SG"])

      const eventsAfterWrite = yield* audit.listRecent({ matterId: matter.id, limit: 200 })
      const updatedEvent = eventsAfterWrite.find(
        (event) =>
          event.action === "matter.legal_context_updated" &&
          event.detailJson.includes("Singapore Contracts Act")
      )
      expect(updatedEvent).toBeDefined()
      const updatedDetail = JSON.parse(updatedEvent!.detailJson) as {
        readonly fieldProvenance: Record<
          string,
          { readonly value: unknown; readonly sourceTier: string; readonly setBy: string; readonly at: string }
        >
      }
      const jurisdictionsProvenance = updatedDetail.fieldProvenance.jurisdictions
      expect(jurisdictionsProvenance?.sourceTier).toBe("matter_config")
      expect(jurisdictionsProvenance?.setBy).toBe(humanOwner.userId)
      expect(jurisdictionsProvenance?.value).toEqual(["SG"])
      expect(updatedDetail.fieldProvenance.governingLaws?.value).toEqual(["Singapore Contracts Act"])
      expect(updatedDetail.fieldProvenance.matterTypeId).toBeUndefined()

      const sql = yield* SqlClient.SqlClient
      const agentWithoutAssignment = yield* Effect.result(
        executeCapability(
          "matter.proposeLegalContext",
          "owner",
          {
            matterId: matter.id,
            jurisdictions: ["MY"],
            rationale: "No assignment"
          },
          { performerKind: "agent" }
        )
      )
      expect(agentWithoutAssignment._tag).toBe("Failure")
      expect(agentWithoutAssignment._tag === "Failure" ? agentWithoutAssignment.failure._tag : null).toBe(
        "Unauthorized"
      )

      const legalAssignmentId = "asg_fm001_legal"
      const nowIso = new Date().toISOString()
      yield* sql`
        INSERT INTO assignments (
          assignment_id, worker_id, profile_id, actor_id, actor_handle, actor_role,
          workspace_id, workspace_root, matter_ids_json, thread_id, capabilities_json, policy_version,
          correlation_id, status, issued_at, updated_at
        ) VALUES (
          ${legalAssignmentId}, ${"wrk_fm001_legal"}, ${"maverick-legal"},
          ${humanOwner.userId}, ${humanOwner.handle}, ${humanOwner.role},
          ${"wsp_fm001"}, ${baseDir}, ${JSON.stringify([matter.id])}, ${null},
          ${JSON.stringify(["*"])}, ${"legal-default-v1"},
          ${"cor_fm001_legal"}, ${"running"}, ${nowIso}, ${nowIso}
        )
      `

      const proposed = (yield* executeCapability(
        "matter.proposeLegalContext",
        "owner",
        {
          matterId: matter.id,
          jurisdictions: ["MY"],
          rationale: "Cross-border expansion"
        },
        { performerKind: "agent", assignmentId: legalAssignmentId }
      )) as {
        readonly approval: {
          readonly id: string
          readonly status: string
          readonly resource: string
          readonly operation: string
          readonly matterId: string | null
          readonly contentHash: string
        }
        readonly proposal: {
          readonly jurisdictions: ReadonlyArray<string>
          readonly governingLaws: ReadonlyArray<string>
          readonly forums: ReadonlyArray<string>
          readonly matterTypeId: string | null
          readonly practiceAreaIds: ReadonlyArray<string>
        }
        readonly contentHash: string
      }
      expect(proposed.approval.status).toBe("pending")
      expect(proposed.approval.resource).toBe("MatterLegalContext")
      expect(proposed.approval.operation).toBe("matter.setLegalContext")
      expect(proposed.approval.matterId).toBe(matter.id)
      expect(proposed.contentHash.length).toBeGreaterThan(0)
      expect(proposed.proposal.jurisdictions).toEqual(["MY"])
      expect(proposed.proposal.governingLaws).toEqual(["Singapore Contracts Act"])
      expect(proposed.proposal.forums).toEqual(["Supreme Court"])

      const eventsAfterProposal = yield* audit.listRecent({ matterId: matter.id, limit: 200 })
      const proposedEvent = eventsAfterProposal.find((event) => event.action === "matter.legal_context_proposed")
      expect(proposedEvent).toBeDefined()
      const proposedDetail = JSON.parse(proposedEvent!.detailJson) as {
        readonly approvalId: string
        readonly proposal: { readonly jurisdictions: ReadonlyArray<string> }
        readonly rationale: string | null
        readonly contentHash: string
      }
      expect(proposedDetail.approvalId).toBe(proposed.approval.id)
      expect(proposedDetail.proposal.jurisdictions).toEqual(["MY"])
      expect(proposedDetail.rationale).toBe("Cross-border expansion")
      expect(proposedDetail.contentHash).toBe(proposed.contentHash)

      const contextAfterProposal = yield* matters.getLegalContext(humanOwner, matter.id)
      expect(contextAfterProposal.jurisdictions).toEqual(["SG"])
      expect(contextAfterProposal.governingLaws).toEqual(["Singapore Contracts Act"])

      const emptyProposalResult = yield* Effect.result(
        executeCapability("matter.proposeLegalContext", "owner", {
          matterId: matter.id,
          rationale: "No fields"
        })
      )
      expect(emptyProposalResult._tag).toBe("Failure")
      expect(emptyProposalResult._tag === "Failure" ? emptyProposalResult.failure._tag : null).toBe(
        "ValidationFailed"
      )

      const assignment: TrustedAssignmentContext = {
        actorId: asUserId("usr_agent"),
        actorHandle: "agent",
        actorRole: "staff",
        assignmentId: asAssignmentId("asg_fm001"),
        workerId: asWorkerId("wrk_fm001"),
        profileId: "maverick-legal",
        workspaceId: asWorkspaceId("wsp_fm001"),
        matterIds: [asMatterId(matter.id)],
        capabilities: ["*"],
        policyVersion: "legal-default-v1",
        correlationId: "cor_fm001",
        issuedAt: new Date().toISOString()
      }
      const agentActor = {
        userId: asUserId("usr_agent"),
        handle: "agent",
        displayName: "Agent",
        role: "staff" as const,
        performerKind: "agent" as const
      }
      expect(
        evaluatePolicyDecision({
          assignment,
          actor: agentActor,
          capability: "matter.setLegalContext",
          action: "matter.setLegalContext",
          resource: { kind: "Matter", matterId: matter.id }
        }).decision
      ).toBe("DENY")
      expect(
        evaluatePolicyDecision({
          assignment,
          actor: agentActor,
          capability: "matter.proposeLegalContext",
          action: "matter.proposeLegalContext",
          resource: { kind: "Matter", matterId: matter.id }
        }).decision
      ).toBe("ALLOW")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.1 review-row authority", () => {
  it.effect("restricts agent row status and decided-row mutation while preserving human staff review", () => {
    const baseDir = makeTempDir("mvryks-fm00-1-review-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const reviewTables = yield* ReviewTableService

      yield* workspace.initWorkspace({
        firmName: "Review Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const humanOwner = yield* actors.resolveActor("owner", "human")
      yield* actors.createStaffUser(humanOwner, { handle: "asha", displayName: "Asha" })
      const staffHuman = yield* actors.resolveActor("asha", "human")
      const agentStaff = yield* actors.resolveActor("asha", "agent")
      const matter = yield* matters.openMatter(humanOwner, { title: "Review Matter" })
      yield* matters.assignStaff(humanOwner, matter.id, "asha")

      const table = yield* reviewTables.create(staffHuman, {
        matterId: matter.id,
        title: "Authority Review Table"
      })

      const acceptedAddErr = yield* Effect.flip(
        reviewTables.addRow(agentStaff, {
          tableId: table.id,
          cells: { finding: "accepted" },
          status: "accepted",
          provenance: [{ source: "exhibit-a" }]
        })
      )
      expect(acceptedAddErr._tag).toBe("ValidationFailed")
      const afterRejectedAdd = yield* reviewTables.get(staffHuman, table.id)
      expect(afterRejectedAdd.rows).toHaveLength(0)

      const agentRow = yield* reviewTables.addRow(agentStaff, {
        tableId: table.id,
        cells: { finding: "draft" },
        status: "unreviewed",
        provenance: [{ source: "exhibit-a" }]
      })
      expect(agentRow.status).toBe("unreviewed")

      const missingProvenanceErr = yield* Effect.flip(
        reviewTables.addRow(agentStaff, {
          tableId: table.id,
          cells: { finding: "draft" },
          status: "unreviewed"
        })
      )
      expect(missingProvenanceErr._tag).toBe("ValidationFailed")

      const createErr = yield* Effect.flip(
        reviewTables.create(agentStaff, {
          matterId: matter.id,
          title: "Agent Denied Table",
          rows: [
            {
              cells: { finding: "accepted" },
              status: "accepted",
              provenance: [{ source: "exhibit-b" }]
            }
          ]
        })
      )
      expect(createErr._tag).toBe("ValidationFailed")
      const tablesAfterCreate = yield* reviewTables.list(staffHuman, { matterId: matter.id })
      expect(tablesAfterCreate.some((candidate) => candidate.title === "Agent Denied Table")).toBe(false)

      const agentAcceptErr = yield* Effect.flip(
        reviewTables.updateRow(agentStaff, { rowId: agentRow.id, status: "accepted" })
      )
      expect(agentAcceptErr._tag).toBe("ValidationFailed")

      const humanAccepted = yield* reviewTables.updateRow(staffHuman, {
        rowId: agentRow.id,
        status: "accepted"
      })
      expect(humanAccepted.status).toBe("accepted")

      const agentAcceptedMutationErr = yield* Effect.flip(
        reviewTables.updateRow(agentStaff, { rowId: agentRow.id, cells: { finding: "changed" } })
      )
      expect(agentAcceptedMutationErr._tag).toBe("ValidationFailed")

      const approved = yield* reviewTables.approve(humanOwner, table.id)
      expect(approved.status).toBe("approved")

      const agentApproveResult = yield* Effect.result(
        executeCapability("reviewTable.approve", "owner", { tableId: table.id }, { performerKind: "agent" })
      )
      expect(agentApproveResult._tag).toBe("Failure")
      expect(agentApproveResult._tag === "Failure" ? agentApproveResult.failure._tag : null).toBe("Unauthorized")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.1 approved document editor authority", () => {
  it.effect("opens approved documents read-only unless a valid modify approval is supplied", () => {
    const baseDir = makeTempDir("mvryks-fm00-1-editor-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const editor = yield* EditorSessionService
      const approvals = yield* ApprovalService

      yield* workspace.initWorkspace({
        firmName: "Editor Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const humanOwner = yield* actors.resolveActor("owner", "human")
      const matter = yield* matters.openMatter(humanOwner, { title: "Editor Matter" })
      const created = yield* docs.registerDocument(humanOwner, {
        matterId: matter.id,
        relativePath: "Drafts/authority-brief.txt",
        title: "Authority Brief",
        docType: "pleading",
        content: "Initial brief"
      })
      const version = created.versions[0]!
      yield* docs.approveDocument(humanOwner, {
        documentId: created.document.id,
        expectedSha256: version.sha256
      })

      const readOnlyOpen = yield* editor.openSession(humanOwner, {
        documentId: created.document.id,
        mode: "edit"
      })
      expect(readOnlyOpen.readOnly).toBe(true)

      const missingApprovalErr = yield* Effect.flip(
        editor.openSession(humanOwner, {
          documentId: created.document.id,
          mode: "edit",
          approvalId: "apr_missing"
        })
      )
      expect(missingApprovalErr._tag).toBe("ApprovalRequired")

      const approval = yield* approvals.requestApproval(humanOwner, {
        matterId: matter.id,
        resource: "Document",
        operation: "document.modify_approved",
        targetDocId: created.document.id,
        targetVersion: version.versionNo,
        contentHash: version.sha256,
        policyVersion: "v1"
      })
      yield* approvals.decideApproval(humanOwner, {
        approvalId: approval.id,
        decision: "approved",
        rationale: "Authorize approved-document edit"
      })

      const approvedOpen = yield* editor.openSession(humanOwner, {
        documentId: created.document.id,
        mode: "edit",
        approvalId: approval.id
      })
      expect(approvedOpen.readOnly).toBe(false)
      const approvalAfterOpen = yield* approvals.getApproval(humanOwner, approval.id)
      expect(approvalAfterOpen.status).toBe("approved")

      const evidence = yield* docs.registerDocument(humanOwner, {
        matterId: matter.id,
        relativePath: "Evidence/authority-evidence.txt",
        title: "Authority Evidence",
        docType: "evidence",
        content: "Original evidence"
      })
      const evidenceOpen = yield* editor.openSession(humanOwner, {
        documentId: evidence.document.id,
        mode: "edit",
        approvalId: "apr_fake"
      })
      expect(evidenceOpen.readOnly).toBe(true)

      yield* editor.closeSession(readOnlyOpen.token, humanOwner)
      yield* editor.closeSession(approvedOpen.token, humanOwner)
      yield* editor.closeSession(evidenceOpen.token, humanOwner)
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.1 static policy and contract assertions", () => {
  it("pins the legal-context authority surface", () => {
    expect(LEGAL_ALLOWED_PREFIXES).not.toContain("matter.setLegalContext")
    expect(LEGAL_ALLOWED_PREFIXES).toContain("matter.proposeLegalContext")
    expect(ALWAYS_DENIED_FOR_AGENTS).toContain("matter.setLegalContext")
    const setLegalContext = findCapabilityDefinition("matter.setLegalContext")
    expect(setLegalContext?.permissions.authority).toBe("matter_authority")
    expect(setLegalContext?.permissions.delegation).toBe("human_delegate")
    const propose = findCapabilityDefinition("matter.proposeLegalContext")
    expect(propose).toBeTruthy()
    expect(propose?.permissions.authority).toBe("authenticated_actor")
    expect(propose?.permissions.delegation).toBe("agent_assignment")
    expect(propose?.mcpExposedByDefault).toBe(true)
  })
})
