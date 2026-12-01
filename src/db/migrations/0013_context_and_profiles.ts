import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Persisted assignment profiles, firm/lawyer context sources, context assemblies, and
 * matter-type applicability for custom fields.
 */
export const migration0013 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  const now = new Date().toISOString()

  yield* sql`
    CREATE TABLE IF NOT EXISTS assignment_profiles (
      profile_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      description TEXT NOT NULL,
      workspace_mode TEXT NOT NULL CHECK (workspace_mode IN ('matter', 'creator-staging', 'firm-crm')),
      capability_allowlist_json TEXT NOT NULL,
      policy_ruleset TEXT NOT NULL,
      default_skills_json TEXT NOT NULL DEFAULT '[]',
      instruction_summary TEXT NOT NULL DEFAULT '',
      builtin INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `

  for (const profile of [
    {
      id: "maverick-legal",
      name: "Maverick Legal",
      description: "Legal matter worker with brokered matter access",
      mode: "matter",
      policy: "legal-default-v1",
      instruction: "Operate only within assigned matter scope. Never fabricate legal records or alter protected evidence."
    },
    {
      id: "maverick-creator",
      name: "Maverick Creator",
      description: "Isolated extension and skill engineering profile",
      mode: "creator-staging",
      policy: "creator-staging-v1",
      instruction: "Build and test extensions in the staging workspace; submit for human approval before activation."
    },
    {
      id: "maverick-admin",
      name: "Maverick Admin",
      description: "Firm CRM and operational profile",
      mode: "firm-crm",
      policy: "firm-crm-v1",
      instruction: "Manage firm CRM operations through application services without accessing confidential matter documents."
    }
  ]) {
    yield* sql`
      INSERT OR IGNORE INTO assignment_profiles (
        profile_id, display_name, description, workspace_mode, capability_allowlist_json,
        policy_ruleset, default_skills_json, instruction_summary, builtin, created_by, created_at, updated_at
      ) VALUES (
        ${profile.id}, ${profile.name}, ${profile.description}, ${profile.mode}, '[]',
        ${profile.policy}, '[]', ${profile.instruction}, 1, ${null}, ${now}, ${now}
      )
    `
  }

  yield* sql`
    CREATE TABLE IF NOT EXISTS firm_policies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      jurisdiction TEXT,
      matter_type_slug TEXT,
      practice_area_slug TEXT,
      fields_json TEXT NOT NULL DEFAULT '{}',
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS lawyer_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      fields_json TEXT NOT NULL DEFAULT '{}',
      updated_by TEXT NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS context_assemblies (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL REFERENCES users(id),
      assignment_id TEXT,
      thread_id TEXT,
      purpose TEXT NOT NULL,
      matter_ids_json TEXT NOT NULL DEFAULT '[]',
      context_hash TEXT NOT NULL,
      assembled_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_context_assemblies_assignment ON context_assemblies(assignment_id, created_at DESC)`

  yield* sql`ALTER TABLE custom_field_definitions ADD COLUMN matter_types_json TEXT NOT NULL DEFAULT '[]'`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_firm_policies_scope ON firm_policies(active, matter_type_slug, practice_area_slug)`
})
