import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { taskListAllContract, taskAssignContract, taskListContract, taskStatusContract, taskRescheduleContract, taskTodayContract } from "./contract.ts"
import { TaskService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(taskListAllContract, ({ input, actor }) =>
      TaskService.use((s) =>
        s.listAll(requireActor(actor, "task.listAll"), {
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.scope !== undefined ? { scope: input.scope } : {}),
          ...(input.assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle: input.assigneeIdOrHandle } : {}),
          ...(input.dueBefore !== undefined ? { dueBefore: input.dueBefore } : {})
        })
      )),
  defineExecutable(taskAssignContract, ({ input, actor }) => {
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
    }),
  defineExecutable(taskListContract, ({ input, actor }) => TaskService.use((s) => s.listTasks(requireActor(actor, "task.list"), input.matterId))),
  defineExecutable(taskStatusContract, ({ input, actor }) =>
      TaskService.use((s) => s.updateTaskStatus(requireActor(actor, "task.status"), input.taskId, input.status))),
  defineExecutable(taskRescheduleContract, ({ input, actor }) =>
      TaskService.use((s) => s.rescheduleTask(requireActor(actor, "task.reschedule"), input.taskId, input.dueAt))),
  defineExecutable(taskTodayContract, ({ actor }) => TaskService.use((s) => s.getTodayQueue(requireActor(actor, "task.today")))),
]

