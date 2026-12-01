import { useStore } from "@mvryks/client-framework"
import { useRef } from "react"
import { useDesktopRuntime } from "../../client/context"
import { deriveScopeLabel, EMPTY_CHAT } from "../../client/session"
import { ChatPanel } from "../../shared/ChatPanel"
import { Section, btn, panel } from "../../shared/Section"

export function HomeView() {
  const { session, home, threads } = useDesktopRuntime()
  const state = useStore(session.store)
  const { dashboard } = useStore(home.store)
  const { threads: threadList } = useStore(threads.store)
  const endRef = useRef<HTMLDivElement | null>(null)

  const scopeLabel = deriveScopeLabel(state.scopeIds, state.matters)
  const chat = state.chats.home ?? EMPTY_CHAT

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h2 style={{ marginTop: 0 }}>What would you like to work on?</h2>
        <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, color: "#8b949e" }}>Scope: {scopeLabel}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 90, overflowY: "auto" }}>
            {state.matters.map((matter) => {
              const checked = state.scopeIds.includes(matter.id)
              return (
                <label key={matter.id} style={{ fontSize: 11, display: "flex", gap: 4, alignItems: "center" }}>
                  <input type="checkbox" checked={checked} onChange={() => session.toggleScope(matter.id)} />
                  {matter.title}
                </label>
              )
            })}
          </div>
          <ChatPanel
            chat={chat}
            value={state.chatInput}
            onChange={session.setChatInput}
            onSend={() =>
              void session.sendChat({
                key: "home",
                matterIds: state.scopeIds,
                purpose: state.scopeIds.length > 1 ? "review" : "general"
              })
            }
            endRef={endRef}
          />
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
        {[
          ["Matters", dashboard?.matters ?? 0],
          ["Tasks", dashboard?.tasks ?? 0],
          ["Upcoming events", dashboard?.upcomingEvents ?? 0],
          ["Pending approvals", dashboard?.pendingApprovals ?? 0]
        ].map(([label, value]) => (
          <div key={String(label)} style={{ ...panel, minHeight: 76 }}>
            <div style={{ fontSize: 11, color: "#8b949e" }}>{label}</div>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{value}</div>
          </div>
        ))}
      </div>
      <Section title="Continue working">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {state.matters.slice(0, 4).map((matter) => (
            <button
              key={matter.id}
              style={{ ...panel, ...btn, textAlign: "left", minWidth: 180 }}
              onClick={() => void session.switchMatter(matter.id)}
            >
              <div style={{ fontWeight: 600 }}>{matter.title}</div>
              <div style={{ fontSize: 11, color: "#8b949e" }}>{matter.status}</div>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Recent threads">
        {threadList.slice(0, 6).map((thread) => (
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
