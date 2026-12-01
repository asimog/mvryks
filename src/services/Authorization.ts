import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized } from "../domain/errors.ts"
import { asClientId, asMatterId, asUserId } from "../domain/ids.ts"
import type { ActorContext, Matter, MatterStatus } from "../domain/models.ts"

export interface MatterRow {
  readonly id: string
  readonly title: string
  readonly slug: string
  readonly client_id: string | null
  readonly status: MatterStatus
  readonly summary: string
  readonly close_disposition: string | null
  readonly opened_by: string
  readonly matter_type_id: string | null
  readonly created_at: string
  readonly updated_at: string
}

export const mapMatterRow = (row: MatterRow): Matter => ({
  id: asMatterId(row.id),
  title: row.title,
  slug: row.slug,
  clientId: row.client_id === null ? null : asClientId(row.client_id),
  status: row.status,
  summary: row.summary,
  closeDisposition: row.close_disposition,
  openedBy: asUserId(row.opened_by),
  matterTypeId: row.matter_type_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export const requireOwner = (actor: ActorContext, action: string): Effect.Effect<void, Unauthorized> =>
  actor.role === "owner" && actor.performerKind === "human"
    ? Effect.void
    : Effect.fail(
        new Unauthorized({
          actorId: actor.userId,
          action,
          reason: `Action "${action}" requires human owner authority`
        })
      )

export const requireMatterAccess = (
  sql: SqlClient.SqlClient,
  actor: ActorContext,
  matterId: string,
  action: string
): Effect.Effect<Matter, NotFound | Unauthorized | StorageError> =>
  Effect.gen(function*() {
    const rows = yield* sql<MatterRow>`
      SELECT id, title, slug, client_id, status, summary, close_disposition, opened_by, matter_type_id, created_at, updated_at
      FROM matters
      WHERE id = ${matterId} OR slug = ${matterId}
      LIMIT 1
    `.pipe(Effect.mapError(toStorageError("Authorization.findMatter")))

    const row = rows[0]
    if (!row) {
      return yield* new NotFound({ entity: "Matter", id: matterId })
    }

    if (actor.role !== "owner") {
      const assigned = yield* sql<{ readonly user_id: string }>`
        SELECT user_id
        FROM matter_assignments
        WHERE matter_id = ${row.id} AND user_id = ${actor.userId}
        LIMIT 1
      `.pipe(Effect.mapError(toStorageError("Authorization.checkAssignment")))

      if (assigned.length === 0) {
        return yield* new Unauthorized({
          actorId: actor.userId,
          action,
          reason: `User "${actor.handle}" is not assigned to Matter "${row.slug}"`
        })
      }
    }

    return mapMatterRow(row)
  })
