import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

/**
 * Per-user bearer tokens. Tokens are stored only as SHA-256 hashes; the plaintext
 * is returned once at issuance. The service token remains for worker/MCP
 * transport but is a non-human principal and cannot act as a user.
 */
export const migration0016 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    CREATE TABLE IF NOT EXISTS user_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      token_hash TEXT NOT NULL UNIQUE,
      name TEXT,
      created_at TEXT NOT NULL,
      expires_at TEXT,
      revoked_at TEXT,
      last_used_at TEXT
    )
  `
  yield* sql`CREATE INDEX IF NOT EXISTS idx_user_tokens_user ON user_tokens(user_id, revoked_at)`
})
