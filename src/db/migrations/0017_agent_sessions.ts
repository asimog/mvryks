import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Persists agent chat session ownership (`session_id` -> `assignment_id`, `actor_id`)
 * so staff users retain access to their own agent sessions across daemon restarts.
 */
export const migration0017 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS agent_sessions (
      session_id TEXT PRIMARY KEY,
      assignment_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      workspace_cwd TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_agent_sessions_actor ON agent_sessions(actor_id, updated_at)`
})
