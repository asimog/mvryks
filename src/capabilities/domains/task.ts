/** Generated capability domain: Task. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { AssignTaskInputSchema, MatterIdInputSchema, TaskListOutputSchema, TaskStatusInputSchema, TaskRescheduleInputSchema, EmptyInputSchema } from "../schemas.ts";
import { Task } from "../../domain/models.ts";
import { TaskService } from "../../services/TaskService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Task
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "task.assign",
      category: "task",
      description: "Assign a task on an authorized Matter",
      inputSchema: AssignTaskInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task assign",
      desktopChannel: "mvryks:task:assign",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => {
      const assigneeIdOrHandle = input.assignee ?? input.assigneeIdOrHandle
      return TaskService.use((s) =>
        s.assignTask(requireActor(actor, "task.assign"), {
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          title: input.title,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle } : {}),
          ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {})
        })
      )
    }
  ),
  defineExecutable(
    {
      name: "task.list",
      category: "task",
      description: "List tasks on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task list",
      desktopChannel: "mvryks:task:list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => TaskService.use((s) => s.listTasks(requireActor(actor, "task.list"), input.matterId))
  ),
  defineExecutable(
    {
      name: "task.status",
      category: "task",
      description: "Update status of a task (open, in_progress, done, cancelled)",
      inputSchema: TaskStatusInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task status",
      desktopChannel: "mvryks:task:status",
      mcpTool: "task_update_status",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      TaskService.use((s) => s.updateTaskStatus(requireActor(actor, "task.status"), input.taskId, input.status))
  ),
  defineExecutable(
    {
      name: "task.reschedule",
      category: "task",
      description: "Reschedule or clear a task due date (assignor or owner only)",
      inputSchema: TaskRescheduleInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task reschedule",
      desktopChannel: "mvryks:task:reschedule",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      TaskService.use((s) => s.rescheduleTask(requireActor(actor, "task.reschedule"), input.taskId, input.dueAt))
  ),
  defineExecutable(
    {
      name: "task.today",
      category: "task",
      description: "List open and in-progress tasks visible to the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task today",
      mcpExposedByDefault: false
    },
    ({ actor }) => TaskService.use((s) => s.getTodayQueue(requireActor(actor, "task.today")))
  ),





];
