import type { Area, MatterInfo, UserInfo } from "../types"
import { btn } from "./Section"

const ITEMS: ReadonlyArray<{ readonly id: Area; readonly label: string; readonly icon: string }> = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "firm", label: "Firm", icon: "▣" },
  { id: "tasks", label: "Tasks", icon: "✓" },
  { id: "threads", label: "Recent threads", icon: "◷" },
  { id: "options", label: "Global options", icon: "···" },
  { id: "settings", label: "Settings", icon: "⚙" }
]

export function GlobalRail(props: {
  readonly area: Area
  readonly onArea: (area: Area) => void
  readonly matters: ReadonlyArray<MatterInfo>
  readonly activeMatterId: string | null
  readonly onMatter: (matterId: string) => void
  readonly workspaceName: string | null
  readonly actor: string
  readonly users: ReadonlyArray<UserInfo>
  readonly onActor: (actor: string) => void
}) {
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
      <div style={{ fontSize: 11, color: "#8b949e", padding: "0 8px 8px" }}>{props.workspaceName ?? "No workspace"}</div>
      {ITEMS.map((item) => (
        <button
          key={item.id}
          onClick={() => props.onArea(item.id)}
          style={{
            ...btn,
            textAlign: "left",
            border: "1px solid transparent",
            background: props.area === item.id ? "#1f6feb33" : "transparent"
          }}
        >
          {item.icon} {item.label}
        </button>
      ))}
      <div style={{ marginTop: 12, fontSize: 11, textTransform: "uppercase", color: "#8b949e" }}>Matters</div>
      <div style={{ overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
        {props.matters.map((matter) => (
          <button
            key={matter.id}
            onClick={() => props.onMatter(matter.id)}
            style={{
              ...btn,
              textAlign: "left",
              background: props.activeMatterId === matter.id && props.area === "matter" ? "#1f6feb33" : "transparent",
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
          value={props.actor}
          onChange={(event) => props.onActor(event.target.value)}
          style={{
            width: "100%",
            marginTop: 4,
            padding: 5,
            background: "#161b22",
            color: "#e6edf3",
            border: "1px solid #2b333f"
          }}
        >
          {(props.users.length === 0
            ? [{ id: "owner", handle: props.actor, displayName: props.actor, role: "owner" as const }]
            : props.users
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
