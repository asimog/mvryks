import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { TodayQueueOutputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["dashboard","today"] as const

export const dashboardSummaryContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
      name: "dashboard.summary",
      category: "dashboard",
      description: "Authoritative Home cards: matters, tasks, upcoming events, pending approvals, firm counts",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks dashboard",
      desktopChannel: "mvryks:dashboard:summary",
      mcpExposedByDefault: false
    }

export const todayQueueContract: CapabilityContract<typeof EmptyInputSchema, typeof TodayQueueOutputSchema> = {
      name: "today.queue",
      category: "system",
      description: "Show combined upcoming calendar and open tasks queue for the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: TodayQueueOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-briefing",
      cliAlias: "mvryks today",
      desktopChannel: "mvryks:today:queue",
      mcpExposedByDefault: false
    }

