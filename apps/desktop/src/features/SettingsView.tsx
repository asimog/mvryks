import type { ProviderCredentialItem, WorkspaceInfo } from "../types"
import { Section, btn } from "../components/Section"

export function SettingsView(props: {
  readonly workspace: WorkspaceInfo | null
  readonly actor: string
  readonly sharedAgentDir: string | null
  readonly credentials: ReadonlyArray<ProviderCredentialItem>
  readonly providerId: string
  readonly apiKey: string
  readonly status: string | null
  readonly onProviderId: (value: string) => void
  readonly onApiKey: (value: string) => void
  readonly onSave: () => void
  readonly onRemove: (providerId: string) => void
  readonly onRefresh: () => void
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 720 }}>
      <Section title="Workspace">
        <div style={{ fontSize: 12 }}>Firm: {props.workspace?.firmName ?? "—"}</div>
        <div style={{ fontSize: 12 }}>Root: {props.workspace?.rootPath ?? "—"}</div>
        <div style={{ fontSize: 12 }}>Acting user: {props.actor}</div>
      </Section>
      <Section title="Shared model provider credentials">
        <div style={{ fontSize: 12, color: "#8b949e" }}>
          Credentials are shared by isolated profiles through the Pi SDK AuthStorage; worker scripts cannot read them.
        </div>
        {props.sharedAgentDir && <div style={{ fontSize: 11, color: "#8b949e", fontFamily: "monospace" }}>{props.sharedAgentDir}</div>}
        <div style={{ display: "flex", gap: 6 }}>
          <input value={props.providerId} onChange={(event) => props.onProviderId(event.target.value)} placeholder="provider" style={{ width: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
          <input type="password" value={props.apiKey} onChange={(event) => props.onApiKey(event.target.value)} placeholder="API key" style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
          <button onClick={props.onSave} style={btn}>Save</button>
          <button onClick={props.onRefresh} style={btn}>Refresh</button>
        </div>
        {props.status && <div style={{ fontSize: 12, color: "#3fb950" }}>{props.status}</div>}
        {props.credentials.map((credential) => (
          <div key={credential.providerId} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span>{credential.providerId} · {credential.configured ? `configured (${credential.source})` : "not configured"}</span>
            {credential.source === "auth.json" && (
              <button onClick={() => props.onRemove(credential.providerId)} style={btn}>Remove</button>
            )}
          </div>
        ))}
      </Section>
    </div>
  )
}
