import { createStore, type Store } from "@mvryks/client-framework"
import type {
  DocumentScopeSelection,
  EditorAdapterItem,
  EditorRefItem,
  MvryksBridge,
  OpenEditorSession
} from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface PdfRenderedTextItem {
  readonly str: string
  readonly xPct: number
  readonly yPct: number
  readonly heightPx: number
}

export interface PdfRenderedPage {
  readonly pageNumber: number
  readonly width: number
  readonly height: number
  readonly imageDataUrl?: string
  readonly text: string
  readonly items: ReadonlyArray<PdfRenderedTextItem>
}

export type ViewerPayload =
  | {
      readonly kind: "pdf"
      readonly title: string
      readonly sourceUrl?: string
      readonly documentId?: string
      readonly versionNo?: number
      readonly sha256?: string
      readonly pages: ReadonlyArray<PdfRenderedPage>
    }
  | {
      readonly kind: "docx"
      readonly title: string
      readonly documentId: string
      readonly versionNo: number
      readonly sha256: string
      readonly html: string
    }
  | {
      readonly kind: "cell"
      readonly title: string
      readonly documentId: string
      readonly versionNo: number
      readonly sha256: string
      readonly sheets: ReadonlyArray<{
        readonly name: string
        readonly rows: ReadonlyArray<ReadonlyArray<string>>
      }>
    }
  | {
      readonly kind: "text"
      readonly title: string
      readonly documentId: string
      readonly versionNo: number
      readonly sha256: string
      readonly text: string
    }

export interface EditorState {
  readonly session: OpenEditorSession | null
  readonly viewerPayload: ViewerPayload | null
  readonly textDraft: string
  readonly dirty: boolean
  readonly saving: boolean
  readonly adapters: ReadonlyArray<EditorAdapterItem>
}

export interface EditorModel {
  readonly store: Store<EditorState>
  readonly openDocument: (
    documentId: string,
    readOnly: boolean,
    mode?: "view" | "edit",
    approvalId?: string
  ) => Promise<void>
  readonly openBrowserPdf: (url: string) => Promise<void>
  readonly closeActiveSession: () => Promise<void>
  readonly refreshAdapters: (actor: string) => Promise<void>
  readonly setDirty: (dirty: boolean) => void
  readonly setTextDraft: (text: string) => void
  readonly saveBytes: (
    docToken: string,
    buffer: ArrayBuffer,
    approvalId?: string
  ) => Promise<{ readonly ok: true; readonly result: unknown } | { readonly ok: false; readonly error: string }>
}

const toExactArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

async function decodePdfForViewer(
  bytes: Uint8Array,
  meta: {
    readonly title: string
    readonly sourceUrl?: string
    readonly documentId?: string
    readonly versionNo?: number
    readonly sha256?: string
  }
): Promise<ViewerPayload> {
  const pdfjs = await import("pdfjs-dist")
  try {
    const workerMod = await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
    if (workerMod.default && pdfjs.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default
    }
  } catch {
    // Fallback cleanly in non-worker test environments
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 })
  const pdfDoc = await loadingTask.promise
  try {
    const canCanvas =
      typeof document !== "undefined" &&
      typeof HTMLCanvasElement !== "undefined" &&
      Boolean(document.createElement("canvas").getContext?.("2d"))
    const pages: Array<PdfRenderedPage> = []
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
      const page = await pdfDoc.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 1.25 })
      let imageDataUrl: string | undefined
      if (canCanvas) {
        const canvas = document.createElement("canvas")
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        const ctx = canvas.getContext("2d")
        if (ctx) {
          await page.render({ canvas, canvasContext: ctx, viewport }).promise
          imageDataUrl = canvas.toDataURL("image/png")
        }
      }
      const textContent = await page.getTextContent()
      const items: Array<PdfRenderedTextItem> = []
      const textParts: Array<string> = []
      for (const rawItem of textContent.items) {
        if (typeof rawItem !== "object" || rawItem === null || !("str" in rawItem)) continue
        const item = rawItem as { readonly str: string; readonly transform?: ReadonlyArray<number>; readonly height?: number }
        if (!item.str) continue
        textParts.push(item.str)
        const tx = item.transform?.[4] ?? 0
        const ty = item.transform?.[5] ?? 0
        const [vx, vy] = viewport.convertToViewportPoint(tx, ty)
        const heightPx = Math.max(10, (item.height ?? 12) * viewport.scale)
        items.push({
          str: item.str,
          xPct: Math.max(0, Math.min(98, (vx / viewport.width) * 100)),
          yPct: Math.max(0, Math.min(98, ((vy - heightPx) / viewport.height) * 100)),
          heightPx
        })
      }
      pages.push({
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        ...(imageDataUrl !== undefined ? { imageDataUrl } : {}),
        text: textParts.join(" "),
        items
      })
    }
    return {
      kind: "pdf",
      title: meta.title,
      ...(meta.sourceUrl !== undefined ? { sourceUrl: meta.sourceUrl } : {}),
      ...(meta.documentId !== undefined ? { documentId: meta.documentId } : {}),
      ...(meta.versionNo !== undefined ? { versionNo: meta.versionNo } : {}),
      ...(meta.sha256 !== undefined ? { sha256: meta.sha256 } : {}),
      pages
    }
  } finally {
    await pdfDoc.cleanup()
    await loadingTask.destroy()
  }
}

async function decodeViewerPayload(opened: OpenEditorSession, bytes: Uint8Array): Promise<ViewerPayload> {
  const baseMeta = {
    title: opened.document.title,
    documentId: opened.document.id,
    versionNo: opened.latestVersion.versionNo,
    sha256: opened.baseSha256
  }
  if (opened.kind === "pdf") {
    try {
      return await decodePdfForViewer(bytes, baseMeta)
    } catch {
      return {
        kind: "pdf",
        ...baseMeta,
        pages: [
          {
            pageNumber: 1,
            width: 612,
            height: 792,
            text: new TextDecoder().decode(bytes),
            items: []
          }
        ]
      }
    }
  }
  if (opened.kind === "word") {
    try {
      const mammoth = await import("mammoth/mammoth.browser")
      const res = await mammoth.convertToHtml({ arrayBuffer: toExactArrayBuffer(bytes) })
      return {
        kind: "docx",
        ...baseMeta,
        html: res.value || "<p>Empty DOCX document</p>"
      }
    } catch {
      return {
        kind: "text",
        ...baseMeta,
        text: new TextDecoder().decode(bytes)
      }
    }
  }
  if (opened.kind === "cell") {
    try {
      const mod = await import("read-excel-file/browser")
      const readXlsx = mod.default
      const ab = toExactArrayBuffer(bytes)
      const parsedSheets = await readXlsx(ab)
      const sheets = parsedSheets.slice(0, 6).map((parsed) => ({
        name: parsed.sheet,
        rows: parsed.data.map((row) =>
          row.map((cell) => (cell === null || cell === undefined ? "" : String(cell)))
        )
      }))
      return { kind: "cell", ...baseMeta, sheets }
    } catch {
      return {
        kind: "text",
        ...baseMeta,
        text: new TextDecoder().decode(bytes)
      }
    }
  }
  return {
    kind: "text",
    ...baseMeta,
    text: new TextDecoder().decode(bytes)
  }
}

export function createEditorModel(
  bridge: MvryksBridge,
  commands: DesktopCommands,
  session: SessionModel,
  hooks?: { readonly onSaved?: (actor: string, scope: DocumentScopeSelection) => Promise<void> }
): EditorModel {
  const store = createStore<EditorState>({
    session: null,
    viewerPayload: null,
    textDraft: "",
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
      const adapters = await commands.call<ReadonlyArray<EditorAdapterItem>>("editor.adapters", { actor })
      store.setState((prev) => ({ ...prev, adapters }))
    } catch {
      // Optional metadata refresh
    }
  }

  const closeActiveSession = async () => {
    const current = store.getSnapshot().session
    store.setState((prev) => ({
      ...prev,
      session: null,
      viewerPayload: null,
      textDraft: "",
      dirty: false,
      saving: false
    }))
    if (!current) return
    const activeMatterId = session.store.getSnapshot().activeMatterId
    await bridge.closeEditor({ token: current.token }).catch(() => undefined)
    if (activeMatterId) {
      await session.persistEditorRefs(activeMatterId, []).catch(() => undefined)
    }
  }

  const openDocument = async (
    documentId: string,
    readOnly: boolean,
    mode?: "view" | "edit",
    approvalId?: string
  ) => {
    const appState = session.store.getSnapshot()
    try {
      await closeActiveSession()
      const resolvedMode: "view" | "edit" = mode ?? (readOnly ? "view" : "edit")
      const opened = await bridge.openEditor({
        actor: appState.actor,
        documentId,
        readOnly,
        mode: resolvedMode,
        ...(approvalId !== undefined ? { approvalId } : {})
      })

      const isViewMode = opened.readOnly || resolvedMode === "view" || opened.adapterId?.startsWith("mvryks.viewer.")
      let viewerPayload: ViewerPayload | null = null
      let textDraft = ""
      if (isViewMode) {
        const bytes = await bridge.getEditorBinary({ token: opened.token })
        viewerPayload = await decodeViewerPayload(opened, bytes)
      } else if (opened.adapterId === "mvryks.editor.plain-text") {
        const bytes = await bridge.getEditorBinary({ token: opened.token })
        textDraft = new TextDecoder().decode(bytes)
      }

      store.setState((prev) => ({
        ...prev,
        session: opened,
        viewerPayload,
        textDraft,
        dirty: false,
        saving: false
      }))
      session.setRightTab(isViewMode ? "viewer" : "editor")
      if (appState.activeMatterId) {
        await session.persistEditorRefs(appState.activeMatterId, [buildEditorRef(opened)])
      }
    } catch (err) {
      session.setError(err)
    }
  }

  const openBrowserPdf = async (url: string) => {
    const trimmed = url.trim()
    if (!trimmed) return
    try {
      await closeActiveSession()
      const fetched = bridge.fetchUrlBytes
        ? await bridge.fetchUrlBytes({ url: trimmed })
        : await fetch(trimmed).then(async (res) => {
            if (!res.ok) throw new Error(`Failed to fetch URL (${res.status})`)
            const contentType = res.headers.get("content-type") ?? "application/octet-stream"
            const ab = await res.arrayBuffer()
            return { contentType, bytes: new Uint8Array(ab) }
          })
      const title = trimmed.split("/").pop()?.split("?")[0] || "Browser PDF"
      const viewerPayload = await decodePdfForViewer(fetched.bytes, { title, sourceUrl: trimmed })
      store.setState((prev) => ({
        ...prev,
        session: null,
        viewerPayload,
        textDraft: "",
        dirty: false,
        saving: false
      }))
      session.setRightTab("viewer")
    } catch (err) {
      session.setError(err)
    }
  }

  const saveBytes = async (docToken: string, buffer: ArrayBuffer, approvalId?: string) => {
    const current = store.getSnapshot().session
    if (!current || current.token !== docToken) {
      return { ok: false as const, error: "No active editor session" }
    }
    const appState = session.store.getSnapshot()
    store.setState((prev) => ({ ...prev, saving: true }))
    try {
      const saved = await bridge.saveEditor({
        token: current.token,
        actor: appState.actor,
        documentId: current.document.id,
        expectedSha256: current.baseSha256,
        bytes: new Uint8Array(buffer),
        ...(approvalId !== undefined ? { approvalId } : {})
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
      }
      if (hooks?.onSaved) {
        const scope: DocumentScopeSelection =
          appState.area === "firm"
            ? { scopeKind: "firm" }
            : appState.area === "personal"
              ? { scopeKind: "personal" }
              : {
                  scopeKind: "matter",
                  ...(appState.activeMatterId !== null ? { matterId: appState.activeMatterId } : {})
                }
        await hooks.onSaved(appState.actor, scope)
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
    openBrowserPdf,
    closeActiveSession,
    refreshAdapters,
    setDirty: (dirty) => store.setState((prev) => ({ ...prev, dirty })),
    setTextDraft: (textDraft) => store.setState((prev) => ({ ...prev, textDraft, dirty: true })),
    saveBytes
  }
}
