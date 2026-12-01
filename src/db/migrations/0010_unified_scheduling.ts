import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Stage 15 — firm-level tasks and one shared scheduling model.
 *
 * SQLite cannot drop NOT NULL in place, so `tasks` is rebuilt with a nullable matter link plus
 * explicit scope/owner/priority. One shared `schedule_events` table carries hearings, meetings,
 * appointments, deadlines, and extension-defined event kinds.
 */
export const migration0010 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    CREATE TABLE IF NOT EXISTS tasks_v2 (
      id TEXT PRIMARY KEY,
      matter_id TEXT REFERENCES matters(id),
      scope TEXT NOT NULL DEFAULT 'matter' CHECK (scope IN ('firm', 'matter')),
      owner_id TEXT REFERENCES users(id),
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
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
    INSERT INTO tasks_v2 (
      id, matter_id, scope, owner_id, priority, title, description, assignee_id, assigned_by,
      due_at, status, created_at, updated_at
    )
    SELECT id, matter_id, 'matter', COALESCE(assignee_id, assigned_by), 'normal', title, description,
           assignee_id, assigned_by, due_at, status, created_at, updated_at
    FROM tasks
  `
  yield* sql`DROP TABLE tasks`
  yield* sql`ALTER TABLE tasks_v2 RENAME TO tasks`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_tasks_matter ON tasks(matter_id, due_at)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_tasks_scope ON tasks(scope, status, due_at)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id, status)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS schedule_events (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      matter_id TEXT REFERENCES matters(id),
      title TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT,
      location TEXT,
      participants_json TEXT NOT NULL DEFAULT '[]',
      extension_id TEXT,
      source_kind TEXT NOT NULL DEFAULT 'user' CHECK (source_kind IN ('user', 'hearing', 'extension', 'system')),
      source_ref TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_schedule_events_matter ON schedule_events(matter_id, starts_at)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_schedule_events_kind ON schedule_events(kind, starts_at)`
})
