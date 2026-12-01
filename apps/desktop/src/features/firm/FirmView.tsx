import { useStore } from "@mvryks/client-framework"
import { useRef } from "react"
import { useDesktopRuntime } from "../../client/context"
import { EMPTY_CHAT } from "../../client/session"
import { ChatPanel } from "../../shared/ChatPanel"
import { formText } from "../../shared/forms"
import { Section, btn, panel } from "../../shared/Section"

const TABS = ["overview", "crmManager", "clients", "matters", "parties", "engagements", "conflicts", "activity"] as const

export function FirmView() {
  const { session, firm } = useDesktopRuntime()
  const sessionState = useStore(session.store)
  const firmState = useStore(firm.store)
  const endRef = useRef<HTMLDivElement | null>(null)
  const chat = sessionState.chats.firm ?? EMPTY_CHAT

  return (
    <div style={{ display: "grid", gridTemplateColumns: "170px 1fr", gap: 14 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => firm.setTab(tab)}
            style={{
              ...btn,
              textAlign: "left",
              background: firmState.tab === tab ? "#1f6feb33" : "transparent",
              border: "1px solid transparent"
            }}
          >
            {tab}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {firmState.tab === "overview" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
            {[
              ["Clients", firmState.clients.length],
              ["Matters", sessionState.matters.length],
              ["Parties", firmState.parties.length]
            ].map(([label, value]) => (
              <div key={String(label)} style={panel}>
                <div style={{ fontSize: 11, color: "#8b949e" }}>{label}</div>
                <div style={{ fontSize: 24, fontWeight: 700 }}>{value}</div>
              </div>
            ))}
          </div>
        )}
        {firmState.tab === "crmManager" && (
          <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, color: "#8b949e" }}>
              Firm CRM Manager. It reads and proposes through authorized services and cannot approve conflicts or engagements.
            </div>
            <ChatPanel
              chat={chat}
              value={sessionState.chatInput}
              onChange={session.setChatInput}
              onSend={() =>
                void session.sendChat({
                  key: "firm",
                  prefix: "[Firm CRM Manager] ",
                  matterIds: [],
                  profileId: "maverick-admin",
                  purpose: "general"
                })
              }
              endRef={endRef}
            />
          </div>
        )}
        {firmState.tab === "clients" && (
          <Section title="Clients">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                void firm.createClient(formText(form, "name"))
                event.currentTarget.reset()
              }}
              style={{ display: "flex", gap: 6 }}
            >
              <input
                name="name"
                placeholder="Client name"
                required
                style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
              />
              <button type="submit" style={btn}>Add client</button>
            </form>
            {firmState.clients.map((client) => (
              <div key={client.id} style={{ fontSize: 12 }}>
                {client.name} · {client.kind} · {client.email ?? "no email"}
              </div>
            ))}
          </Section>
        )}
        {firmState.tab === "matters" && (
          <Section title="Matters">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                void firm.createMatter(formText(form, "title"))
                event.currentTarget.reset()
              }}
              style={{ display: "flex", gap: 6 }}
            >
              <input
                name="title"
                placeholder="Matter title"
                required
                style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
              />
              <button type="submit" style={btn}>Create matter</button>
            </form>
            {sessionState.matters.map((matter) => (
              <div key={matter.id} style={{ fontSize: 12 }}>
                {matter.title} · {matter.status}
              </div>
            ))}
          </Section>
        )}
        {firmState.tab === "parties" && (
          <Section title="Parties">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                const matterId = formText(form, "matterId")
                const email = formText(form, "email")
                void firm.createParty({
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
            {firmState.parties.map((party) => (
              <div key={party.id} style={{ fontSize: 12 }}>
                {party.name} · {party.role} {party.matterId ? `· ${party.matterId}` : ""}
              </div>
            ))}
          </Section>
        )}
        {(firmState.tab === "engagements" || firmState.tab === "conflicts") && (
          <Section title={firmState.tab === "engagements" ? "Engagements" : "Conflicts"}>
            <div style={{ fontSize: 12, color: "#8b949e" }}>
              No {firmState.tab} records configured. These are extension/workflow contributions; approvals remain human-only.
            </div>
          </Section>
        )}
        {firmState.tab === "activity" && (
          <Section title="Firm activity">
            <div style={{ fontSize: 12, color: "#8b949e" }}>Activity is shown in each matter and in Audit.</div>
          </Section>
        )}
      </div>
    </div>
  )
}
