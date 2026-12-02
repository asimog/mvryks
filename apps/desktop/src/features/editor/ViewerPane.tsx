import { useStore } from "@mvryks/client-framework"
import { useState } from "react"
import { useDesktopRuntime } from "../../client/context"
import { Badge } from "../../shared/ui/Badge"
import { Button } from "../../shared/ui/Button"

export function ViewerPane() {
  const { editor, documents, session } = useDesktopRuntime()
  const { session: activeSession, viewerPayload } = useStore(editor.store)
  const { anchors } = useStore(documents.store)
  const [selectedQuote, setSelectedQuote] = useState("")
  const [selectedPage, setSelectedPage] = useState<number | undefined>(undefined)
  const [sheetIdx, setSheetIdx] = useState(0)

  if (!viewerPayload) {
    return (
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400">
        Select <strong className="text-slate-200">View</strong> on any document (PDF, DOCX, XLSX, or text), or click{" "}
        <strong className="text-slate-200">Open PDF in Reader</strong> in the Browser tab to inspect it read-only without launching Euro-Office.
      </div>
    )
  }

  const captureWindowSelection = (pageNumber?: number) => {
    const text = typeof window !== "undefined" ? (window.getSelection()?.toString() ?? "").trim() : ""
    if (text) {
      setSelectedQuote(text)
      setSelectedPage(pageNumber)
    }
  }

  const sendSelectionToChat = () => {
    const quote = selectedQuote.trim()
    if (!quote) return
    session.attachContextChip({
      label: viewerPayload.title,
      quote,
      ...(viewerPayload.kind === "pdf" && viewerPayload.documentId ? { documentId: viewerPayload.documentId } : {}),
      ...(viewerPayload.kind !== "pdf" ? { documentId: viewerPayload.documentId } : {}),
      ...("versionNo" in viewerPayload && viewerPayload.versionNo !== undefined
        ? { versionNo: viewerPayload.versionNo }
        : {}),
      ...("sha256" in viewerPayload && viewerPayload.sha256 !== undefined ? { sha256: viewerPayload.sha256 } : {}),
      ...(selectedPage !== undefined ? { pageNumber: selectedPage } : {}),
      ...(viewerPayload.kind === "pdf" && viewerPayload.sourceUrl ? { url: viewerPayload.sourceUrl } : {})
    })
  }

  const pinAnchorFromSelection = async () => {
    const quote = selectedQuote.trim()
    const docId = viewerPayload.documentId
    if (!quote || !docId) return
    await documents.createAnchor(docId, quote, selectedPage !== undefined ? { pageNumber: selectedPage } : undefined)
  }

  const activeDocId = viewerPayload.documentId
  const docAnchors = activeDocId ? anchors.filter((a) => a.documentId === activeDocId && a.status !== "detached") : []

  return (
    <div className="flex flex-col gap-2.5 h-full min-h-0" data-testid="viewer-pane">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/80 px-2.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-xs font-semibold text-slate-100">{viewerPayload.title}</span>
          <Badge tone="info">read-only</Badge>
          {activeSession?.adapterId && <Badge>{activeSession.adapterId}</Badge>}
        </div>
        <div className="flex items-center gap-1.5">
          {activeDocId && activeSession?.document.status !== "approved" && (
            <Button size="xs" variant="primary" onClick={() => void editor.openDocument(activeDocId, false, "edit")}>
              Open in Editor
            </Button>
          )}
          {activeDocId && (
            <Button size="xs" onClick={() => void documents.forkDocument(activeDocId)}>
              Fork draft
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 rounded border border-slate-800/80 bg-slate-950/70 p-2">
        <input
          value={selectedQuote}
          onChange={(event) => setSelectedQuote(event.target.value)}
          placeholder="Highlight text below (or type excerpt) to send to Chat / pin anchor"
          className="flex-1 min-w-[180px] rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
        />
        <Button size="xs" variant="primary" disabled={!selectedQuote.trim()} onClick={sendSelectionToChat}>
          Send highlight to Chat
        </Button>
        {activeDocId && (
          <Button size="xs" disabled={!selectedQuote.trim()} onClick={() => void pinAnchorFromSelection()}>
            Pin anchor
          </Button>
        )}
      </div>

      {viewerPayload.kind === "pdf" && (
        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {viewerPayload.pages.map((page) => (
            <div
              key={page.pageNumber}
              onMouseUp={() => captureWindowSelection(page.pageNumber)}
              className="relative rounded border border-slate-800 bg-slate-950 p-2"
            >
              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>Page {page.pageNumber}</span>
                {docAnchors
                  .filter((a) => a.locator.pageNumber === page.pageNumber || (a.quote && page.text.includes(a.quote)))
                  .map((a) => (
                    <Badge key={a.id} tone="warn">
                      Anchor: {a.title || a.quote.slice(0, 24)}
                    </Badge>
                  ))}
              </div>
              {page.imageDataUrl ? (
                <div className="relative overflow-hidden rounded bg-white">
                  <img src={page.imageDataUrl} alt={`PDF page ${page.pageNumber}`} className="w-full h-auto block select-none" />
                  <div className="absolute inset-0 select-text text-transparent">
                    {page.items.map((item, idx) => (
                      <span
                        key={idx}
                        style={{
                          position: "absolute",
                          left: `${item.xPct}%`,
                          top: `${item.yPct}%`,
                          fontSize: `${Math.max(9, item.heightPx * 0.72)}px`,
                          lineHeight: 1
                        }}
                      >
                        {item.str}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <pre className="whitespace-pre-wrap text-xs text-slate-200 select-text font-sans leading-relaxed">
                  {page.text || "(No extractable text on this PDF page)"}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}

      {viewerPayload.kind === "docx" && (
        <div
          onMouseUp={() => captureWindowSelection()}
          className="flex-1 overflow-y-auto rounded border border-slate-800 bg-slate-950 p-3 text-xs leading-relaxed text-slate-200 select-text [&_h1]:text-base [&_h1]:font-bold [&_h2]:text-sm [&_h2]:font-semibold [&_p]:mb-2"
          dangerouslySetInnerHTML={{ __html: viewerPayload.html }}
        />
      )}

      {viewerPayload.kind === "cell" && (
        <div className="flex-1 flex flex-col gap-2 min-h-0">
          <div className="flex gap-1 flex-wrap">
            {viewerPayload.sheets.map((sheet, idx) => (
              <Button
                key={sheet.name}
                size="xs"
                variant={idx === sheetIdx ? "primary" : "default"}
                onClick={() => setSheetIdx(idx)}
              >
                {sheet.name}
              </Button>
            ))}
          </div>
          <div
            onMouseUp={() => captureWindowSelection()}
            className="flex-1 overflow-auto rounded border border-slate-800 bg-slate-950 select-text"
          >
            <table className="w-full border-collapse text-left text-[11px]">
              <tbody>
                {(viewerPayload.sheets[sheetIdx]?.rows ?? []).map((row, rIdx) => (
                  <tr key={rIdx} className="border-b border-slate-800/70">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="border-r border-slate-800/60 px-2 py-1 text-slate-200 whitespace-pre-wrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewerPayload.kind === "text" && (
        <textarea
          readOnly
          value={viewerPayload.text}
          onMouseUp={() => captureWindowSelection()}
          className="flex-1 min-h-[260px] w-full rounded border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:outline-none"
        />
      )}
    </div>
  )
}
