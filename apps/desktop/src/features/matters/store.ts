import { createStore, type Store } from "@mvryks/client-framework"
import type { CalendarItem, LegalContext, MemoryItem, PartyItem, TaskItem } from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface MattersState {
  readonly matterTasks: ReadonlyArray<TaskItem>
  readonly matterParties: ReadonlyArray<PartyItem>
  readonly memory: ReadonlyArray<MemoryItem>
  readonly legalContext: LegalContext | null
  readonly agenda: ReadonlyArray<CalendarItem>
}

export interface MattersModel {
  readonly store: Store<MattersState>
  readonly setAgenda: (agenda: ReadonlyArray<CalendarItem>) => void
  readonly refresh: (actor: string, matterId: string) => Promise<void>
  readonly proposeSummary: () => Promise<void>
  readonly checkKnowledgeStatus: () => Promise<void>
}

export function createMattersModel(commands: DesktopCommands, session: SessionModel): MattersModel {
  const store = createStore<MattersState>({
    matterTasks: [],
    matterParties: [],
    memory: [],
    legalContext: null,
    agenda: []
  })

  const refresh = async (actor: string, matterId: string) => {
    try {
      const [matterTasks, matterParties, memory, legalContext] = await Promise.all([
        commands.call<ReadonlyArray<TaskItem>>("task.list", { actor, matterId }),
        commands.call<ReadonlyArray<PartyItem>>("party.list", { actor, matterId }),
        commands.call<ReadonlyArray<MemoryItem>>("memory.list", { actor, matterId }),
        commands.call<LegalContext>("matter.legalContext.get", { actor, matterId })
      ])
      store.setState((prev) => ({
        ...prev,
        matterTasks,
        matterParties,
        memory,
        legalContext
      }))
    } catch (err) {
      session.setError(err)
    }
  }

  const proposeSummary = async () => {
    const state = session.store.getSnapshot()
    if (!state.activeMatterId) return
    try {
      await commands.call("memory.propose", {
        actor: state.actor,
        scopeKind: "matter",
        matterId: state.activeMatterId,
        category: "summary",
        content: "CaseManager summary: review the current position and outstanding work."
      })
      await refresh(state.actor, state.activeMatterId)
    } catch (err) {
      session.setError(err)
    }
  }

  const checkKnowledgeStatus = async () => {
    const state = session.store.getSnapshot()
    if (!state.activeMatterId) return
    try {
      await commands.call("knowledge.status", { actor: state.actor, matterId: state.activeMatterId })
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setAgenda: (agenda) => store.setState((prev) => ({ ...prev, agenda })),
    refresh,
    proposeSummary,
    checkKnowledgeStatus
  }
}
