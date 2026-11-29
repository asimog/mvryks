import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as SqliteMigrator from "@effect/sql-sqlite-node/SqliteMigrator"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Migrator from "effect/sql/Migrator"
import * as SqlClient from "effect/sql/SqlClient"
import type { SqlError } from "effect/sql/SqlError"
import { migration0001 } from "./migrations/0001_workspace_and_staff.ts"
import { migration0002 } from "./migrations/0002_clients_matters_assignments.ts"
import { migration0003 } from "./migrations/0003_notes_tasks_hearings.ts"
import { migration0004 } from "./migrations/0004_documents_and_versions.ts"
import { migration0005 } from "./migrations/0005_jobs.ts"
import { migration0006 } from "./migrations/0006_document_states_and_approvals.ts"

export const migrations: Record<string, Effect.Effect<void, SqlError, SqlClient.SqlClient>> = {
  "0001_workspace_and_staff": migration0001,
  "0002_clients_matters_assignments": migration0002,
  "0003_notes_tasks_hearings": migration0003,
  "0004_documents_and_versions": migration0004,
  "0005_jobs": migration0005,
  "0006_document_states_and_approvals": migration0006
}

const enableForeignKeys = Layer.effectDiscard(
  Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`PRAGMA foreign_keys = ON`
  })
)

export const makeDatabaseLayer = (
  filename: string
): Layer.Layer<SqliteClient.SqliteClient | SqlClient.SqlClient, SqlError | Migrator.MigrationError> => {
  const clientLayer = SqliteClient.layer({ filename })
  const fkLayer = enableForeignKeys.pipe(Layer.provide(clientLayer))
  const migratorLayer = SqliteMigrator.layer({
    loader: Migrator.fromRecord(migrations)
  }).pipe(Layer.provide(clientLayer))

  return Layer.mergeAll(clientLayer, fkLayer, migratorLayer)
}
