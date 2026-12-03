import { createStore, type Store } from "@mvryks/client-framework"
import type { ProviderCredentialItem } from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface SettingsState {
  readonly extensions: ReadonlyArray<Record<string, unknown>>
  readonly providerId: string
  readonly apiKey: string
  readonly providerStatus: string | null
  readonly sharedAgentDir: string | null
  readonly credentials: ReadonlyArray<ProviderCredentialItem>
}

export interface SettingsModel {
  readonly store: Store<SettingsState>
  readonly setProviderId: (providerId: string) => void
  readonly setApiKey: (apiKey: string) => void
  readonly refreshExtensions: (actor?: string) => Promise<void>
  readonly refreshProviders: () => Promise<void>
  readonly saveProvider: () => Promise<void>
  readonly removeProvider: (id: string) => Promise<void>
}

export function createSettingsModel(commands: DesktopCommands, session: SessionModel): SettingsModel {
  const store = createStore<SettingsState>({
    extensions: [],
    providerId: "anthropic",
    apiKey: "",
    providerStatus: null,
    sharedAgentDir: null,
    credentials: []
  })

  const refreshExtensions = async (explicitActor?: string) => {
    const actor = explicitActor ?? session.store.getSnapshot().actor
    try {
      const extensions = await commands.call<ReadonlyArray<Record<string, unknown>>>("extension.list", { actor })
      store.setState((prev) => ({ ...prev, extensions }))
    } catch (err) {
      session.setError(err)
    }
  }

  const refreshProviders = async () => {
    try {
      const result = await commands.empty<{ readonly sharedAgentDir: string; readonly credentials: ReadonlyArray<ProviderCredentialItem> }>("provider.credentials.list")
      store.setState((prev) => ({
        ...prev,
        sharedAgentDir: result.sharedAgentDir,
        credentials: result.credentials
      }))
    } catch (err) {
      session.setError(err)
    }
  }

  const saveProvider = async () => {
    const actor = session.store.getSnapshot().actor
    const { providerId, apiKey } = store.getSnapshot()
    try {
      await commands.call("provider.credentials.set", { actor, providerId, apiKey })
      store.setState((prev) => ({
        ...prev,
        apiKey: "",
        providerStatus: `Saved shared API key for ${providerId}`
      }))
      await refreshProviders()
    } catch (err) {
      session.setError(err)
    }
  }

  const removeProvider = async (id: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      await commands.call("provider.credentials.remove", { actor, providerId: id })
      await refreshProviders()
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setProviderId: (providerId) => store.setState((prev) => ({ ...prev, providerId })),
    setApiKey: (apiKey) => store.setState((prev) => ({ ...prev, apiKey })),
    refreshExtensions,
    refreshProviders,
    saveProvider,
    removeProvider
  }
}
