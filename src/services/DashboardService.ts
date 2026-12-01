import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { StorageError } from "../domain/errors.ts"
import type { ActorContext } from "../domain/models.ts"
import { ScheduleService } from "./ScheduleService.ts"

export interface DashboardSummary {
  readonly matters: number
  readonly tasks: number
  readonly upcomingEvents: number
  readonly pendingApprovals: number
  readonly clients: number
  readonly contacts: number
  readonly parties: number
  readonly activeMatters: number
}

export class DashboardService extends Context.Service<
  DashboardService,
  {
    readonly summary: (actor: ActorContext) => Effect.Effect<DashboardSummary, StorageError>
  }
>()("mvryks/DashboardService") {
  static readonly layer: Layer.Layer<DashboardService, never, SqlClient.SqlClient | ScheduleService> =
    Layer.effect(
      DashboardService,
      Effect.gen(function*() {
        const sql = yield* SqlClient.SqlClient
        const schedule = yield* ScheduleService
        const count = (rows: ReadonlyArray<{ readonly count: number }>) => rows[0]?.count ?? 0

        const summary = Effect.fn("DashboardService.summary")(function*(actor: ActorContext) {
          const actorFilter = actor.role === "owner" ? null : actor.userId

          const matters = yield* sql<{ readonly count: number }>`
            SELECT COUNT(*) AS count FROM matters
            WHERE (${actorFilter} IS NULL
              OR id IN (SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}))
          `.pipe(Effect.mapError(toStorageError("DashboardService.matters")))

          const activeMatters = yield* sql<{ readonly count: number }>`
            SELECT COUNT(*) AS count FROM matters m
            WHERE m.status = 'active'
              AND (${actorFilter} IS NULL
                OR m.id IN (SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}))
          `.pipe(Effect.mapError(toStorageError("DashboardService.activeMatters")))

          const tasks = yield* sql<{ readonly count: number }>`
            SELECT COUNT(*) AS count FROM tasks t
            WHERE t.status IN ('open', 'in_progress')
              AND (${actorFilter} IS NULL
                OR t.owner_id = ${actorFilter} OR t.assignee_id = ${actorFilter} OR t.assigned_by = ${actorFilter}
                OR (t.matter_id IS NOT NULL AND t.matter_id IN (
                  SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}
                )))
          `.pipe(Effect.mapError(toStorageError("DashboardService.tasks")))

          const pendingApprovals = yield* sql<{ readonly count: number }>`
            SELECT COUNT(*) AS count FROM approvals
            WHERE status = 'pending' AND (${actorFilter} IS NULL OR actor_id = ${actorFilter})
          `.pipe(Effect.mapError(toStorageError("DashboardService.approvals")))

          const clients = yield* sql<{ readonly count: number }>`
            SELECT COUNT(*) AS count FROM clients
          `.pipe(Effect.mapError(toStorageError("DashboardService.clients")))

          const contacts = yield* sql<{ readonly count: number }>`
            SELECT COUNT(*) AS count FROM contacts
          `.pipe(Effect.mapError(toStorageError("DashboardService.contacts")))

          const parties = yield* sql<{ readonly count: number }>`
            SELECT COUNT(*) AS count FROM parties p
            WHERE (${actorFilter} IS NULL OR p.matter_id IS NULL
              OR p.matter_id IN (SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}))
          `.pipe(Effect.mapError(toStorageError("DashboardService.parties")))

          const agenda = yield* schedule.agenda(actor, { days: 14 })
          return {
            matters: count(matters),
            tasks: count(tasks),
            upcomingEvents: agenda.length,
            pendingApprovals: count(pendingApprovals),
            clients: count(clients),
            contacts: count(contacts),
            parties: count(parties),
            activeMatters: count(activeMatters)
          }
        })

        return DashboardService.of({ summary })
      })
    )
}
