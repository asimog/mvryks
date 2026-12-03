import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type { NotFound, StorageError, Unauthorized } from "../../domain/errors.ts"
import type { ActorContext } from "../../domain/models.ts"
import { ApprovalService } from "../../services/ApprovalService.ts"
import { ClientService } from "../clients/public.ts"
import { ContactService } from "../contacts/public.ts"
import { MatterService } from "../matters/public.ts"
import { PartyService } from "../parties/public.ts"
import { ScheduleService } from "../scheduling/public.ts"
import { TaskService } from "../tasks/public.ts"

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
    readonly summary: (actor: ActorContext) => Effect.Effect<DashboardSummary, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/DashboardService") {
  static readonly layer: Layer.Layer<
    DashboardService,
    never,
    | ApprovalService
    | ClientService
    | ContactService
    | MatterService
    | PartyService
    | ScheduleService
    | TaskService
  > = Layer.effect(
    DashboardService,
    Effect.gen(function*() {
      const approvals = yield* ApprovalService
      const clients = yield* ClientService
      const contacts = yield* ContactService
      const matters = yield* MatterService
      const parties = yield* PartyService
      const schedule = yield* ScheduleService
      const tasks = yield* TaskService

      const summary = Effect.fn("DashboardService.summary")(function*(actor: ActorContext) {
        const [
          matterCount,
          activeMatters,
          taskCount,
          pendingApprovals,
          clientCount,
          contactCount,
          partyCount,
          agenda
        ] = yield* Effect.all([
          matters.countMatters(actor, { activeOnly: false }),
          matters.countMatters(actor, { activeOnly: true }),
          tasks.countOpen(actor),
          approvals.countPending(actor),
          clients.count,
          contacts.count,
          parties.count(actor),
          schedule.agenda(actor, { days: 14 })
        ])
        return {
          matters: matterCount,
          tasks: taskCount,
          upcomingEvents: agenda.length,
          pendingApprovals,
          clients: clientCount,
          contacts: contactCount,
          parties: partyCount,
          activeMatters
        }
      })

      return DashboardService.of({ summary })
    })
  )
}