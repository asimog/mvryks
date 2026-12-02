import { useStore } from "@mvryks/client-framework"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import type { Area } from "../../shared/ipc"
import { useDesktopRuntime } from "../client/context"

const AREAS: ReadonlyArray<{ readonly id: Area; readonly label: string; readonly short: string }> = [
  { id: "home", label: "Home", short: "H" },
  { id: "firm", label: "Firm", short: "F" },
  { id: "tasks", label: "Tasks", short: "T" },
  { id: "threads", label: "Recent threads", short: "R" },
  { id: "options", label: "Global options", short: "O" },
  { id: "settings", label: "Settings", short: "S" }
]

export function GlobalRail() {
  const { session } = useDesktopRuntime()
  const state = useStore(session.store)

  return (
    <aside
      aria-label="Primary navigation"
      className={`flex shrink-0 flex-col border-r border-slate-800 bg-slate-950 text-slate-100 transition-all ${
        state.navCollapsed ? "w-14 items-center px-1.5 py-2" : "w-56 p-3"
      }`}
    >
      <div className={`mb-3 flex items-center ${state.navCollapsed ? "justify-center" : "justify-between"}`}>
        {!state.navCollapsed ? (
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-100">mvryks</div>
            <div className="truncate text-[11px] text-slate-400">
              {state.workspace?.firmName ?? "Local workspace"}
            </div>
          </div>
        ) : null}
        <button
          type="button"
          aria-label={state.navCollapsed ? "Expand rail" : "Collapse rail"}
          onClick={() => session.toggleNav()}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          {state.navCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {!state.navCollapsed ? (
        <div className="mb-3">
          <label className="mb-1 block text-[11px] text-slate-400">
            Acting as
            <select
              aria-label="Acting as"
              value={state.actor}
              onChange={(e) => void session.switchActor(e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {state.users.map((user) => (
                <option key={user.handle} value={user.handle}>
                  {user.displayName} ({user.role})
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      <nav className="flex w-full flex-col gap-1">
        {AREAS.map((item) => {
          const active = state.area === item.id
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => session.setArea(item.id)}
              className={`rounded px-2 py-1.5 text-left text-xs transition-colors ${
                state.navCollapsed ? "text-center font-semibold" : ""
              } ${
                active
                  ? "border border-slate-600 bg-slate-800 font-medium text-white"
                  : "border border-transparent text-slate-300 hover:bg-slate-900"
              }`}
            >
              {state.navCollapsed ? item.short : item.label}
            </button>
          )
        })}
      </nav>

      {!state.navCollapsed ? (
        <>
          <div className="mb-1.5 mt-4 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Matters
          </div>
          <div className="flex flex-1 flex-col gap-1 overflow-y-auto">
            {state.matters.map((matter) => {
              const active = state.area === "matter" && state.activeMatterId === matter.id
              return (
                <button
                  key={matter.id}
                  type="button"
                  onClick={() => void session.switchMatter(matter.id)}
                  className={`rounded px-2 py-1.5 text-left transition-colors ${
                    active
                      ? "border border-blue-700/70 bg-blue-950/60 text-white"
                      : "border border-transparent text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <div className="truncate text-xs font-medium">{matter.title}</div>
                  <div className="truncate text-[11px] text-slate-400">{matter.slug}</div>
                </button>
              )
            })}
          </div>
        </>
      ) : null}
    </aside>
  )
}
