import type { WorkspaceSessionItem } from "../types"
import { Section } from "../components/Section"
import { asText } from "../lib/invoke"

export function OptionsView(props: {
  readonly extensions: ReadonlyArray<Record<string, unknown>>
  readonly sessions: ReadonlyArray<WorkspaceSessionItem>
  readonly onOpenExtensionBuilder: () => void
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Section title="Extensions">
        {props.extensions.map((extension) => (
          <div key={String(extension.id)} style={{ fontSize: 12 }}>
            {asText(extension.name ?? extension.id)} · v{asText(extension.activeVersion)} · {asText(extension.status)}
          </div>
        ))}
      </Section>
      <Section title="Workspace sessions">
        {props.sessions.map((session) => (
          <div key={session.id} style={{ fontSize: 12 }}>
            {session.matterId ?? "global"} · {session.selectedView} · tabs {session.rightPaneTabs.join(", ") || "none"}
          </div>
        ))}
      </Section>
      <Section title="Extension Builder / Creator Mode">
        <div style={{ fontSize: 12, color: "#8b949e" }}>
          Creator work runs in the isolated `maverick-creator` staging worker and must pass validation, staging, and human approval before activation.
        </div>
        <button onClick={props.onOpenExtensionBuilder}>Open creator staging workspace</button>
      </Section>
    </div>
  )
}
