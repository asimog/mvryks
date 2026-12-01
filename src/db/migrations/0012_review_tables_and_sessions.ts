import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Stage 17 — shared Review Tables, thread scope/purpose, and restorable workspace sessions.
 * Review tables are linked artifacts; they are never a separate authority.
 */
export const migration0012 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    CREATE TABLE IF NOT EXISTS review_tables (
      id TEXT PRIMARY KEY,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      title TEXT NOT NULL,
      table_kind TEXT NOT NULL,
      schema_json TEXT NOT NULL DEFAULT '{}',
      source_kind TEXT NOT NULL DEFAULT 'user' CHECK (source_kind IN ('user', 'agent', 'extension')),
      source_ref TEXT,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'approved')),
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS review_table_rows (
      id TEXT PRIMARY KEY,
      table_id TEXT NOT NULL REFERENCES review_tables(id),
      row_no INTEGER NOT NULL,
      cells_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (status IN ('unreviewed', 'in_review', 'accepted', 'rejected', 'flagged')),
      assigned_to TEXT REFERENCES users(id),
      comments_json TEXT NOT NULL DEFAULT '[]',
      provenance_json TEXT NOT NULL DEFAULT '[]',
      confidence TEXT,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (table_id, row_no)
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_review_tables_matter ON review_tables(matter_id, updated_at DESC)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_review_table_rows_table ON review_table_rows(table_id, row_no)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('general', 'research', 'drafting', 'review', 'planning', 'other')),
      scope TEXT NOT NULL CHECK (scope IN ('global', 'single_matter', 'multi_matter')),
      matter_ids_json TEXT NOT NULL DEFAULT '[]',
      agent_profile TEXT,
      session_id TEXT,
      summary TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_threads_actor ON threads(created_by, updated_at DESC)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS workspace_sessions (
      id TEXT PRIMARY KEY,
      matter_id TEXT REFERENCES matters(id),
      active_thread_id TEXT,
      selected_view TEXT NOT NULL DEFAULT 'overview',
      right_pane_tabs_json TEXT NOT NULL DEFAULT '[]',
      active_tab TEXT,
      browser_state_json TEXT NOT NULL DEFAULT '{}',
      editor_refs_json TEXT NOT NULL DEFAULT '[]',
      closed INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_workspace_sessions_matter ON workspace_sessions(matter_id, updated_at DESC)`
})
