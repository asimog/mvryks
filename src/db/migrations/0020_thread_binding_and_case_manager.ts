import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0020 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS matter_case_manager (
      matter_id TEXT PRIMARY KEY REFERENCES matters(id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL UNIQUE REFERENCES threads(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_matter_case_manager_thread ON matter_case_manager(thread_id)`
  yield* sql`ALTER TABLE assignments ADD COLUMN thread_id TEXT`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_assignments_thread ON assignments(thread_id)`
  yield* sql`ALTER TABLE approvals ADD COLUMN thread_id TEXT`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_approvals_thread ON approvals(thread_id)`
})
