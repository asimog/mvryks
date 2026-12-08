import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Migrator from "effect/sql/Migrator"
import * as SqlClient from "effect/sql/SqlClient"
import type { SqlError } from "effect/sql/SqlError"
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as SqliteMigrator from "@effect/sql-sqlite-node/SqliteMigrator"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach } from "vitest"
import { migrations } from "../src/db/Sqlite.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { DocumentService } from "../src/features/documents/public.ts"
import { KnowledgeService } from "../src/features/knowledge/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { ReviewTableService } from "../src/features/review-tables/public.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"
import { ApprovalService } from "../src/services/ApprovalService.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"

const tempDirs: Array<string> = []
const makeTempDir = (prefix: string): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe("FM-02.0 document scope and artifact roles", () => {
  it.effect("enforces matter, personal, firm, and legal-source scope boundaries", () => {
    const baseDir = makeTempDir("mvryks-fm02-0-scope-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const documents = yield* DocumentService
      const knowledge = yield* KnowledgeService
      const reviewTables = yield* ReviewTableService
      const approvals = yield* ApprovalService

      yield* workspace.initWorkspace({
        firmName: "Scope Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      const agentOwner = yield* actors.resolveActor("owner", "agent")
      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const staff = yield* actors.resolveActor("asha", "human")
      const agentStaff = yield* actors.resolveActor("asha", "agent")
      const matter = yield* matters.openMatter(owner, { title: "Scope Matter" })
      yield* matters.assignStaff(owner, matter.id, "asha")

      const evidence = yield* documents.registerDocument(owner, {
        scopeKind: "matter",
        matterId: matter.id,
        relativePath: "Evidence/contract.txt",
        title: "Contract",
        docType: "evidence",
        content: "signed contract"
      })
      expect(evidence.document.scopeKind).toBe("matter")
      expect(evidence.document.artifactRole).toBe("original_evidence")

      const draft = yield* documents.registerDocument(owner, {
        scopeKind: "matter",
        matterId: matter.id,
        relativePath: "Drafts/motion.txt",
        title: "Motion",
        docType: "pleading",
        content: "motion draft"
      })
      expect(draft.document.artifactRole).toBe("working_draft")

      const proposed = yield* documents.registerDocument(owner, {
        scopeKind: "matter",
        matterId: matter.id,
        relativePath: "Drafts/proposed.txt",
        title: "Proposed",
        docType: "pleading",
        content: "proposal",
        artifactRole: "proposed_change"
      })
      expect(proposed.document.artifactRole).toBe("proposed_change")
      expect(proposed.document.reviewStatus).toBe("in_review")

      const approved = yield* documents.approveDocument(owner, {
        documentId: draft.document.id,
        expectedSha256: draft.versions[0]!.sha256
      })
      expect(approved.artifactRole).toBe("approved_artifact")
      expect(approved.reviewStatus).toBe("approved")
      expect(approved.status).toBe("approved")

      const legacyApproved = yield* documents.registerDocument(owner, {
        scopeKind: "matter",
        matterId: matter.id,
        relativePath: "Drafts/legacy.txt",
        title: "Legacy",
        docType: "pleading",
        content: "legacy",
        lifecycleState: "lawyer_approved"
      })
      expect(legacyApproved.document.artifactRole).toBe("approved_artifact")

      const conflict = yield* Effect.flip(
        documents.registerDocument(owner, {
          scopeKind: "matter",
          matterId: matter.id,
          relativePath: "Drafts/conflict.txt",
          title: "Conflict",
          docType: "pleading",
          content: "conflict",
          artifactRole: "working_draft",
          lifecycleState: "original_evidence"
        })
      )
      expect(conflict._tag).toBe("ValidationFailed")

      const personal = yield* documents.registerDocument(owner, {
        scopeKind: "personal",
        relativePath: "Notes/precedent.txt",
        title: "Precedent",
        docType: "note",
        content: "personal precedent"
      })
      expect(personal.document.matterId).toBeNull()
      expect(personal.document.scopeOwnerId).toBe(owner.userId)
      expect(
        fs.existsSync(
          path.join(baseDir, "firm", "Libraries", "personal", owner.userId, "Notes", "precedent.txt")
        )
      ).toBe(true)

      const staffPersonal = yield* Effect.flip(documents.listDocuments(staff, { scopeKind: "personal" }))
      expect(staffPersonal._tag).toBe("Unauthorized")
      const agentPersonal = yield* Effect.flip(documents.listDocuments(agentOwner, { scopeKind: "personal" }))
      expect(agentPersonal._tag).toBe("Unauthorized")

      const firm = yield* documents.registerDocument(owner, {
        scopeKind: "firm",
        relativePath: "Templates/clause.txt",
        title: "Clause",
        docType: "template",
        content: "firm clause"
      })
      const staffFirm = yield* documents.listDocuments(staff, { scopeKind: "firm" })
      expect(staffFirm.map((doc) => doc.id)).toContain(firm.document.id)
      const staffFirmSession = yield* documents.openEditorSession(staff, { documentId: firm.document.id })
      expect(staffFirmSession.readOnly).toBe(true)
      const ownerFirmSession = yield* documents.openEditorSession(owner, { documentId: firm.document.id })
      expect(ownerFirmSession.readOnly).toBe(false)
      const staffFirmWrite = yield* Effect.flip(
        documents.registerDocument(staff, {
          scopeKind: "firm",
          relativePath: "Templates/staff.txt",
          title: "Staff",
          docType: "template",
          content: "staff"
        })
      )
      expect(staffFirmWrite._tag).toBe("Unauthorized")
      const agentFirm = yield* documents.listDocuments(agentStaff, { scopeKind: "firm" })
      expect(agentFirm.map((doc) => doc.id)).toContain(firm.document.id)
      const agentFirmWrite = yield* Effect.flip(
        documents.registerDocument(agentStaff, {
          scopeKind: "firm",
          relativePath: "Templates/agent.txt",
          title: "Agent",
          docType: "template",
          content: "agent"
        })
      )
      expect(agentFirmWrite._tag).toBe("Unauthorized")

      const legal = yield* documents.registerDocument(owner, {
        scopeKind: "legal_source",
        legalSourceId: "contract-act-1872",
        relativePath: "sections/1.txt",
        title: "Contract Act",
        docType: "statute",
        content: "law"
      })
      expect(legal.document.artifactRole).toBe("legal_source")
      expect(legal.document.reviewStatus).toBeNull()
      expect(legal.document.status).toBe("draft")
      const staffLegal = yield* documents.listDocuments(staff, {
        scopeKind: "legal_source",
        legalSourceId: "contract-act-1872"
      })
      expect(staffLegal.map((doc) => doc.id)).toContain(legal.document.id)
      const providerLegal = yield* documents.registerLegalSourceDocument({
        authorization: {
          kind: "trusted_provider_grant",
          actor: staff,
          grantId: "grant-in-1",
          extensionId: "mvryks.india-legal",
          providerId: "in.legislation",
          sourceKind: "statute"
        },
        legalSourceId: "bnss-2023",
        relativePath: "acts/bnss-2023.txt",
        title: "BNSS 2023",
        docType: "statute",
        content: "bnss text",
        originKind: "official_gazette"
      })
      expect(providerLegal.document.artifactRole).toBe("legal_source")
      expect(providerLegal.document.reviewStatus).toBeNull()
      const providerMutation = yield* Effect.flip(
        documents.commitNewVersion(owner, {
          documentId: providerLegal.document.id,
          expectedSha256: providerLegal.versions[0]!.sha256,
          newContent: "tampered"
        })
      )
      expect(providerMutation._tag).toBe("Unauthorized")
      const agentBypass = yield* Effect.flip(
        documents.registerLegalSourceDocument({
          authorization: {
            kind: "trusted_provider_grant",
            actor: agentOwner,
            grantId: "grant-bad",
            extensionId: "mvryks.india-legal",
            providerId: "in.legislation",
            sourceKind: "statute"
          },
          legalSourceId: "bnss-2023",
          relativePath: "acts/agent.txt",
          title: "Agent Bypass",
          docType: "statute",
          content: "bad",
          originKind: "agent"
        })
      )
      expect(agentBypass._tag).toBe("Unauthorized")
      const undelegatedStaff = yield* Effect.flip(
        documents.registerLegalSourceDocument({
          authorization: {
            kind: "owner_or_delegated_human",
            actor: staff
          },
          legalSourceId: "bnss-2023",
          relativePath: "acts/staff.txt",
          title: "Staff Manual",
          docType: "statute",
          content: "bad",
          originKind: "manual"
        })
      )
      expect(undelegatedStaff._tag).toBe("Unauthorized")
      const delegatedStaff = yield* documents.registerLegalSourceDocument({
        authorization: {
          kind: "owner_or_delegated_human",
          actor: staff,
          policyGrantId: "policy-grant-staff-1"
        },
        legalSourceId: "bnss-2023",
        relativePath: "acts/staff-delegated.txt",
        title: "Staff Delegated",
        docType: "statute",
        content: "delegated",
        originKind: "manual"
      })
      expect(delegatedStaff.document.reviewStatus).toBeNull()
      const legalMutation = yield* Effect.flip(
        documents.commitNewVersion(owner, {
          documentId: legal.document.id,
          expectedSha256: legal.versions[0]!.sha256,
          newContent: "changed"
        })
      )
      expect(legalMutation._tag).toBe("Unauthorized")
      const invalidLegal = yield* Effect.flip(
        documents.registerDocument(owner, {
          scopeKind: "legal_source",
          legalSourceId: "..",
          relativePath: "bad.txt",
          title: "Bad",
          docType: "statute",
          content: "bad"
        })
      )
      expect(invalidLegal._tag).toBe("ValidationFailed")

      yield* documents.registerDocument(owner, {
        scopeKind: "matter",
        matterId: matter.id,
        relativePath: "Shared/duplicate.txt",
        title: "Matter duplicate",
        docType: "note",
        content: "matter"
      })
      yield* documents.registerDocument(owner, {
        scopeKind: "personal",
        relativePath: "Shared/duplicate.txt",
        title: "Personal duplicate",
        docType: "note",
        content: "personal"
      })
      const duplicatePersonal = yield* Effect.flip(
        documents.registerDocument(owner, {
          scopeKind: "personal",
          relativePath: "Shared/duplicate.txt",
          title: "Personal duplicate 2",
          docType: "note",
          content: "personal 2"
        })
      )
      expect(duplicatePersonal._tag).toBe("ValidationFailed")

      const brokerEdit = yield* Effect.flip(
        documents.editOwnDraft(
          { actor: owner },
          {
            documentId: firm.document.id,
            expectedSha256: firm.versions[0]!.sha256,
            content: "changed"
          }
        )
      )
      expect(brokerEdit._tag).toBe("Unauthorized")

      yield* knowledge.indexDocument({ actor: owner, documentId: proposed.document.id, matterId: matter.id })
      const matterHits = yield* knowledge.query({
        actor: owner,
        scopeKind: "matter",
        matterId: matter.id,
        query: "proposal"
      })
      expect(matterHits.length).toBeGreaterThan(0)
      expect(matterHits.every((hit) => hit.scopeKind === "matter")).toBe(true)

      yield* knowledge.indexDocument({ actor: owner, documentId: personal.document.id })
      const personalHits = yield* knowledge.query({ actor: owner, scopeKind: "personal", query: "precedent" })
      expect(personalHits.length).toBeGreaterThan(0)
      expect(personalHits.every((hit) => hit.matterId === null)).toBe(true)
      const staffPersonalHits = yield* Effect.flip(
        knowledge.query({ actor: staff, scopeKind: "personal", query: "precedent" })
      )
      expect(staffPersonalHits._tag).toBe("Unauthorized")

      yield* knowledge.indexDocument({ actor: staff, documentId: firm.document.id })
      const staffFirmHits = yield* knowledge.query({ actor: staff, scopeKind: "firm", query: "clause" })
      expect(staffFirmHits.length).toBeGreaterThan(0)
      const ownerStatus = yield* knowledge.status({ actor: owner })
      const staffStatus = yield* knowledge.status({ actor: staff })
      expect(ownerStatus.documents).toBeGreaterThanOrEqual(staffStatus.documents)

      const matterTable = yield* reviewTables.create(owner, {
        scopeKind: "matter",
        matterId: matter.id,
        title: "Matter grid"
      })
      const firmTable = yield* reviewTables.create(owner, { scopeKind: "firm", title: "Firm grid" })
      expect(firmTable.matterId).toBeNull()
      const staffFirmTable = yield* Effect.flip(
        reviewTables.create(staff, { scopeKind: "firm", title: "Staff grid" })
      )
      expect(staffFirmTable._tag).toBe("Unauthorized")
      const staffTables = yield* reviewTables.list(staff)
      expect(staffTables.map((table) => table.id)).toEqual(
        expect.arrayContaining([matterTable.id, firmTable.id])
      )
      const agentRow = yield* reviewTables.addRow(agentStaff, {
        tableId: firmTable.id,
        cells: { clause: "1" },
        provenance: [{ source: "firm-template" }],
        status: "flagged"
      })
      const agentAccept = yield* Effect.flip(
        reviewTables.addRow(agentStaff, {
          tableId: firmTable.id,
          cells: { clause: "2" },
          provenance: [{ source: "firm-template" }],
          status: "accepted"
        })
      )
      expect(agentAccept._tag).toBe("ValidationFailed")
      const accepted = yield* reviewTables.updateRow(owner, { rowId: agentRow.id, status: "accepted" })
      expect(accepted.status).toBe("accepted")

      const approval = yield* approvals.requestApproval(owner, {
        matterId: null,
        resource: "Document",
        operation: "document.test",
        targetDocId: draft.document.id,
        targetVersion: draft.versions[0]!.versionNo,
        contentHash: draft.versions[0]!.sha256
      })
      expect(approval.matterId).toBeNull()
      yield* approvals.decideApproval(owner, { approvalId: approval.id, decision: "approved" })
      const verified = yield* approvals.verifyAndConsume({
        approvalId: approval.id,
        actorId: owner.userId,
        matterId: null,
        resource: "Document",
        operation: "document.test",
        targetDocId: draft.document.id,
        targetVersion: draft.versions[0]!.versionNo,
        contentHash: draft.versions[0]!.sha256,
        policyVersion: "v1"
      })
      expect(verified.matterId).toBeNull()
    }).pipe(Effect.provide(layer))
  })

  it.effect("rebuilds the three tables, backfills artifact roles, and preserves foreign keys", () => {
    const baseDir = makeTempDir("mvryks-fm02-0-migration-")
    const filename = path.join(baseDir, "mvryks.db")
    const clientLayer = SqliteClient.layer({ filename })
    type MigrationEffect = Effect.Effect<void, SqlError, SqlClient.SqlClient>
    const upToTwenty = Object.fromEntries(
      Object.entries(migrations).filter(([key]) => key < "0021_document_knowledge_review_scope")
    ) as Record<string, MigrationEffect>
    const rebuildMigration = migrations["0021_document_knowledge_review_scope"] as MigrationEffect

    return Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      yield* sql`PRAGMA foreign_keys = ON`
      yield* SqliteMigrator.run({ loader: Migrator.fromRecord(upToTwenty) })

      yield* sql`
        INSERT INTO users (id, handle, display_name, email, role, active, created_at, updated_at)
        VALUES ('usr_owner', 'owner', 'Owner', NULL, 'owner', 1, '2026-01-01', '2026-01-01')
      `
      yield* sql`
        INSERT INTO matters (id, title, slug, client_id, status, summary, close_disposition, opened_by, created_at, updated_at)
        VALUES ('mat_1', 'Legacy Matter', 'legacy-matter', NULL, 'active', '', NULL, 'usr_owner', '2026-01-01', '2026-01-01')
      `
      yield* sql`
        INSERT INTO documents (
          id, matter_id, relative_path, title, doc_type, status, lifecycle_state, origin_kind,
          owner_assignment_id, owner_worker_id, parent_document_id, parent_version_no, created_by, created_at, updated_at
        ) VALUES
          ('doc_working', 'mat_1', 'Legacy/working.txt', 'Working', 'pleading', 'draft', 'agent_working', 'human', NULL, NULL, NULL, NULL, 'usr_owner', '2026-01-01', '2026-01-01'),
          ('doc_approved', 'mat_1', 'Legacy/approved.txt', 'Approved', 'pleading', 'approved', 'lawyer_approved', 'human', NULL, NULL, NULL, NULL, 'usr_owner', '2026-01-01', '2026-01-01')
      `
      yield* sql`
        INSERT INTO document_versions (
          id, document_id, version_no, sha256, byte_size, mtime_ms, source, lifecycle_state,
          assignment_id, worker_id, approval_id, provenance_json, created_by, created_at
        ) VALUES
          ('ver_working', 'doc_working', 1, 'hash-working', 10, 0, 'import', 'agent_working', NULL, NULL, NULL, '{}', 'usr_owner', '2026-01-01'),
          ('ver_approved', 'doc_approved', 1, 'hash-approved', 10, 0, 'import', 'lawyer_approved', NULL, NULL, NULL, '{}', 'usr_owner', '2026-01-01')
      `
      yield* sql`
        INSERT INTO approvals (
          id, actor_id, assignment_id, worker_id, matter_id, resource, operation, target_doc_id,
          target_version, content_hash, policy_version, status, decided_by, decided_at, decision,
          rationale, expires_at, created_at, updated_at
        ) VALUES (
          'apr_1', 'usr_owner', NULL, NULL, 'mat_1', 'Document', 'document.approve', 'doc_working',
          1, 'hash-working', 'v1', 'approved', 'usr_owner', '2026-01-01', 'approved',
          NULL, NULL, '2026-01-01', '2026-01-01'
        )
      `
      yield* sql`
        INSERT INTO knowledge_documents (
          id, matter_id, document_id, version_sha256, title, provider_id, chunk_count, indexed_at
        ) VALUES ('kdoc_1', 'mat_1', 'doc_working', 'hash-working', 'Working', 'provider', 1, '2026-01-01')
      `
      yield* sql`
        INSERT INTO knowledge_chunks (id, knowledge_document_id, chunk_no, content, token_count, metadata_json)
        VALUES ('kchk_1', 'kdoc_1', 0, 'chunk', 1, '{}')
      `
      yield* sql`
        INSERT INTO review_tables (
          id, matter_id, title, table_kind, schema_json, source_kind, source_ref, status,
          created_by, created_at, updated_at
        ) VALUES ('rtb_1', 'mat_1', 'Grid', 'general', '{}', 'user', NULL, 'draft', 'usr_owner', '2026-01-01', '2026-01-01')
      `
      yield* sql`
        INSERT INTO review_table_rows (
          id, table_id, row_no, cells_json, status, assigned_to, comments_json, provenance_json,
          confidence, created_by, created_at, updated_at
        ) VALUES ('rtr_1', 'rtb_1', 1, '{}', 'unreviewed', NULL, '[]', '[]', NULL, 'usr_owner', '2026-01-01', '2026-01-01')
      `
      yield* sql`
        INSERT INTO verification_records (
          id, matter_id, subject_kind, subject_id, title, claim, status, target_sha256,
          target_version_no, assignment_id, worker_id, requested_by, decided_by, decision_rationale,
          decided_at, created_at, updated_at
        ) VALUES (
          'ver_rec', 'mat_1', 'Document', 'doc_working', 'Verify', '', 'unverified', NULL,
          NULL, NULL, NULL, 'usr_owner', NULL, NULL, NULL, '2026-01-01', '2026-01-01'
        )
      `
      yield* sql`
        INSERT INTO verification_evidence (
          id, verification_id, document_id, version_no, anchor_id, sha256, source_kind,
          provenance_json, excerpt, submitted_by, created_at
        ) VALUES (
          'ver_ev', 'ver_rec', 'doc_working', 1, NULL, 'hash-working', 'document',
          '{}', '', 'usr_owner', '2026-01-01'
        )
      `

      yield* sql`PRAGMA foreign_keys = OFF`
      yield* Effect.ensuring(
        SqliteMigrator.run({
          loader: Migrator.fromRecord({
            "0021_document_knowledge_review_scope": rebuildMigration
          })
        }),
        Effect.ignore(sql`PRAGMA foreign_keys = ON`)
      )

      const foreignKeys = yield* sql<{ readonly foreign_keys: number }>`PRAGMA foreign_keys`
      expect(foreignKeys[0]?.foreign_keys).toBe(1)

      const working = yield* sql<{ readonly scope_kind: string; readonly artifact_role: string; readonly review_status: string; readonly matter_id: string | null }>`
        SELECT scope_kind, artifact_role, review_status, matter_id FROM documents WHERE id = 'doc_working'
      `
      expect(working[0]).toEqual({
        scope_kind: "matter",
        artifact_role: "working_draft",
        review_status: "draft",
        matter_id: "mat_1"
      })
      const approved = yield* sql<{ readonly artifact_role: string }>`
        SELECT artifact_role FROM documents WHERE id = 'doc_approved'
      `
      expect(approved[0]?.artifact_role).toBe("approved_artifact")

      for (const table of ["documents", "knowledge_documents", "review_tables"]) {
        const columns = yield* sql<{ readonly name: string; readonly notnull: number }>`
          PRAGMA table_info(${sql.unsafe(table)})
        `
        expect(columns.find((column) => column.name === "matter_id")?.notnull, table).toBe(0)
      }

      const violations = yield* sql`PRAGMA foreign_key_check`
      expect(violations).toHaveLength(0)

      const invalidLegalReview = yield* Effect.exit(
        sql`
          INSERT INTO documents (
            id, scope_kind, matter_id, scope_owner_id, legal_source_id, relative_path, title, doc_type,
            artifact_role, review_status, status, lifecycle_state, origin_kind, created_by, created_at, updated_at
          ) VALUES (
            'doc_bad_legal', 'legal_source', NULL, NULL, 'act-1', 'a.txt', 'Bad', 'statute',
            'legal_source', 'approved', 'draft', 'original_evidence', 'human', 'usr_owner', '2026-01-01', '2026-01-01'
          )
        `
      )
      expect(invalidLegalReview._tag).toBe("Failure")

      const approvalsFk = yield* sql<{ readonly table: string }>`PRAGMA foreign_key_list(approvals)`
      expect(approvalsFk.map((row) => row.table)).toContain("documents")
      const knowledgeDocsFk = yield* sql<{ readonly table: string }>`PRAGMA foreign_key_list(knowledge_documents)`
      expect(knowledgeDocsFk.map((row) => row.table)).toContain("documents")
      const knowledgeChunksFk = yield* sql<{ readonly table: string }>`PRAGMA foreign_key_list(knowledge_chunks)`
      expect(knowledgeChunksFk.map((row) => row.table)).toContain("knowledge_documents")
      const reviewRowsFk = yield* sql<{ readonly table: string }>`PRAGMA foreign_key_list(review_table_rows)`
      expect(reviewRowsFk.map((row) => row.table)).toContain("review_tables")

      yield* Effect.exit(
        Effect.gen(function*() {
          yield* sql`PRAGMA foreign_keys = OFF`
          yield* Effect.ensuring(
            SqliteMigrator.run({
              loader: Migrator.fromRecord({
                "9999_failing": Effect.die("migration failed")
              })
            }),
            Effect.ignore(sql`PRAGMA foreign_keys = ON`)
          )
        })
      )
      const afterFailure = yield* sql<{ readonly foreign_keys: number }>`PRAGMA foreign_keys`
      expect(afterFailure[0]?.foreign_keys).toBe(1)
    }).pipe(Effect.provide(clientLayer))
  })
})
