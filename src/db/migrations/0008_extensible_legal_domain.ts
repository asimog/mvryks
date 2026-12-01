import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

const MATTER_TYPES: ReadonlyArray<{ id: string; slug: string; name: string; description: string; sortOrder: number }> = [
  { id: "mt_litigation", slug: "litigation", name: "Litigation", description: "Court and tribunal proceedings", sortOrder: 10 },
  { id: "mt_transactional", slug: "transactional", name: "Transactional", description: "Transactions and deal work", sortOrder: 20 },
  { id: "mt_contract", slug: "contract", name: "Contract", description: "Contract drafting, review, and negotiation", sortOrder: 30 },
  { id: "mt_compliance", slug: "compliance", name: "Compliance", description: "Regulatory compliance and investigations", sortOrder: 40 },
  { id: "mt_advisory", slug: "advisory", name: "Advisory", description: "Legal advice and opinions", sortOrder: 50 }
]

const PRACTICE_AREAS: ReadonlyArray<{ id: string; slug: string; name: string; sortOrder: number }> = [
  { id: "pa_corporate", slug: "corporate", name: "Corporate", sortOrder: 10 },
  { id: "pa_commercial", slug: "commercial", name: "Commercial", sortOrder: 20 },
  { id: "pa_criminal", slug: "criminal", name: "Criminal", sortOrder: 30 },
  { id: "pa_civil", slug: "civil", name: "Civil", sortOrder: 40 },
  { id: "pa_family", slug: "family", name: "Family", sortOrder: 50 },
  { id: "pa_employment", slug: "employment", name: "Employment", sortOrder: 60 },
  { id: "pa_intellectual_property", slug: "intellectual-property", name: "Intellectual Property", sortOrder: 70 },
  { id: "pa_tax", slug: "tax", name: "Tax", sortOrder: 80 },
  { id: "pa_constitutional", slug: "constitutional", name: "Constitutional", sortOrder: 90 },
  { id: "pa_regulatory", slug: "regulatory", name: "Regulatory", sortOrder: 100 }
]

export const migration0008 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  const now = new Date().toISOString()

  yield* sql`
    CREATE TABLE IF NOT EXISTS matter_types (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      source_kind TEXT NOT NULL DEFAULT 'core',
      source_ref TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS practice_areas (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      source_kind TEXT NOT NULL DEFAULT 'core',
      source_ref TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  for (const seed of MATTER_TYPES) {
    yield* sql`
      INSERT OR IGNORE INTO matter_types (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
      VALUES (${seed.id}, ${seed.slug}, ${seed.name}, ${seed.description}, 1, ${seed.sortOrder}, 'core', ${null}, ${now}, ${now})
    `
  }
  for (const seed of PRACTICE_AREAS) {
    yield* sql`
      INSERT OR IGNORE INTO practice_areas (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
      VALUES (${seed.id}, ${seed.slug}, ${seed.name}, '', 1, ${seed.sortOrder}, 'core', ${null}, ${now}, ${now})
    `
  }

  yield* sql`
    CREATE TABLE IF NOT EXISTS parties (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL REFERENCES contacts(id),
      matter_id TEXT REFERENCES matters(id),
      role TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_parties_matter ON parties(matter_id)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_parties_contact ON parties(contact_id)`

  yield* sql`ALTER TABLE matters ADD COLUMN matter_type_id TEXT REFERENCES matter_types(id)`

  yield* sql`
    CREATE TABLE IF NOT EXISTS matter_practice_areas (
      matter_id TEXT NOT NULL REFERENCES matters(id),
      practice_area_id TEXT NOT NULL REFERENCES practice_areas(id),
      PRIMARY KEY (matter_id, practice_area_id)
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS matter_legal_context (
      matter_id TEXT PRIMARY KEY REFERENCES matters(id),
      jurisdictions_json TEXT NOT NULL DEFAULT '[]',
      governing_laws_json TEXT NOT NULL DEFAULT '[]',
      forums_json TEXT NOT NULL DEFAULT '[]',
      updated_by TEXT NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`
    CREATE TABLE IF NOT EXISTS legal_authorities (
      id TEXT PRIMARY KEY,
      citation TEXT NOT NULL,
      title TEXT NOT NULL,
      court TEXT,
      decided_at TEXT,
      hierarchy_rank INTEGER NOT NULL DEFAULT 0,
      authority_kind TEXT NOT NULL DEFAULT 'statute',
      binding INTEGER NOT NULL DEFAULT 1,
      treatment TEXT,
      source_ref TEXT,
      extension_id TEXT,
      created_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_legal_authorities_citation ON legal_authorities(citation)`
})
