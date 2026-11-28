import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0002 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('person', 'organisation')),
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL REFERENCES contacts(id),
      reference_code TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS matters (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      client_id TEXT REFERENCES clients(id),
      status TEXT NOT NULL CHECK (status IN ('active', 'closed', 'archived')),
      summary TEXT NOT NULL,
      close_disposition TEXT,
      opened_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS matter_assignments (
      matter_id TEXT NOT NULL REFERENCES matters(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      assigned_by TEXT NOT NULL REFERENCES users(id),
      assigned_at TEXT NOT NULL,
      PRIMARY KEY (matter_id, user_id)
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_matters_status ON matters(status)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_matter_assignments_user ON matter_assignments(user_id)`
})
