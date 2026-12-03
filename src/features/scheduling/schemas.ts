import { Schema } from "effect"
import {
  CalendarEntry,
  Hearing
} from "../../domain/models.ts"

export const CalendarListOutputSchema = Schema.Array(CalendarEntry)

export const UpsertHearingInputSchema = Schema.Struct({
  id: Schema.optional(Schema.String),
  matterId: Schema.String,
  forum: Schema.String,
  caseNumber: Schema.optional(Schema.String),
  scheduledAt: Schema.String,
  purpose: Schema.String,
  outcome: Schema.optional(Schema.String)
})

export const HearingOutcomeInputSchema = Schema.Struct({
  hearingId: Schema.String,
  outcome: Schema.String
})

export const HearingListOutputSchema = Schema.Array(Hearing)

export const ScheduleCreateInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  kind: Schema.String,
  title: Schema.String,
  startsAt: Schema.String,
  endsAt: Schema.optional(Schema.String),
  location: Schema.optional(Schema.String),
  participants: Schema.optional(Schema.Array(Schema.String)),
  extensionId: Schema.optional(Schema.String),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Unknown))
})

export const ScheduleListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  from: Schema.optional(Schema.String),
  to: Schema.optional(Schema.String),
  kind: Schema.optional(Schema.String)
})

export const ScheduleCancelInputSchema = Schema.Struct({
  eventId: Schema.String
})

export const ScheduleAgendaInputSchema = Schema.Struct({
  days: Schema.optional(Schema.Finite)
})
