import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { Section } from "../../shared/Section"
import { Badge } from "../../shared/ui/Badge"
import { Button } from "../../shared/ui/Button"

export function MatterWorkspace({ section }: { readonly section?: "overview" | "knowledge" | "settings" }) {
  const { matters, session } = useDesktopRuntime()
  const m = useStore(matters.store)
  const s = useStore(session.store)

  const activeMatter = s.matters.find((item) => item.id === s.activeMatterId) ?? null
  if (!activeMatter) {
    return <p className="text-xs text-slate-400">Select a matter in the navigation rail.</p>
  }

  if (section === "knowledge") {
    return (
      <Section
        title="Knowledge"
        actions={
          <Button size="xs" variant="primary" onClick={() => void matters.checkKnowledgeStatus()}>
            Check index status
          </Button>
        }
      >
        <p className="text-xs text-slate-400">
          Matter knowledge index for {activeMatter.title} ({activeMatter.slug}).
        </p>
      </Section>
    )
  }

  if (section === "settings") {
    return (
      <Section title="Matter settings">
        <div className="space-y-1.5 text-xs text-slate-300">
          <div>
            <span className="text-slate-400">Matter ID:</span> <code>{activeMatter.id}</code>
          </div>
          <div>
            <span className="text-slate-400">Slug:</span> {activeMatter.slug}
          </div>
          <div>
            <span className="text-slate-400">Status:</span> <Badge tone="info">{activeMatter.status}</Badge>
          </div>
        </div>
      </Section>
    )
  }

  return (
    <div className="space-y-3">
      <Section title={`${activeMatter.title} (${activeMatter.slug})`}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <Badge tone="info">{activeMatter.status}</Badge>
          {activeMatter.practiceAreaIds && activeMatter.practiceAreaIds.length > 0 ? (
            <Badge tone="neutral">{activeMatter.practiceAreaIds.join(", ")}</Badge>
          ) : null}
          {m.legalContext && m.legalContext.jurisdictions.length > 0 ? (
            <span className="text-[11px] text-slate-400">
              Jurisdictions: {m.legalContext.jurisdictions.join(", ")}
            </span>
          ) : null}
        </div>
        {activeMatter.summary ? (
          <p className="mt-2 text-xs text-slate-300">{activeMatter.summary}</p>
        ) : null}
      </Section>

      <Section
        title="CaseManager"
        actions={
          <div className="flex items-center gap-1.5">
            <Button size="xs" onClick={() => session.setMatterView("caseManager")}>
              CaseManager
            </Button>
            <Button size="xs" variant="primary" onClick={() => void matters.proposeSummary()}>
              Propose summary
            </Button>
          </div>
        }
      >
        {m.memory.length === 0 ? (
          <p className="text-xs text-slate-400">No structured matter memory entries yet.</p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {m.memory.map((item) => (
              <li key={item.id} className="rounded border border-slate-800 bg-slate-950/60 p-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="neutral">{item.category}</Badge>
                  <Badge tone={item.verificationState === "accepted" ? "success" : "warn"}>
                    {item.verificationState}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-200">{item.content}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Parties">
        {m.matterParties.length === 0 ? (
          <p className="text-xs text-slate-400">No parties linked.</p>
        ) : (
          <ul className="space-y-1 text-xs text-slate-300">
            {m.matterParties.map((party) => (
              <li key={party.id} className="flex items-center justify-between">
                <span>{party.name}</span>
                <Badge tone="neutral">{party.role}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Matter tasks & agenda">
        {m.matterTasks.length === 0 && m.agenda.length === 0 ? (
          <p className="text-xs text-slate-400">No open tasks or deadlines.</p>
        ) : (
          <ul className="space-y-1 text-xs text-slate-300">
            {m.matterTasks.map((task) => (
              <li key={task.id} className="flex items-center justify-between">
                <span>{task.title}</span>
                <Badge tone="neutral">{task.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
