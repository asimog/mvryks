import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as SqliteMigrator from "@effect/sql-sqlite-node/SqliteMigrator"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Migrator from "effect/sql/Migrator"
import * as SqlClient from "effect/sql/SqlClient"
import type { SqlError } from "effect/sql/SqlError"
import { isUncPath } from "../domain/workspacePath.ts"
import { migration0001 } from "./migrations/0001_workspace_and_staff.ts"
import { migration0002 } from "./migrations/0002_clients_matters_assignments.ts"
import { migration0003 } from "./migrations/0003_notes_tasks_hearings.ts"
import { migration0004 } from "./migrations/0004_documents_and_versions.ts"
import { migration0005 } from "./migrations/0005_jobs.ts"
import { migration0006 } from "./migrations/0006_document_states_and_approvals.ts"
import { migration0007 } from "./migrations/0007_extensions_and_packages.ts"
import { migration0008 } from "./migrations/0008_extensible_legal_domain.ts"
import { migration0009 } from "./migrations/0009_custom_fields.ts"
import { migration0010 } from "./migrations/0010_unified_scheduling.ts"
import { migration0011 } from "./migrations/0011_structured_memory.ts"
import { migration0012 } from "./migrations/0012_review_tables_and_sessions.ts"
import { migration0013 } from "./migrations/0013_context_and_profiles.ts"
import { migration0014 } from "./migrations/0014_normalize_custom_field_matter_types.ts"
import { migration0015 } from "./migrations/0015_thread_matters.ts"
import { migration0016 } from "./migrations/0016_user_tokens.ts"
import { migration0017 } from "./migrations/0017_agent_sessions.ts"
import { migration0018 } from "./migrations/0018_anchored_documents_and_verification.ts"
import { migration0019 } from "./migrations/0019_persistent_approval_interrupts.ts"
import { migration0020 } from "./migrations/0020_thread_binding_and_case_manager.ts"
import { migration0021 } from "./migrations/0021_document_knowledge_review_scope.ts"
import { migration0022 } from "./migrations/0022_delegation_grants.ts"

export const migrations: Record<string, Effect.Effect<void, unknown, SqlClient.SqlClient>> = {
  "0001_workspace_and_staff": migration0001,
  "0002_clients_matters_assignments": migration0002,
  "0003_notes_tasks_hearings": migration0003,
  "0004_documents_and_versions": migration0004,
  "0005_jobs": migration0005,
  "0006_document_states_and_approvals": migration0006,
  "0007_extensions_and_packages": migration0007,
  "0008_extensible_legal_domain": migration0008,
  "0009_custom_fields": migration0009,
  "0010_unified_scheduling": migration0010,
  "0011_structured_memory": migration0011,
  "0012_review_tables_and_sessions": migration0012,
  "0013_context_and_profiles": migration0013,
  "0014_normalize_custom_field_matter_types": migration0014,
  "0015_thread_matters": migration0015,
  "0016_user_tokens": migration0016,
  "0017_agent_sessions": migration0017,
  "0018_anchored_documents_and_verification": migration0018,
  "0019_persistent_approval_interrupts": migration0019,
  "0020_thread_binding_and_case_manager": migration0020,
  "0021_document_knowledge_review_scope": migration0021,
  "0022_delegation_grants": migration0022
}

const configureConnection = Layer.effectDiscard(
  Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`PRAGMA journal_mode = WAL`
    yield* sql`PRAGMA busy_timeout = 5000`
    yield* sql`PRAGMA foreign_keys = ON`
    yield* sql`PRAGMA synchronous = NORMAL`
  })
)

export const makeDatabaseLayer = (
  filename: string
): Layer.Layer<SqliteClient.SqliteClient | SqlClient.SqlClient, SqlError | Migrator.MigrationError> => {
  if (filename !== ":memory:" && isUncPath(filename)) {
    throw new Error(
      `Refusing to open SQLite over a UNC/SMB path: "${filename}". SQLite must stay local to the owner machine.`
    )
  }
  const clientLayer = SqliteClient.layer({ filename, busyTimeout: "5 seconds" })
  const configuredClientLayer = Layer.merge(
    clientLayer,
    configureConnection.pipe(Layer.provide(clientLayer))
  )
  const migratorLayer = Layer.effectDiscard(
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      yield* sql`PRAGMA foreign_keys = OFF`
      yield* Effect.ensuring(
        SqliteMigrator.run({ loader: Migrator.fromRecord(migrations) }),
        Effect.ignore(sql`PRAGMA foreign_keys = ON`)
      )
    })
  ).pipe(Layer.provide(configuredClientLayer))

  return Layer.mergeAll(configuredClientLayer, migratorLayer)
}
