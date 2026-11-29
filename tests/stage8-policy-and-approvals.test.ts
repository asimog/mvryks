import { createHash } from "node:crypto"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as McpTest from "effect/ai/McpTest"
import { executeCapability } from "../src/capabilities/catalogue.ts"
import { type TrustedAssignmentContext } from "../src/domain/assignment.ts"
import {
  asAssignmentId,
  asUserId,
  asWorkerId,
  asWorkspaceId,
  makeId
} from "../src/domain/ids.ts"
import { MVRYKS_MCP_PROTOCOLS, makeMvryksMcpRegistrations } from "../src/mcp/server.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { ApprovalService } from "../src/services/ApprovalService.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { FileBrokerService } from "../src/services/FileBrokerService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { PolicyService } from "../src/services/PolicyService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const sha256 = (text: string): string =>
  createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex")

describe("Stage 8 — Policy Engine, File-Access Broker, Document States & Hash-Bound Approvals", () => {
  it.effect(
    "enforces Legal policy matrix, original_evidence immutability, own-draft edits, and hash-bound Approvals across services, catalogue, and MCP",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s8-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "workspace")
        const layer = makeCoreAppLayer(dbPath)

        const out = yield* Effect.gen(function*() {
          const ws = yield* WorkspaceService
          const actors = yield* ActorService
          const matters = yield* MatterService
          const docs = yield* DocumentService
          const broker = yield* FileBrokerService
          const approvals = yield* ApprovalService
          const policy = yield* PolicyService
          const audit = yield* AuditService

          yield* ws.initWorkspace({
            firmName: "Stage 8 Chambers",
            rootPath,
            ownerHandle: "rahul",
            ownerDisplayName: "Rahul"
          })
          const owner = yield* actors.resolveActor("rahul", "human")
          const staffUser = yield* actors.createStaffUser(owner, {
            handle: "asha",
            displayName: "Asha"
          })
          const staffHuman = yield* actors.resolveActor(staffUser.id, "human")
          const agentActor = yield* actors.resolveActor("rahul", "agent")

          const m1 = yield* matters.openMatter(owner, { title: "Primary Matter" })
          const m2 = yield* matters.openMatter(owner, { title: "Other Matter" })
          yield* matters.assignStaff(owner, m1.id, staffUser.id)

          // 1. Register original_evidence and lawyer_approved documents
          const evDoc = yield* docs.registerDocument(owner, {
            matterId: m1.id,
            relativePath: "Orders/order.txt",
            title: "High Court Order",
            docType: "evidence",
            content: "Original Order Text",
            lifecycleState: "original_evidence"
          })
          const approvedDoc = yield* docs.registerDocument(owner, {
            matterId: m1.id,
            relativePath: "Pleadings/brief.txt",
            title: "Approved Brief",
            docType: "pleading",
            content: "Lawyer Approved Brief v1"
          })
          yield* docs.approveDocument(owner, {
            documentId: approvedDoc.document.id,
            expectedSha256: approvedDoc.versions[0]!.sha256,
            targetLifecycleState: "lawyer_approved"
          })

          // Build host-trusted assignment context for maverick-legal scoped to m1 only
          const legalAssignment1: TrustedAssignmentContext = {
            actorId: asUserId(owner.userId),
            actorHandle: owner.handle,
            actorRole: owner.role,
            assignmentId: asAssignmentId(makeId("asg")),
            workerId: asWorkerId(makeId("wrk")),
            profileId: "maverick-legal",
            workspaceId: asWorkspaceId(makeId("wsp")),
            matterIds: [m1.id],
            capabilities: ["*"],
            policyVersion: "v1",
            correlationId: makeId("cor"),
            issuedAt: new Date().toISOString()
          }
          const legalAssignment2: TrustedAssignmentContext = {
            ...legalAssignment1,
            assignmentId: asAssignmentId(makeId("asg")),
            workerId: asWorkerId(makeId("wrk")),
            correlationId: makeId("cor")
          }

          // 2. Legal reads evidence & extracts text without mutating original
          const readEv = yield* broker.readEvidence(
            { actor: agentActor, assignment: legalAssignment1 },
            { matterId: m1.id, documentId: evDoc.document.id }
          )
          const extracted = yield* broker.extractText(
            { actor: agentActor, assignment: legalAssignment1 },
            { matterId: m1.id, documentId: evDoc.document.id }
          )

          // 3. Attempting to mutate original_evidence fails with Unauthorized across DocumentService, FileBroker, Catalogue, and MCP
          const evMutateDocSvcErr = yield* Effect.flip(
            docs.commitNewVersion(agentActor, {
              documentId: evDoc.document.id,
              expectedSha256: evDoc.versions[0]!.sha256,
              newContent: "TAMPERED",
              assignment: legalAssignment1
            })
          )
          const evMutateBrokerErr = yield* Effect.flip(
            broker.editOwnDraft(
              { actor: agentActor, assignment: legalAssignment1 },
              {
                documentId: evDoc.document.id,
                expectedSha256: evDoc.versions[0]!.sha256,
                content: "TAMPERED"
              }
            )
          )

          // 4. Legal creates & edits own working draft; second assignment cannot edit first assignment's draft
          const draft = yield* broker.createDraft(
            { actor: agentActor, assignment: legalAssignment1 },
            {
              matterId: m1.id,
              relativePath: "Drafts/legal-memo.txt",
              title: "Legal Memo",
              content: "Draft v1"
            }
          )
          const draftV2 = yield* broker.editOwnDraft(
            { actor: agentActor, assignment: legalAssignment1 },
            {
              documentId: draft.document.id,
              expectedSha256: draft.versions[0]!.sha256,
              content: "Draft v2"
            }
          )
          const otherAgentDraftErr = yield* Effect.flip(
            broker.editOwnDraft(
              { actor: agentActor, assignment: legalAssignment2 },
              {
                documentId: draft.document.id,
                expectedSha256: draftV2.sha256,
                content: "Hijacked draft"
              }
            )
          )

          // 5. Cross-matter access via FileBroker and CapabilityCatalogue is denied
          const crossMatterErr = yield* executeCapability(
            "matter.list_assigned_files",
            owner.handle,
            { matterId: m2.id },
            { assignment: legalAssignment1 }
          ).pipe(Effect.asVoid, Effect.flip)

          // 6. Modifying lawyer_approved doc without Approval fails with ApprovalRequired
          const approvedV1Hash = approvedDoc.versions[0]!.sha256
          const newBriefContent = "Lawyer Approved Brief v2 (proposed)"
          const newBriefHash = sha256(newBriefContent)
          const missingApprovalErr = yield* Effect.flip(
            docs.commitNewVersion(agentActor, {
              documentId: approvedDoc.document.id,
              expectedSha256: approvedV1Hash,
              newContent: newBriefContent,
              assignment: legalAssignment1
            })
          )

          // 7. Legal proposes change and submits for Approval
          const proposal = yield* broker.proposeDocumentChange(
            { actor: agentActor, assignment: legalAssignment1 },
            {
              targetDocumentId: approvedDoc.document.id,
              proposedContent: newBriefContent,
              summary: "Add jurisdiction clause"
            }
          )
          const apr = yield* broker.submitForApproval(
            { actor: agentActor, assignment: legalAssignment1 },
            {
              documentId: proposal.document.id,
              operation: "document.modify_approved",
              proposedContent: newBriefContent,
              targetDocId: approvedDoc.document.id
            }
          )

          // Agent and staff cannot approve
          const agentApproveErr = yield* Effect.flip(
            approvals.decideApproval(agentActor, { approvalId: apr.id, decision: "approved" })
          )
          const staffApproveErr = yield* Effect.flip(
            approvals.decideApproval(staffHuman, { approvalId: apr.id, decision: "approved" })
          )

          // Owner approves
          const decidedApr = yield* approvals.decideApproval(owner, {
            approvalId: apr.id,
            decision: "approved",
            rationale: "Reviewed and accepted"
          })

          // Hash mismatch (changed content after approval) must fail with ApprovalRequired
          const tamperedContentErr = yield* Effect.flip(
            docs.commitNewVersion(agentActor, {
              documentId: approvedDoc.document.id,
              expectedSha256: approvedV1Hash,
              newContent: "SNEAKY DIFFERENT CONTENT AFTER APPROVAL",
              assignment: legalAssignment1,
              approvalId: decidedApr.id
            })
          )

          // Wrong targetDocId (Doc A approval used for Doc B / draft) must fail with ApprovalRequired
          const wrongTargetErr = yield* Effect.flip(
            approvals.verifyAndConsume({
              approvalId: decidedApr.id,
              actorId: owner.userId,
              assignmentId: legalAssignment1.assignmentId,
              matterId: m1.id,
              resource: "Document",
              operation: "document.modify_approved",
              targetDocId: draft.document.id,
              targetVersion: 1,
              contentHash: newBriefHash,
              policyVersion: "v1"
            })
          )

          // Valid hash-bound commit succeeds!
          const committedApprovedV2 = yield* docs.commitNewVersion(agentActor, {
            documentId: approvedDoc.document.id,
            expectedSha256: approvedV1Hash,
            newContent: newBriefContent,
            assignment: legalAssignment1,
            approvalId: decidedApr.id
          })

          // Replay of consumed approval fails with ApprovalRequired
          const replayErr = yield* Effect.flip(
            approvals.verifyAndConsume({
              approvalId: decidedApr.id,
              actorId: owner.userId,
              assignmentId: legalAssignment1.assignmentId,
              matterId: m1.id,
              resource: "Document",
              operation: "document.modify_approved",
              targetDocId: approvedDoc.document.id,
              targetVersion: 1,
              contentHash: newBriefHash,
              policyVersion: "v1"
            })
          )

          // Expired & Revoked approval rejection
          const expiredApr = yield* approvals.requestApproval(owner, {
            matterId: m1.id,
            resource: "Document",
            operation: "document.modify_approved",
            targetDocId: approvedDoc.document.id,
            targetVersion: 2,
            contentHash: sha256("v3"),
            expiresAt: "2020-01-01T00:00:00.000Z"
          })
          const expiredDecideErr = yield* Effect.flip(
            approvals.decideApproval(owner, { approvalId: expiredApr.id, decision: "approved" })
          )

          const revocableApr = yield* approvals.requestApproval(owner, {
            matterId: m1.id,
            resource: "Document",
            operation: "document.modify_approved",
            targetDocId: approvedDoc.document.id,
            targetVersion: 2,
            contentHash: sha256("v3")
          })
          yield* approvals.decideApproval(owner, { approvalId: revocableApr.id, decision: "approved" })
          yield* approvals.revokeApproval(owner, revocableApr.id, "Changed mind")
          const revokedUseErr = yield* Effect.flip(
            approvals.verifyAndConsume({
              approvalId: revocableApr.id,
              actorId: owner.userId,
              matterId: m1.id,
              resource: "Document",
              operation: "document.modify_approved",
              targetDocId: approvedDoc.document.id,
              targetVersion: 2,
              contentHash: sha256("v3"),
              policyVersion: "v1"
            })
          )

          // 8. Verify MCP boundary enforces PolicyService (cross-matter & agent self-approve blocked)
          const mcpRegs = makeMvryksMcpRegistrations(owner.handle, legalAssignment1).pipe(
            Layer.provide(layer)
          )
          const mcpChecks = yield* Effect.gen(function*() {
            const client = yield* McpTest.makeClient(mcpRegs, { protocols: MVRYKS_MCP_PROTOCOLS })
            const crossMatterCall = yield* client.callTool({
              name: "matter_list_assigned_files",
              arguments: { matterId: m2.id }
            })
            const selfApproveCall = yield* client.callTool({
              name: "approval_decide",
              arguments: { approvalId: apr.id, decision: "approved" }
            })
            const listFilesCall = yield* client.callTool({
              name: "matter_list_assigned_files",
              arguments: { matterId: m1.id }
            })
            return { crossMatterCall, selfApproveCall, listFilesCall }
          }).pipe(Effect.scoped)

          // 9. Verify correlated AuditService records by correlationId
          const correlatedAudits = yield* audit.listRecent({
            correlationId: legalAssignment1.correlationId
          })

          // Check PolicyService pure evaluation
          const evalDeny = policy.evaluate({
            assignment: legalAssignment1,
            actor: agentActor,
            capability: "actor.createStaff",
            action: "actor.createStaff"
          })

          return {
            readEv,
            extracted,
            evMutateDocSvcErr,
            evMutateBrokerErr,
            draft,
            draftV2,
            otherAgentDraftErr,
            crossMatterErr,
            missingApprovalErr,
            proposal,
            agentApproveErr,
            staffApproveErr,
            tamperedContentErr,
            wrongTargetErr,
            committedApprovedV2,
            replayErr,
            expiredDecideErr,
            revokedUseErr,
            mcpChecks,
            correlatedAudits,
            evalDeny
          }
        }).pipe(Effect.provide(layer))

        expect(out.readEv.content).toBe("Original Order Text")
        expect(out.extracted.extractedText).toBe("Original Order Text")
        expect(out.evMutateDocSvcErr._tag).toBe("Unauthorized")
        expect(out.evMutateBrokerErr._tag).toBe("Unauthorized")
        expect(out.draft.document.lifecycleState).toBe("agent_working")
        expect(out.draftV2.versionNo).toBe(2)
        expect(out.otherAgentDraftErr._tag).toBe("Unauthorized")
        expect(out.crossMatterErr._tag).toBe("Unauthorized")
        expect(out.missingApprovalErr._tag).toBe("ApprovalRequired")
        expect(out.proposal.document.lifecycleState).toBe("proposed_change")
        expect(out.agentApproveErr._tag).toBe("Unauthorized")
        expect(out.staffApproveErr._tag).toBe("Unauthorized")
        expect(out.tamperedContentErr._tag).toBe("ApprovalRequired")
        expect(out.wrongTargetErr._tag).toBe("ApprovalRequired")
        expect(out.committedApprovedV2.versionNo).toBe(2)
        expect(out.committedApprovedV2.lifecycleState).toBe("approved_version")
        expect(out.replayErr._tag).toBe("ApprovalRequired")
        expect(out.expiredDecideErr._tag).toBe("ValidationFailed")
        expect(out.revokedUseErr._tag).toBe("ApprovalRequired")
        expect(out.mcpChecks.crossMatterCall.isError).toBe(true)
        expect(out.mcpChecks.selfApproveCall.isError).toBe(true)
        expect(out.mcpChecks.listFilesCall.isError).not.toBe(true)
        expect(out.correlatedAudits.length).toBeGreaterThan(3)
        expect(out.evalDeny.decision).toBe("DENY")
      }),
    30_000
  )
})
