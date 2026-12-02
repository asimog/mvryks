import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Step 6 — Anchored documents (anchors, replies, merges) and Verification records/evidence/checks.
 */
export const migration0018 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    CREATE TABLE IF NOT EXISTS document_anchors (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id),
      version_no INTEGER NOT NULL,
      version_sha256 TEXT NOT NULL,
      origin_version_no INTEGER NOT NULL,
      origin_sha256 TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('text_range', 'structural', 'page_region', 'cell_range')),
      locator_json TEXT NOT NULL DEFAULT '{}',
      quote TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'anchored' CHECK (status IN ('anchored', 'reanchored', 'detached', 'resolved')),
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_document_anchors_doc ON document_anchors(document_id, version_no DESC)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS document_anchor_replies (
      id TEXT PRIMARY KEY,
      anchor_id TEXT NOT NULL REFERENCES document_anchors(id),
      document_id TEXT NOT NULL REFERENCES documents(id),
      body TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_document_anchor_replies_anchor ON document_anchor_replies(anchor_id, created_at ASC)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS document_merges (
      id TEXT PRIMARY KEY,
      source_document_id TEXT NOT NULL REFERENCES documents(id),
      source_version_no INTEGER NOT NULL,
      source_sha256 TEXT NOT NULL,
      target_document_id TEXT NOT NULL REFERENCES documents(id),
      target_base_version_no INTEGER NOT NULL,
      target_base_sha256 TEXT NOT NULL,
      merged_version_no INTEGER,
      merged_sha256 TEXT,
      summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'applied', 'rejected')),
      approval_id TEXT REFERENCES approvals(id),
      proposed_by TEXT NOT NULL REFERENCES users(id),
      decided_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_document_merges_target ON document_merges(target_document_id, created_at DESC)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS document_version_texts (
      document_id TEXT NOT NULL REFERENCES documents(id),
      version_no INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      extracted_text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (document_id, version_no)
    )
  `

  yield* sql`
    CREATE TABLE IF NOT EXISTS verification_records (
      id TEXT PRIMARY KEY,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      subject_kind TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      title TEXT NOT NULL,
      claim TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'unverified'
        CHECK (status IN ('unverified', 'in_review', 'verified', 'rejected', 'needs_more_evidence')),
      target_sha256 TEXT,
      target_version_no INTEGER,
      assignment_id TEXT,
      worker_id TEXT,
      requested_by TEXT NOT NULL REFERENCES users(id),
      decided_by TEXT REFERENCES users(id),
      decision_rationale TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_verification_records_matter ON verification_records(matter_id, updated_at DESC)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_verification_records_status ON verification_records(status, updated_at DESC)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS verification_evidence (
      id TEXT PRIMARY KEY,
      verification_id TEXT NOT NULL REFERENCES verification_records(id),
      document_id TEXT REFERENCES documents(id),
      version_no INTEGER,
      anchor_id TEXT REFERENCES document_anchors(id),
      sha256 TEXT NOT NULL,
      source_kind TEXT NOT NULL CHECK (source_kind IN ('document', 'anchor', 'citation', 'external_hash')),
      provenance_json TEXT NOT NULL DEFAULT '{}',
      excerpt TEXT NOT NULL DEFAULT '',
      submitted_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_verification_evidence_ver ON verification_evidence(verification_id, created_at ASC)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS verification_checks (
      id TEXT PRIMARY KEY,
      verification_id TEXT NOT NULL REFERENCES verification_records(id),
      check_name TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK (outcome IN ('pending', 'passed', 'failed', 'waived')),
      detail_json TEXT NOT NULL DEFAULT '{}',
      checked_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_verification_checks_ver ON verification_checks(verification_id, created_at ASC)`
})
