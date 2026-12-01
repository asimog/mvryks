import type { ThreadItem } from "../types"
import { Section, btn, panel } from "../components/Section"

export function ThreadsView(props: {
  readonly threads: ReadonlyArray<ThreadItem>
  readonly scopeLabel: string
  readonly onOpenThread: (thread: ThreadItem) => void
  readonly onCreate: (purpose: string) => void
  readonly onSummarize: (threadId: string, summary: string) => void
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Section title={`Create thread · ${props.scopeLabel}`}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {["general", "research", "drafting", "review", "planning"].map((purpose) => (
            <button key={purpose} onClick={() => props.onCreate(purpose)} style={btn}>
              + {purpose}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Threads">
        {props.threads.map((thread) => (
          <div key={thread.id} style={{ ...panel, marginBottom: 8 }}>
            <button
              onClick={() => props.onOpenThread(thread)}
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
                if (summary) props.onSummarize(thread.id, summary)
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
