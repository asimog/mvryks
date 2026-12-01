import { useStore } from "@mvryks/client-framework"
import type { Area } from "../../shared/ipc"
import { useDesktopRuntime } from "../client/context"
import { btn } from "../shared/Section"

const ITEMS: ReadonlyArray<{ readonly id: Area; readonly label: string; readonly icon: string }> = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "firm", label: "Firm", icon: "▣" },
  { id: "tasks", label: "Tasks", icon: "✓" },
  { id: "threads", label: "Recent threads", icon: "◷" },
  { id: "options", label: "Global options", icon: "···" },
  { id: "settings", label: "Settings", icon: "⚙" }
]

export function GlobalRail() {
  const { session } = useDesktopRuntime()
  const state = useStore(session.store)

  return (
    <aside
      style={{
        width: 220,
        borderRight: "1px solid #2b333f",
        display: "flex",
        flexDirection: "column",
        padding: 12,
        gap: 6
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 18, padding: "4px 8px" }}>Maverick</div>
      <div style={{ fontSize: 11, color: "#8b949e", padding: "0 8px 8px" }}>
        {state.workspace?.firmName ?? "No workspace"}
      </div>
      {ITEMS.map((item) => (
        <button
          key={item.id}
          onClick={() => session.setArea(item.id)}
          style={{
            ...btn,
            textAlign: "left",
            border: "1px solid transparent",
            background: state.area === item.id ? "#1f6feb33" : "transparent"
          }}
        >
          {item.icon} {item.label}
        </button>
      ))}
      <div style={{ marginTop: 12, fontSize: 11, textTransform: "uppercase", color: "#8b949e" }}>Matters</div>
      <div style={{ overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
        {state.matters.map((matter) => (
          <button
            key={matter.id}
            onClick={() => void session.switchMatter(matter.id)}
            style={{
              ...btn,
              textAlign: "left",
              background: state.activeMatterId === matter.id && state.area === "matter" ? "#1f6feb33" : "transparent",
              border: "1px solid transparent"
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 12 }}>{matter.title}</div>
            <div style={{ fontSize: 10, color: "#8b949e" }}>{matter.slug}</div>
          </button>
        ))}
      </div>
      <label style={{ fontSize: 11, color: "#8b949e" }}>
        Acting as
        <select
          value={state.actor}
          onChange={(event) => void session.switchActor(event.target.value)}
          style={{
            width: "100%",
            marginTop: 4,
            padding: 5,
            background: "#161b22",
            color: "#e6edf3",
            border: "1px solid #2b333f"
          }}
        >
          {(state.users.length === 0
            ? [{ id: "owner", handle: state.actor, displayName: state.actor, role: "owner" as const }]
            : state.users
          ).map((user) => (
            <option key={user.id} value={user.handle}>
              {user.displayName} ({user.role})
            </option>
          ))}
        </select>
      </label>
    </aside>
  )
}
