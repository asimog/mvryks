import { useState } from "react"
import { useDesktopRuntime } from "../client/context"
import { btn } from "../shared/Section"

export function WorkspaceInitGate() {
  const { session } = useDesktopRuntime()
  const [initFirm, setInitFirm] = useState("My Law Chambers")
  const [initRoot, setInitRoot] = useState("C:/mvryks-workspace")
  const [initOwnerName, setInitOwnerName] = useState("Advocate")

  return (
    <div style={{ padding: 20, maxWidth: 460, display: "flex", flexDirection: "column", gap: 10 }}>
      <h2 style={{ margin: 0 }}>Initialize workspace</h2>
      {[
        ["Firm name", initFirm, setInitFirm],
        ["Workspace root", initRoot, setInitRoot],
        ["Owner name", initOwnerName, setInitOwnerName]
      ].map(([label, value, setter]) => (
        <label key={String(label)} style={{ fontSize: 12 }}>
          {String(label)}
          <input
            value={String(value)}
            onChange={(event) => (setter as (value: string) => void)(event.target.value)}
            style={{ width: "100%", marginTop: 4, padding: 6, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
          />
        </label>
      ))}
      <button
        onClick={() =>
          void session.initWorkspace({
            firmName: initFirm,
            rootPath: initRoot,
            ownerDisplayName: initOwnerName
          })
        }
        style={btn}
      >
        Initialize
      </button>
    </div>
  )
}
