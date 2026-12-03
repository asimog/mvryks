import { createStore, type Store } from "@mvryks/client-framework"
import type { TaskItem } from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface TasksState {
  readonly tasks: ReadonlyArray<TaskItem>
}

export interface TasksModel {
  readonly store: Store<TasksState>
  readonly setTasks: (tasks: ReadonlyArray<TaskItem>) => void
  readonly createTask: (input: {
    readonly title: string
    readonly matterId?: string
    readonly dueAt?: string
    readonly priority?: string
  }) => Promise<void>
  readonly updateTask: (taskId: string, status: string) => Promise<void>
}

export function createTasksModel(
  commands: DesktopCommands,
  session: SessionModel,
  hooks?: { readonly onMatterMutated?: (actor: string, matterId: string) => Promise<void> }
): TasksModel {
  const store = createStore<TasksState>({ tasks: [] })

  const createTask = async (input: {
    readonly title: string
    readonly matterId?: string
    readonly dueAt?: string
    readonly priority?: string
  }) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("task.assign", { actor: state.actor, ...input })
      await session.refreshCore(state.actor)
      if (state.activeMatterId && hooks?.onMatterMutated) {
        await hooks.onMatterMutated(state.actor, state.activeMatterId)
      }
    } catch (err) {
      session.setError(err)
    }
  }

  const updateTask = async (taskId: string, status: string) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("task.status", { actor: state.actor, taskId, status })
      await session.refreshCore(state.actor)
      if (state.activeMatterId && hooks?.onMatterMutated) {
        await hooks.onMatterMutated(state.actor, state.activeMatterId)
      }
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setTasks: (tasks) => store.setState({ tasks }),
    createTask,
    updateTask
  }
}
