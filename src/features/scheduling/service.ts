import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { asMatterId, makeId } from "../../domain/ids.ts"
import type { ActorContext, CalendarEntry } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"
import { MatterService } from "../matters/public.ts"
import { TaskService } from "../tasks/public.ts"

export const BUILTIN_EVENT_KINDS = [
  "hearing",
  "meeting",
  "appointment",
  "deadline",
  "limitation",
  "review",
  "reminder",
  "filing"
] as const

export type BuiltinEventKind = (typeof BUILTIN_EVENT_KINDS)[number]

export interface ScheduleEventRecord {
  readonly id: string
  readonly kind: string
  readonly matterId: string | null
  readonly title: string
  readonly startsAt: string
  readonly endsAt: string | null
  readonly location: string | null
  readonly participants: ReadonlyArray<string>
  readonly extensionId: string | null
  readonly sourceKind: "user" | "hearing" | "extension" | "system"
  readonly sourceRef: string | null
  readonly metadata: Readonly<Record<string, unknown>>
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CreateScheduleEventInput {
  readonly matterId?: string
  readonly kind: string
  readonly title: string
  readonly startsAt: string
  readonly endsAt?: string
  readonly location?: string
  readonly participants?: ReadonlyArray<string>
  readonly extensionId?: string
  readonly metadata?: Readonly<Record<string, unknown>>
}

export interface ListScheduleFilter {
  readonly matterId?: string
  readonly from?: string
  readonly to?: string
  readonly kind?: string
}

interface ScheduleRow {
  readonly id: string
  readonly kind: string
  readonly matter_id: string | null
  readonly title: string
  readonly starts_at: string
  readonly ends_at: string | null
  readonly location: string | null
  readonly participants_json: string
  readonly extension_id: string | null
  readonly source_kind: "user" | "hearing" | "extension" | "system"
  readonly source_ref: string | null
  readonly metadata_json: string
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

const mapEvent = (row: ScheduleRow): ScheduleEventRecord => ({
  id: row.id,
  kind: row.kind,
  matterId: row.matter_id === null ? null : asMatterId(row.matter_id),
  title: row.title,
  startsAt: row.starts_at,
  endsAt: row.ends_at,
  location: row.location,
  participants: JSON.parse(row.participants_json) as ReadonlyArray<string>,
  extensionId: row.extension_id,
  sourceKind: row.source_kind,
  sourceRef: row.source_ref,
  metadata: JSON.parse(row.metadata_json) as Readonly<Record<string, unknown>>,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class ScheduleService extends Context.Service<
  ScheduleService,
  {
    readonly create: (
      actor: ActorContext,
      input: CreateScheduleEventInput
    ) => Effect.Effect<ScheduleEventRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly list: (
      actor: ActorContext,
      filter?: ListScheduleFilter
    ) => Effect.Effect<ReadonlyArray<ScheduleEventRecord>, NotFound | Unauthorized | StorageError>
    readonly cancel: (
      actor: ActorContext,
      eventId: string
    ) => Effect.Effect<{ readonly cancelled: boolean }, NotFound | Unauthorized | StorageError>
    readonly agenda: (
      actor: ActorContext,
      options?: { readonly days?: number }
    ) => Effect.Effect<ReadonlyArray<CalendarEntry>, NotFound | Unauthorized | StorageError>
    readonly agendaForMatter: (
      actor: ActorContext,
      matterId: string,
      options?: { readonly days?: number }
    ) => Effect.Effect<ReadonlyArray<CalendarEntry>, NotFound | Unauthorized | StorageError>
    readonly eventKinds: Effect.Effect<ReadonlyArray<string>, StorageError>
  }
>()("mvryks/ScheduleService") {
  static readonly layer: Layer.Layer<
    ScheduleService,
    never,
    SqlClient.SqlClient | AuditService | MatterService | TaskService
  > = Layer.effect(
    ScheduleService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const matters = yield* MatterService
      const tasks = yield* TaskService

      const activeExtensionEventKinds = Effect.gen(function*() {
        const rows = yield* sql<{ readonly contribution_id: string }>`
          SELECT ec.contribution_id
          FROM extension_contributions ec
          JOIN extensions e ON e.id = ec.extension_id
          WHERE ec.contract = 'event.type' AND ec.active = 1 AND e.status = 'installed' AND e.active_version = ec.version
        `.pipe(Effect.mapError(toStorageError("ScheduleService.eventKinds")))
        return rows.map((row) => row.contribution_id)
      }).pipe(Effect.withSpan("ScheduleService.activeExtensionEventKinds"))

      const eventKinds = activeExtensionEventKinds.pipe(
        Effect.map((kinds) => Array.from(new Set([...BUILTIN_EVENT_KINDS, ...kinds]))),
        Effect.withSpan("ScheduleService.eventKinds")
      )

      const create = Effect.fn("ScheduleService.create")(function*(
        actor: ActorContext,
        input: CreateScheduleEventInput
      ) {
        const title = input.title.trim()
        const kind = input.kind.trim()
        if (!title) return yield* new ValidationFailed({ field: "title", reason: "Event title is required" })
        if (!kind) return yield* new ValidationFailed({ field: "kind", reason: "Event kind is required" })
        if (Number.isNaN(Date.parse(input.startsAt))) {
          return yield* new ValidationFailed({ field: "startsAt", reason: "startsAt must be an ISO datetime" })
        }
        const kinds = yield* eventKinds
        if (!kinds.includes(kind)) {
          return yield* new ValidationFailed({
            field: "kind",
            reason: `Unknown event kind "${kind}" (built-in or active extension event type required)`
          })
        }
        let matterId: string | null = null
        if (input.matterId !== undefined && input.matterId.trim() !== "") {
          const matter = yield* requireMatterAccess(sql, actor, input.matterId, "schedule.create")
          matterId = matter.id
        }
        const extensionId = input.extensionId?.trim() || null
        if (extensionId !== null) {
          const ext = yield* sql<{ readonly id: string }>`
            SELECT id FROM extensions WHERE id = ${extensionId} AND status = 'installed' LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ScheduleService.create.extension")))
          if (!ext[0]) {
            return yield* new ValidationFailed({
              field: "extensionId",
              reason: `Extension "${extensionId}" is not installed`
            })
          }
        }
        const id = makeId("evt")
        const now = new Date().toISOString()
        const participants = input.participants ?? []
        const metadata = input.metadata ?? {}
        yield* sql`
          INSERT INTO schedule_events (
            id, kind, matter_id, title, starts_at, ends_at, location, participants_json, extension_id,
            source_kind, source_ref, metadata_json, created_by, created_at, updated_at
          ) VALUES (
            ${id}, ${kind}, ${matterId}, ${title}, ${input.startsAt}, ${input.endsAt ?? null},
            ${input.location?.trim() || null}, ${JSON.stringify(participants)}, ${extensionId},
            'user', ${null}, ${JSON.stringify(metadata)}, ${actor.userId}, ${now}, ${now}
          )
        `.pipe(Effect.mapError(toStorageError("ScheduleService.create")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId,
          action: "schedule.event_created",
          subjectKind: "ScheduleEvent",
          subjectId: id,
          detail: { kind, title, startsAt: input.startsAt }
        })
        return {
          id,
          kind,
          matterId,
          title,
          startsAt: input.startsAt,
          endsAt: input.endsAt ?? null,
          location: input.location?.trim() || null,
          participants,
          extensionId,
          sourceKind: "user" as const,
          sourceRef: null,
          metadata,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now
        }
      })

      const list = Effect.fn("ScheduleService.list")(function*(actor: ActorContext, filter?: ListScheduleFilter) {
        const matterId = filter?.matterId?.trim() || null
        if (matterId !== null) {
          yield* requireMatterAccess(sql, actor, matterId, "schedule.list")
        }
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const from = filter?.from ?? null
        const to = filter?.to ?? null
        const kind = filter?.kind ?? null
        const rows = yield* sql<ScheduleRow>`
          SELECT id, kind, matter_id, title, starts_at, ends_at, location, participants_json, extension_id,
                 source_kind, source_ref, metadata_json, created_by, created_at, updated_at
          FROM schedule_events e
          WHERE (${matterId} IS NULL OR e.matter_id = ${matterId})
            AND (${from} IS NULL OR e.starts_at >= ${from})
            AND (${to} IS NULL OR e.starts_at <= ${to})
            AND (${kind} IS NULL OR e.kind = ${kind})
            AND (
              ${actorFilter} IS NULL
              OR e.matter_id IS NULL
              OR e.matter_id IN (SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter})
            )
          ORDER BY e.starts_at ASC
        `.pipe(Effect.mapError(toStorageError("ScheduleService.list")))
        return rows.map(mapEvent)
      })

      const cancel = Effect.fn("ScheduleService.cancel")(function*(actor: ActorContext, eventId: string) {
        const rows = yield* sql<{ readonly id: string; readonly matter_id: string | null }>`
          SELECT id, matter_id FROM schedule_events WHERE id = ${eventId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ScheduleService.cancel.find")))
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "ScheduleEvent", id: eventId })
        if (row.matter_id) {
          yield* requireMatterAccess(sql, actor, row.matter_id, "schedule.cancel")
        }
        yield* sql`DELETE FROM schedule_events WHERE id = ${eventId}`.pipe(
          Effect.mapError(toStorageError("ScheduleService.cancel"))
        )
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: row.matter_id === null ? null : asMatterId(row.matter_id),
          action: "schedule.event_cancelled",
          subjectKind: "ScheduleEvent",
          subjectId: eventId,
          detail: {}
        })
        return { cancelled: true }
      })

      const agenda = Effect.fn("ScheduleService.agenda")(function*(actor: ActorContext, options?: { readonly days?: number }) {
        const days = options?.days ?? 30
        const now = new Date()
        const from = now.toISOString()
        const to = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
        const assigned = actor.role === "owner" ? null : new Set(yield* matters.listAssignedMatterIds(actor))

        const events = yield* sql<{
          readonly kind: string
          readonly entry_id: string
          readonly matter_id: string | null
          readonly title: string
          readonly at: string
        }>`
          SELECT e.kind, e.id AS entry_id, e.matter_id, e.title, e.starts_at AS at
          FROM schedule_events e
          WHERE e.starts_at >= ${from} AND e.starts_at <= ${to}
        `.pipe(Effect.mapError(toStorageError("ScheduleService.agenda.events")))

        const hearings = yield* sql<{
          readonly entry_id: string
          readonly matter_id: string
          readonly title: string
          readonly at: string
        }>`
          SELECT h.id AS entry_id, h.matter_id,
                 COALESCE(h.forum || ' — ' || h.purpose, h.purpose) AS title, h.scheduled_at AS at
          FROM hearings h
          WHERE h.scheduled_at >= ${from} AND h.scheduled_at <= ${to}
        `.pipe(Effect.mapError(toStorageError("ScheduleService.agenda.hearings")))

        const taskEntries = (yield* tasks.dueCalendarEntries(actor)).filter(
          (entry) => entry.at >= from && entry.at <= to
        )

        const titles = new Map<string, string>()
        const titleFor = (matterId: string) =>
          Effect.gen(function*() {
            const cached = titles.get(matterId)
            if (cached !== undefined) return cached
            const header = yield* matters.getMatterHeader(actor, matterId)
            titles.set(matterId, header.title)
            return header.title
          })

        const visibleEvents =
          assigned === null ? events : events.filter((row) => row.matter_id === null || assigned.has(row.matter_id))
        const visibleHearings =
          assigned === null ? hearings : hearings.filter((row) => assigned.has(row.matter_id))

        const entries: Array<CalendarEntry> = []
        for (const row of visibleEvents) {
          entries.push({
            kind: row.kind,
            entryId: row.entry_id,
            matterId: row.matter_id === null ? null : asMatterId(row.matter_id),
            matterTitle: row.matter_id === null ? "Firm" : yield* titleFor(row.matter_id),
            title: row.title,
            at: row.at,
            detail: row.kind
          })
        }
        for (const row of visibleHearings) {
          entries.push({
            kind: "hearing",
            entryId: row.entry_id,
            matterId: asMatterId(row.matter_id),
            matterTitle: yield* titleFor(row.matter_id),
            title: row.title,
            at: row.at,
            detail: "hearing"
          })
        }
        for (const row of taskEntries) {
          entries.push({
            kind: "task_due",
            entryId: row.id,
            matterId: row.matterId === null ? null : asMatterId(row.matterId),
            matterTitle: row.matterId === null ? "Firm" : yield* titleFor(row.matterId),
            title: row.title,
            at: row.at,
            detail: "task_due"
          })
        }
        return entries.sort((a, b) => a.at.localeCompare(b.at))
      })

      const agendaForMatter = Effect.fn("ScheduleService.agendaForMatter")(function*(
        actor: ActorContext,
        matterId: string,
        options?: { readonly days?: number }
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "schedule.agenda")
        const entries = yield* agenda(actor, options)
        return entries.filter((entry) => entry.matterId === matter.id)
      })

      return ScheduleService.of({ create, list, cancel, agenda, agendaForMatter, eventKinds })
    })
  )
}
