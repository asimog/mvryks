import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"

export const migration0019 = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`ALTER TABLE approvals ADD COLUMN interrupt_id TEXT`
  yield* sql`ALTER TABLE approvals ADD COLUMN run_id TEXT`
  yield* sql`ALTER TABLE approvals ADD COLUMN capability TEXT`
  yield* sql`ALTER TABLE approvals ADD COLUMN payload_json TEXT`
  yield* sql`ALTER TABLE approvals ADD COLUMN channel TEXT`
})
