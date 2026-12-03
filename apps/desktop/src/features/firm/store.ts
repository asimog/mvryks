import { createStore, type Store } from "@mvryks/client-framework"
import type { ClientItem, MatterInfo, PartyItem } from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface FirmState {
  readonly tab: string
  readonly clients: ReadonlyArray<ClientItem>
  readonly parties: ReadonlyArray<PartyItem>
}

export interface FirmModel {
  readonly store: Store<FirmState>
  readonly setTab: (tab: string) => void
  readonly refresh: (actor?: string) => Promise<void>
  readonly createClient: (name: string) => Promise<void>
  readonly createParty: (input: {
    readonly name: string
    readonly role: string
    readonly matterId?: string
    readonly email?: string
  }) => Promise<void>
  readonly createMatter: (title: string) => Promise<void>
}

export function createFirmModel(
  commands: DesktopCommands,
  session: SessionModel,
  hooks?: { readonly onMatterMutated?: (actor: string, matterId: string) => Promise<void> }
): FirmModel {
  const store = createStore<FirmState>({
    tab: "overview",
    clients: [],
    parties: []
  })

  const refresh = async (explicitActor?: string) => {
    const actor = explicitActor ?? session.store.getSnapshot().actor
    try {
      const [clients, parties] = await Promise.all([
        commands.call<ReadonlyArray<ClientItem>>("client.list", { actor }),
        commands.call<ReadonlyArray<PartyItem>>("party.list", { actor })
      ])
      store.setState((prev) => ({ ...prev, clients, parties }))
    } catch (err) {
      session.setError(err)
    }
  }

  const createClient = async (name: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      await commands.call("client.create", { actor, name })
      await refresh(actor)
    } catch (err) {
      session.setError(err)
    }
  }

  const createParty = async (input: {
    readonly name: string
    readonly role: string
    readonly matterId?: string
    readonly email?: string
  }) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("party.create", { actor: state.actor, ...input })
      await refresh(state.actor)
      if (state.activeMatterId && hooks?.onMatterMutated) {
        await hooks.onMatterMutated(state.actor, state.activeMatterId)
      }
    } catch (err) {
      session.setError(err)
    }
  }

  const createMatter = async (title: string) => {
    if (!title.trim()) return
    const actor = session.store.getSnapshot().actor
    try {
      const created = await commands.call<MatterInfo>("matter.open", { actor, title })
      await session.refreshCore(actor)
      await session.switchMatter(created.id)
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setTab: (tab) => store.setState((prev) => ({ ...prev, tab })),
    refresh,
    createClient,
    createParty,
    createMatter
  }
}
