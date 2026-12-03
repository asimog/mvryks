import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { dashboardSummaryContract, todayQueueContract } from "./contract.ts"
import { DashboardService } from "./service.ts"
import * as Effect from "effect/Effect"
import { MatterContextService } from "./MatterContextService.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(dashboardSummaryContract, ({ actor }) =>
      DashboardService.use((s) =>
        s.summary(requireActor(actor, "dashboard.summary")).pipe(Effect.map((summary) => ({ ...summary })))
      )),
  defineExecutable(todayQueueContract, ({ actor }) => MatterContextService.use((s) => s.getTodayQueue(requireActor(actor, "today.queue")))),
]

