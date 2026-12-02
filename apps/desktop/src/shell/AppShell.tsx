import { useStore } from "@mvryks/client-framework"
import { PanelRightOpen } from "lucide-react"
import { useDesktopRuntime } from "../client/context"
import { ChatPanel } from "../shared/ChatPanel"
import { Badge } from "../shared/ui/Badge"
import { Button } from "../shared/ui/Button"
import { SplitGroup, SplitHandle, SplitPanel } from "../shared/ui/Resizable"
import { GlobalRail } from "./GlobalRail"
import { RightPane } from "./RightPane"
import { WorkspaceInitGate } from "./WorkspaceInitGate"

export function AppShell() {
  const { session } = useDesktopRuntime()
  const state = useStore(session.store)

  if (state.needsInit) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
        <WorkspaceInitGate />
      </div>
    )
  }

  const activeMatter = state.matters.find((m) => m.id === state.activeMatterId) ?? null
  const scopeLabels = state.scopeIds
    .map((id) => state.matters.find((m) => m.id === id)?.title ?? id)
    .join(", ")
  const activeChat = state.chats[state.activeChatKey] ?? []

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      <GlobalRail />

      <div className="flex min-w-0 flex-1 flex-col">
        {state.errorMsg ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 border-b border-rose-800 bg-rose-950/80 px-3 py-1.5 text-xs text-rose-200"
          >
            <span>{state.errorMsg}</span>
            <Button size="xs" onClick={() => session.clearError()}>
              Dismiss
            </Button>
          </div>
        ) : null}

        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-300">
            <span className="font-medium text-slate-100">
              {activeMatter
                ? `${activeMatter.title} (${activeMatter.slug})`
                : "What would you like to work on?"}
            </span>
            {scopeLabels ? <span className="text-[11px] text-slate-400">Scope: {scopeLabels}</span> : null}
            <Badge tone={state.agentStatus === "paused" ? "warn" : state.agentStatus === "running" ? "info" : "neutral"}>
              Agent: {state.agentStatus}
            </Badge>
          </div>
          {!state.rightOpen ? (
            <Button size="xs" onClick={() => session.setRightOpen(true)}>
              <PanelRightOpen className="h-3.5 w-3.5" />
              Open workbench
            </Button>
          ) : null}
        </div>

        <SplitGroup className="min-h-0 flex-1">
          <SplitPanel defaultSize={state.rightOpen ? 46 : 100} minSize={30}>
            <main aria-label="Center workspace chat" className="flex h-full min-w-0 flex-col bg-slate-950 p-3">
              <ChatPanel
                chat={activeChat}
                value={state.chatInput}
                onChange={session.setChatInput}
                onSend={() =>
                  void session.sendChat({
                    key: state.activeChatKey,
                    matterIds: activeMatter ? [activeMatter.id] : state.scopeIds
                  })
                }
                contextChips={state.contextChips}
                onRemoveChip={session.removeContextChip}
                placeholder={
                  activeMatter
                    ? `Ask Maverick about ${activeMatter.title}...`
                    : "Ask Maverick anything across your firm..."
                }
              />
            </main>
          </SplitPanel>

          {state.rightOpen ? (
            <>
              <SplitHandle />
              <SplitPanel defaultSize={54} minSize={28}>
                <RightPane />
              </SplitPanel>
            </>
          ) : null}
        </SplitGroup>
      </div>
    </div>
  )
}
