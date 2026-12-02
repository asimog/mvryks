import type { ReactNode } from "react"
import { Group, Panel, Separator } from "react-resizable-panels"

const hasResizeObserver = (): boolean => typeof ResizeObserver !== "undefined"

export function SplitGroup(props: { readonly children: ReactNode; readonly className?: string }) {
  if (!hasResizeObserver()) {
    return <div className={`flex h-full w-full min-h-0 ${props.className ?? ""}`}>{props.children}</div>
  }
  return (
    <Group orientation="horizontal" className={`flex h-full w-full min-h-0 ${props.className ?? ""}`}>
      {props.children}
    </Group>
  )
}

export function SplitPanel(props: {
  readonly children: ReactNode
  readonly defaultSize?: number | string
  readonly minSize?: number | string
  readonly className?: string
}) {
  if (!hasResizeObserver()) {
    return <div className={`flex flex-col min-w-0 min-h-0 ${props.className ?? ""}`}>{props.children}</div>
  }
  return (
    <Panel
      {...(props.defaultSize !== undefined ? { defaultSize: props.defaultSize } : {})}
      {...(props.minSize !== undefined ? { minSize: props.minSize } : {})}
      className={`flex flex-col min-w-0 min-h-0 ${props.className ?? ""}`}
    >
      {props.children}
    </Panel>
  )
}

export function SplitHandle() {
  if (!hasResizeObserver()) {
    return <div className="w-px bg-slate-800 shrink-0" />
  }
  return <Separator className="w-1 bg-slate-800 hover:bg-blue-500/60 transition-colors shrink-0 cursor-col-resize" />
}
