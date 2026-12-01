import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../client/context"
import { deriveScopeLabel } from "../client/session"
import { EditorPane } from "../features/editor/EditorPane"
import { Section } from "../shared/Section"

export function RightPane() {
  const { session, documents, reviewTables, matters } = useDesktopRuntime()
  const sessionState = useStore(session.store)
  const { docs, history } = useStore(documents.store)
  const { tables, selectedTableId } = useStore(reviewTables.store)
  const { memory } = useStore(matters.store)

  const currentRightTab = sessionState.activeMatterId
    ? (sessionState.rightTabs[sessionState.activeMatterId] ?? "context")
    : "context"
  const currentBrowserUrl = sessionState.activeMatterId
    ? (sessionState.browserUrls[sessionState.activeMatterId] ?? "")
    : ""
  const scopeLabel = deriveScopeLabel(sessionState.scopeIds, sessionState.matters)

  return (
    <aside style={{ width: 360, borderLeft: "1px solid #2b333f", padding: 12, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong style={{ fontSize: 13 }}>Right pane</strong>
        <select
          value={currentRightTab}
          onChange={(event) => session.setRightTab(event.target.value)}
          style={{ padding: 4, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
        >
          {["context", "browser", "editor", "preview"].map((tab) => <option key={tab}>{tab}</option>)}
        </select>
      </div>
      {currentRightTab === "browser" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
          <input
            value={currentBrowserUrl}
            onChange={(event) => session.setBrowserUrl(event.target.value)}
            placeholder="https://..."
            style={{ padding: 6, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
          />
          <iframe
            title="Browser"
            src={currentBrowserUrl || "about:blank"}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            style={{ flex: 1, border: "1px solid #2b333f", borderRadius: 6, background: "#11161d" }}
          />
        </div>
      )}
      {currentRightTab === "editor" && <EditorPane />}
      {currentRightTab === "preview" && (
        <Section title="Selected table">
          <div style={{ fontSize: 12, color: "#8b949e" }}>
            {tables.find((table) => table.id === selectedTableId)?.title ?? "No table selected"}
          </div>
        </Section>
      )}
      {currentRightTab === "context" && (
        <Section title="Matter context">
          <div style={{ fontSize: 11 }}>Scope: {scopeLabel}</div>
          <div style={{ fontSize: 11 }}>Documents: {docs.length}</div>
          <div style={{ fontSize: 11 }}>Review tables: {tables.length}</div>
          <div style={{ fontSize: 11 }}>Memory entries: {memory.length}</div>
          {history && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>Versions: {history.document.title}</div>
              {history.versions.map((version) => (
                <div key={version.id} style={{ fontSize: 11, color: "#8b949e" }}>
                  v{version.versionNo} · {version.sha256.slice(0, 12)} · {version.source}
                </div>
              ))}
            </div>
          )}
        </Section>
      )}
    </aside>
  )
}
