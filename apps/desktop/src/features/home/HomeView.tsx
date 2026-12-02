import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { Section } from "../../shared/Section"
import { Badge } from "../../shared/ui/Badge"
import { Button } from "../../shared/ui/Button"

export function HomeView() {
  const { home, session, threads } = useDesktopRuntime()
  const h = useStore(home.store)
  const s = useStore(session.store)
  const t = useStore(threads.store)

  return (
    <div className="space-y-3">
      <Section title="Workspace overview">
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[11px] text-slate-400">Open matters</div>
            <div className="text-base font-semibold text-slate-100">{h.dashboard?.activeMatters ?? 0}</div>
          </div>
          <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[11px] text-slate-400">Pending approvals</div>
            <div className="text-base font-semibold text-amber-300">{h.dashboard?.pendingApprovals ?? 0}</div>
          </div>
          <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[11px] text-slate-400">Active threads</div>
            <div className="text-base font-semibold text-slate-100">{t.threads.length}</div>
          </div>
        </div>
      </Section>

      <Section title="Chat scope">
        <p className="mb-2 text-xs text-slate-400">
          Select matters to include as context in your workspace chat.
        </p>
        <div className="flex flex-wrap gap-2">
          {s.matters.map((matter) => {
            const active = s.scopeIds.includes(matter.id)
            return (
              <label
                key={matter.id}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-xs ${
                  active
                    ? "border-blue-600 bg-blue-950/60 text-blue-100"
                    : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => session.toggleScope(matter.id)}
                />
                {matter.title}
              </label>
            )
          })}
        </div>
      </Section>

      <Section title="Recent threads">
        {t.threads.length === 0 ? (
          <p className="text-xs text-slate-400">No recent conversation threads.</p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {t.threads.slice(0, 8).map((thread) => {
              const primaryMatterId = thread.matterIds[0]
              return (
                <li
                  key={thread.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/50 px-2 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-200">{thread.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {thread.scope} · {thread.active ? "active" : "archived"}
                    </div>
                  </div>
                  {primaryMatterId ? (
                    <Button size="xs" onClick={() => session.openMatterFromThread(primaryMatterId)}>
                      Open
                    </Button>
                  ) : (
                    <Badge tone="neutral">Global</Badge>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Section>
    </div>
  )
}
