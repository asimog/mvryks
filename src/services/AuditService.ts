import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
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
  readonly correlationId?: string | null
  readonly assignmentId?: string | null
  readonly workerId?: string | null
  readonly policyVersion?: string | null
}

export interface ListAuditFilter {
  readonly limit?: number
  readonly matterId?: string
  readonly correlationId?: string
  readonly assignmentId?: string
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
  readonly correlation_id: string | null
  readonly assignment_id: string | null
  readonly worker_id: string | null
  readonly policy_version: string | null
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
  detailJson: row.detail_json,
  correlationId: row.correlation_id,
  assignmentId: row.assignment_id,
  workerId: row.worker_id,
  policyVersion: row.policy_version
})

export class AuditService extends Context.Service<
  AuditService,
  {
    readonly append: (input: AppendAuditInput) => Effect.Effect<AuditEvent, StorageError>
    readonly listRecent: (limitOrFilter?: number | ListAuditFilter) => Effect.Effect<ReadonlyArray<AuditEvent>, StorageError>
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
        const correlationId = input.correlationId ?? (typeof input.detail.correlationId === "string" ? input.detail.correlationId : null)
        const assignmentId = input.assignmentId ?? (typeof input.detail.assignmentId === "string" ? input.detail.assignmentId : null)
        const workerId = input.workerId ?? (typeof input.detail.workerId === "string" ? input.detail.workerId : null)
        const policyVersion = input.policyVersion ?? (typeof input.detail.policyVersion === "string" ? input.detail.policyVersion : null)

        yield* sql`
          INSERT INTO audit_events (
            id, occurred_at, actor_user_id, performer_kind, matter_id, action, subject_kind, subject_id, detail_json,
            correlation_id, assignment_id, worker_id, policy_version
          ) VALUES (
            ${id}, ${occurredAt}, ${input.actorUserId}, ${input.performerKind}, ${matterId}, ${input.action}, ${input.subjectKind}, ${input.subjectId}, ${detailJson},
            ${correlationId}, ${assignmentId}, ${workerId}, ${policyVersion}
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
          detailJson,
          correlationId,
          assignmentId,
          workerId,
          policyVersion
        }
      })

      const listRecent = Effect.fn("AuditService.listRecent")(function*(limitOrFilter?: number | ListAuditFilter) {
        const filter: ListAuditFilter =
          typeof limitOrFilter === "number"
            ? { limit: limitOrFilter }
            : (limitOrFilter ?? {})
        const limit = filter.limit ?? 50
        const matterId = filter.matterId ?? null
        const correlationId = filter.correlationId ?? null
        const assignmentId = filter.assignmentId ?? null

        const rows = yield* sql<AuditRow>`
          SELECT id, occurred_at, actor_user_id, performer_kind, matter_id, action, subject_kind, subject_id, detail_json,
                 correlation_id, assignment_id, worker_id, policy_version
          FROM audit_events
          WHERE (${matterId} IS NULL OR matter_id = ${matterId})
            AND (${correlationId} IS NULL OR correlation_id = ${correlationId})
            AND (${assignmentId} IS NULL OR assignment_id = ${assignmentId})
          ORDER BY occurred_at DESC
          LIMIT ${limit}
        `.pipe(Effect.mapError(toStorageError("AuditService.listRecent")))
        return rows.map(mapAuditRow)
      })

      return AuditService.of({ append, listRecent })
    })
  )
}
