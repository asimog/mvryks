import type { RefObject } from "react"
import type { ChatMessage, DashboardSummary, MatterInfo, ThreadItem } from "../types"
import { ChatPanel } from "../components/ChatPanel"
import { Section, panel, btn } from "../components/Section"

export function HomeView(props: {
  readonly matters: ReadonlyArray<MatterInfo>
  readonly scopeIds: ReadonlyArray<string>
  readonly onToggleScope: (matterId: string) => void
  readonly dashboard: DashboardSummary | null
  readonly threads: ReadonlyArray<ThreadItem>
  readonly chat: ReadonlyArray<ChatMessage>
  readonly chatInput: string
  readonly onChatInput: (value: string) => void
  readonly onSend: () => void
  readonly endRef: RefObject<HTMLDivElement | null>
  readonly onOpenMatter: (matterId: string) => void
  readonly scopeLabel: string
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h2 style={{ marginTop: 0 }}>What would you like to work on?</h2>
        <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, color: "#8b949e" }}>Scope: {props.scopeLabel}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 90, overflowY: "auto" }}>
            {props.matters.map((matter) => {
              const checked = props.scopeIds.includes(matter.id)
              return (
                <label key={matter.id} style={{ fontSize: 11, display: "flex", gap: 4, alignItems: "center" }}>
                  <input type="checkbox" checked={checked} onChange={() => props.onToggleScope(matter.id)} />
                  {matter.title}
                </label>
              )
            })}
          </div>
          <ChatPanel
            chat={props.chat}
            value={props.chatInput}
            onChange={props.onChatInput}
            onSend={props.onSend}
            endRef={props.endRef}
          />
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
        {[
          ["Matters", props.dashboard?.matters ?? 0],
          ["Tasks", props.dashboard?.tasks ?? 0],
          ["Upcoming events", props.dashboard?.upcomingEvents ?? 0],
          ["Pending approvals", props.dashboard?.pendingApprovals ?? 0]
        ].map(([label, value]) => (
          <div key={String(label)} style={{ ...panel, minHeight: 76 }}>
            <div style={{ fontSize: 11, color: "#8b949e" }}>{label}</div>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{value}</div>
          </div>
        ))}
      </div>
      <Section title="Continue working">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {props.matters.slice(0, 4).map((matter) => (
            <button key={matter.id} style={{ ...panel, ...btn, textAlign: "left", minWidth: 180 }} onClick={() => props.onOpenMatter(matter.id)}>
              <div style={{ fontWeight: 600 }}>{matter.title}</div>
              <div style={{ fontSize: 11, color: "#8b949e" }}>{matter.status}</div>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Recent threads">
        {props.threads.slice(0, 6).map((thread) => (
          <div key={thread.id} style={{ fontSize: 12, padding: "3px 0" }}>
            • [{thread.purpose}] {thread.title} <span style={{ color: "#8b949e" }}>({thread.scope})</span>
          </div>
        ))}
      </Section>
      <Section title="Suggested">
        <div style={{ fontSize: 12 }}>• Prepare for upcoming hearing</div>
        <div style={{ fontSize: 12 }}>• Review outstanding contract clauses</div>
        <div style={{ fontSize: 12 }}>• Triage pending approvals</div>
      </Section>
    </div>
  )
}
