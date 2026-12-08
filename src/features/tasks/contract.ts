import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, MatterIdInputSchema } from "../../capabilities/schemas.ts"
import { AssignTaskInputSchema, TaskListAllInputSchema, TaskListOutputSchema, TaskRescheduleInputSchema, TaskStatusInputSchema } from "./schemas.ts"
import { Task } from "../../domain/models.ts"

export const capabilityNamespaces = ["task"] as const

export const taskListAllContract: CapabilityContract<typeof TaskListAllInputSchema, typeof TaskListOutputSchema> = {
      name: "task.listAll",
      category: "task",
      description: "List tasks across the firm with scope, assignee, status and due-date filters",
      inputSchema: TaskListAllInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task all",
      desktopChannel: "mvryks:task:listAll",
      mcpExposedByDefault: false
    }

export const taskAssignContract: CapabilityContract<typeof AssignTaskInputSchema, typeof Task> = {
      name: "task.assign",
      category: "task",
      description: "Assign a task on an authorized Matter",
      inputSchema: AssignTaskInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task assign",
      desktopChannel: "mvryks:task:assign",
      mcpExposedByDefault: true
    }

export const taskListContract: CapabilityContract<typeof MatterIdInputSchema, typeof TaskListOutputSchema> = {
      name: "task.list",
      category: "task",
      description: "List tasks on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task list",
      desktopChannel: "mvryks:task:list",
      mcpExposedByDefault: true
    }

export const taskStatusContract: CapabilityContract<typeof TaskStatusInputSchema, typeof Task> = {
      name: "task.status",
      category: "task",
      description: "Update status of a task (open, in_progress, done, cancelled)",
      inputSchema: TaskStatusInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task status",
      desktopChannel: "mvryks:task:status",
      mcpTool: "task_update_status",
      mcpExposedByDefault: true
    }

export const taskRescheduleContract: CapabilityContract<typeof TaskRescheduleInputSchema, typeof Task> = {
      name: "task.reschedule",
      category: "task",
      description: "Reschedule or clear a task due date (assignor or owner only)",
      inputSchema: TaskRescheduleInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task reschedule",
      desktopChannel: "mvryks:task:reschedule",
      mcpExposedByDefault: true
    }

export const taskTodayContract: CapabilityContract<typeof EmptyInputSchema, typeof TaskListOutputSchema> = {
      name: "task.today",
      category: "task",
      description: "List open and in-progress tasks visible to the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks task today",
      mcpExposedByDefault: false
    }

