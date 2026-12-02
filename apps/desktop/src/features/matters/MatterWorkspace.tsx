import { useStore } from "@mvryks/client-framework"
import { useRef } from "react"
import { useDesktopRuntime } from "../../client/context"
import { EMPTY_CHAT } from "../../client/session"
import { ChatPanel } from "../../shared/ChatPanel"
import { Section, btn, panel } from "../../shared/Section"
import { DocumentsPanel } from "../documents/DocumentsPanel"
import { ReviewTablesView } from "../review-tables/ReviewTablesView"
import { VerificationPanel } from "../verification/VerificationPanel"

const TABS = [
  ["overview", "Overview"],
  ["caseManager", "CaseManager"],
  ["research", "Research"],
  ["drafting", "Drafting"],
  ["reviewTables", "Review Tables"],
  ["verification", "Verification"],
  ["documents", "Files & Documents"],
  ["knowledge", "Knowledge"],
  ["settings", "Matter settings"]
] as const

export function MatterWorkspace() {
  const { session, matters, threads } = useDesktopRuntime()
  const sessionState = useStore(session.store)
  const matterState = useStore(matters.store)
  const endRef = useRef<HTMLDivElement | null>(null)
  const { threads: threadList } = useStore(threads.store)

  const matter = sessionState.matters.find((candidate) => candidate.id === sessionState.activeMatterId) ?? null
  if (!matter) return null

  const view = sessionState.matterViews[matter.id] ?? "overview"
  const chat = sessionState.chats[`matter:${matter.id}`] ?? EMPTY_CHAT

  const sendMatterChat = (prefix: string) =>
    void session.sendChat({
      key: `matter:${matter.id}`,
      prefix,
      matterIds: [matter.id],
      purpose: view === "research" ? "research" : view === "drafting" ? "drafting" : "general"
    })

  return (
    <div style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: 14 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => session.setMatterView(key)}
            style={{
              ...btn,
              textAlign: "left",
              background: view === key ? "#1f6feb33" : "transparent",
              border: "1px solid transparent"
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {view === "overview" && (
          <>
            <Section title="Matter overview">
              <div style={{ fontSize: 12 }}>Status: {matter.status}</div>
              <div style={{ fontSize: 12 }}>Type: {matterState.legalContext?.matterTypeId ?? "—"}</div>
              <div style={{ fontSize: 12 }}>Jurisdiction: {matterState.legalContext?.jurisdictions.join(", ") || "—"}</div>
              <div style={{ fontSize: 12 }}>Governing law: {matterState.legalContext?.governingLaws.join(", ") || "—"}</div>
              <div style={{ fontSize: 12 }}>Forum: {matterState.legalContext?.forums.join(", ") || "—"}</div>
            </Section>
            <Section title="Parties">
              {matterState.matterParties.map((party) => (
                <div key={party.id} style={{ fontSize: 12 }}>{party.name} — {party.role}</div>
              ))}
            </Section>
            <Section title="Tasks & deadlines">
              {matterState.matterTasks.map((task) => (
                <div key={task.id} style={{ fontSize: 12 }}>
                  {task.title} · {task.status} {task.dueAt ? `· ${task.dueAt}` : ""}
                </div>
              ))}
            </Section>
            <Section title="Upcoming events">
              {matterState.agenda
                .filter((entry) => entry.matterId === matter.id)
                .slice(0, 8)
                .map((entry) => (
                  <div key={entry.entryId} style={{ fontSize: 12 }}>
                    {entry.at} — [{entry.kind}] {entry.title}
                  </div>
                ))}
            </Section>
          </>
        )}
        {view === "caseManager" && (
          <>
            <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12, color: "#8b949e" }}>
                CaseManager uses structured memory; accepted facts and decisions require human approval.
              </div>
              <ChatPanel
                chat={chat}
                value={sessionState.chatInput}
                onChange={session.setChatInput}
                onSend={() => sendMatterChat("[CaseManager] ")}
                endRef={endRef}
              />
            </div>
            <Section title="Structured memory">
              {matterState.memory.map((entry) => (
                <div key={entry.id} style={{ fontSize: 12 }}>
                  [{entry.category}/{entry.verificationState}] {entry.content}
                </div>
              ))}
            </Section>
            <button style={btn} onClick={() => void matters.proposeSummary()}>
              Propose summary
            </button>
          </>
        )}
        {(view === "research" || view === "drafting") && (
          <>
            <Section title={view === "research" ? "Research threads" : "Drafting threads"}>
              <button style={btn} onClick={() => void threads.createThread(view)}>
                + New thread
              </button>
              {threadList
                .filter((thread) => thread.purpose === view && thread.matterIds.includes(matter.id))
                .map((thread) => <div key={thread.id} style={{ fontSize: 12 }}>• {thread.title}</div>)}
            </Section>
            <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
              <ChatPanel
                chat={chat}
                value={sessionState.chatInput}
                onChange={session.setChatInput}
                onSend={() => sendMatterChat(view === "research" ? "[Research] " : "[Drafting] ")}
                endRef={endRef}
              />
            </div>
          </>
        )}
        {view === "reviewTables" && <ReviewTablesView />}
        {view === "verification" && <VerificationPanel />}
        {view === "documents" && <DocumentsPanel />}
        {view === "knowledge" && (
          <Section title="Knowledge">
            <div style={{ fontSize: 12, color: "#8b949e" }}>
              Knowledge-rag indexes matter documents on demand; Research Studio queries through the shared retrieval contract.
            </div>
            <button style={{ ...btn, marginTop: 8 }} onClick={() => void matters.checkKnowledgeStatus()}>
              Check index status
            </button>
          </Section>
        )}
        {view === "settings" && (
          <Section title="Matter settings">
            <div style={{ fontSize: 12 }}>Matter type: {matterState.legalContext?.matterTypeId ?? "—"}</div>
            <div style={{ fontSize: 12 }}>Practice areas: {matterState.legalContext?.practiceAreaIds.join(", ") || "—"}</div>
            <div style={{ fontSize: 12 }}>Jurisdictions: {matterState.legalContext?.jurisdictions.join(", ") || "—"}</div>
            <div style={{ fontSize: 12 }}>Governing laws: {matterState.legalContext?.governingLaws.join(", ") || "—"}</div>
            <div style={{ fontSize: 12 }}>Forums: {matterState.legalContext?.forums.join(", ") || "—"}</div>
          </Section>
        )}
      </div>
    </div>
  )
}
