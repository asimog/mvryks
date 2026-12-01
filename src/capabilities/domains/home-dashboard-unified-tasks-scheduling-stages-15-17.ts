/** Generated capability domain: Home dashboard, unified tasks & scheduling (Stages 15, 17). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { EmptyInputSchema, GenericRecordOutputSchema, TaskListAllInputSchema, TaskListOutputSchema, ScheduleCreateInputSchema, ScheduleListInputSchema, GenericArrayOutputSchema, ScheduleCancelInputSchema, ScheduleAgendaInputSchema } from "../schemas.ts";
import { DashboardService } from "../../services/DashboardService.ts";
import * as Effect from "effect/Effect";
import { TaskService } from "../../services/TaskService.ts";
import { ScheduleService } from "../../services/ScheduleService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Home dashboard, unified tasks & scheduling (Stages 15, 17)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "dashboard.summary",
      category: "dashboard",
      description: "Authoritative Home cards: matters, tasks, upcoming events, pending approvals, firm counts",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks dashboard",
      desktopChannel: "mvryks:dashboard:summary",
      mcpExposedByDefault: false
    },
    ({ actor }) =>
      DashboardService.use((s) =>
        s.summary(requireActor(actor, "dashboard.summary")).pipe(Effect.map((summary) => ({ ...summary })))
      )
  ),
  defineExecutable(
    {
      name: "task.listAll",
      category: "task",
      description: "List tasks across the firm with scope, assignee, status and due-date filters",
      inputSchema: TaskListAllInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task all",
      desktopChannel: "mvryks:task:listAll",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      TaskService.use((s) =>
        s.listAll(requireActor(actor, "task.listAll"), {
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.scope !== undefined ? { scope: input.scope } : {}),
          ...(input.assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle: input.assigneeIdOrHandle } : {}),
          ...(input.dueBefore !== undefined ? { dueBefore: input.dueBefore } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "schedule.create",
      category: "schedule",
      description: "Create a hearing, meeting, appointment, deadline, reminder, or extension event type",
      inputSchema: ScheduleCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule add",
      desktopChannel: "mvryks:schedule:create",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ScheduleService.use((s) =>
        s
          .create(requireActor(actor, "schedule.create"), {
            kind: input.kind,
            title: input.title,
            startsAt: input.startsAt,
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
            ...(input.location !== undefined ? { location: input.location } : {}),
            ...(input.participants !== undefined ? { participants: input.participants } : {}),
            ...(input.extensionId !== undefined ? { extensionId: input.extensionId } : {}),
            ...(input.metadata !== undefined ? { metadata: input.metadata } : {})
          })
          .pipe(Effect.map((event) => ({ ...event })))
      )
  ),
  defineExecutable(
    {
      name: "schedule.list",
      category: "schedule",
      description: "List scheduled events for a matter or the firm within a time window",
      inputSchema: ScheduleListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule list",
      desktopChannel: "mvryks:schedule:list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ScheduleService.use((s) =>
        s
          .list(requireActor(actor, "schedule.list"), {
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.from !== undefined ? { from: input.from } : {}),
            ...(input.to !== undefined ? { to: input.to } : {}),
            ...(input.kind !== undefined ? { kind: input.kind } : {})
          })
          .pipe(Effect.map((events) => events.map((event) => ({ ...event }))))
      )
  ),
  defineExecutable(
    {
      name: "schedule.cancel",
      category: "schedule",
      description: "Cancel a scheduled event",
      inputSchema: ScheduleCancelInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule cancel",
      desktopChannel: "mvryks:schedule:cancel",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ScheduleService.use((s) => s.cancel(requireActor(actor, "schedule.cancel"), input.eventId))
  ),
  defineExecutable(
    {
      name: "schedule.agenda",
      category: "schedule",
      description: "Unified agenda combining schedule events, hearings, and task due dates",
      inputSchema: ScheduleAgendaInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks schedule agenda",
      desktopChannel: "mvryks:schedule:agenda",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ScheduleService.use((s) =>
        s
          .agenda(
            requireActor(actor, "schedule.agenda"),
            input.days !== undefined ? { days: input.days } : undefined
          )
      )
  ),





];
