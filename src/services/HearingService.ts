import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { asHearingId, asMatterId, asUserId, makeId } from "../domain/ids.ts"
import type { ActorContext, CalendarEntry, Hearing } from "../domain/models.ts"
import { AuditService } from "./AuditService.ts"
import { requireMatterAccess } from "./Authorization.ts"

export interface UpsertHearingInput {
  readonly id?: string
  readonly matterId: string
  readonly forum: string
  readonly caseNumber?: string
  readonly scheduledAt: string
  readonly purpose: string
  readonly outcome?: string
}

interface HearingRow {
  readonly id: string
  readonly matter_id: string
  readonly forum: string
  readonly case_number: string | null
  readonly scheduled_at: string
  readonly purpose: string
  readonly outcome: string | null
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

interface CalendarQueryRow {
  readonly kind: "hearing" | "task_due"
  readonly entry_id: string
  readonly matter_id: string
  readonly matter_title: string
  readonly title: string
  readonly at: string
  readonly detail: string
}

const mapHearing = (row: HearingRow): Hearing => ({
  id: asHearingId(row.id),
  matterId: asMatterId(row.matter_id),
  forum: row.forum,
  caseNumber: row.case_number,
  scheduledAt: row.scheduled_at,
  purpose: row.purpose,
  outcome: row.outcome,
  createdBy: asUserId(row.created_by),
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class HearingService extends Context.Service<
  HearingService,
  {
    readonly upsertHearing: (
      actor: ActorContext,
      input: UpsertHearingInput
    ) => Effect.Effect<Hearing, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly recordOutcome: (
      actor: ActorContext,
      hearingId: string,
      outcome: string
    ) => Effect.Effect<Hearing, NotFound | Unauthorized | StorageError>
    readonly listHearings: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<Hearing>, NotFound | Unauthorized | StorageError>
    readonly getUpcomingCalendar: (actor: ActorContext) => Effect.Effect<ReadonlyArray<CalendarEntry>, StorageError>
  }
>()("mvryks/HearingService") {
  static readonly layer: Layer.Layer<HearingService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    HearingService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const upsertHearing = Effect.fn("HearingService.upsertHearing")(function*(
        actor: ActorContext,
        input: UpsertHearingInput
      ) {
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "hearing.upsert")
        const forum = input.forum.trim()
        const scheduledAt = input.scheduledAt.trim()
        if (!forum) {
          return yield* new ValidationFailed({ field: "forum", reason: "Hearing forum is required" })
        }
        if (!scheduledAt) {
          return yield* new ValidationFailed({ field: "scheduledAt", reason: "Scheduled timestamp is required" })
        }

        const caseNumber = input.caseNumber?.trim() || null
        const purpose = input.purpose.trim()
        const outcome = input.outcome?.trim() || null
        const now = new Date().toISOString()

        if (input.id) {
          const existing = yield* sql<HearingRow>`
            SELECT id, matter_id, forum, case_number, scheduled_at, purpose, outcome, created_by, created_at, updated_at
            FROM hearings WHERE id = ${input.id} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("HearingService.upsertHearing.find")))

          const row = existing[0]
          if (!row) {
            return yield* new NotFound({ entity: "Hearing", id: input.id })
          }

          yield* sql
            .withTransaction(
              Effect.gen(function*() {
                yield* sql`
                  UPDATE hearings
                  SET forum = ${forum}, case_number = ${caseNumber}, scheduled_at = ${scheduledAt},
                      purpose = ${purpose}, outcome = ${outcome}, updated_at = ${now}
                  WHERE id = ${row.id}
                `
                yield* audit.append({
                  actorUserId: actor.userId,
                  performerKind: actor.performerKind,
                  matterId: matter.id,
                  action: "hearing.updated",
                  subjectKind: "Hearing",
                  subjectId: row.id,
                  detail: { forum, scheduledAt, purpose }
                })
              })
            )
            .pipe(
              Effect.mapError((err) =>
                err instanceof StorageError ? err : toStorageError("HearingService.upsertHearing.updateTx")(err)
              )
            )

          return mapHearing({
            ...row,
            forum,
            case_number: caseNumber,
            scheduled_at: scheduledAt,
            purpose,
            outcome,
            updated_at: now
          })
        }

        const id = makeId("hrg")
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO hearings (
                  id, matter_id, forum, case_number, scheduled_at, purpose, outcome, created_by, created_at, updated_at
                ) VALUES (
                  ${id}, ${matter.id}, ${forum}, ${caseNumber}, ${scheduledAt}, ${purpose}, ${outcome}, ${actor.userId}, ${now}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "hearing.scheduled",
                subjectKind: "Hearing",
                subjectId: id,
                detail: { forum, scheduledAt, purpose }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("HearingService.upsertHearing.insertTx")(err)
            )
          )

        return {
          id: asHearingId(id),
          matterId: matter.id,
          forum,
          caseNumber,
          scheduledAt,
          purpose,
          outcome,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now
        }
      })

      const recordOutcome = Effect.fn("HearingService.recordOutcome")(function*(
        actor: ActorContext,
        hearingId: string,
        outcome: string
      ) {
        const rows = yield* sql<HearingRow>`
          SELECT id, matter_id, forum, case_number, scheduled_at, purpose, outcome, created_by, created_at, updated_at
          FROM hearings WHERE id = ${hearingId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("HearingService.recordOutcome.find")))
        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "Hearing", id: hearingId })
        }
        yield* requireMatterAccess(sql, actor, row.matter_id, "hearing.recordOutcome")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`UPDATE hearings SET outcome = ${outcome}, updated_at = ${now} WHERE id = ${row.id}`
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: row.matter_id,
                action: "hearing.outcome_recorded",
                subjectKind: "Hearing",
                subjectId: row.id,
                detail: { outcome }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("HearingService.recordOutcome.tx")(err)
            )
          )

        return mapHearing({ ...row, outcome, updated_at: now })
      })

      const listHearings = Effect.fn("HearingService.listHearings")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "hearing.list")
        const rows = yield* sql<HearingRow>`
          SELECT id, matter_id, forum, case_number, scheduled_at, purpose, outcome, created_by, created_at, updated_at
          FROM hearings
          WHERE matter_id = ${matter.id}
          ORDER BY scheduled_at ASC
        `.pipe(Effect.mapError(toStorageError("HearingService.listHearings")))
        return rows.map(mapHearing)
      })

      const getUpcomingCalendar = Effect.fn("HearingService.getUpcomingCalendar")(function*(actor: ActorContext) {
        const rows =
          actor.role === "owner"
            ? yield* sql<CalendarQueryRow>`
                SELECT 'hearing' AS kind, h.id AS entry_id, h.matter_id, m.title AS matter_title,
                       h.forum || ': ' || h.purpose AS title, h.scheduled_at AS at, COALESCE(h.case_number, '') AS detail
                FROM hearings h
                JOIN matters m ON m.id = h.matter_id
                UNION ALL
                SELECT 'task_due' AS kind, t.id AS entry_id, t.matter_id, m.title AS matter_title,
                       t.title AS title, t.due_at AS at, t.status AS detail
                FROM tasks t
                JOIN matters m ON m.id = t.matter_id
                WHERE t.due_at IS NOT NULL AND t.status IN ('open', 'in_progress')
                ORDER BY at ASC
              `.pipe(Effect.mapError(toStorageError("HearingService.getUpcomingCalendar.owner")))
            : yield* sql<CalendarQueryRow>`
                SELECT 'hearing' AS kind, h.id AS entry_id, h.matter_id, m.title AS matter_title,
                       h.forum || ': ' || h.purpose AS title, h.scheduled_at AS at, COALESCE(h.case_number, '') AS detail
                FROM hearings h
                JOIN matters m ON m.id = h.matter_id
                JOIN matter_assignments ma ON ma.matter_id = m.id
                WHERE ma.user_id = ${actor.userId}
                UNION ALL
                SELECT 'task_due' AS kind, t.id AS entry_id, t.matter_id, m.title AS matter_title,
                       t.title AS title, t.due_at AS at, t.status AS detail
                FROM tasks t
                JOIN matters m ON m.id = t.matter_id
                JOIN matter_assignments ma ON ma.matter_id = m.id
                WHERE ma.user_id = ${actor.userId} AND t.due_at IS NOT NULL AND t.status IN ('open', 'in_progress')
                ORDER BY at ASC
              `.pipe(Effect.mapError(toStorageError("HearingService.getUpcomingCalendar.staff")))

        return rows.map((r) => ({
          kind: r.kind,
          entryId: r.entry_id,
          matterId: asMatterId(r.matter_id),
          matterTitle: r.matter_title,
          title: r.title,
          at: r.at,
          detail: r.detail
        }))
      })

      return HearingService.of({
        upsertHearing,
        recordOutcome,
        listHearings,
        getUpcomingCalendar
      })
    })
  )
}
