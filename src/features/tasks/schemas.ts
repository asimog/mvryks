import { Schema } from "effect"
import {
  Task,
  TaskStatus
} from "../../domain/models.ts"

export const AssignTaskInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  title: Schema.String,
  description: Schema.optional(Schema.String),
  assignee: Schema.optional(Schema.String),
  assigneeIdOrHandle: Schema.optional(Schema.String),
  dueAt: Schema.optional(Schema.String),
  priority: Schema.optional(Schema.Literals(["low", "normal", "high", "urgent"]))
})

export const TaskStatusInputSchema = Schema.Struct({
  taskId: Schema.String,
  status: TaskStatus
})

export const TaskRescheduleInputSchema = Schema.Struct({
  taskId: Schema.String,
  dueAt: Schema.NullOr(Schema.String)
})

export const TaskListOutputSchema = Schema.Array(Task)

export const TaskListAllInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  status: Schema.optional(TaskStatus),
  scope: Schema.optional(Schema.Literals(["firm", "matter"])),
  assigneeIdOrHandle: Schema.optional(Schema.String),
  dueBefore: Schema.optional(Schema.String)
})
