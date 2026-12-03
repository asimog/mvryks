import { useStore } from "@mvryks/client-framework"
import { useState } from "react"
import { useDesktopRuntime } from "../../client/context"
import { Button } from "../../shared/ui/Button"

export function BrowserWorkbenchTab() {
  const { session, editor } = useDesktopRuntime()
  const state = useStore(session.store)
  const key = state.activeMatterId ?? "__global__"
  const persistedUrl = state.browserUrls[key] ?? ""
  const [draftByKey, setDraftByKey] = useState<Record<string, string>>({})
  const effectiveUrl = draftByKey[key] ?? persistedUrl

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          aria-label="Browser URL"
          placeholder="https://..."
          value={effectiveUrl}
          onChange={(e) => setDraftByKey((prev) => ({ ...prev, [key]: e.target.value }))}
          className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
        />
        <Button size="xs" variant="primary" onClick={() => session.setBrowserUrl(effectiveUrl)}>
          Go
        </Button>
        <Button
          size="xs"
          disabled={!effectiveUrl}
          onClick={() => void editor.openBrowserPdf(effectiveUrl)}
        >
          Open PDF in Reader
        </Button>
      </div>
      {persistedUrl ? (
        <div className="flex flex-1 flex-col overflow-hidden rounded border border-slate-800 bg-white">
          <iframe title="Matter Browser" src={persistedUrl} className="h-full w-full border-0" />
        </div>
      ) : (
        <div className="rounded border border-dashed border-slate-700 p-4 text-xs text-slate-400">
          Enter an authority, court portal, or document URL above. Use “Open PDF in Reader” to view web PDFs in the lightweight PDF.js reader with highlight-to-chat.
        </div>
      )}
    </div>
  )
}
