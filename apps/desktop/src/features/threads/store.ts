import { createStore, type Store } from "@mvryks/client-framework"
import type { ThreadItem } from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface ThreadsState {
  readonly threads: ReadonlyArray<ThreadItem>
}

export interface ThreadsModel {
  readonly store: Store<ThreadsState>
  readonly setThreads: (threads: ReadonlyArray<ThreadItem>) => void
  readonly createThread: (purpose: string) => Promise<void>
  readonly summarizeThread: (threadId: string, summary: string) => Promise<void>
}

export function createThreadsModel(commands: DesktopCommands, session: SessionModel): ThreadsModel {
  const store = createStore<ThreadsState>({ threads: [] })

  const createThread = async (purpose: string) => {
    const state = session.store.getSnapshot()
    const matterIds = state.scopeIds.length > 0 ? state.scopeIds : state.activeMatterId ? [state.activeMatterId] : []
    const scope = matterIds.length === 0 ? "global" : matterIds.length === 1 ? "single_matter" : "multi_matter"
    try {
      const thread = await commands.call<ThreadItem>("thread.create", {
        actor: state.actor,
        title: `${purpose} thread`,
        purpose,
        scope,
        matterIds
      })
      store.setState((prev) => ({ threads: [thread, ...prev.threads] }))
      session.setArea("threads")
    } catch (err) {
      session.setError(err)
    }
  }

  const summarizeThread = async (threadId: string, summary: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      const updated = await commands.call<ThreadItem>("thread.updateSummary", { actor, threadId, summary })
      store.setState((prev) => ({
        threads: prev.threads.map((thread) => (thread.id === updated.id ? updated : thread))
      }))
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setThreads: (threads) => store.setState({ threads }),
    createThread,
    summarizeThread
  }
}
