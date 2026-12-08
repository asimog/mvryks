import { describe, expect, it } from "@effect/vitest"
import { createHash } from "node:crypto"
import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { executeCapability } from "../src/capabilities/catalogue.ts"
import { CODEMODE_READ_ALLOWED_PREFIXES } from "../src/domain/policyRules.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { DocumentService } from "../src/features/documents/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { VerificationService } from "../src/features/verification/public.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { ApprovalService } from "../src/services/ApprovalService.ts"
import { isLegalSourceReviewer } from "../src/services/Authorization.ts"
import { evaluatePolicyDecision } from "../src/services/PolicyService.ts"

const makeTempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix))
const cleanup = (directory: string) => Effect.sync(() => fs.rmSync(directory, { recursive: true, force: true }))
const sha256Hex = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex")

describe("Pre-FM-03.0 kernel fixes (G-01, G-02, G-04, G-07)", () => {
  it.effect("G-01: resolves matter_authority delegation grants and matter-bound ApprovalService decisions", () => {
    const baseDir = makeTempDir("mvryks-prefm03-g01-")
    const layer = makeCoreAppLayer(path.join(baseDir, "maverick.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const approvals = yield* ApprovalService
      const sql = yield* SqlClient.SqlClient

      yield* workspace.initWorkspace({
        firmName: "G01 Law",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      yield* actors.createStaffUser(owner, {
        handle: "senior_counsel",
        displayName: "Senior Counsel"
      })
      yield* actors.createStaffUser(owner, {
        handle: "junior_associate",
        displayName: "Junior Associate"
      })
      const delegateStaff = yield* actors.resolveActor("senior_counsel", "human")
      const contributorStaff = yield* actors.resolveActor("junior_associate", "human")

      const matter = yield* matters.openMatter(owner, { title: "Delegation Matter", summary: "G-01" })
      yield* matters.assignStaff(owner, matter.id, delegateStaff.handle)
      yield* matters.assignStaff(owner, matter.id, contributorStaff.handle)

      yield* sql`
        UPDATE matter_assignments
        SET authority_level = 'matter_authority'
        WHERE matter_id = ${matter.id} AND user_id = ${delegateStaff.userId}
      `
      yield* sql`
        UPDATE users SET legal_source_reviewer = 1 WHERE id = ${delegateStaff.userId}
      `

      expect(yield* isLegalSourceReviewer(sql, delegateStaff)).toBe(true)
      expect(yield* isLegalSourceReviewer(sql, contributorStaff)).toBe(false)

      const contributorRes = yield* Effect.result(
        executeCapability("matter.setLegalContext", contributorStaff.handle, {
          matterId: matter.id,
          jurisdictions: ["IN"]
        })
      )
      expect(contributorRes._tag).toBe("Failure")
      expect(contributorRes._tag === "Failure" ? (contributorRes.failure as { _tag?: string })._tag : null).toBe(
        "Unauthorized"
      )

      const delegatedRes = (yield* executeCapability("matter.setLegalContext", delegateStaff.handle, {
        matterId: matter.id,
        jurisdictions: ["IN"]
      })) as { jurisdictions: ReadonlyArray<string> }
      expect(delegatedRes.jurisdictions).toEqual(["IN"])

      const matterApproval = yield* approvals.requestApproval(owner, {
        matterId: matter.id,
        resource: `matter:${matter.id}`,
        operation: "document.modify_approved",
        contentHash: sha256Hex("matter-doc")
      })
      const contribApproveErr = yield* Effect.flip(
        approvals.decideApproval(contributorStaff, {
          approvalId: matterApproval.id,
          decision: "approved"
        })
      )
      expect(contribApproveErr._tag).toBe("Unauthorized")

      const delegateApproved = yield* approvals.decideApproval(delegateStaff, {
        approvalId: matterApproval.id,
        decision: "approved",
        rationale: "Matter authority holder approved"
      })
      expect(delegateApproved.status).toBe("approved")
      expect(delegateApproved.decidedBy).toBe(delegateStaff.userId)

      const firmApproval = yield* approvals.requestApproval(owner, {
        resource: "extension:india-legal",
        operation: "extension.activate",
        contentHash: sha256Hex("firm-ext")
      })
      const nonMatterErr = yield* Effect.flip(
        approvals.decideApproval(delegateStaff, {
          approvalId: firmApproval.id,
          decision: "approved"
        })
      )
      expect(nonMatterErr._tag).toBe("Unauthorized")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })

  it.effect(
    "G-02 & G-04: denies unassigned agents, forwards scopeKind on document.register, and accepts legal_source/firm verification evidence",
    () => {
      const baseDir = makeTempDir("mvryks-prefm03-g0204-")
      const layer = makeCoreAppLayer(path.join(baseDir, "maverick.db"))

      return Effect.gen(function*() {
        const workspace = yield* WorkspaceService
        const actors = yield* ActorService
        const matters = yield* MatterService
        const docs = yield* DocumentService
        const verification = yield* VerificationService
        const sql = yield* SqlClient.SqlClient

        yield* workspace.initWorkspace({
          firmName: "G02/G04 Law",
          rootPath: path.join(baseDir, "firm"),
          ownerHandle: "owner",
          ownerDisplayName: "Owner"
        })
        const owner = yield* actors.resolveActor("owner", "human")
        const matter = yield* matters.openMatter(owner, { title: "Evidence Matter", summary: "G-04" })

        expect(
          evaluatePolicyDecision({
            actor: {
              userId: owner.userId,
              handle: "owner",
              displayName: "Owner",
              role: "owner",
              performerKind: "agent"
            },
            capability: "matter.list",
            action: "matter.list"
          }).decision
        ).toBe("DENY")

        const nowIso = new Date().toISOString()
        yield* sql`
          INSERT INTO assignments (
            assignment_id, worker_id, profile_id, actor_id, actor_handle, actor_role,
            workspace_id, workspace_root, matter_ids_json, thread_id, capabilities_json, policy_version,
            correlation_id, status, issued_at, updated_at
          ) VALUES (
            'asg_g02_test', 'wrk_g02', 'maverick-legal', ${owner.userId}, 'owner', 'owner',
            'wsp_g02', ${baseDir}, ${JSON.stringify([matter.id])}, NULL, ${JSON.stringify(["*"])}, 'legal-default-v1',
            'cor_g02', 'running', ${nowIso}, ${nowIso}
          )
        `
        const legalRegRes = yield* Effect.result(
          executeCapability(
            "document.register",
            "owner",
            {
              scopeKind: "legal_source",
              legalSourceId: "in-statute-act",
              relativePath: "act.txt",
              title: "Act",
              docType: "txt",
              artifactRole: "legal_source",
              content: "Section 1"
            },
            { performerKind: "agent", assignmentId: "asg_g02_test" }
          )
        )
        expect(legalRegRes._tag).toBe("Failure")
        expect(legalRegRes._tag === "Failure" ? (legalRegRes.failure as { _tag?: string })._tag : null).toBe(
          "Unauthorized"
        )

        const legalContent = "Section 10 of the Contract Act"
        const firmContent = "Firm Precedent Memo"
        const personalContent = "Owner Personal Note"

        const legalDoc = yield* docs.registerDocument(owner, {
          scopeKind: "legal_source",
          legalSourceId: "in-contract-act",
          relativePath: "s10.txt",
          title: "Contract Act s.10",
          docType: "txt",
          artifactRole: "legal_source",
          content: legalContent
        })
        const firmDoc = yield* docs.registerDocument(owner, {
          scopeKind: "firm",
          relativePath: "memo.txt",
          title: "Firm Memo",
          docType: "txt",
          artifactRole: "working_draft",
          content: firmContent
        })
        const personalDoc = yield* docs.registerDocument(owner, {
          scopeKind: "personal",
          relativePath: "private.txt",
          title: "Private Note",
          docType: "txt",
          artifactRole: "working_draft",
          content: personalContent
        })

        const req = yield* verification.request(owner, {
          matterId: matter.id,
          subjectKind: "claim",
          subjectId: "clm_1",
          title: "Verify statutory basis"
        })

        const legalEv = yield* verification.submitEvidence(owner, {
          verificationId: req.id,
          sourceKind: "document",
          documentId: legalDoc.document.id,
          sha256: sha256Hex(legalContent)
        })
        expect(legalEv.evidence.some((e) => e.documentId === legalDoc.document.id)).toBe(true)

        const firmEv = yield* verification.submitEvidence(owner, {
          verificationId: req.id,
          sourceKind: "document",
          documentId: firmDoc.document.id,
          sha256: sha256Hex(firmContent)
        })
        expect(firmEv.evidence.some((e) => e.documentId === firmDoc.document.id)).toBe(true)

        const personalErr = yield* Effect.flip(
          verification.submitEvidence(owner, {
            verificationId: req.id,
            sourceKind: "document",
            documentId: personalDoc.document.id,
            sha256: sha256Hex(personalContent)
          })
        )
        expect(personalErr._tag).toBe("Unauthorized")
      }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
    }
  )

  it("G-07: excludes write capabilities from CODEMODE_READ_ALLOWED_PREFIXES", () => {
    for (const forbidden of [
      "approval.request",
      "knowledge.indexDocument",
      "knowledge.removeDocument",
      "codemode.run.start",
      "codemode.run.finish",
      "authority."
    ]) {
      expect(CODEMODE_READ_ALLOWED_PREFIXES).not.toContain(forbidden)
    }
  })
})
