import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Stage 15 — structured, provenance-aware matter/firm memory.
 *
 * Accepted facts and approved decisions are distinct from unverified suggestions and research
 * findings. Agents may propose; only host services persist promoted states, and promotion of
 * accepted facts/decisions is bound to a human approval.
 */
export const migration0011 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS memory_entries (
      id TEXT PRIMARY KEY,
      scope_kind TEXT NOT NULL CHECK (scope_kind IN ('matter', 'firm')),
      matter_id TEXT REFERENCES matters(id),
      category TEXT NOT NULL CHECK (category IN (
        'summary', 'accepted_fact', 'chronology', 'instruction', 'lawyer_decision', 'legal_issue',
        'open_question', 'research_finding', 'authority', 'drafting_progress', 'activity_summary'
      )),
      verification_state TEXT NOT NULL CHECK (verification_state IN (
        'unverified_suggestion', 'research_finding', 'accepted_fact', 'approved_decision'
      )),
      content TEXT NOT NULL,
      source_refs_json TEXT NOT NULL DEFAULT '[]',
      proposed_by TEXT NOT NULL REFERENCES users(id),
      approved_by TEXT REFERENCES users(id),
      approval_id TEXT REFERENCES approvals(id),
      superseded_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_memory_entries_matter ON memory_entries(matter_id, category, updated_at DESC)`
  yield* sql`CREATE INDEX IF NOT EXISTS idx_memory_entries_scope ON memory_entries(scope_kind, updated_at DESC)`
})
