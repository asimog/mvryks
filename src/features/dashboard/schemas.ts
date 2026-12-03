import { Schema } from "effect"
import {
  CalendarEntry,
  Task
} from "../../domain/models.ts"

export const TodayQueueOutputSchema = Schema.Struct({
  calendar: Schema.Array(CalendarEntry),
  openTasks: Schema.Array(Task)
})
