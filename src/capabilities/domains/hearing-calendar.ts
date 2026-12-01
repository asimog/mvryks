/** Generated capability domain: Hearing & Calendar. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { UpsertHearingInputSchema, MatterIdInputSchema, HearingListOutputSchema, HearingOutcomeInputSchema, EmptyInputSchema, CalendarListOutputSchema } from "../schemas.ts";
import { Hearing } from "../../domain/models.ts";
import { HearingService } from "../../services/HearingService.ts";
import { ScheduleService } from "../../services/ScheduleService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Hearing & Calendar
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "hearing.upsert",
      category: "hearing",
      description: "Schedule or update a court hearing on an authorized Matter",
      inputSchema: UpsertHearingInputSchema,
      outputSchema: Hearing,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks hearing add",
      desktopChannel: "mvryks:hearing:upsert",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      HearingService.use((s) =>
        s.upsertHearing(requireActor(actor, "hearing.upsert"), {
          matterId: input.matterId,
          forum: input.forum,
          scheduledAt: input.scheduledAt,
          purpose: input.purpose,
          ...(input.id !== undefined ? { id: input.id } : {}),
          ...(input.caseNumber !== undefined ? { caseNumber: input.caseNumber } : {}),
          ...(input.outcome !== undefined ? { outcome: input.outcome } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "hearing.list",
      category: "hearing",
      description: "List hearings for an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: HearingListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks hearing list",
      desktopChannel: "mvryks:hearing:list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      HearingService.use((s) => s.listHearings(requireActor(actor, "hearing.list"), input.matterId))
  ),
  defineExecutable(
    {
      name: "hearing.recordOutcome",
      category: "hearing",
      description: "Record the outcome of a scheduled hearing",
      inputSchema: HearingOutcomeInputSchema,
      outputSchema: Hearing,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks hearing outcome",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      HearingService.use((s) =>
        s.recordOutcome(requireActor(actor, "hearing.recordOutcome"), input.hearingId, input.outcome)
      )
  ),
  defineExecutable(
    {
      name: "calendar.upcoming",
      category: "calendar",
      description: "Show upcoming hearings and task due dates visible to the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: CalendarListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks calendar upcoming",
      mcpExposedByDefault: true
    },
    ({ actor }) => ScheduleService.use((s) => s.agenda(requireActor(actor, "calendar.upcoming"), { days: 365 }))
  ),





];
