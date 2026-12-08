import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import { StorageError } from "../../domain/errors.ts"

const artifactRoleForLifecycle = (column: string) => `
  CASE ${column}
    WHEN 'original_evidence' THEN 'original_evidence'
    WHEN 'lawyer_approved' THEN 'approved_artifact'
    WHEN 'agent_working' THEN 'working_draft'
    WHEN 'proposed_change' THEN 'proposed_change'
    WHEN 'approved_version' THEN 'approved_artifact'
    ELSE 'working_draft'
  END
`

export const migration0021 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    CREATE TABLE documents_new (
      id TEXT PRIMARY KEY,
      scope_kind TEXT NOT NULL CHECK (scope_kind IN ('matter', 'personal', 'firm', 'legal_source')),
      matter_id TEXT REFERENCES matters(id),
      scope_owner_id TEXT REFERENCES users(id),
      legal_source_id TEXT,
      relative_path TEXT NOT NULL,
      title TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      artifact_role TEXT NOT NULL CHECK (artifact_role IN (
        'original_evidence', 'working_draft', 'proposed_change',
        'approved_artifact', 'filed_final', 'legal_source'
      )),
      review_status TEXT CHECK (review_status IS NULL OR review_status IN ('draft', 'in_review', 'approved')),
      status TEXT NOT NULL CHECK (status IN ('draft', 'in_review', 'approved')),
      lifecycle_state TEXT NOT NULL CHECK (lifecycle_state IN (
        'original_evidence', 'lawyer_approved', 'agent_working', 'proposed_change', 'approved_version'
      )),
      origin_kind TEXT NOT NULL,
      owner_assignment_id TEXT,
      owner_worker_id TEXT,
      parent_document_id TEXT REFERENCES documents(id),
      parent_version_no INTEGER,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK (
        (artifact_role = 'legal_source' AND review_status IS NULL) OR
        (artifact_role <> 'legal_source' AND review_status IS NOT NULL)
      ),
      CHECK (
        (scope_kind = 'matter' AND matter_id IS NOT NULL AND scope_owner_id IS NULL AND legal_source_id IS NULL) OR
        (scope_kind = 'personal' AND matter_id IS NULL AND scope_owner_id IS NOT NULL AND legal_source_id IS NULL) OR
        (scope_kind = 'firm' AND matter_id IS NULL AND scope_owner_id IS NULL AND legal_source_id IS NULL) OR
        (scope_kind = 'legal_source' AND matter_id IS NULL AND scope_owner_id IS NULL AND legal_source_id IS NOT NULL)
      )
    )
  `

  yield* sql`
    INSERT INTO documents_new (
      id, scope_kind, matter_id, scope_owner_id, legal_source_id, relative_path, title, doc_type,
      artifact_role, review_status, status, lifecycle_state, origin_kind, owner_assignment_id,
      owner_worker_id, parent_document_id, parent_version_no, created_by, created_at, updated_at
    )
    SELECT id, 'matter', matter_id, NULL, NULL, relative_path, title, doc_type,
           ${sql.unsafe(artifactRoleForLifecycle("lifecycle_state"))}, status, status, lifecycle_state,
           origin_kind, owner_assignment_id, owner_worker_id, parent_document_id, parent_version_no,
           created_by, created_at, updated_at
    FROM documents
  `

  yield* sql`DROP TABLE documents`
  yield* sql`ALTER TABLE documents_new RENAME TO documents`
  yield* sql`CREATE INDEX idx_documents_matter ON documents(matter_id, updated_at DESC)`
  yield* sql`CREATE INDEX idx_documents_scope ON documents(scope_kind, matter_id, scope_owner_id, legal_source_id, updated_at DESC)`
  yield* sql`CREATE UNIQUE INDEX uq_documents_matter_path ON documents(matter_id, relative_path) WHERE scope_kind = 'matter'`
  yield* sql`CREATE UNIQUE INDEX uq_documents_personal_path ON documents(scope_owner_id, relative_path) WHERE scope_kind = 'personal'`
  yield* sql`CREATE UNIQUE INDEX uq_documents_firm_path ON documents(relative_path) WHERE scope_kind = 'firm'`
  yield* sql`CREATE UNIQUE INDEX uq_documents_legal_source_path ON documents(legal_source_id, relative_path) WHERE scope_kind = 'legal_source'`

  yield* sql`
    CREATE TABLE knowledge_documents_new (
      id TEXT PRIMARY KEY,
      scope_kind TEXT NOT NULL CHECK (scope_kind IN ('matter', 'personal', 'firm', 'legal_source')),
      matter_id TEXT REFERENCES matters(id),
      scope_owner_id TEXT REFERENCES users(id),
      legal_source_id TEXT,
      document_id TEXT NOT NULL REFERENCES documents(id),
      version_sha256 TEXT NOT NULL,
      title TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      chunk_count INTEGER NOT NULL,
      indexed_at TEXT NOT NULL,
      UNIQUE (document_id, version_sha256),
      CHECK (
        (scope_kind = 'matter' AND matter_id IS NOT NULL AND scope_owner_id IS NULL AND legal_source_id IS NULL) OR
        (scope_kind = 'personal' AND matter_id IS NULL AND scope_owner_id IS NOT NULL AND legal_source_id IS NULL) OR
        (scope_kind = 'firm' AND matter_id IS NULL AND scope_owner_id IS NULL AND legal_source_id IS NULL) OR
        (scope_kind = 'legal_source' AND matter_id IS NULL AND scope_owner_id IS NULL AND legal_source_id IS NOT NULL)
      )
    )
  `

  yield* sql`
    INSERT INTO knowledge_documents_new (
      id, scope_kind, matter_id, scope_owner_id, legal_source_id, document_id, version_sha256,
      title, provider_id, chunk_count, indexed_at
    )
    SELECT id, 'matter', matter_id, NULL, NULL, document_id, version_sha256,
           title, provider_id, chunk_count, indexed_at
    FROM knowledge_documents
  `

  yield* sql`DROP TABLE knowledge_documents`
  yield* sql`ALTER TABLE knowledge_documents_new RENAME TO knowledge_documents`
  yield* sql`CREATE INDEX idx_knowledge_documents_matter ON knowledge_documents(matter_id)`
  yield* sql`CREATE INDEX idx_knowledge_documents_scope ON knowledge_documents(scope_kind, matter_id, scope_owner_id, legal_source_id)`

  yield* sql`
    CREATE TABLE review_tables_new (
      id TEXT PRIMARY KEY,
      scope_kind TEXT NOT NULL CHECK (scope_kind IN ('matter', 'firm')),
      matter_id TEXT REFERENCES matters(id),
      title TEXT NOT NULL,
      table_kind TEXT NOT NULL,
      schema_json TEXT NOT NULL DEFAULT '{}',
      source_kind TEXT NOT NULL DEFAULT 'user' CHECK (source_kind IN ('user', 'agent', 'extension')),
      source_ref TEXT,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'approved')),
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      CHECK ((scope_kind = 'matter' AND matter_id IS NOT NULL) OR (scope_kind = 'firm' AND matter_id IS NULL))
    )
  `

  yield* sql`
    INSERT INTO review_tables_new (
      id, scope_kind, matter_id, title, table_kind, schema_json, source_kind, source_ref, status,
      created_by, created_at, updated_at
    )
    SELECT id, 'matter', matter_id, title, table_kind, schema_json, source_kind, source_ref, status,
           created_by, created_at, updated_at
    FROM review_tables
  `

  yield* sql`DROP TABLE review_tables`
  yield* sql`ALTER TABLE review_tables_new RENAME TO review_tables`
  yield* sql`CREATE INDEX idx_review_tables_matter ON review_tables(matter_id, updated_at DESC)`
  yield* sql`CREATE INDEX idx_review_tables_scope ON review_tables(scope_kind, matter_id, updated_at DESC)`

  const violations = yield* sql<{ readonly table: string; readonly rowid: number; readonly parent: string; readonly fkid: number }>`
    PRAGMA foreign_key_check
  `
  if (violations.length > 0) {
    return yield* new StorageError({
      operation: "migration0021.foreign_key_check",
      detail: `Foreign key check failed for ${violations.length} row(s): ${violations
        .slice(0, 5)
        .map((row) => `${row.table}#${row.rowid}->${row.parent}`)
        .join(", ")}`
    })
  }
})
