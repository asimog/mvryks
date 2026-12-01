import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0009 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    CREATE TABLE IF NOT EXISTS custom_field_definitions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      label TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      data_type TEXT NOT NULL CHECK (data_type IN (
        'text', 'long_text', 'number', 'currency', 'date', 'datetime', 'boolean',
        'single_select', 'multi_select', 'url'
      )),
      entity_kind TEXT NOT NULL,
      required INTEGER NOT NULL DEFAULT 0,
      default_value_json TEXT,
      validation_json TEXT NOT NULL DEFAULT '{}',
      allowed_values_json TEXT NOT NULL DEFAULT '[]',
      visibility TEXT NOT NULL CHECK (visibility IN ('all', 'owner', 'staff')),
      edit_permission TEXT NOT NULL CHECK (edit_permission IN ('owner', 'owner_and_staff', 'agents_with_approval')),
      approval_required INTEGER NOT NULL DEFAULT 0,
      read_only INTEGER NOT NULL DEFAULT 0,
      source_kind TEXT NOT NULL CHECK (source_kind IN ('core', 'matter_type', 'extension', 'user_firm')),
      source_ref TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (name, entity_kind, source_kind, source_ref)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS custom_field_values (
      id TEXT PRIMARY KEY,
      definition_id TEXT NOT NULL REFERENCES custom_field_definitions(id),
      entity_kind TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      value_json TEXT NOT NULL,
      provenance_json TEXT NOT NULL DEFAULT '{}',
      updated_by TEXT NOT NULL REFERENCES users(id),
      performer_kind TEXT NOT NULL CHECK (performer_kind IN ('human', 'agent', 'system')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (definition_id, entity_kind, entity_id)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS custom_field_value_history (
      id TEXT PRIMARY KEY,
      value_id TEXT NOT NULL,
      definition_id TEXT NOT NULL,
      entity_kind TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      previous_value_json TEXT,
      new_value_json TEXT NOT NULL,
      changed_by TEXT NOT NULL REFERENCES users(id),
      performer_kind TEXT NOT NULL,
      changed_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS custom_field_suggestions (
      id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      rationale TEXT NOT NULL,
      suggested_by TEXT NOT NULL REFERENCES users(id),
      assignment_id TEXT,
      status TEXT NOT NULL DEFAULT 'proposed',
      created_at TEXT NOT NULL,
      decided_by TEXT REFERENCES users(id),
      decided_at TEXT
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_custom_field_definitions_entity ON custom_field_definitions(entity_kind, active)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_custom_field_values_entity ON custom_field_values(entity_kind, entity_id)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_custom_field_history_value ON custom_field_value_history(value_id, changed_at DESC)`
})
