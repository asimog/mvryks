import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { Section, btn } from "../../shared/Section"

export function SettingsView() {
  const { session, settings } = useDesktopRuntime()
  const sessionState = useStore(session.store)
  const settingsState = useStore(settings.store)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 720 }}>
      <Section title="Workspace">
        <div style={{ fontSize: 12 }}>Firm: {sessionState.workspace?.firmName ?? "—"}</div>
        <div style={{ fontSize: 12 }}>Root: {sessionState.workspace?.rootPath ?? "—"}</div>
        <div style={{ fontSize: 12 }}>Acting user: {sessionState.actor}</div>
      </Section>
      <Section title="Shared model provider credentials">
        <div style={{ fontSize: 12, color: "#8b949e" }}>
          Credentials are shared by isolated profiles through the Pi SDK AuthStorage; worker scripts cannot read them.
        </div>
        {settingsState.sharedAgentDir && (
          <div style={{ fontSize: 11, color: "#8b949e", fontFamily: "monospace" }}>
            {settingsState.sharedAgentDir}
          </div>
        )}
        <div style={{ display: "flex", gap: 6 }}>
          <input
            value={settingsState.providerId}
            onChange={(event) => settings.setProviderId(event.target.value)}
            placeholder="provider"
            style={{ width: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
          />
          <input
            type="password"
            value={settingsState.apiKey}
            onChange={(event) => settings.setApiKey(event.target.value)}
            placeholder="API key"
            style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
          />
          <button onClick={() => void settings.saveProvider()} style={btn}>Save</button>
          <button onClick={() => void settings.refreshProviders()} style={btn}>Refresh</button>
        </div>
        {settingsState.providerStatus && (
          <div style={{ fontSize: 12, color: "#3fb950" }}>{settingsState.providerStatus}</div>
        )}
        {settingsState.credentials.map((credential) => (
          <div key={credential.providerId} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span>
              {credential.providerId} · {credential.configured ? `configured (${credential.source})` : "not configured"}
            </span>
            {credential.source === "auth.json" && (
              <button onClick={() => void settings.removeProvider(credential.providerId)} style={btn}>
                Remove
              </button>
            )}
          </div>
        ))}
      </Section>
    </div>
  )
}
