import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema, MatterIdInputSchema } from "../../capabilities/schemas.ts"
import { CalendarListOutputSchema, HearingListOutputSchema, HearingOutcomeInputSchema, ScheduleAgendaInputSchema, ScheduleCancelInputSchema, ScheduleCreateInputSchema, ScheduleListInputSchema, UpsertHearingInputSchema } from "./schemas.ts"
import { Hearing } from "../../domain/models.ts"

export const capabilityNamespaces = ["hearing","calendar","schedule"] as const

export const hearingUpsertContract: CapabilityContract<typeof UpsertHearingInputSchema, typeof Hearing> = {
      name: "hearing.upsert",
      category: "hearing",
      description: "Schedule or update a court hearing on an authorized Matter",
      inputSchema: UpsertHearingInputSchema,
      outputSchema: Hearing,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks hearing add",
      desktopChannel: "mvryks:hearing:upsert",
      mcpExposedByDefault: true
    }

export const hearingListContract: CapabilityContract<typeof MatterIdInputSchema, typeof HearingListOutputSchema> = {
      name: "hearing.list",
      category: "hearing",
      description: "List hearings for an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: HearingListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks hearing list",
      desktopChannel: "mvryks:hearing:list",
      mcpExposedByDefault: true
    }

export const hearingRecordOutcomeContract: CapabilityContract<typeof HearingOutcomeInputSchema, typeof Hearing> = {
      name: "hearing.recordOutcome",
      category: "hearing",
      description: "Record the outcome of a scheduled hearing",
      inputSchema: HearingOutcomeInputSchema,
      outputSchema: Hearing,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks hearing outcome",
      mcpExposedByDefault: false
    }

export const calendarUpcomingContract: CapabilityContract<typeof EmptyInputSchema, typeof CalendarListOutputSchema> = {
      name: "calendar.upcoming",
      category: "calendar",
      description: "Show upcoming hearings and task due dates visible to the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: CalendarListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks calendar upcoming",
      mcpExposedByDefault: true
    }

export const scheduleCreateContract: CapabilityContract<typeof ScheduleCreateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "schedule.create",
      category: "schedule",
      description: "Create a hearing, meeting, appointment, deadline, reminder, or extension event type",
      inputSchema: ScheduleCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule add",
      desktopChannel: "mvryks:schedule:create",
      mcpExposedByDefault: false
    }

export const scheduleListContract: CapabilityContract<typeof ScheduleListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "schedule.list",
      category: "schedule",
      description: "List scheduled events for a matter or the firm within a time window",
      inputSchema: ScheduleListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule list",
      desktopChannel: "mvryks:schedule:list",
      mcpExposedByDefault: false
    }

export const scheduleCancelContract: CapabilityContract<typeof ScheduleCancelInputSchema, typeof GenericRecordOutputSchema> = {
      name: "schedule.cancel",
      category: "schedule",
      description: "Cancel a scheduled event",
      inputSchema: ScheduleCancelInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule cancel",
      desktopChannel: "mvryks:schedule:cancel",
      mcpExposedByDefault: false
    }

export const scheduleAgendaContract: CapabilityContract<typeof ScheduleAgendaInputSchema, typeof GenericArrayOutputSchema> = {
      name: "schedule.agenda",
      category: "schedule",
      description: "Unified agenda combining schedule events, hearings, and task due dates",
      inputSchema: ScheduleAgendaInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule agenda",
      desktopChannel: "mvryks:schedule:agenda",
      mcpExposedByDefault: false
    }

