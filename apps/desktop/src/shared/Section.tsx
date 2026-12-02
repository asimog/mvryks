import type { CSSProperties, ReactNode } from "react"

export const panel: CSSProperties = {
  border: "1px solid #1e293b",
  borderRadius: 8,
  padding: 12,
  marginBottom: 10,
  background: "rgba(15, 23, 42, 0.75)",
  color: "#e2e8f0"
}

export const btn: CSSProperties = {
  background: "#0f172a",
  border: "1px solid #334155",
  borderRadius: 6,
  padding: "4px 10px",
  color: "#e2e8f0",
  cursor: "pointer",
  fontSize: 12
}

export function Section({
  title,
  actions,
  children
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mb-3 rounded-lg border border-slate-800 bg-slate-900/75 p-3 shadow-xs">
      <div className="mb-2 flex items-center justify-between gap-2">
        <strong className="text-xs font-semibold tracking-wide text-slate-200">{title}</strong>
        {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}
