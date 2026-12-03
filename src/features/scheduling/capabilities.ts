import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { hearingUpsertContract, hearingListContract, hearingRecordOutcomeContract, calendarUpcomingContract, scheduleCreateContract, scheduleListContract, scheduleCancelContract, scheduleAgendaContract } from "./contract.ts"
import { HearingService } from "./HearingService.ts"
import { ScheduleService } from "./service.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(hearingUpsertContract, ({ input, actor }) =>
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
      )),
  defineExecutable(hearingListContract, ({ input, actor }) =>
      HearingService.use((s) => s.listHearings(requireActor(actor, "hearing.list"), input.matterId))),
  defineExecutable(hearingRecordOutcomeContract, ({ input, actor }) =>
      HearingService.use((s) =>
        s.recordOutcome(requireActor(actor, "hearing.recordOutcome"), input.hearingId, input.outcome)
      )),
  defineExecutable(calendarUpcomingContract, ({ actor }) => ScheduleService.use((s) => s.agenda(requireActor(actor, "calendar.upcoming"), { days: 365 }))),
  defineExecutable(scheduleCreateContract, ({ input, actor }) =>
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
      )),
  defineExecutable(scheduleListContract, ({ input, actor }) =>
      ScheduleService.use((s) =>
        s
          .list(requireActor(actor, "schedule.list"), {
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.from !== undefined ? { from: input.from } : {}),
            ...(input.to !== undefined ? { to: input.to } : {}),
            ...(input.kind !== undefined ? { kind: input.kind } : {})
          })
          .pipe(Effect.map((events) => events.map((event) => ({ ...event }))))
      )),
  defineExecutable(scheduleCancelContract, ({ input, actor }) =>
      ScheduleService.use((s) => s.cancel(requireActor(actor, "schedule.cancel"), input.eventId))),
  defineExecutable(scheduleAgendaContract, ({ input, actor }) =>
      ScheduleService.use((s) =>
        s
          .agenda(
            requireActor(actor, "schedule.agenda"),
            input.days !== undefined ? { days: input.days } : undefined
          )
      )),
]

