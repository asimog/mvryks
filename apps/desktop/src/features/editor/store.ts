import { createStore, type Store } from "@mvryks/client-framework"
import type { EditorAdapterItem, EditorRefItem, OpenEditorSession } from "../../../shared/ipc"
import type { DesktopClient } from "../../client/commands"
import type { SessionModel } from "../../client/session"

export interface EditorState {
  readonly session: OpenEditorSession | null
  readonly dirty: boolean
  readonly saving: boolean
  readonly adapters: ReadonlyArray<EditorAdapterItem>
}

export interface EditorModel {
  readonly store: Store<EditorState>
  readonly openDocument: (documentId: string, readOnly: boolean) => Promise<void>
  readonly closeActiveSession: () => Promise<void>
  readonly refreshAdapters: (actor: string) => Promise<void>
  readonly setDirty: (dirty: boolean) => void
  readonly saveBytes: (docToken: string, buffer: ArrayBuffer) => Promise<{ readonly ok: true; readonly result: unknown } | { readonly ok: false; readonly error: string }>
}

export function createEditorModel(
  client: DesktopClient,
  session: SessionModel,
  hooks?: { readonly onSaved?: (actor: string, matterId: string) => Promise<void> }
): EditorModel {
  const store = createStore<EditorState>({
    session: null,
    dirty: false,
    saving: false,
    adapters: []
  })

  const buildEditorRef = (opened: OpenEditorSession): EditorRefItem => ({
    documentId: opened.document.id,
    title: opened.document.title,
    versionNo: opened.latestVersion.versionNo,
    baseSha256: opened.baseSha256,
    ...(opened.adapterId ? { adapterId: opened.adapterId } : {}),
    readOnly: opened.readOnly
  })

  const refreshAdapters = async (actor: string) => {
    try {
      const adapters = await client.editor.adapters({ actor })
      store.setState((prev) => ({ ...prev, adapters }))
    } catch {
      // Optional metadata refresh
    }
  }

  const closeActiveSession = async () => {
    const current = store.getSnapshot().session
    if (!current) return
    const activeMatterId = session.store.getSnapshot().activeMatterId
    store.setState((prev) => ({ ...prev, session: null, dirty: false, saving: false }))
    await client.editor.close({ token: current.token }).catch(() => undefined)
    if (activeMatterId) {
      await session.persistEditorRefs(activeMatterId, []).catch(() => undefined)
    }
  }

  const openDocument = async (documentId: string, readOnly: boolean) => {
    const appState = session.store.getSnapshot()
    try {
      await closeActiveSession()
      const opened = await client.editor.open({ actor: appState.actor, documentId, readOnly })
      store.setState((prev) => ({ ...prev, session: opened, dirty: false, saving: false }))
      session.setRightTab("editor")
      if (appState.activeMatterId) {
        await session.persistEditorRefs(appState.activeMatterId, [buildEditorRef(opened)])
      }
    } catch (err) {
      session.setError(err)
    }
  }

  const saveBytes = async (docToken: string, buffer: ArrayBuffer) => {
    const current = store.getSnapshot().session
    if (!current || current.token !== docToken) {
      return { ok: false as const, error: "No active editor session" }
    }
    const appState = session.store.getSnapshot()
    store.setState((prev) => ({ ...prev, saving: true }))
    try {
      const saved = await client.editor.save({
        token: current.token,
        actor: appState.actor,
        documentId: current.document.id,
        expectedSha256: current.baseSha256,
        bytes: new Uint8Array(buffer)
      })
      const nextOpened: OpenEditorSession = {
        ...current,
        latestVersion: saved,
        baseSha256: saved.sha256
      }
      store.setState((prev) => ({
        ...prev,
        session:
          prev.session && prev.session.token === current.token
            ? nextOpened
            : prev.session,
        dirty: false,
        saving: false
      }))
      if (appState.activeMatterId) {
        await session.persistEditorRefs(appState.activeMatterId, [buildEditorRef(nextOpened)])
        if (hooks?.onSaved) {
          await hooks.onSaved(appState.actor, appState.activeMatterId)
        }
      }
      return { ok: true as const, result: saved }
    } catch (err) {
      store.setState((prev) => ({ ...prev, saving: false }))
      session.setError(err)
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) }
    }
  }

  return {
    store,
    openDocument,
    closeActiveSession,
    refreshAdapters,
    setDirty: (dirty) => store.setState((prev) => ({ ...prev, dirty })),
    saveBytes
  }
}
