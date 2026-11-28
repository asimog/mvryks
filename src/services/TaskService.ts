import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../db/errors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { asMatterId, asTaskId, asUserId, makeId } from "../domain/ids.ts"
import type { ActorContext, Task, TaskStatus } from "../domain/models.ts"
import { AuditService } from "./AuditService.ts"
import { requireMatterAccess } from "./Authorization.ts"

export interface AssignTaskInput {
  readonly matterId: string
  readonly title: string
  readonly description?: string
  readonly assigneeIdOrHandle?: string
  readonly dueAt?: string
}

interface TaskRow {
  readonly id: string
  readonly matter_id: string
  readonly title: string
  readonly description: string
  readonly assignee_id: string | null
  readonly assigned_by: string
  readonly due_at: string | null
  readonly status: TaskStatus
  readonly created_at: string
  readonly updated_at: string
}

const mapTask = (row: TaskRow): Task => ({
  id: asTaskId(row.id),
  matterId: asMatterId(row.matter_id),
  title: row.title,
  description: row.description,
  assigneeId: row.assignee_id === null ? null : asUserId(row.assignee_id),
  assignedBy: asUserId(row.assigned_by),
  dueAt: row.due_at,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class TaskService extends Context.Service<
  TaskService,
  {
    readonly assignTask: (
      actor: ActorContext,
      input: AssignTaskInput
    ) => Effect.Effect<Task, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly updateTaskStatus: (
      actor: ActorContext,
      taskId: string,
      status: TaskStatus
    ) => Effect.Effect<Task, NotFound | Unauthorized | StorageError>
    readonly rescheduleTask: (
      actor: ActorContext,
      taskId: string,
      dueAt: string | null
    ) => Effect.Effect<Task, NotFound | Unauthorized | StorageError>
    readonly listTasks: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<Task>, NotFound | Unauthorized | StorageError>
    readonly getTodayQueue: (actor: ActorContext) => Effect.Effect<ReadonlyArray<Task>, StorageError>
  }
>()("mvryks/TaskService") {
  static readonly layer: Layer.Layer<TaskService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    TaskService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const findTask = (taskId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<TaskRow>`
            SELECT id, matter_id, title, description, assignee_id, assigned_by, due_at, status, created_at, updated_at
            FROM tasks
            WHERE id = ${taskId}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("TaskService.findTask")))
          const row = rows[0]
          if (!row) {
            return yield* new NotFound({ entity: "Task", id: taskId })
          }
          return row
        })

      const assignTask = Effect.fn("TaskService.assignTask")(function*(
        actor: ActorContext,
        input: AssignTaskInput
      ) {
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "task.assign")
        const title = input.title.trim()
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Task title is required" })
        }

        let assigneeId: string | null = null
        if (input.assigneeIdOrHandle !== undefined && input.assigneeIdOrHandle.trim() !== "") {
          const key = input.assigneeIdOrHandle.trim()
          const userRows = yield* sql<{ readonly id: string; readonly role: string; readonly active: number }>`
            SELECT id, role, active FROM users
            WHERE id = ${key} OR LOWER(handle) = ${key.toLowerCase()}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("TaskService.assignTask.findAssignee")))
          const u = userRows[0]
          if (!u) {
            return yield* new NotFound({ entity: "User", id: key })
          }
          if (u.active !== 1) {
            return yield* new ValidationFailed({ field: "assignee", reason: "Cannot assign task to inactive user" })
          }
          if (u.role !== "owner") {
            const assigned = yield* sql<{ readonly user_id: string }>`
              SELECT user_id FROM matter_assignments WHERE matter_id = ${matter.id} AND user_id = ${u.id} LIMIT 1
            `.pipe(Effect.mapError(toStorageError("TaskService.assignTask.checkMatterAssignment")))
            if (assigned.length === 0) {
              return yield* new ValidationFailed({
                field: "assignee",
                reason: "Assignee staff member is not assigned to this Matter"
              })
            }
          }
          assigneeId = u.id
        }

        const id = makeId("tsk")
        const description = input.description?.trim() ?? ""
        const dueAt = input.dueAt?.trim() || null
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO tasks (
                  id, matter_id, title, description, assignee_id, assigned_by, due_at, status, created_at, updated_at
                ) VALUES (
                  ${id}, ${matter.id}, ${title}, ${description}, ${assigneeId}, ${actor.userId}, ${dueAt}, 'open', ${now}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "task.assigned",
                subjectKind: "Task",
                subjectId: id,
                detail: { title, assigneeId, dueAt }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("TaskService.assignTask.tx")(err)
            )
          )

        return {
          id: asTaskId(id),
          matterId: matter.id,
          title,
          description,
          assigneeId: assigneeId === null ? null : asUserId(assigneeId),
          assignedBy: actor.userId,
          dueAt,
          status: "open" as const,
          createdAt: now,
          updatedAt: now
        }
      })

      const updateTaskStatus = Effect.fn("TaskService.updateTaskStatus")(function*(
        actor: ActorContext,
        taskId: string,
        status: TaskStatus
      ) {
        const row = yield* findTask(taskId)
        yield* requireMatterAccess(sql, actor, row.matter_id, "task.updateStatus")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`UPDATE tasks SET status = ${status}, updated_at = ${now} WHERE id = ${row.id}`
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: row.matter_id,
                action: "task.status_updated",
                subjectKind: "Task",
                subjectId: row.id,
                detail: { from: row.status, to: status }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("TaskService.updateTaskStatus.tx")(err)
            )
          )

        return mapTask({ ...row, status, updated_at: now })
      })

      const rescheduleTask = Effect.fn("TaskService.rescheduleTask")(function*(
        actor: ActorContext,
        taskId: string,
        dueAt: string | null
      ) {
        const row = yield* findTask(taskId)
        yield* requireMatterAccess(sql, actor, row.matter_id, "task.reschedule")

        if (actor.role !== "owner" && actor.userId !== row.assigned_by) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "task.reschedule",
            reason: "Only the task assignor or workspace owner may alter due dates"
          })
        }

        const now = new Date().toISOString()
        const normalizedDue = dueAt?.trim() || null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`UPDATE tasks SET due_at = ${normalizedDue}, updated_at = ${now} WHERE id = ${row.id}`
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: row.matter_id,
                action: "task.rescheduled",
                subjectKind: "Task",
                subjectId: row.id,
                detail: { previousDueAt: row.due_at, dueAt: normalizedDue }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("TaskService.rescheduleTask.tx")(err)
            )
          )

        return mapTask({ ...row, due_at: normalizedDue, updated_at: now })
      })

      const listTasks = Effect.fn("TaskService.listTasks")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "task.list")
        const rows = yield* sql<TaskRow>`
          SELECT id, matter_id, title, description, assignee_id, assigned_by, due_at, status, created_at, updated_at
          FROM tasks
          WHERE matter_id = ${matter.id}
          ORDER BY CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, created_at ASC
        `.pipe(Effect.mapError(toStorageError("TaskService.listTasks")))
        return rows.map(mapTask)
      })

      const getTodayQueue = Effect.fn("TaskService.getTodayQueue")(function*(actor: ActorContext) {
        const rows =
          actor.role === "owner"
            ? yield* sql<TaskRow>`
                SELECT id, matter_id, title, description, assignee_id, assigned_by, due_at, status, created_at, updated_at
                FROM tasks
                WHERE status IN ('open', 'in_progress')
                ORDER BY CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC
              `.pipe(Effect.mapError(toStorageError("TaskService.getTodayQueue.owner")))
            : yield* sql<TaskRow>`
                SELECT t.id, t.matter_id, t.title, t.description, t.assignee_id, t.assigned_by, t.due_at, t.status, t.created_at, t.updated_at
                FROM tasks t
                JOIN matter_assignments ma ON ma.matter_id = t.matter_id
                WHERE ma.user_id = ${actor.userId} AND t.status IN ('open', 'in_progress')
                ORDER BY CASE WHEN t.due_at IS NULL THEN 1 ELSE 0 END, t.due_at ASC
              `.pipe(Effect.mapError(toStorageError("TaskService.getTodayQueue.staff")))

        return rows.map(mapTask)
      })

      return TaskService.of({
        assignTask,
        updateTaskStatus,
        rescheduleTask,
        listTasks,
        getTodayQueue
      })
    })
  )
}
