import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../client/context"
import { FirmView } from "../features/firm/FirmView"
import { HomeView } from "../features/home/HomeView"
import { MatterWorkspace } from "../features/matters/MatterWorkspace"
import { OptionsView } from "../features/settings/OptionsView"
import { SettingsView } from "../features/settings/SettingsView"
import { TasksView } from "../features/tasks/TasksView"
import { ThreadsView } from "../features/threads/ThreadsView"
import { btn } from "../shared/Section"
import { GlobalRail } from "./GlobalRail"
import { RightPane } from "./RightPane"
import { WorkspaceInitGate } from "./WorkspaceInitGate"

export function AppShell() {
  const { session } = useDesktopRuntime()
  const state = useStore(session.store)
  const activeMatter = state.matters.find((matter) => matter.id === state.activeMatterId) ?? null

  return (
    <div style={{ display: "flex", height: "100vh", background: "#0d1117", color: "#e6edf3", fontFamily: "system-ui, sans-serif" }}>
      <GlobalRail />
      <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "10px 18px", borderBottom: "1px solid #2b333f", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>
            {state.area === "matter" ? (activeMatter?.title ?? "Matter") : state.area}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 11, color: "#8b949e" }}>Agent: {state.agentStatus}</span>
            {state.area === "matter" && state.activeMatterId && (
              <select
                value={state.activeMatterId}
                onChange={(event) => void session.switchMatter(event.target.value)}
                style={{ padding: 5, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
              >
                {state.matters.map((matter) => <option key={matter.id} value={matter.id}>{matter.title}</option>)}
              </select>
            )}
          </div>
        </div>
        {state.errorMsg && (
          <div style={{ margin: 12, padding: 10, background: "#450a0a", border: "1px solid #ef4444", borderRadius: 6, fontSize: 12 }}>
            {state.errorMsg}
            <button onClick={session.clearError} style={{ ...btn, marginLeft: 10 }}>Dismiss</button>
          </div>
        )}
        {state.needsInit ? (
          <WorkspaceInitGate />
        ) : (
          <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
            <div style={{ flex: 1, overflowY: "auto", padding: 18, minWidth: 0 }}>
              {state.area === "home" && <HomeView />}
              {state.area === "firm" && <FirmView />}
              {state.area === "tasks" && <TasksView />}
              {state.area === "threads" && <ThreadsView />}
              {state.area === "options" && <OptionsView />}
              {state.area === "settings" && <SettingsView />}
              {state.area === "matter" && <MatterWorkspace />}
            </div>
            <RightPane />
          </div>
        )}
      </main>
    </div>
  )
}
