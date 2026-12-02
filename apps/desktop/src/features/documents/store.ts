import { createStore, type Store } from "@mvryks/client-framework"
import type { DocItem, DocVersionItem, DocumentAnchorItem } from "../../../shared/ipc"
import type { DesktopClient } from "../../client/commands"
import type { SessionModel } from "../../client/session"

export interface DocumentHistoryView {
  readonly document: DocItem
  readonly versions: ReadonlyArray<DocVersionItem>
}

export interface DocumentsState {
  readonly docs: ReadonlyArray<DocItem>
  readonly docTitle: string
  readonly history: DocumentHistoryView | null
  readonly selectedAnchorDocId: string | null
  readonly anchors: ReadonlyArray<DocumentAnchorItem>
  readonly anchorQuoteInput: string
}

export interface DocumentsModel {
  readonly store: Store<DocumentsState>
  readonly setDocTitle: (title: string) => void
  readonly setAnchorQuoteInput: (quote: string) => void
  readonly clearHistory: () => void
  readonly refresh: (actor: string, matterId: string) => Promise<void>
  readonly createDraft: () => Promise<void>
  readonly importDocument: () => Promise<void>
  readonly showHistory: (documentId: string) => Promise<void>
  readonly exportPdf: (documentId: string) => Promise<void>
  readonly loadAnchors: (documentId: string) => Promise<void>
  readonly createAnchor: (documentId: string) => Promise<void>
  readonly resolveAnchor: (anchorId: string, resolved: boolean) => Promise<void>
}

export function createDocumentsModel(
  client: DesktopClient,
  session: SessionModel,
  hooks: { readonly openDocument: (documentId: string, readOnly: boolean) => Promise<void> }
): DocumentsModel {
  const store = createStore<DocumentsState>({
    docs: [],
    docTitle: "",
    history: null,
    selectedAnchorDocId: null,
    anchors: [],
    anchorQuoteInput: ""
  })

  const refresh = async (actor: string, matterId: string) => {
    try {
      const docs = await client.document.list({ actor, matterId })
      store.setState((prev) => ({ ...prev, docs }))
    } catch (err) {
      session.setError(err)
    }
  }

  const createDraft = async () => {
    const state = session.store.getSnapshot()
    if (!state.activeMatterId) return
    const title = store.getSnapshot().docTitle.trim() || "New Draft"
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "draft"
    try {
      const result = await client.document.register({
        actor: state.actor,
        matterId: state.activeMatterId,
        relativePath: `Drafts/${slug}-${Date.now().toString(36)}.docx`,
        title,
        docType: "pleading",
        template: "docx"
      })
      store.setState((prev) => ({ ...prev, docTitle: "" }))
      await refresh(state.actor, state.activeMatterId)
      await hooks.openDocument(result.document.id, false)
    } catch (err) {
      session.setError(err)
    }
  }

  const importDocument = async () => {
    const state = session.store.getSnapshot()
    if (!state.activeMatterId) return
    try {
      const picked = await client.document.pickFile()
      if (!picked) return
      const fileName = picked.fileName || "document.docx"
      const isPdf = fileName.toLowerCase().endsWith(".pdf")
      const result = await client.document.register({
        actor: state.actor,
        matterId: state.activeMatterId,
        relativePath: `${isPdf ? "Orders" : "Drafts"}/${fileName}`,
        title: fileName,
        docType: isPdf ? "order" : "pleading",
        bytesBase64: picked.bytesBase64
      })
      await refresh(state.actor, state.activeMatterId)
      await hooks.openDocument(result.document.id, isPdf)
    } catch (err) {
      session.setError(err)
    }
  }

  const showHistory = async (documentId: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      const history = await client.document.history({ actor, documentId })
      store.setState((prev) => ({ ...prev, history }))
    } catch (err) {
      session.setError(err)
    }
  }

  const exportPdf = async (documentId: string) => {
    const state = session.store.getSnapshot()
    try {
      await client.document.exportPdf({ actor: state.actor, documentId })
      if (state.activeMatterId) await refresh(state.actor, state.activeMatterId)
    } catch (err) {
      session.setError(err)
    }
  }

  const loadAnchors = async (documentId: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      const anchors = await client.document.anchorList({ actor, documentId })
      store.setState((prev) => ({ ...prev, selectedAnchorDocId: documentId, anchors }))
    } catch (err) {
      session.setError(err)
    }
  }

  const createAnchor = async (documentId: string) => {
    const actor = session.store.getSnapshot().actor
    const quote = store.getSnapshot().anchorQuoteInput.trim()
    if (!quote) return
    try {
      await client.document.anchorCreate({
        actor,
        documentId,
        kind: "text_range",
        locator: { quote },
        quote,
        title: quote.slice(0, 40)
      })
      store.setState((prev) => ({ ...prev, anchorQuoteInput: "" }))
      await loadAnchors(documentId)
    } catch (err) {
      session.setError(err)
    }
  }

  const resolveAnchor = async (anchorId: string, resolved: boolean) => {
    const actor = session.store.getSnapshot().actor
    const docId = store.getSnapshot().selectedAnchorDocId
    try {
      await client.document.anchorResolve({ actor, anchorId, resolved })
      if (docId) await loadAnchors(docId)
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setDocTitle: (docTitle) => store.setState((prev) => ({ ...prev, docTitle })),
    setAnchorQuoteInput: (anchorQuoteInput) => store.setState((prev) => ({ ...prev, anchorQuoteInput })),
    clearHistory: () => store.setState((prev) => ({ ...prev, history: null, selectedAnchorDocId: null, anchors: [] })),
    refresh,
    createDraft,
    importDocument,
    showHistory,
    exportPdf,
    loadAnchors,
    createAnchor,
    resolveAnchor
  }
}
