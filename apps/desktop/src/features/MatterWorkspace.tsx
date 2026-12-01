import type { RefObject } from "react"
import type {
  ChatMessage,
  DocItem,
  LegalContext,
  MatterInfo,
  MemoryItem,
  PartyItem,
  ReviewTableItem,
  TaskItem,
  ThreadItem
} from "../types"
import { ChatPanel } from "../components/ChatPanel"
import { Section, btn, panel } from "../components/Section"
import { ReviewTablesView } from "./ReviewTablesView"

const TABS = [
  ["overview", "Overview"],
  ["caseManager", "CaseManager"],
  ["research", "Research"],
  ["drafting", "Drafting"],
  ["reviewTables", "Review Tables"],
  ["documents", "Files & Documents"],
  ["knowledge", "Knowledge"],
  ["settings", "Matter settings"]
] as const

export function MatterWorkspace(props: {
  readonly matter: MatterInfo
  readonly view: string
  readonly onView: (view: string) => void
  readonly legalContext: LegalContext | null
  readonly tasks: ReadonlyArray<TaskItem>
  readonly parties: ReadonlyArray<PartyItem>
  readonly docs: ReadonlyArray<DocItem>
  readonly memory: ReadonlyArray<MemoryItem>
  readonly threads: ReadonlyArray<ThreadItem>
  readonly reviewTables: ReadonlyArray<ReviewTableItem>
  readonly selectedTableId: string | null
  readonly calendar: ReadonlyArray<{ readonly entryId: string; readonly kind: string; readonly at: string; readonly title: string; readonly matterId: string | null }>
  readonly chat: ReadonlyArray<ChatMessage>
  readonly chatInput: string
  readonly onChatInput: (value: string) => void
  readonly onSend: (prefix: string) => void
  readonly endRef: RefObject<HTMLDivElement | null>
  readonly onCreateThread: (purpose: "research" | "drafting") => void
  readonly onCreateReviewTable: (title: string) => void
  readonly onSelectReviewTable: (tableId: string) => void
  readonly onAddReviewRow: (rowJson: string) => void
  readonly onRowStatus: (rowId: string, status: string) => void
  readonly onApproveReviewTable: (tableId: string) => void
  readonly onProposeSummary: () => void
  readonly docTitle: string
  readonly onDocTitle: (value: string) => void
  readonly onCreateDraft: () => void
  readonly onImportDocument: () => void
  readonly onOpenDocument: (documentId: string, readOnly: boolean) => void
  readonly onHistory: (documentId: string) => void
  readonly onExportPdf: (documentId: string) => void
  readonly onKnowledgeStatus: () => void
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: 14 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => props.onView(key)}
            style={{ ...btn, textAlign: "left", background: props.view === key ? "#1f6feb33" : "transparent", border: "1px solid transparent" }}
          >
            {label}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {props.view === "overview" && (
          <>
            <Section title="Matter overview">
              <div style={{ fontSize: 12 }}>Status: {props.matter.status}</div>
              <div style={{ fontSize: 12 }}>Type: {props.legalContext?.matterTypeId ?? "—"}</div>
              <div style={{ fontSize: 12 }}>Jurisdiction: {props.legalContext?.jurisdictions.join(", ") || "—"}</div>
              <div style={{ fontSize: 12 }}>Governing law: {props.legalContext?.governingLaws.join(", ") || "—"}</div>
              <div style={{ fontSize: 12 }}>Forum: {props.legalContext?.forums.join(", ") || "—"}</div>
            </Section>
            <Section title="Parties">
              {props.parties.map((party) => <div key={party.id} style={{ fontSize: 12 }}>{party.name} — {party.role}</div>)}
            </Section>
            <Section title="Tasks & deadlines">
              {props.tasks.map((task) => (
                <div key={task.id} style={{ fontSize: 12 }}>{task.title} · {task.status} {task.dueAt ? `· ${task.dueAt}` : ""}</div>
              ))}
            </Section>
            <Section title="Upcoming events">
              {props.calendar.filter((entry) => entry.matterId === props.matter.id).slice(0, 8).map((entry) => (
                <div key={entry.entryId} style={{ fontSize: 12 }}>{entry.at} — [{entry.kind}] {entry.title}</div>
              ))}
            </Section>
          </>
        )}
        {props.view === "caseManager" && (
          <>
            <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12, color: "#8b949e" }}>
                CaseManager uses structured memory; accepted facts and decisions require human approval.
              </div>
              <ChatPanel chat={props.chat} value={props.chatInput} onChange={props.onChatInput} onSend={() => props.onSend("[CaseManager] ")} endRef={props.endRef} />
            </div>
            <Section title="Structured memory">
              {props.memory.map((entry) => (
                <div key={entry.id} style={{ fontSize: 12 }}>[{entry.category}/{entry.verificationState}] {entry.content}</div>
              ))}
            </Section>
            <button style={btn} onClick={props.onProposeSummary}>Propose summary</button>
          </>
        )}
        {(props.view === "research" || props.view === "drafting") && (
          <>
            <Section title={props.view === "research" ? "Research threads" : "Drafting threads"}>
              <button style={btn} onClick={() => props.onCreateThread(props.view as "research" | "drafting")}>+ New thread</button>
              {props.threads
                .filter((thread) => thread.purpose === props.view && thread.matterIds.includes(props.matter.id))
                .map((thread) => <div key={thread.id} style={{ fontSize: 12 }}>• {thread.title}</div>)}
            </Section>
            <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
              <ChatPanel
                chat={props.chat}
                value={props.chatInput}
                onChange={props.onChatInput}
                onSend={() => props.onSend(props.view === "research" ? "[Research] " : "[Drafting] ")}
                endRef={props.endRef}
              />
            </div>
          </>
        )}
        {props.view === "reviewTables" && (
          <ReviewTablesView
            tables={props.reviewTables}
            selectedTableId={props.selectedTableId}
            onSelect={props.onSelectReviewTable}
            onCreate={props.onCreateReviewTable}
            onAddRow={props.onAddReviewRow}
            onRowStatus={props.onRowStatus}
            onApprove={props.onApproveReviewTable}
          />
        )}
        {props.view === "documents" && (
          <Section title="Files & documents">
            <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
              <input value={props.docTitle} onChange={(event) => props.onDocTitle(event.target.value)} placeholder="New draft title" style={{ flex: 1, minWidth: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
              <button onClick={props.onCreateDraft} style={btn}>+ New draft</button>
              <button onClick={props.onImportDocument} style={btn}>Import file…</button>
            </div>
            {props.docs.map((doc) => (
              <div key={doc.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0" }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{doc.title}</div>
                  <div style={{ fontSize: 11, color: "#8b949e" }}>{doc.relativePath} · {doc.docType} · {doc.status}</div>
                </div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  <button onClick={() => props.onOpenDocument(doc.id, true)} style={btn}>View</button>
                  <button onClick={() => props.onOpenDocument(doc.id, false)} style={btn}>Edit</button>
                  <button onClick={() => props.onHistory(doc.id)} style={btn}>History</button>
                  <button onClick={() => props.onExportPdf(doc.id)} style={btn}>PDF</button>
                </div>
              </div>
            ))}
          </Section>
        )}
        {props.view === "knowledge" && (
          <Section title="Knowledge">
            <div style={{ fontSize: 12, color: "#8b949e" }}>
              Knowledge-rag indexes matter documents on demand; Research Studio queries through the shared retrieval contract.
            </div>
            <button style={{ ...btn, marginTop: 8 }} onClick={props.onKnowledgeStatus}>Check index status</button>
          </Section>
        )}
        {props.view === "settings" && (
          <Section title="Matter settings">
            <div style={{ fontSize: 12 }}>Matter type: {props.legalContext?.matterTypeId ?? "—"}</div>
            <div style={{ fontSize: 12 }}>Practice areas: {props.legalContext?.practiceAreaIds.join(", ") || "—"}</div>
            <div style={{ fontSize: 12 }}>Jurisdictions: {props.legalContext?.jurisdictions.join(", ") || "—"}</div>
            <div style={{ fontSize: 12 }}>Governing laws: {props.legalContext?.governingLaws.join(", ") || "—"}</div>
            <div style={{ fontSize: 12 }}>Forums: {props.legalContext?.forums.join(", ") || "—"}</div>
          </Section>
        )}
      </div>
    </div>
  )
}
