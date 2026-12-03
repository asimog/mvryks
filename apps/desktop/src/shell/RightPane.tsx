import { useStore } from "@mvryks/client-framework"
import { X } from "lucide-react"
import { useDesktopRuntime } from "../client/context"
import { tabsForArea } from "../generated/desktop-features.generated"

export function RightPane() {
  const { session } = useDesktopRuntime()
  const state = useStore(session.store)
  const isMatterMode = state.area === "matter" && Boolean(state.activeMatterId)
  const tabs = tabsForArea(isMatterMode ? "matter" : state.area)
  const requestedTab = isMatterMode
    ? state.rightTabs[state.activeMatterId!] ?? "overview"
    : state.globalRightTab
  const activeTab = tabs.find((tab) => tab.id === requestedTab) ?? tabs[0]
  const ActiveComponent = activeTab?.component

  return (
    <aside aria-label="Workspace workbench" className="flex h-full flex-col bg-slate-950/90 text-slate-100">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const active = activeTab?.id === tab.id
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
        {ActiveComponent ? <ActiveComponent tabId={activeTab.id} label={activeTab.label} /> : null}
      </div>
    </aside>
  )
}
