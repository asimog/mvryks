import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../db/errors.ts"
import { StorageError } from "../domain/errors.ts"
import { asAuditEventId, asUserId, makeId } from "../domain/ids.ts"
import type { AuditEvent, PerformerKind } from "../domain/models.ts"

export interface AppendAuditInput {
  readonly actorUserId: string
  readonly performerKind: PerformerKind
  readonly matterId?: string | null
  readonly action: string
  readonly subjectKind: string
  readonly subjectId: string
  readonly detail: Record<string, unknown>
}

interface AuditRow {
  readonly id: string
  readonly occurred_at: string
  readonly actor_user_id: string
  readonly performer_kind: PerformerKind
  readonly matter_id: string | null
  readonly action: string
  readonly subject_kind: string
  readonly subject_id: string
  readonly detail_json: string
}

const mapAuditRow = (row: AuditRow): AuditEvent => ({
  id: asAuditEventId(row.id),
  occurredAt: row.occurred_at,
  actorUserId: asUserId(row.actor_user_id),
  performerKind: row.performer_kind,
  matterId: row.matter_id,
  action: row.action,
  subjectKind: row.subject_kind,
  subjectId: row.subject_id,
  detailJson: row.detail_json
})

export class AuditService extends Context.Service<
  AuditService,
  {
    readonly append: (input: AppendAuditInput) => Effect.Effect<AuditEvent, StorageError>
    readonly listRecent: (limit?: number) => Effect.Effect<ReadonlyArray<AuditEvent>, StorageError>
  }
>()("mvryks/AuditService") {
  static readonly layer: Layer.Layer<AuditService, never, SqlClient.SqlClient> = Layer.effect(
    AuditService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient

      const append = Effect.fn("AuditService.append")(function*(input: AppendAuditInput) {
        const id = makeId("aud")
        const occurredAt = new Date().toISOString()
        const matterId = input.matterId ?? null
        const detailJson = JSON.stringify(input.detail)

        yield* sql`
          INSERT INTO audit_events (
            id, occurred_at, actor_user_id, performer_kind, matter_id, action, subject_kind, subject_id, detail_json
          ) VALUES (
            ${id}, ${occurredAt}, ${input.actorUserId}, ${input.performerKind}, ${matterId}, ${input.action}, ${input.subjectKind}, ${input.subjectId}, ${detailJson}
          )
        `.pipe(Effect.mapError(toStorageError("AuditService.append")))

        return {
          id: asAuditEventId(id),
          occurredAt,
          actorUserId: asUserId(input.actorUserId),
          performerKind: input.performerKind,
          matterId,
          action: input.action,
          subjectKind: input.subjectKind,
          subjectId: input.subjectId,
          detailJson
        }
      })

      const listRecent = Effect.fn("AuditService.listRecent")(function*(limit = 50) {
        const rows = yield* sql<AuditRow>`
          SELECT id, occurred_at, actor_user_id, performer_kind, matter_id, action, subject_kind, subject_id, detail_json
          FROM audit_events
          ORDER BY occurred_at DESC
          LIMIT ${limit}
        `.pipe(Effect.mapError(toStorageError("AuditService.listRecent")))
        return rows.map(mapAuditRow)
      })

      return AuditService.of({ append, listRecent })
    })
  )
}
