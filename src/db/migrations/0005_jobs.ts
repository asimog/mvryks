import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0005 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      matter_id TEXT REFERENCES matters(id),
      actor_user_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
      progress INTEGER NOT NULL DEFAULT 0,
      result_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_jobs_actor_updated ON jobs(actor_user_id, updated_at DESC)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_jobs_matter_updated ON jobs(matter_id, updated_at DESC)`
})
