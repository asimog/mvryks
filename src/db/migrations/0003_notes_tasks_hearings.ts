import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0003 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      author_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      assignee_id TEXT REFERENCES users(id),
      assigned_by TEXT NOT NULL REFERENCES users(id),
      due_at TEXT,
      status TEXT NOT NULL CHECK (status IN ('open', 'in_progress', 'done', 'cancelled')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS hearings (
      id TEXT PRIMARY KEY,
      matter_id TEXT NOT NULL REFERENCES matters(id),
      forum TEXT NOT NULL,
      case_number TEXT,
      scheduled_at TEXT NOT NULL,
      purpose TEXT NOT NULL,
      outcome TEXT,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_notes_matter ON notes(matter_id, updated_at DESC)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_tasks_matter ON tasks(matter_id, due_at)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_hearings_matter ON hearings(matter_id, scheduled_at)`
})
