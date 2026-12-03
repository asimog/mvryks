import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type { NotFound, StorageError, Unauthorized } from "../../domain/errors.ts"
import type { ActorContext, CalendarEntry, Client, Matter, MatterAssignment, Task } from "../../domain/models.ts"
import { ClientService } from "../clients/public.ts"
import { MatterService } from "../matters/public.ts"
import { ScheduleService } from "../scheduling/public.ts"
import { TaskService } from "../tasks/public.ts"

export interface MatterContextBundle {
  readonly matter: Matter
  readonly folderPath: string
  readonly client: Client | null
  readonly assignments: ReadonlyArray<MatterAssignment>
}

export interface MatterSummary {
  readonly matterId: string
  readonly slug: string
  readonly title: string
  readonly status: string
  readonly clientName: string | null
  readonly assignedCount: number
  readonly briefText: string
}

export interface TodayQueueBundle {
  readonly calendar: ReadonlyArray<CalendarEntry>
  readonly openTasks: ReadonlyArray<Task>
}

export class MatterContextService extends Context.Service<
  MatterContextService,
  {
    readonly getMatterContext: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<MatterContextBundle, NotFound | Unauthorized | StorageError>
    readonly summarizeMatter: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<MatterSummary, NotFound | Unauthorized | StorageError>
    readonly getTodayQueue: (
      actor: ActorContext
    ) => Effect.Effect<TodayQueueBundle, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/MatterContextService") {
  static readonly layer: Layer.Layer<
    MatterContextService,
    never,
    MatterService | ClientService | ScheduleService | TaskService
  > = Layer.effect(
    MatterContextService,
    Effect.gen(function*() {
      const matters = yield* MatterService
      const clients = yield* ClientService
      const schedule = yield* ScheduleService
      const tasks = yield* TaskService

      const getMatterContext = Effect.fn("MatterContextService.getMatterContext")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* matters.getMatter(actor, matterId)
        const folderPath = yield* matters.resolveMatterFolder(actor, matter.id)
        const assignments = yield* matters.listAssignments(actor, matter.id)
        const client = matter.clientId === null ? null : yield* clients.getClient(actor, matter.clientId)

        return { matter, folderPath, client, assignments }
      })

      const summarizeMatter = Effect.fn("MatterContextService.summarizeMatter")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const ctx = yield* getMatterContext(actor, matterId)
        const clientLabel = ctx.client ? ctx.client.name : "Unlinked (notes-first intake)"
        const lines = [
          `Matter: ${ctx.matter.title} (${ctx.matter.slug})`,
          `Status: ${ctx.matter.status}`,
          `Client: ${clientLabel}`,
          `Assigned Staff: ${ctx.assignments.length}`,
          `Folder: ${ctx.folderPath}`,
          ctx.matter.summary ? `Summary: ${ctx.matter.summary}` : "Summary: (none)"
        ]
        return {
          matterId: ctx.matter.id,
          slug: ctx.matter.slug,
          title: ctx.matter.title,
          status: ctx.matter.status,
          clientName: ctx.client?.name ?? null,
          assignedCount: ctx.assignments.length,
          briefText: lines.join("\n")
        }
      })

      const getTodayQueue = Effect.fn("MatterContextService.getTodayQueue")(function*(actor: ActorContext) {
        const [calendar, openTasks] = yield* Effect.all([
          schedule.agenda(actor, { days: 365 }),
          tasks.todayQueue(actor)
        ])
        return { calendar, openTasks }
      })

      return MatterContextService.of({ getMatterContext, summarizeMatter, getTodayQueue })
    })
  )
}
