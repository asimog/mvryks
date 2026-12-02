import { useStore } from "@mvryks/client-framework"
import { useRef } from "react"
import { useDesktopRuntime } from "../../client/context"
import { Badge } from "../../shared/ui/Badge"
import { Button } from "../../shared/ui/Button"
import { EditorBridgeListener, postEditorSaveCommand } from "./bridge"

export function EditorPane() {
  const { editor, documents } = useDesktopRuntime()
  const { session, textDraft, dirty, saving } = useStore(editor.store)
  const frameRef = useRef<HTMLIFrameElement | null>(null)

  const canEdit = Boolean(session && !session.readOnly && (session.supportedModes ?? []).includes("edit"))
  const isPlainTextEditor = session?.adapterId === "mvryks.editor.plain-text"
  const isEuroOfficeEditor = session?.adapterId === "mvryks.editor.euro-office" || Boolean(session?.url)

  const saveCurrent = () => {
    if (!session || !canEdit) return
    if (isPlainTextEditor) {
      const encoded = new TextEncoder().encode(textDraft)
      const ab = new Uint8Array(encoded.byteLength)
      ab.set(encoded)
      void editor.saveBytes(session.token, ab.buffer)
      return
    }
    postEditorSaveCommand(frameRef.current, session.token)
  }

  return (
    <div className="flex flex-col gap-2 flex-1 min-h-0">
      <EditorBridgeListener editor={editor} activeToken={session?.token ?? null} />
      {!session ? (
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400">
          Open a writable document (<strong className="text-slate-200">Edit</strong>) from Files &amp; Documents.
          DOCX, XLSX, and PDF edits run in isolated Euro-Office; TXT, MD, JSON, and YAML edit in the lightweight text editor.
        </div>
      ) : (
        <div className="flex flex-col gap-2 flex-1 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/80 px-2.5 py-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
              <strong className="text-slate-100">{session.document.title}</strong>
              <Badge>v{session.latestVersion.versionNo}</Badge>
              <Badge tone={session.readOnly ? "warn" : "success"}>
                {session.readOnly ? "read-only" : "editing"}
              </Badge>
              {session.adapterId && <Badge tone="info">{session.adapterId}</Badge>}
              {dirty && <Badge tone="warn">unsaved</Badge>}
              {saving && <Badge tone="info">saving</Badge>}
            </div>
            <div className="flex items-center gap-1.5">
              {canEdit ? (
                <Button size="xs" variant="primary" disabled={saving} onClick={saveCurrent}>
                  Save version
                </Button>
              ) : (
                <Button size="xs" onClick={() => void documents.forkDocument(session.document.id)}>
                  Fork draft to edit
                </Button>
              )}
              <Button size="xs" onClick={() => void editor.closeActiveSession()}>
                Close
              </Button>
            </div>
          </div>

          {isPlainTextEditor ? (
            <textarea
              value={textDraft}
              readOnly={!canEdit}
              onChange={(event) => editor.setTextDraft(event.target.value)}
              className="flex-1 min-h-[280px] w-full rounded border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-blue-500/60 focus:outline-none"
            />
          ) : isEuroOfficeEditor && session.url ? (
            <iframe
              key={session.token}
              ref={frameRef}
              title={session.document.title}
              src={session.url}
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads"
              className="flex-1 min-h-[320px] w-full rounded border border-slate-800 bg-slate-950"
            />
          ) : (
            <div className="rounded border border-slate-800 bg-slate-950 p-4 text-xs text-slate-400">
              Session is open read-only; switch to the <strong className="text-slate-200">Viewer</strong> tab or fork a draft to edit.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
