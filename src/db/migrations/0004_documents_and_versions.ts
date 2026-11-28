import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0004 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      relative_path TEXT NOT NULL,
      title TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'in_review', 'approved')),
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (matter_id, relative_path)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS document_versions (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id),
      version_no INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      mtime_ms INTEGER NOT NULL,
      source TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      UNIQUE (document_id, version_no)
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_documents_matter ON documents(matter_id, updated_at DESC)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_document_versions_doc ON document_versions(document_id, version_no DESC)`
})
