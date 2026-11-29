import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0006 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  // 1. Document lifecycle states and provenance
  yield* sql`
    ALTER TABLE documents
    ADD COLUMN lifecycle_state TEXT NOT NULL DEFAULT 'agent_working'
    CHECK (lifecycle_state IN ('original_evidence', 'lawyer_approved', 'agent_working', 'proposed_change', 'approved_version'))
  `
  yield* sql`ALTER TABLE documents ADD COLUMN origin_kind TEXT NOT NULL DEFAULT 'human'`
  yield* sql`ALTER TABLE documents ADD COLUMN owner_assignment_id TEXT`
  yield* sql`ALTER TABLE documents ADD COLUMN owner_worker_id TEXT`
  yield* sql`ALTER TABLE documents ADD COLUMN parent_document_id TEXT REFERENCES documents(id)`
  yield* sql`ALTER TABLE documents ADD COLUMN parent_version_no INTEGER`

  yield* sql`
    ALTER TABLE document_versions
    ADD COLUMN lifecycle_state TEXT NOT NULL DEFAULT 'agent_working'
    CHECK (lifecycle_state IN ('original_evidence', 'lawyer_approved', 'agent_working', 'proposed_change', 'approved_version'))
  `
  yield* sql`ALTER TABLE document_versions ADD COLUMN assignment_id TEXT`
  yield* sql`ALTER TABLE document_versions ADD COLUMN worker_id TEXT`
  yield* sql`ALTER TABLE document_versions ADD COLUMN approval_id TEXT`
  yield* sql`ALTER TABLE document_versions ADD COLUMN provenance_json TEXT NOT NULL DEFAULT '{}'`

  // 2. Audit correlation columns
  yield* sql`ALTER TABLE audit_events ADD COLUMN correlation_id TEXT`
  yield* sql`ALTER TABLE audit_events ADD COLUMN assignment_id TEXT`
  yield* sql`ALTER TABLE audit_events ADD COLUMN worker_id TEXT`
  yield* sql`ALTER TABLE audit_events ADD COLUMN policy_version TEXT`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_audit_events_correlation ON audit_events(correlation_id)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_audit_events_assignment ON audit_events(assignment_id)`

  // 3. Authoritative host-issued assignment contexts
  yield* sql`
    CREATE TABLE IF NOT EXISTS assignments (
      assignment_id TEXT PRIMARY KEY,
      worker_id TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id),
      actor_handle TEXT NOT NULL,
      actor_role TEXT NOT NULL CHECK (actor_role IN ('owner', 'staff')),
      workspace_id TEXT NOT NULL,
      matter_ids_json TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      policy_version TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      workspace_root TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'stopped', 'failed', 'terminated')),
      issued_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_assignments_status ON assignments(status, updated_at DESC)`

  // 4. Hash-bound approvals
  yield* sql`
    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES users(id),
      assignment_id TEXT,
      worker_id TEXT,
      matter_id TEXT REFERENCES matters(id),
      resource TEXT NOT NULL,
      operation TEXT NOT NULL,
      target_doc_id TEXT REFERENCES documents(id),
      target_version INTEGER,
      content_hash TEXT NOT NULL,
      policy_version TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired', 'consumed')),
      decided_by TEXT REFERENCES users(id),
      decided_at TEXT,
      decision TEXT CHECK (decision IN ('approved', 'rejected')),
      rationale TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status, created_at DESC)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_approvals_matter ON approvals(matter_id, status)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_approvals_doc ON approvals(target_doc_id)`
})
