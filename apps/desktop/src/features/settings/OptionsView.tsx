import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { asText } from "../../shared/forms"
import { Section } from "../../shared/Section"

export function OptionsView() {
  const { session, settings } = useDesktopRuntime()
  const sessionState = useStore(session.store)
  const { extensions } = useStore(settings.store)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Section title="Extensions">
        {extensions.map((extension) => (
          <div key={String(extension.id)} style={{ fontSize: 12 }}>
            {asText(extension.name ?? extension.id)} · v{asText(extension.activeVersion)} · {asText(extension.status)}
          </div>
        ))}
      </Section>
      <Section title="Workspace sessions">
        {sessionState.sessions.map((item) => (
          <div key={item.id} style={{ fontSize: 12 }}>
            {item.matterId ?? "global"} · {item.selectedView} · tabs {item.rightPaneTabs.join(", ") || "none"}
          </div>
        ))}
      </Section>
      <Section title="Extension Builder / Creator Mode">
        <div style={{ fontSize: 12, color: "#8b949e" }}>
          Creator work runs in the isolated `maverick-creator` staging worker and must pass validation, staging, and human approval before activation.
        </div>
        <button
          onClick={() => {
            session.clearScope()
            void session.sendChat({
              key: "creator",
              prefix: "[Creator] ",
              matterIds: [],
              profileId: "maverick-creator",
              purpose: "planning"
            })
          }}
        >
          Open creator staging workspace
        </button>
      </Section>
    </div>
  )
}
