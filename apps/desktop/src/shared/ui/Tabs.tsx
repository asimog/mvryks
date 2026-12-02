import * as TabsPrimitive from "@radix-ui/react-tabs"
import type { ComponentPropsWithoutRef } from "react"

export const Tabs = TabsPrimitive.Root

export function TabsList(props: ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  const { className = "", ...rest } = props
  return (
    <TabsPrimitive.List
      className={`flex items-center gap-1 overflow-x-auto border-b border-slate-800 px-2 py-1.5 ${className}`}
      {...rest}
    />
  )
}

export function TabsTrigger(props: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  const { className = "", ...rest } = props
  return (
    <TabsPrimitive.Trigger
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 data-[state=active]:bg-blue-600/25 data-[state=active]:text-blue-100 data-[state=active]:border data-[state=active]:border-blue-500/40 cursor-pointer ${className}`}
      {...rest}
    />
  )
}

export function TabsContent(props: ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  const { className = "", ...rest } = props
  return <TabsPrimitive.Content className={`flex-1 min-h-0 overflow-y-auto p-3 ${className}`} {...rest} />
}
