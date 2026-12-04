import { createEventBus, createStore, defineCommand, type EventBus, type Store } from "@mvryks/client-framework"
import { AGENT_CHANNELS } from "../../shared/channels"
import type {
  ApprovalItem,
  Area,
  CalendarItem,
  ChatConversationCard,
  ChatMessage,
  DashboardSummary,
  EditorRefItem,
  MatterCaseManagerItem,
  MatterInfo,
  MvryksBridge,
  TaskItem,
  ThreadItem,
  UserInfo,
  WorkspaceInfo,
  WorkspaceSessionItem
} from "../../shared/ipc"
import { asRecord, errorMessage } from "../shared/forms"
import { deriveChatKey, caseManagerThreadForMatter } from "./chatKey"
import type { DesktopCommands } from "./desktopCommands"

export interface CoreRefreshPayload {
  readonly actor: string
  readonly dashboard: DashboardSummary
  readonly tasks: ReadonlyArray<TaskItem>
  readonly agenda: ReadonlyArray<CalendarItem>
  readonly threads: ReadonlyArray<ThreadItem>
  readonly sessions: ReadonlyArray<WorkspaceSessionItem>
  readonly matters: ReadonlyArray<MatterInfo>
}

export type SessionLifecycleEvent =
  | { readonly type: "coreRefreshed"; readonly payload: CoreRefreshPayload }
  | { readonly type: "firmArea"; readonly actor: string }
  | { readonly type: "personalArea"; readonly actor: string }
  | { readonly type: "optionsArea"; readonly actor: string }
  | { readonly type: "settingsArea"; readonly actor: string }
  | { readonly type: "beforeMatterSwitch" }
  | { readonly type: "matterActive"; readonly actor: string; readonly matterId: string }

export interface ContextAttachment {
  readonly id: string
  readonly label: string
  readonly quote: string
  readonly documentId?: string
  readonly versionNo?: number
  readonly sha256?: string
  readonly pageNumber?: number
  readonly url?: string
}

export interface SessionState {
  readonly actor: string
  readonly users: ReadonlyArray<UserInfo>
  readonly workspace: WorkspaceInfo | null
  readonly needsInit: boolean
  readonly errorMsg: string | null
  readonly area: Area
  readonly navCollapsed: boolean
  readonly rightOpen: boolean
  readonly globalRightTab: string
  readonly matters: ReadonlyArray<MatterInfo>
  readonly activeMatterId: string | null
  readonly threads: ReadonlyArray<ThreadItem>
  readonly activeThreadId: string | null
  readonly scopeIds: ReadonlyArray<string>
  readonly sessions: ReadonlyArray<WorkspaceSessionItem>
  readonly matterViews: Readonly<Record<string, string>>
  readonly rightTabs: Readonly<Record<string, string>>
  readonly browserUrls: Readonly<Record<string, string>>
  readonly sessionIds: Readonly<Record<string, string>>
  readonly chats: Readonly<Record<string, ReadonlyArray<ChatMessage>>>
  readonly chatInput: string
  readonly contextChips: ReadonlyArray<ContextAttachment>
  readonly agentStatus: string
  readonly assignments: Readonly<Record<string, string>>
  readonly activeChatKey: string
  readonly bootstrapped: boolean
}

const INITIAL_SESSION_STATE: SessionState = {
  actor: "owner",
  users: [],
  workspace: null,
  needsInit: false,
  errorMsg: null,
  area: "home",
  navCollapsed: false,
  rightOpen: true,
  globalRightTab: "overview",
  matters: [],
  activeMatterId: null,
  threads: [],
  activeThreadId: null,
  scopeIds: [],
  sessions: [],
  matterViews: {},
  rightTabs: {},
  browserUrls: {},
  sessionIds: {},
  chats: {},
  chatInput: "",
  contextChips: [],
  agentStatus: "idle",
  assignments: {},
  activeChatKey: "home",
  bootstrapped: false
}

export const EMPTY_CHAT: ReadonlyArray<ChatMessage> = []

export function deriveScopeLabel(
  scopeIds: ReadonlyArray<string>,
  matters: ReadonlyArray<MatterInfo>
): string {
  if (scopeIds.length === 0) return "General (no matter)"
  if (scopeIds.length === 1) {
    return matters.find((matter) => matter.id === scopeIds[0])?.title ?? "1 matter"
  }
  return `${scopeIds.length} matters (explicit cross-matter)`
}

export interface SessionModel {
  readonly store: Store<SessionState>
  readonly lifecycle: EventBus<SessionLifecycleEvent>
  readonly setError: (err: unknown) => void
  readonly clearError: () => void
  readonly bootstrap: () => Promise<void>
  readonly refreshCore: (currentActor?: string) => Promise<void>
  readonly initWorkspace: (input: {
    readonly firmName: string
    readonly rootPath: string
    readonly ownerDisplayName: string
  }) => Promise<void>
  readonly switchActor: (nextActor: string) => Promise<void>
  readonly setArea: (nextArea: Area) => void
  readonly toggleNav: () => void
  readonly setRightOpen: (open: boolean) => void
  readonly switchMatter: (matterId: string) => Promise<void>
  readonly toggleScope: (matterId: string) => void
  readonly clearScope: () => void
  readonly setMatterView: (view: string) => void
  readonly setRightTab: (rightTab: string) => void
  readonly setBrowserUrl: (url: string) => void
  readonly attachContextChip: (chip: Omit<ContextAttachment, "id">) => void
  readonly removeContextChip: (id: string) => void
  readonly persistEditorRefs: (matterId: string, editorRefs: ReadonlyArray<EditorRefItem>) => Promise<void>
  readonly decideApproval: (input: {
    readonly approvalId: string
    readonly decision: "approved" | "rejected"
    readonly rationale?: string
  }) => Promise<void>
  readonly setChatInput: (value: string) => void
  readonly sendChat: (options: {
    readonly key: string
    readonly prefix?: string
    readonly matterIds: ReadonlyArray<string>
    readonly profileId?: string
    readonly purpose?: "general" | "research" | "drafting" | "review" | "planning" | "other"
  }) => Promise<void>
  readonly handleAguiEvent: (rawEvent: unknown) => void
  readonly openMatterFromThread: (matterId: string | undefined) => void
}

export function createSessionModel(bridge: MvryksBridge, commands: DesktopCommands): SessionModel {
  const startAgent = defineCommand<typeof AGENT_CHANNELS.start, unknown, Record<string, unknown>>(
    bridge,
    AGENT_CHANNELS.start
  )
  const submitAgentRun = defineCommand<typeof AGENT_CHANNELS.submitRun, unknown, unknown>(
    bridge,
    AGENT_CHANNELS.submitRun
  )
  const store = createStore<SessionState>(INITIAL_SESSION_STATE)
  const lifecycle = createEventBus<SessionLifecycleEvent>()

  const setError = (err: unknown) => {
    store.setState((prev) => ({ ...prev, errorMsg: errorMessage(err) }))
  }

  const clearError = () => {
    store.setState((prev) => ({ ...prev, errorMsg: null }))
  }

  const ensureCaseManager = async (currentActor: string, matterId: string): Promise<string | null> => {
    const state = store.getSnapshot()
    const existing = caseManagerThreadForMatter(state.threads, matterId)
    if (existing) return existing
    try {
      const created = await commands.call<MatterCaseManagerItem>("matter.caseManager", { actor: currentActor, matterId })
      const thread: ThreadItem = {
        id: created.threadId,
        title: created.title,
        purpose: created.purpose,
        scope: "single_matter",
        matterIds: [created.matterId],
        agentProfile: "maverick-legal",
        sessionId: created.sessionId,
        summary: "",
        active: created.active
      }
      store.setState((prev) => ({
        ...prev,
        threads: prev.threads.some((candidate) => candidate.id === thread.id)
          ? prev.threads
          : [thread, ...prev.threads]
      }))
      return thread.id
    } catch (err) {
      setError(err)
      return null
    }
  }

  const ensureSession = async (
    currentActor: string,
    matterId: string,
    threadId?: string | null
  ): Promise<WorkspaceSessionItem | null> => {
    const state = store.getSnapshot()
    const existingId = state.sessionIds[matterId]
    if (existingId) {
      const found = state.sessions.find((session) => session.id === existingId)
      if (found) {
        if (threadId && found.activeThreadId !== threadId) {
          try {
            await commands.call("workspaceSession.update", {
              actor: currentActor,
              sessionId: found.id,
              activeThreadId: threadId
            })
            store.setState((prev) => ({
              ...prev,
              sessions: prev.sessions.map((session) =>
                session.id === found.id ? { ...session, activeThreadId: threadId } : session
              )
            }))
          } catch (err) {
            setError(err)
          }
        }
        return found
      }
    }
    const existing = state.sessions.find((session) => session.matterId === matterId)
    if (existing) {
      store.setState((prev) => ({
        ...prev,
        sessionIds: { ...prev.sessionIds, [matterId]: existing.id }
      }))
      return existing
    }
    try {
      const created = await commands.call<WorkspaceSessionItem>("workspaceSession.create", {
        actor: currentActor,
        matterId,
        ...(threadId ? { activeThreadId: threadId } : {}),
        selectedView: "overview"
      })
      const browserUrl = typeof created.browserState.url === "string" ? created.browserState.url : ""
      store.setState((prev) => ({
        ...prev,
        sessionIds: { ...prev.sessionIds, [matterId]: created.id },
        sessions: [created, ...prev.sessions],
        matterViews: { ...prev.matterViews, [matterId]: created.selectedView },
        browserUrls: { ...prev.browserUrls, [matterId]: browserUrl }
      }))
      return created
    } catch (err) {
      setError(err)
      return null
    }
  }

  const persistSession = async (
    matterId: string,
    patch: {
      readonly view?: string
      readonly rightTab?: string
      readonly browserUrl?: string
      readonly editorRefs?: ReadonlyArray<EditorRefItem>
    }
  ) => {
    const state = store.getSnapshot()
    const sessionId = state.sessionIds[matterId]
    if (!sessionId) return
    try {
      await commands.call("workspaceSession.update", {
        actor: state.actor,
        sessionId,
        ...(patch.view !== undefined ? { selectedView: patch.view } : {}),
        ...(patch.rightTab !== undefined ? { activeTab: patch.rightTab } : {}),
        ...(patch.browserUrl !== undefined ? { browserState: { url: patch.browserUrl } } : {}),
        ...(patch.editorRefs !== undefined ? { editorRefs: patch.editorRefs } : {})
      })
    } catch (err) {
      setError(err)
    }
  }

  const persistEditorRefs = async (matterId: string, editorRefs: ReadonlyArray<EditorRefItem>) => {
    await persistSession(matterId, { editorRefs })
  }

  const updateApprovalCardStatus = (approvalId: string, status: string) => {
    store.setState((prev) => {
      const nextChats: Record<string, ReadonlyArray<ChatMessage>> = {}
      for (const [key, messages] of Object.entries(prev.chats)) {
        nextChats[key] = messages.map((msg) => {
          if (!msg.cards || msg.cards.length === 0) return msg
          return {
            ...msg,
            cards: msg.cards.map((card) => {
              if (card.kind !== "approval") return card
              const payload = asRecord(card.payload)
              if (payload.approvalId !== approvalId) return card
              return {
                ...card,
                payload: { ...payload, status }
              }
            })
          }
        })
      }
      return { ...prev, chats: nextChats }
    })
  }

  const decideApproval = async (input: {
    readonly approvalId: string
    readonly decision: "approved" | "rejected"
    readonly rationale?: string
  }) => {
    const actor = store.getSnapshot().actor
    try {
      const updated = await commands.call<ApprovalItem>("approval.decide", {
        actor,
        approvalId: input.approvalId,
        decision: input.decision,
        ...(input.rationale !== undefined ? { rationale: input.rationale } : {})
      })
      updateApprovalCardStatus(input.approvalId, updated.decision ?? input.decision)
    } catch (err) {
      setError(err)
    }
  }

  const refreshCore = async (explicitActor?: string) => {
    const currentActor = explicitActor ?? store.getSnapshot().actor
    try {
      clearError()
      const ws = await commands.empty<WorkspaceInfo>("workspace.status")
      const [users, matters, dashboard, tasks, agenda, threads, sessions, pendingApprovals] = await Promise.all([
        commands.call<ReadonlyArray<UserInfo>>("actor.list", { actor: currentActor }),
        commands.call<ReadonlyArray<MatterInfo>>("matter.list", { actor: currentActor }),
        commands.call<DashboardSummary>("dashboard.summary", { actor: currentActor }),
        commands.call<ReadonlyArray<TaskItem>>("task.listAll", { actor: currentActor }),
        commands.call<ReadonlyArray<CalendarItem>>("schedule.agenda", { actor: currentActor, days: 120 }),
        commands.call<ReadonlyArray<ThreadItem>>("thread.list", { actor: currentActor }),
        commands.call<ReadonlyArray<WorkspaceSessionItem>>("workspaceSession.list", { actor: currentActor }),
        commands.call<ReadonlyArray<ApprovalItem>>("approval.list", { actor: currentActor, status: "pending" }).catch(() => [])
      ])
      const currentActive = store.getSnapshot().activeMatterId
      const nextActiveMatterId = currentActive ?? matters[0]?.id ?? null
      const allThreads: Array<ThreadItem> = [...threads]
      let nextActiveThreadId = caseManagerThreadForMatter(allThreads, nextActiveMatterId)
      if (!nextActiveThreadId && nextActiveMatterId) {
        try {
          const created = await commands.call<MatterCaseManagerItem>("matter.caseManager", {
            actor: currentActor,
            matterId: nextActiveMatterId
          })
          allThreads.unshift({
            id: created.threadId,
            title: created.title,
            purpose: created.purpose,
            scope: "single_matter",
            matterIds: [created.matterId],
            agentProfile: "maverick-legal",
            sessionId: created.sessionId,
            summary: "",
            active: created.active
          })
          nextActiveThreadId = created.threadId
        } catch (err) {
          setError(err)
        }
      }
      const resolveThreadForMatter = (matterId: string | null): string | null =>
        caseManagerThreadForMatter(allThreads, matterId)
      store.setState((prev) => {
        const nextChats: Record<string, ReadonlyArray<ChatMessage>> = { ...prev.chats }
        let hasWorkerPending = false
        for (const item of pendingApprovals) {
          if (item.assignmentId) hasWorkerPending = true
          const threadId = item.threadId ?? resolveThreadForMatter(item.matterId ?? null)
          const chatKey = threadId
            ? `thread:${threadId}`
            : item.matterId
              ? `matter:${item.matterId}`
              : "home"
          const existingList = nextChats[chatKey] ?? []
          const alreadyRendered = existingList.some((m) =>
            m.cards?.some((c) => asRecord(c.payload).approvalId === item.id)
          )
          if (alreadyRendered) continue
          const card: ChatConversationCard = {
            id: item.interruptId ?? `apr_${item.id}`,
            feature: "approvals",
            kind: "approval",
            payload: {
              ...(item.interruptId ? { interruptId: item.interruptId } : {}),
              approvalId: item.id,
              capability: item.capability ?? item.operation ?? "protected.action",
              action: item.operation ?? "approve",
              subjectKind: item.resource ?? "Document",
              subjectId: item.targetDocId ?? "",
              reason: `Approval required for ${item.capability ?? item.operation ?? "protected action"}`,
              status: item.status,
              ...(item.assignmentId ? { assignmentId: item.assignmentId } : {})
            },
            actions: [
              {
                id: "approve",
                label: "Approve",
                capability: "approval.decide",
                payload: { approvalId: item.id, decision: "approved" }
              },
              {
                id: "reject",
                label: "Reject",
                capability: "approval.decide",
                payload: { approvalId: item.id, decision: "rejected" }
              }
            ]
          }
          nextChats[chatKey] = [
            ...existingList,
            { role: "system", text: `pending approval: ${item.operation ?? item.id}`, cards: [card] }
          ]
        }
        return {
          ...prev,
          workspace: ws,
          needsInit: false,
          users,
          matters,
          sessions,
          chats: nextChats,
          agentStatus: hasWorkerPending && prev.agentStatus === "idle" ? "paused" : prev.agentStatus,
          activeMatterId: nextActiveMatterId,
          threads: allThreads,
          activeThreadId: nextActiveThreadId,
          activeChatKey: deriveChatKey(prev.area, nextActiveMatterId, nextActiveThreadId)
        }
      })
      lifecycle.emit({
        type: "coreRefreshed",
        payload: { actor: currentActor, dashboard, tasks, agenda, threads: allThreads, sessions, matters }
      })
      if (nextActiveMatterId) {
        lifecycle.emit({ type: "matterActive", actor: currentActor, matterId: nextActiveMatterId })
        void ensureSession(currentActor, nextActiveMatterId, nextActiveThreadId)
      }
    } catch (err) {
      const message = errorMessage(err)
      if (message.includes("NotFound") && message.includes("Workspace")) {
        store.setState((prev) => ({ ...prev, needsInit: true, workspace: null }))
      } else {
        setError(message)
      }
    }
  }

  const bootstrap = async () => {
    if (store.getSnapshot().bootstrapped) return
    store.setState((prev) => ({ ...prev, bootstrapped: true }))
    await refreshCore(store.getSnapshot().actor)
  }

  const initWorkspace = async (input: {
    readonly firmName: string
    readonly rootPath: string
    readonly ownerDisplayName: string
  }) => {
    try {
      await commands.call("workspace.init", {
        firmName: input.firmName,
        rootPath: input.rootPath,
        ownerHandle: "owner",
        ownerDisplayName: input.ownerDisplayName
      })
      store.setState((prev) => ({ ...prev, actor: "owner" }))
      await refreshCore("owner")
    } catch (err) {
      setError(err)
    }
  }

  const switchActor = async (nextActor: string) => {
    store.setState((prev) => ({ ...prev, actor: nextActor }))
    await refreshCore(nextActor)
    const state = store.getSnapshot()
    if (state.area === "firm") lifecycle.emit({ type: "firmArea", actor: nextActor })
    if (state.area === "personal") lifecycle.emit({ type: "personalArea", actor: nextActor })
    if (state.area === "options") lifecycle.emit({ type: "optionsArea", actor: nextActor })
    if (state.area === "settings") lifecycle.emit({ type: "settingsArea", actor: nextActor })
  }

  const setArea = (nextArea: Area) => {
    const clearMatter =
      nextArea === "home" || nextArea === "firm" || nextArea === "personal" || nextArea === "tasks"
    const targetRightTab =
      nextArea === "firm" ||
      nextArea === "personal" ||
      nextArea === "tasks" ||
      nextArea === "threads" ||
      nextArea === "options" ||
      nextArea === "settings"
        ? nextArea
        : nextArea === "home"
          ? "overview"
          : undefined
    store.setState((prev) => {
      const nextActiveMatterId = clearMatter ? null : prev.activeMatterId
      const nextActiveThreadId = clearMatter ? null : prev.activeThreadId
      return {
        ...prev,
        area: nextArea,
        rightOpen: true,
        ...(targetRightTab !== undefined ? { globalRightTab: targetRightTab } : {}),
        activeMatterId: nextActiveMatterId,
        activeThreadId: nextActiveThreadId,
        activeChatKey: deriveChatKey(nextArea, nextActiveMatterId, nextActiveThreadId)
      }
    })
    const currentActor = store.getSnapshot().actor
    if (nextArea === "firm") lifecycle.emit({ type: "firmArea", actor: currentActor })
    if (nextArea === "personal") lifecycle.emit({ type: "personalArea", actor: currentActor })
    if (nextArea === "options") lifecycle.emit({ type: "optionsArea", actor: currentActor })
    if (nextArea === "settings") lifecycle.emit({ type: "settingsArea", actor: currentActor })
  }

  const toggleNav = () => {
    store.setState((prev) => ({ ...prev, navCollapsed: !prev.navCollapsed }))
  }

  const setRightOpen = (open: boolean) => {
    store.setState((prev) => ({ ...prev, rightOpen: open }))
  }

  const switchMatter = async (matterId: string) => {
    lifecycle.emit({ type: "beforeMatterSwitch" })
    const currentActor = store.getSnapshot().actor
    const preExisting = caseManagerThreadForMatter(store.getSnapshot().threads, matterId)
    const threadId = preExisting ?? (await ensureCaseManager(currentActor, matterId))
    store.setState((prev) => ({
      ...prev,
      activeMatterId: matterId,
      area: "matter",
      rightOpen: true,
      activeThreadId: threadId,
      activeChatKey: deriveChatKey("matter", matterId, threadId)
    }))
    lifecycle.emit({ type: "matterActive", actor: currentActor, matterId })
    const session = await ensureSession(currentActor, matterId, threadId)
    if (session) {
      const url = typeof session.browserState.url === "string" ? session.browserState.url : ""
      store.setState((prev) => ({
        ...prev,
        matterViews: { ...prev.matterViews, [matterId]: session.selectedView },
        rightTabs: { ...prev.rightTabs, [matterId]: session.activeTab ?? "overview" },
        browserUrls: { ...prev.browserUrls, [matterId]: url }
      }))
    }
  }

  const toggleScope = (matterId: string) => {
    store.setState((prev) => ({
      ...prev,
      scopeIds: prev.scopeIds.includes(matterId)
        ? prev.scopeIds.filter((id) => id !== matterId)
        : [...prev.scopeIds, matterId]
    }))
  }

  const clearScope = () => {
    store.setState((prev) => ({ ...prev, scopeIds: [] }))
  }

  const setMatterView = (view: string) => {
    const matterId = store.getSnapshot().activeMatterId
    if (!matterId) return
    store.setState((prev) => ({
      ...prev,
      matterViews: { ...prev.matterViews, [matterId]: view }
    }))
    void persistSession(matterId, { view })
  }

  const setRightTab = (rightTab: string) => {
    const state = store.getSnapshot()
    const matterId = state.activeMatterId
    store.setState((prev) => ({
      ...prev,
      rightOpen: true,
      globalRightTab: rightTab,
      ...(matterId ? { rightTabs: { ...prev.rightTabs, [matterId]: rightTab } } : {})
    }))
    if (matterId) {
      void persistSession(matterId, { rightTab })
    }
  }

  const setBrowserUrl = (url: string) => {
    const matterId = store.getSnapshot().activeMatterId
    if (!matterId) return
    store.setState((prev) => ({
      ...prev,
      browserUrls: { ...prev.browserUrls, [matterId]: url }
    }))
    void persistSession(matterId, { browserUrl: url })
  }

  const attachContextChip = (chip: Omit<ContextAttachment, "id">) => {
    const id = `ctx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    store.setState((prev) => ({
      ...prev,
      contextChips: [...prev.contextChips, { id, ...chip }]
    }))
  }

  const removeContextChip = (id: string) => {
    store.setState((prev) => ({
      ...prev,
      contextChips: prev.contextChips.filter((c) => c.id !== id)
    }))
  }

  const setChatInput = (value: string) => {
    store.setState((prev) => ({ ...prev, chatInput: value }))
  }

  const appendToChat = (key: string, message: ChatMessage) => {
    store.setState((prev) => {
      const current = prev.chats[key] ?? []
      const last = current[current.length - 1]
      const nextList =
        message.role === "assistant" && last?.role === "assistant"
          ? [...current.slice(0, -1), { role: "assistant" as const, text: last.text + message.text }]
          : [...current, message]
      return {
        ...prev,
        chats: { ...prev.chats, [key]: nextList }
      }
    })
  }

  const appendToActive = (message: ChatMessage, assignmentId?: string) => {
    const state = store.getSnapshot()
    const mappedKey = assignmentId
      ? Object.entries(state.assignments).find(([, id]) => id === assignmentId)?.[0]
      : undefined
    appendToChat(mappedKey ?? state.activeChatKey, message)
  }

  const sendChat = async (options: {
    readonly key: string
    readonly prefix?: string
    readonly matterIds: ReadonlyArray<string>
    readonly profileId?: string
    readonly purpose?: "general" | "research" | "drafting" | "review" | "planning" | "other"
  }) => {
    const state = store.getSnapshot()
    const message = state.chatInput.trim()
    if (!message && state.contextChips.length === 0) return
    const chipContext = state.contextChips
      .map((chip) => {
        const refParts = [
          chip.documentId ? `doc=${chip.documentId}` : "",
          chip.versionNo !== undefined ? `v=${chip.versionNo}` : "",
          chip.sha256 ? `sha256=${chip.sha256.slice(0, 12)}` : "",
          chip.pageNumber !== undefined ? `page=${chip.pageNumber}` : "",
          chip.url ? `url=${chip.url}` : ""
        ]
          .filter(Boolean)
          .join(" ")
        return `[Context (${chip.label}${refParts ? ` · ${refParts}` : ""})]: "${chip.quote}"`
      })
      .join("\n")
    const text = [chipContext, `${options.prefix ?? ""}${message}`].filter(Boolean).join("\n")
    store.setState((prev) => ({
      ...prev,
      activeChatKey: options.key,
      chatInput: "",
      contextChips: [],
      chats: {
        ...prev.chats,
        [options.key]: [...(prev.chats[options.key] ?? []), { role: "user", text }]
      }
    }))
    try {
      const threadId = options.key.startsWith("thread:")
        ? options.key.slice("thread:".length)
        : state.activeThreadId
      const thread = threadId ? store.getSnapshot().threads.find((item) => item.id === threadId) : undefined
      const threadPurpose =
        (thread?.purpose as "general" | "research" | "drafting" | "review" | "planning" | "other" | undefined) ??
        options.purpose ??
        "general"
      const matterIds =
        options.matterIds.length > 0 ? options.matterIds : (thread?.matterIds ?? state.scopeIds)
      let assignmentId = store.getSnapshot().assignments[options.key]
      if (!assignmentId) {
        const started = await startAgent({
          actor: state.actor,
          workspaceCwd: state.workspace?.rootPath ?? ".",
          matterIds,
          profileId: options.profileId ?? "maverick-legal",
          purpose: threadPurpose,
          ...(threadId ? { threadId } : {}),
          ...(thread?.sessionId ? { sessionId: thread.sessionId } : {})
        })
        const assignment = asRecord(started.assignment)
        const assignedId = typeof assignment.assignmentId === "string" ? assignment.assignmentId : undefined
        if (!assignedId) throw new Error("Agent start did not return an assignment")
        const startedSessionId = typeof started.sessionId === "string" ? started.sessionId : undefined
        assignmentId = assignedId
        store.setState((prev) => ({
          ...prev,
          assignments: { ...prev.assignments, [options.key]: assignedId },
          threads:
            threadId && startedSessionId
              ? prev.threads.map((item) =>
                  item.id === threadId ? { ...item, sessionId: startedSessionId } : item
                )
              : prev.threads
        }))
      }
      const currentThread = threadId
        ? store.getSnapshot().threads.find((item) => item.id === threadId)
        : undefined
      await submitAgentRun({
        prompt: text,
        assignmentId,
        ...(threadId ? { threadId } : {}),
        ...(currentThread?.sessionId ? { sessionId: currentThread.sessionId } : {}),
        wait: false
      })
      store.setState((prev) => ({ ...prev, agentStatus: "running" }))
    } catch (err) {
      setError(err)
      store.setState((prev) => ({ ...prev, agentStatus: "idle" }))
    }
  }

  const handleAguiEvent = (rawEvent: unknown) => {
    const item = asRecord(rawEvent)
    const assignmentId = typeof item.assignmentId === "string" ? item.assignmentId : undefined
    if (item.type === "RUN_STARTED") {
      store.setState((prev) => ({ ...prev, agentStatus: "running" }))
    }
    if (item.type === "TEXT_MESSAGE_CONTENT" && typeof item.delta === "string") {
      appendToActive({ role: "assistant", text: item.delta }, assignmentId)
    }
    if (item.type === "TOOL_CALL_START" && typeof item.toolName === "string") {
      appendToActive({ role: "system", text: `tool: ${item.toolName}` }, assignmentId)
    }
    if (item.type === "INTERRUPT") {
      const reason = typeof item.reason === "string" ? item.reason : "Approval required"
      const approvalId = typeof item.approvalId === "string" ? item.approvalId : undefined
      const interruptId = typeof item.interruptId === "string" ? item.interruptId : `intr_${Date.now()}`
      const card: ChatConversationCard = {
        id: interruptId,
        feature: "approvals",
        kind: "approval",
        payload: {
          interruptId,
          ...(approvalId ? { approvalId } : {}),
          capability: typeof item.capability === "string" ? item.capability : "protected.action",
          action: typeof item.action === "string" ? item.action : "approve",
          subjectKind: typeof item.subjectKind === "string" ? item.subjectKind : "Resource",
          subjectId: typeof item.subjectId === "string" ? item.subjectId : "",
          reason,
          status: "pending",
          ...(assignmentId ? { assignmentId } : {})
        },
        actions: approvalId
          ? [
              {
                id: "approve",
                label: "Approve",
                capability: "approval.decide",
                payload: { approvalId, decision: "approved" }
              },
              {
                id: "reject",
                label: "Reject",
                capability: "approval.decide",
                payload: { approvalId, decision: "rejected" }
              }
            ]
          : []
      }
      appendToActive({ role: "system", text: `approval required: ${reason}`, cards: [card] }, assignmentId)
      store.setState((prev) => ({ ...prev, agentStatus: "paused" }))
    }
    if (item.type === "RUN_RESUMED") {
      const decision = typeof item.decision === "string" ? item.decision : "decided"
      const approvalId = typeof item.approvalId === "string" ? item.approvalId : undefined
      if (approvalId) {
        updateApprovalCardStatus(approvalId, decision)
      }
      appendToActive({ role: "system", text: `approval ${decision}; ready to resume` }, assignmentId)
      store.setState((prev) => {
        const sessionId = typeof item.sessionId === "string" ? item.sessionId : undefined
        const key = assignmentId
          ? Object.entries(prev.assignments).find(([, id]) => id === assignmentId)?.[0]
          : undefined
        const threadId = key?.startsWith("thread:") ? key.slice("thread:".length) : undefined
        return {
          ...prev,
          agentStatus: decision === "approved" ? "running" : "idle",
          threads:
            threadId && sessionId
              ? prev.threads.map((thread) =>
                  thread.id === threadId ? { ...thread, sessionId } : thread
                )
              : prev.threads
        }
      })
    }
    if (item.type === "RUN_FINISHED") {
      store.setState((prev) => ({ ...prev, agentStatus: "idle" }))
    }
    if (item.type === "RUN_ERROR" && typeof item.message === "string") {
      appendToActive({ role: "system", text: `error: ${item.message}` }, assignmentId)
      store.setState((prev) => ({ ...prev, agentStatus: "idle" }))
    }
  }

  const openMatterFromThread = (matterId: string | undefined) => {
    if (matterId) {
      void switchMatter(matterId)
      return
    }
    setArea("threads")
  }

  return {
    store,
    lifecycle,
    setError,
    clearError,
    bootstrap,
    refreshCore,
    initWorkspace,
    switchActor,
    setArea,
    toggleNav,
    setRightOpen,
    switchMatter,
    toggleScope,
    clearScope,
    setMatterView,
    setRightTab,
    setBrowserUrl,
    attachContextChip,
    removeContextChip,
    persistEditorRefs,
    decideApproval,
    setChatInput,
    sendChat,
    handleAguiEvent,
    openMatterFromThread
  }
}
