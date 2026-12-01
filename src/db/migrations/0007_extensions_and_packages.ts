import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0007 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  // -------------------------------------------------------------------------
  // Extension registry
  // -------------------------------------------------------------------------
  yield* sql`
    CREATE TABLE IF NOT EXISTS extensions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      public_category TEXT NOT NULL,
      trust_level TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('installed', 'disabled', 'failed')),
      active_version TEXT,
      publisher TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS extension_versions (
      id TEXT PRIMARY KEY,
      extension_id TEXT NOT NULL REFERENCES extensions(id),
      version TEXT NOT NULL,
      manifest_json TEXT NOT NULL,
      manifest_hash TEXT NOT NULL,
      artifact_hash TEXT NOT NULL,
      test_report_hash TEXT,
      install_path TEXT NOT NULL,
      signature_json TEXT,
      installed_by TEXT NOT NULL REFERENCES users(id),
      installed_at TEXT NOT NULL,
      status TEXT NOT NULL,
      spec_json TEXT NOT NULL,
      UNIQUE (extension_id, version)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS extension_lockfile (
      extension_id TEXT PRIMARY KEY REFERENCES extensions(id),
      version TEXT NOT NULL,
      resolved_json TEXT NOT NULL,
      lock_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS extension_staging (
      id TEXT PRIMARY KEY,
      extension_id TEXT NOT NULL,
      version TEXT NOT NULL,
      source_path TEXT NOT NULL,
      manifest_json TEXT NOT NULL,
      manifest_hash TEXT NOT NULL,
      artifact_hash TEXT NOT NULL,
      test_report_hash TEXT,
      report_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('candidate', 'validated', 'tested', 'staged', 'failed')),
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS extension_contributions (
      id TEXT PRIMARY KEY,
      extension_id TEXT NOT NULL REFERENCES extensions(id),
      version TEXT NOT NULL,
      contract TEXT NOT NULL,
      contribution_id TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE (extension_id, version, contract, contribution_id)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS extension_config (
      extension_id TEXT NOT NULL REFERENCES extensions(id),
      key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_by TEXT NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL,
      PRIMARY KEY (extension_id, key)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS extension_trust_keys (
      key_id TEXT PRIMARY KEY,
      algorithm TEXT NOT NULL CHECK (algorithm = 'ed25519'),
      public_key_pem TEXT NOT NULL,
      trust_level TEXT NOT NULL,
      added_by TEXT NOT NULL,
      added_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS extension_records (
      id TEXT PRIMARY KEY,
      extension_id TEXT NOT NULL,
      collection TEXT NOT NULL,
      record_key TEXT NOT NULL,
      matter_id TEXT,
      value_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (extension_id, collection, record_key)
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_extension_contributions_contract ON extension_contributions(contract, active)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_extension_records_lookup ON extension_records(extension_id, collection)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_extension_staging_status ON extension_staging(status, updated_at)`

  // -------------------------------------------------------------------------
  // Knowledge index (first-party knowledge-rag pack storage)
  // -------------------------------------------------------------------------
  yield* sql`
    CREATE TABLE IF NOT EXISTS knowledge_documents (
      id TEXT PRIMARY KEY,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      document_id TEXT NOT NULL REFERENCES documents(id),
      version_sha256 TEXT NOT NULL,
      title TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      chunk_count INTEGER NOT NULL,
      indexed_at TEXT NOT NULL,
      UNIQUE (document_id, version_sha256)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS knowledge_chunks (
      id TEXT PRIMARY KEY,
      knowledge_document_id TEXT NOT NULL REFERENCES knowledge_documents(id),
      chunk_no INTEGER NOT NULL,
      content TEXT NOT NULL,
      token_count INTEGER NOT NULL,
      metadata_json TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_knowledge_documents_matter ON knowledge_documents(matter_id)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_document ON knowledge_chunks(knowledge_document_id)`
})
