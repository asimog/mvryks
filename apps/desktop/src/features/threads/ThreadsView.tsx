import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { deriveScopeLabel } from "../../client/session"
import { Section, btn, panel } from "../../shared/Section"

export function ThreadsView() {
  const { session, threads } = useDesktopRuntime()
  const sessionState = useStore(session.store)
  const { threads: threadList } = useStore(threads.store)
  const scopeLabel = deriveScopeLabel(sessionState.scopeIds, sessionState.matters)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Section title={`Create thread · ${scopeLabel}`}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {["general", "research", "drafting", "review", "planning"].map((purpose) => (
            <button key={purpose} onClick={() => void threads.createThread(purpose)} style={btn}>
              + {purpose}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Threads">
        {threadList.map((thread) => (
          <div key={thread.id} style={{ ...panel, marginBottom: 8 }}>
            <button
              onClick={() => session.openMatterFromThread(thread.matterIds[0])}
              style={{ background: "none", border: "none", color: "#58a6ff", fontWeight: 600, padding: 0, cursor: "pointer" }}
            >
              {thread.title}
            </button>
            <div style={{ fontSize: 11, color: "#8b949e" }}>
              purpose: {thread.purpose} · scope: {thread.scope} · matters: {thread.matterIds.join(", ") || "none"}
            </div>
            {thread.summary && <div style={{ fontSize: 12, marginTop: 4 }}>{thread.summary}</div>}
            <button
              style={{ ...btn, marginTop: 6 }}
              onClick={() => {
                const summary = window.prompt("Controlled thread summary (never a transcript copy):", thread.summary)
                if (summary) void threads.summarizeThread(thread.id, summary)
              }}
            >
              Set summary
            </button>
          </div>
        ))}
      </Section>
    </div>
  )
}
