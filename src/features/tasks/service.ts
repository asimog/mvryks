import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { asMatterId, asTaskId, asUserId, makeId } from "../../domain/ids.ts"
import type { ActorContext, Task, TaskStatus } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"

export type TaskPriority = "low" | "normal" | "high" | "urgent"

export interface AssignTaskInput {
  readonly matterId?: string
  readonly title: string
  readonly description?: string
  readonly assigneeIdOrHandle?: string
  readonly dueAt?: string
  readonly priority?: TaskPriority
}

export interface ListAllTasksFilter {
  readonly matterId?: string
  readonly status?: TaskStatus
  readonly scope?: "firm" | "matter"
  readonly assigneeIdOrHandle?: string
  readonly dueBefore?: string
}

interface TaskRow {
  readonly id: string
  readonly matter_id: string | null
  readonly scope: "firm" | "matter"
  readonly owner_id: string | null
  readonly priority: TaskPriority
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
  matterId: row.matter_id === null ? null : asMatterId(row.matter_id),
  scope: row.scope,
  ownerId: row.owner_id === null ? null : asUserId(row.owner_id),
  priority: row.priority,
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
    readonly listAll: (
      actor: ActorContext,
      filter?: ListAllTasksFilter
    ) => Effect.Effect<ReadonlyArray<Task>, StorageError>
    readonly getTodayQueue: (actor: ActorContext) => Effect.Effect<ReadonlyArray<Task>, StorageError>
    readonly todayQueue: (actor: ActorContext) => Effect.Effect<ReadonlyArray<Task>, StorageError>
    readonly listForMatter: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<Task>, NotFound | Unauthorized | StorageError>
    readonly countOpen: (actor: ActorContext) => Effect.Effect<number, StorageError>
    readonly dueCalendarEntries: (actor: ActorContext) => Effect.Effect<
      ReadonlyArray<{
        readonly id: string
        readonly matterId: string | null
        readonly title: string
        readonly at: string
        readonly detail: string
      }>,
      StorageError
    >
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
            SELECT id, matter_id, scope, owner_id, priority, title, description, assignee_id, assigned_by, due_at, status, created_at, updated_at FROM tasks WHERE id = ${taskId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("TaskService.findTask")))
          const row = rows[0]
          if (!row) {
            return yield* new NotFound({ entity: "Task", id: taskId })
          }
          return row
        })

      const requireTaskAccess = (actor: ActorContext, row: TaskRow, action: string) =>
        Effect.gen(function*() {
          if (
            actor.role === "owner" ||
            row.owner_id === actor.userId ||
            row.assigned_by === actor.userId ||
            row.assignee_id === actor.userId
          ) {
            return
          }
          if (row.matter_id !== null) {
            yield* requireMatterAccess(sql, actor, row.matter_id, action)
            return
          }
          return yield* new Unauthorized({
            actorId: actor.userId,
            action,
            reason: `User "${actor.handle}" is not involved in firm task "${row.id}"`
          })
        })

      const resolveAssignee = (
        actor: ActorContext,
        matterId: string | null,
        key: string | undefined
      ) =>
        Effect.gen(function*() {
          if (key === undefined || key.trim() === "") return null
          const lookup = key.trim()
          const userRows = yield* sql<{ readonly id: string; readonly role: string; readonly active: number }>`
            SELECT id, role, active FROM users
            WHERE id = ${lookup} OR LOWER(handle) = ${lookup.toLowerCase()}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("TaskService.assignTask.findAssignee")))
          const user = userRows[0]
          if (!user) return yield* new NotFound({ entity: "User", id: lookup })
          if (user.active !== 1) {
            return yield* new ValidationFailed({ field: "assignee", reason: "Cannot assign task to inactive user" })
          }
          if (user.role !== "owner" && matterId !== null) {
            const assigned = yield* sql<{ readonly user_id: string }>`
              SELECT user_id FROM matter_assignments WHERE matter_id = ${matterId} AND user_id = ${user.id} LIMIT 1
            `.pipe(Effect.mapError(toStorageError("TaskService.assignTask.checkMatterAssignment")))
            if (assigned.length === 0) {
              return yield* new ValidationFailed({
                field: "assignee",
                reason: "Assignee staff member is not assigned to this Matter"
              })
            }
          }
          return user.id
        })

      const assignTask = Effect.fn("TaskService.assignTask")(function*(
        actor: ActorContext,
        input: AssignTaskInput
      ) {
        const title = input.title.trim()
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Task title is required" })
        }
        let matterId: string | null = null
        if (input.matterId !== undefined && input.matterId.trim() !== "") {
          const matter = yield* requireMatterAccess(sql, actor, input.matterId, "task.assign")
          matterId = matter.id
        }
        const assigneeId = yield* resolveAssignee(actor, matterId, input.assigneeIdOrHandle)
        const id = makeId("tsk")
        const description = input.description?.trim() ?? ""
        const dueAt = input.dueAt?.trim() || null
        const priority = input.priority ?? "normal"
        const scope: "firm" | "matter" = matterId === null ? "firm" : "matter"
        const ownerId = assigneeId ?? actor.userId
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO tasks (
                  id, matter_id, scope, owner_id, priority, title, description, assignee_id, assigned_by,
                  due_at, status, created_at, updated_at
                ) VALUES (
                  ${id}, ${matterId}, ${scope}, ${ownerId}, ${priority}, ${title}, ${description}, ${assigneeId},
                  ${actor.userId}, ${dueAt}, 'open', ${now}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId,
                action: "task.assigned",
                subjectKind: "Task",
                subjectId: id,
                detail: { title, assigneeId, dueAt, scope, priority }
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
          matterId: matterId === null ? null : asMatterId(matterId),
          scope,
          ownerId: asUserId(ownerId),
          priority,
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
        yield* requireTaskAccess(actor, row, "task.updateStatus")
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
        yield* requireTaskAccess(actor, row, "task.reschedule")

        if (actor.role !== "owner" && actor.userId !== row.assigned_by) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "task.reschedule",
            reason: "Only the task assignor/owner or workspace owner may alter due dates"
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
          SELECT id, matter_id, scope, owner_id, priority, title, description, assignee_id, assigned_by, due_at, status, created_at, updated_at
          FROM tasks
          WHERE matter_id = ${matter.id}
          ORDER BY CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, created_at ASC
        `.pipe(Effect.mapError(toStorageError("TaskService.listTasks")))
        return rows.map(mapTask)
      })

      const listAll = Effect.fn("TaskService.listAll")(function*(actor: ActorContext, filter?: ListAllTasksFilter) {
        const status = filter?.status ?? null
        const scope = filter?.scope ?? null
        const matterId = filter?.matterId ?? null
        const dueBefore = filter?.dueBefore ?? null
        let assigneeId: string | null = null
        if (filter?.assigneeIdOrHandle?.trim()) {
          const key = filter.assigneeIdOrHandle.trim()
          const rows = yield* sql<{ readonly id: string }>`
            SELECT id FROM users WHERE id = ${key} OR LOWER(handle) = ${key.toLowerCase()} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("TaskService.listAll.assignee")))
          assigneeId = rows[0]?.id ?? "none"
        }
        const actorFilter = actor.role === "owner" ? null : actor.userId

        const rows = yield* sql<TaskRow>`
          SELECT id, matter_id, scope, owner_id, priority, title, description, assignee_id, assigned_by, due_at, status, created_at, updated_at
          FROM tasks t
          WHERE (${status} IS NULL OR t.status = ${status})
            AND (${scope} IS NULL OR t.scope = ${scope})
            AND (${matterId} IS NULL OR t.matter_id = ${matterId})
            AND (${assigneeId} IS NULL OR t.assignee_id = ${assigneeId})
            AND (${dueBefore} IS NULL OR (t.due_at IS NOT NULL AND t.due_at <= ${dueBefore}))
            AND (
              ${actorFilter} IS NULL
              OR t.owner_id = ${actorFilter}
              OR t.assigned_by = ${actorFilter}
              OR t.assignee_id = ${actorFilter}
              OR (t.matter_id IS NOT NULL AND t.matter_id IN (
                SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}
              ))
            )
          ORDER BY CASE WHEN t.due_at IS NULL THEN 1 ELSE 0 END, t.due_at ASC, t.created_at ASC
        `.pipe(Effect.mapError(toStorageError("TaskService.listAll")))
        return rows.map(mapTask)
      })

      const getTodayQueue = Effect.fn("TaskService.getTodayQueue")(function*(actor: ActorContext) {
        const all = yield* listAll(actor)
        return all.filter((task) => task.status === "open" || task.status === "in_progress")
      })

      const countOpen = Effect.fn("TaskService.countOpen")(function*(actor: ActorContext) {
        const open = yield* getTodayQueue(actor)
        return open.length
      })

      const dueCalendarEntries = Effect.fn("TaskService.dueCalendarEntries")(function*(actor: ActorContext) {
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const rows = yield* sql<{
          readonly id: string
          readonly matter_id: string | null
          readonly title: string
          readonly due_at: string
          readonly status: string
        }>`
          SELECT t.id, t.matter_id, t.title, t.due_at, t.status
          FROM tasks t
          WHERE t.due_at IS NOT NULL AND t.status IN ('open', 'in_progress')
            AND (${actorFilter} IS NULL
              OR t.owner_id = ${actorFilter}
              OR t.assigned_by = ${actorFilter}
              OR t.assignee_id = ${actorFilter}
              OR (t.matter_id IS NOT NULL AND t.matter_id IN (
                SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}
              )))
          ORDER BY t.due_at ASC
        `.pipe(Effect.mapError(toStorageError("TaskService.dueCalendarEntries")))
        return rows.map((row) => ({
          id: row.id,
          matterId: row.matter_id,
          title: row.title,
          at: row.due_at,
          detail: row.status
        }))
      })

      return TaskService.of({
        assignTask,
        updateTaskStatus,
        rescheduleTask,
        listTasks,
        listAll,
        getTodayQueue,
        todayQueue: getTodayQueue,
        listForMatter: listTasks,
        countOpen,
        dueCalendarEntries
      })
    })
  )
}
