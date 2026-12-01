import type { RefObject } from "react"
import type { ChatMessage, ClientItem, MatterInfo, PartyItem } from "../types"
import { ChatPanel } from "../components/ChatPanel"
import { Section, btn, panel } from "../components/Section"
import { formText } from "../lib/invoke"

const TABS = ["overview", "crmManager", "clients", "matters", "parties", "engagements", "conflicts", "activity"] as const

export function FirmView(props: {
  readonly tab: string
  readonly onTab: (tab: string) => void
  readonly clients: ReadonlyArray<ClientItem>
  readonly parties: ReadonlyArray<PartyItem>
  readonly matters: ReadonlyArray<MatterInfo>
  readonly chat: ReadonlyArray<ChatMessage>
  readonly chatInput: string
  readonly onChatInput: (value: string) => void
  readonly onSend: () => void
  readonly endRef: RefObject<HTMLDivElement | null>
  readonly onCreateClient: (name: string) => void
  readonly onCreateParty: (input: { name: string; role: string; matterId?: string; email?: string }) => void
  readonly onCreateMatter: (title: string) => void
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "170px 1fr", gap: 14 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => props.onTab(tab)}
            style={{ ...btn, textAlign: "left", background: props.tab === tab ? "#1f6feb33" : "transparent", border: "1px solid transparent" }}
          >
            {tab}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {props.tab === "overview" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
            {[
              ["Clients", props.clients.length],
              ["Matters", props.matters.length],
              ["Parties", props.parties.length]
            ].map(([label, value]) => (
              <div key={String(label)} style={panel}>
                <div style={{ fontSize: 11, color: "#8b949e" }}>{label}</div>
                <div style={{ fontSize: 24, fontWeight: 700 }}>{value}</div>
              </div>
            ))}
          </div>
        )}
        {props.tab === "crmManager" && (
          <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, color: "#8b949e" }}>
              Firm CRM Manager. It reads and proposes through authorized services and cannot approve conflicts or engagements.
            </div>
            <ChatPanel chat={props.chat} value={props.chatInput} onChange={props.onChatInput} onSend={props.onSend} endRef={props.endRef} />
          </div>
        )}
        {props.tab === "clients" && (
          <Section title="Clients">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                props.onCreateClient(formText(form, "name"))
                event.currentTarget.reset()
              }}
              style={{ display: "flex", gap: 6 }}
            >
              <input name="name" placeholder="Client name" required style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
              <button type="submit" style={btn}>Add client</button>
            </form>
            {props.clients.map((client) => (
              <div key={client.id} style={{ fontSize: 12 }}>{client.name} · {client.kind} · {client.email ?? "no email"}</div>
            ))}
          </Section>
        )}
        {props.tab === "matters" && (
          <Section title="Matters">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                props.onCreateMatter(formText(form, "title"))
                event.currentTarget.reset()
              }}
              style={{ display: "flex", gap: 6 }}
            >
              <input name="title" placeholder="Matter title" required style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
              <button type="submit" style={btn}>Create matter</button>
            </form>
            {props.matters.map((matter) => (
              <div key={matter.id} style={{ fontSize: 12 }}>{matter.title} · {matter.status}</div>
            ))}
          </Section>
        )}
        {props.tab === "parties" && (
          <Section title="Parties">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                const matterId = formText(form, "matterId")
                const email = formText(form, "email")
                props.onCreateParty({
                  name: formText(form, "name"),
                  role: formText(form, "role") || "other",
                  ...(matterId ? { matterId } : {}),
                  ...(email ? { email } : {})
                })
                event.currentTarget.reset()
              }}
              style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
            >
              <input name="name" placeholder="Party name" required style={{ flex: 1, minWidth: 130, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
              <input name="role" placeholder="Role (buyer, defendant...)" style={{ width: 150, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
              <input name="matterId" placeholder="Matter ID (optional)" style={{ width: 170, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
              <input name="email" placeholder="Email (optional)" style={{ width: 170, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
              <button type="submit" style={btn}>Add party</button>
            </form>
            {props.parties.map((party) => (
              <div key={party.id} style={{ fontSize: 12 }}>{party.name} · {party.role} {party.matterId ? `· ${party.matterId}` : ""}</div>
            ))}
          </Section>
        )}
        {(props.tab === "engagements" || props.tab === "conflicts") && (
          <Section title={props.tab === "engagements" ? "Engagements" : "Conflicts"}>
            <div style={{ fontSize: 12, color: "#8b949e" }}>
              No {props.tab} records configured. These are extension/workflow contributions; approvals remain human-only.
            </div>
          </Section>
        )}
        {props.tab === "activity" && (
          <Section title="Firm activity">
            <div style={{ fontSize: 12, color: "#8b949e" }}>Activity is shown in each matter and in Audit.</div>
          </Section>
        )}
      </div>
    </div>
  )
}
