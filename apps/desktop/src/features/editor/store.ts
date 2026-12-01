import { createStore, type Store } from "@mvryks/client-framework"
import type { OpenEditorSession } from "../../../shared/ipc"
import type { DesktopClient } from "../../client/commands"
import type { SessionModel } from "../../client/session"

export interface EditorState {
  readonly session: OpenEditorSession | null
  readonly dirty: boolean
  readonly saving: boolean
}

export interface EditorModel {
  readonly store: Store<EditorState>
  readonly openDocument: (documentId: string, readOnly: boolean) => Promise<void>
  readonly closeActiveSession: () => Promise<void>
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
    saving: false
  })

  const closeActiveSession = async () => {
    const current = store.getSnapshot().session
    if (!current) return
    store.setState({ session: null, dirty: false, saving: false })
    await client.editor.close({ token: current.token }).catch(() => undefined)
  }

  const openDocument = async (documentId: string, readOnly: boolean) => {
    const actor = session.store.getSnapshot().actor
    try {
      await closeActiveSession()
      const opened = await client.editor.open({ actor, documentId, readOnly })
      store.setState({ session: opened, dirty: false, saving: false })
      session.setRightTab("editor")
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
      store.setState((prev) => ({
        session:
          prev.session && prev.session.token === current.token
            ? { ...prev.session, latestVersion: saved, baseSha256: saved.sha256 }
            : prev.session,
        dirty: false,
        saving: false
      }))
      if (appState.activeMatterId && hooks?.onSaved) {
        await hooks.onSaved(appState.actor, appState.activeMatterId)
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
    setDirty: (dirty) => store.setState((prev) => ({ ...prev, dirty })),
    saveBytes
  }
}
