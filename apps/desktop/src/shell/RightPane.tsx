import { useStore } from "@mvryks/client-framework"
import { X } from "lucide-react"
import { useState } from "react"
import { useDesktopRuntime } from "../client/context"
import { DocumentsPanel } from "../features/documents/DocumentsPanel"
import { EditorPane } from "../features/editor/EditorPane"
import { ViewerPane } from "../features/editor/ViewerPane"
import { FirmView } from "../features/firm/FirmView"
import { HomeView } from "../features/home/HomeView"
import { MatterWorkspace } from "../features/matters/MatterWorkspace"
import { ReviewTablesView } from "../features/review-tables/ReviewTablesView"
import { OptionsView } from "../features/settings/OptionsView"
import { SettingsView } from "../features/settings/SettingsView"
import { TasksView } from "../features/tasks/TasksView"
import { ThreadsView } from "../features/threads/ThreadsView"
import { VerificationPanel } from "../features/verification/VerificationPanel"
import { Button } from "../shared/ui/Button"

const MATTER_TABS: ReadonlyArray<{ readonly id: string; readonly label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "documents", label: "Files & Documents" },
  { id: "reviewTables", label: "Review Tables" },
  { id: "verification", label: "Verification" },
  { id: "knowledge", label: "Knowledge" },
  { id: "viewer", label: "Viewer" },
  { id: "editor", label: "Editor" },
  { id: "browser", label: "Browser" },
  { id: "settings", label: "Matter Settings" }
]

const AREA_TAB_LABELS: Record<string, string> = {
  home: "Overview",
  firm: "Directory",
  tasks: "Worklist",
  threads: "Conversations",
  options: "Preferences",
  settings: "Workspace Config"
}

function BrowserWorkbenchTab() {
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

export function RightPane() {
  const { session } = useDesktopRuntime()
  const state = useStore(session.store)
  const isMatterMode = state.area === "matter" && Boolean(state.activeMatterId)
  const activeTab = isMatterMode
    ? state.rightTabs[state.activeMatterId!] ?? "overview"
    : state.globalRightTab
  const globalPrimaryId = state.area === "home" ? "overview" : state.area
  const globalTabs: ReadonlyArray<{ readonly id: string; readonly label: string }> = [
    { id: globalPrimaryId, label: AREA_TAB_LABELS[state.area] ?? "Overview" },
    { id: "viewer", label: "Viewer" },
    { id: "browser", label: "Browser" }
  ]
  const tabs = isMatterMode ? MATTER_TABS : globalTabs

  return (
    <aside aria-label="Workspace workbench" className="flex h-full flex-col bg-slate-950/90 text-slate-100">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => session.setRightTab(tab.id)}
                className={`rounded px-2 py-1 text-xs transition-colors ${
                  active
                    ? "border border-slate-600 bg-slate-800 font-medium text-white"
                    : "border border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-label="Collapse right pane"
          onClick={() => session.setRightOpen(false)}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-auto p-3">
        {activeTab === "viewer" ? (
          <ViewerPane />
        ) : activeTab === "editor" ? (
          <EditorPane />
        ) : activeTab === "browser" ? (
          <BrowserWorkbenchTab />
        ) : isMatterMode ? (
          activeTab === "documents" ? (
            <DocumentsPanel />
          ) : activeTab === "reviewTables" ? (
            <ReviewTablesView />
          ) : activeTab === "verification" ? (
            <VerificationPanel />
          ) : activeTab === "knowledge" ? (
            <MatterWorkspace section="knowledge" />
          ) : activeTab === "settings" ? (
            <MatterWorkspace section="settings" />
          ) : (
            <MatterWorkspace section="overview" />
          )
        ) : activeTab === "firm" ? (
          <FirmView />
        ) : activeTab === "tasks" ? (
          <TasksView />
        ) : activeTab === "threads" ? (
          <ThreadsView />
        ) : activeTab === "options" ? (
          <OptionsView />
        ) : activeTab === "settings" ? (
          <SettingsView />
        ) : (
          <HomeView />
        )}
      </div>
    </aside>
  )
}
