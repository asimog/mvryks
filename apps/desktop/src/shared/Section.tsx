import type { ReactNode } from "react"

export const panel = {
  background: "#161b22",
  border: "1px solid #2b333f",
  borderRadius: 8,
  padding: 14
} as const

export const btn = {
  padding: "6px 10px",
  background: "#21262d",
  color: "#e6edf3",
  border: "1px solid #30363d",
  borderRadius: 6,
  cursor: "pointer",
  fontSize: 12
} as const

export function Section(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div style={panel}>
      <div style={{ fontSize: 11, textTransform: "uppercase", color: "#8b949e", marginBottom: 6 }}>{props.title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>{props.children}</div>
    </div>
  )
}
