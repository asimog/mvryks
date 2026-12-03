import { createStore, type Store } from "@mvryks/client-framework"
import type { CalendarItem, LegalContext, MemoryItem, PartyItem, TaskItem } from "../../../shared/ipc"
import type { DesktopClient } from "../../client/desktop-client"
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

export function createMattersModel(client: DesktopClient, session: SessionModel): MattersModel {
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
        client.task.list({ actor, matterId }),
        client.party.list({ actor, matterId }),
        client.memory.list({ actor, matterId }),
        client.matter.legalContext({ actor, matterId })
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
      await client.memory.propose({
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
      await client.knowledge.status({ actor: state.actor, matterId: state.activeMatterId })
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
