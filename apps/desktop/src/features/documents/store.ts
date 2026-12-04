import { createStore, type Store } from "@mvryks/client-framework"
import type {
  DocItem,
  DocumentScopeSelection,
  MvryksBridge,
  DocVersionItem,
  DocumentAnchorItem,
  DocumentDiffItem,
  DocumentMergeItem
} from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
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
  readonly anchorReplyInputs: Readonly<Record<string, string>>
  readonly diff: DocumentDiffItem | null
  readonly merges: ReadonlyArray<DocumentMergeItem>
}

export interface DocumentsModel {
  readonly store: Store<DocumentsState>
  readonly setDocTitle: (title: string) => void
  readonly setAnchorQuoteInput: (quote: string) => void
  readonly setAnchorReplyInput: (anchorId: string, body: string) => void
  readonly clearHistory: () => void
  readonly clearDiff: () => void
  readonly refresh: (actor: string, scope: DocumentScopeSelection) => Promise<void>
  readonly createDraft: () => Promise<void>
  readonly importDocument: () => Promise<void>
  readonly showHistory: (documentId: string) => Promise<void>
  readonly exportPdf: (documentId: string) => Promise<void>
  readonly loadAnchors: (documentId: string) => Promise<void>
  readonly createAnchor: (documentId: string, overrideQuote?: string, locatorExtra?: Record<string, unknown>) => Promise<void>
  readonly replyToAnchor: (anchorId: string) => Promise<void>
  readonly resolveAnchor: (anchorId: string, resolved: boolean) => Promise<void>
  readonly compareDocument: (documentId: string, baseVersionNo?: number, targetVersionNo?: number) => Promise<void>
  readonly forkDocument: (documentId: string) => Promise<void>
  readonly proposeMerge: (sourceDocumentId: string, targetDocumentId: string) => Promise<void>
  readonly applyMerge: (mergeId: string, expectedTargetSha256: string) => Promise<void>
  readonly rejectMerge: (mergeId: string) => Promise<void>
}

export function createDocumentsModel(
  bridge: MvryksBridge,
  commands: DesktopCommands,
  session: SessionModel,
  hooks: { readonly openDocument: (documentId: string, readOnly: boolean, mode?: "view" | "edit") => Promise<void> }
): DocumentsModel {
  const store = createStore<DocumentsState>({
    docs: [],
    docTitle: "",
    history: null,
    selectedAnchorDocId: null,
    anchors: [],
    anchorQuoteInput: "",
    anchorReplyInputs: {},
    diff: null,
    merges: []
  })

  const currentScope = (): DocumentScopeSelection => {
    const state = session.store.getSnapshot()
    if (state.area === "firm") return { scopeKind: "firm" }
    if (state.area === "personal") return { scopeKind: "personal" }
    return {
      scopeKind: "matter",
      ...(state.activeMatterId !== null ? { matterId: state.activeMatterId } : {})
    }
  }

  const refresh = async (actor: string, scope: DocumentScopeSelection) => {
    try {
      const [docs, merges] = await Promise.all([
        commands.call<ReadonlyArray<DocItem>>("document.list", { actor, ...scope }),
        commands.call<ReadonlyArray<DocumentMergeItem>>("document.merge.list", { actor, ...scope }).catch(() => [])
      ])
      store.setState((prev) => ({ ...prev, docs, merges }))
    } catch (err) {
      session.setError(err)
    }
  }

  const createDraft = async () => {
    const state = session.store.getSnapshot()
    const scope = currentScope()
    if (scope.scopeKind === "matter" && scope.matterId === undefined) return
    const title = store.getSnapshot().docTitle.trim() || "New Draft"
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "draft"
    try {
      const result = await commands.call<{ readonly document: DocItem }>("document.register", {
        actor: state.actor,
        ...scope,
        relativePath: `Drafts/${slug}-${Date.now().toString(36)}.docx`,
        title,
        docType: "pleading",
        template: "docx"
      })
      store.setState((prev) => ({ ...prev, docTitle: "" }))
      await refresh(state.actor, scope)
      await hooks.openDocument(result.document.id, false, "edit")
    } catch (err) {
      session.setError(err)
    }
  }

  const importDocument = async () => {
    const state = session.store.getSnapshot()
    const scope = currentScope()
    if (scope.scopeKind === "matter" && scope.matterId === undefined) return
    try {
      const picked = await bridge.pickDocumentFile()
      if (!picked) return
      const fileName = picked.fileName || "document.docx"
      const isPdf = fileName.toLowerCase().endsWith(".pdf")
      const result = await commands.call<{ readonly document: DocItem }>("document.register", {
        actor: state.actor,
        ...scope,
        relativePath: `${isPdf ? "Orders" : "Drafts"}/${fileName}`,
        title: fileName,
        docType: isPdf ? "order" : "pleading",
        bytesBase64: picked.bytesBase64
      })
      await refresh(state.actor, scope)
      await hooks.openDocument(result.document.id, isPdf, isPdf ? "view" : "edit")
    } catch (err) {
      session.setError(err)
    }
  }

  const showHistory = async (documentId: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      const history = await commands.call<DocumentHistoryView>("document.history", { actor, documentId })
      store.setState((prev) => ({ ...prev, history }))
    } catch (err) {
      session.setError(err)
    }
  }

  const exportPdf = async (documentId: string) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("document.exportPdf", { actor: state.actor, documentId })
      await refresh(state.actor, currentScope())
    } catch (err) {
      session.setError(err)
    }
  }

  const loadAnchors = async (documentId: string) => {
    const actor = session.store.getSnapshot().actor
    try {
      const anchors = await commands.call<ReadonlyArray<DocumentAnchorItem>>("document.anchor.list", { actor, documentId })
      store.setState((prev) => ({ ...prev, selectedAnchorDocId: documentId, anchors }))
    } catch (err) {
      session.setError(err)
    }
  }

  const createAnchor = async (
    documentId: string,
    overrideQuote?: string,
    locatorExtra?: Record<string, unknown>
  ) => {
    const actor = session.store.getSnapshot().actor
    const quote = (overrideQuote ?? store.getSnapshot().anchorQuoteInput).trim()
    if (!quote) return
    try {
      await commands.call("document.anchor.create", {
        actor,
        documentId,
        kind: locatorExtra?.pageNumber !== undefined ? "page_region" : "text_range",
        locator: { quote, ...locatorExtra },
        quote,
        title: quote.slice(0, 40)
      })
      if (overrideQuote === undefined) {
        store.setState((prev) => ({ ...prev, anchorQuoteInput: "" }))
      }
      await loadAnchors(documentId)
    } catch (err) {
      session.setError(err)
    }
  }

  const replyToAnchor = async (anchorId: string) => {
    const state = store.getSnapshot()
    const body = (state.anchorReplyInputs[anchorId] ?? "").trim()
    if (!body) return
    const actor = session.store.getSnapshot().actor
    try {
      await commands.call("document.anchor.reply", { actor, anchorId, body })
      store.setState((prev) => ({
        ...prev,
        anchorReplyInputs: { ...prev.anchorReplyInputs, [anchorId]: "" }
      }))
      if (state.selectedAnchorDocId) await loadAnchors(state.selectedAnchorDocId)
    } catch (err) {
      session.setError(err)
    }
  }

  const resolveAnchor = async (anchorId: string, resolved: boolean) => {
    const actor = session.store.getSnapshot().actor
    const docId = store.getSnapshot().selectedAnchorDocId
    try {
      await commands.call("document.anchor.resolve", { actor, anchorId, resolved })
      if (docId) await loadAnchors(docId)
    } catch (err) {
      session.setError(err)
    }
  }

  const compareDocument = async (documentId: string, baseVersionNo?: number, targetVersionNo?: number) => {
    const actor = session.store.getSnapshot().actor
    try {
      const diff = await commands.call<DocumentDiffItem>("document.diff", {
        actor,
        documentId,
        ...(baseVersionNo !== undefined ? { baseVersionNo } : {}),
        ...(targetVersionNo !== undefined ? { targetVersionNo } : {})
      })
      store.setState((prev) => ({ ...prev, diff }))
    } catch (err) {
      session.setError(err)
    }
  }

  const forkDocument = async (documentId: string) => {
    const state = session.store.getSnapshot()
    const source = store.getSnapshot().docs.find((d) => d.id === documentId)
    if (!source) return
    const extIdx = source.relativePath.lastIndexOf(".")
    const base = extIdx > 0 ? source.relativePath.slice(0, extIdx) : source.relativePath
    const ext = extIdx > 0 ? source.relativePath.slice(extIdx) : ".docx"
    try {
      const forked = await commands.call<{ readonly document: DocItem }>("document.fork", {
        actor: state.actor,
        documentId,
        relativePath: `${base}.fork-${Date.now().toString(36)}${ext}`,
        title: `${source.title} (Fork)`
      })
      await refresh(state.actor, currentScope())
      await hooks.openDocument(forked.document.id, false, "edit")
    } catch (err) {
      session.setError(err)
    }
  }

  const proposeMerge = async (sourceDocumentId: string, targetDocumentId: string) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("document.proposeMerge", {
        actor: state.actor,
        sourceDocumentId,
        targetDocumentId,
        summary: "Proposed working draft merge"
      })
      await refresh(state.actor, currentScope())
    } catch (err) {
      session.setError(err)
    }
  }

  const applyMerge = async (mergeId: string, expectedTargetSha256: string) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("document.applyMerge", {
        actor: state.actor,
        mergeId,
        expectedTargetSha256
      })
      await refresh(state.actor, currentScope())
    } catch (err) {
      session.setError(err)
    }
  }

  const rejectMerge = async (mergeId: string) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("document.merge.reject", {
        actor: state.actor,
        mergeId,
        reason: "Rejected from desktop workspace"
      })
      await refresh(state.actor, currentScope())
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    setDocTitle: (docTitle) => store.setState((prev) => ({ ...prev, docTitle })),
    setAnchorQuoteInput: (anchorQuoteInput) => store.setState((prev) => ({ ...prev, anchorQuoteInput })),
    setAnchorReplyInput: (anchorId, body) =>
      store.setState((prev) => ({
        ...prev,
        anchorReplyInputs: { ...prev.anchorReplyInputs, [anchorId]: body }
      })),
    clearHistory: () => store.setState((prev) => ({ ...prev, history: null, selectedAnchorDocId: null, anchors: [], diff: null })),
    clearDiff: () => store.setState((prev) => ({ ...prev, diff: null })),
    refresh,
    createDraft,
    importDocument,
    showHistory,
    exportPdf,
    loadAnchors,
    createAnchor,
    replyToAnchor,
    resolveAnchor,
    compareDocument,
    forkDocument,
    proposeMerge,
    applyMerge,
    rejectMerge
  }
}
