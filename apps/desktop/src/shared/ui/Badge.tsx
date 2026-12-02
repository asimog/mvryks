import type { ReactNode } from "react"

export function Badge(props: {
  readonly children: ReactNode
  readonly tone?: "neutral" | "info" | "warn" | "success" | "danger"
  readonly className?: string
}) {
  const toneClass =
    props.tone === "info"
      ? "bg-blue-500/15 text-blue-200 border-blue-500/30"
      : props.tone === "warn"
        ? "bg-amber-500/15 text-amber-200 border-amber-500/30"
        : props.tone === "success"
          ? "bg-emerald-500/15 text-emerald-200 border-emerald-500/30"
          : props.tone === "danger"
            ? "bg-red-500/15 text-red-200 border-red-500/30"
            : "bg-slate-800 text-slate-300 border-slate-700"
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${toneClass} ${props.className ?? ""}`}>
      {props.children}
    </span>
  )
}
