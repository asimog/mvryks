import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

const parseMatterIds = (raw: string): ReadonlyArray<string> => {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === "string")
  } catch {
    return []
  }
}

/**
 * Canonical thread-to-matter links. The legacy `matter_ids_json` column remains for
 * compatibility, but filtering and access checks use the join table so IDs cannot
 * collide through LIKE matching.
 */
export const migration0015 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS thread_matters (
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      created_at TEXT NOT NULL,
      PRIMARY KEY (thread_id, matter_id)
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_thread_matters_matter ON thread_matters(matter_id, thread_id)`

  const threads = yield* sql<{
    readonly id: string
    readonly matter_ids_json: string
    readonly created_at: string
  }>`SELECT id, matter_ids_json, created_at FROM threads`
  for (const thread of threads) {
    for (const matterId of parseMatterIds(thread.matter_ids_json)) {
      yield* sql`
        INSERT OR IGNORE INTO thread_matters (thread_id, matter_id, created_at)
        VALUES (${thread.id}, ${matterId}, ${thread.created_at})
      `
    }
  }
})
