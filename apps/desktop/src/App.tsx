import { useEffect, useRef, useState } from "react"
import { GlobalRail } from "./components/GlobalRail"
import { Section, btn } from "./components/Section"
import { FirmView } from "./features/FirmView"
import { HomeView } from "./features/HomeView"
import { MatterWorkspace } from "./features/MatterWorkspace"
import { OptionsView } from "./features/OptionsView"
import { SettingsView } from "./features/SettingsView"
import { TasksView } from "./features/TasksView"
import { ThreadsView } from "./features/ThreadsView"
import { asRecord, invoke } from "./lib/invoke"
import { deriveChatKey } from "./lib/chatKey"
import type {
  Area,
  CalendarItem,
  ChatMessage,
  ClientItem,
  DashboardSummary,
  DocItem,
  DocVersionItem,
  LegalContext,
  MatterInfo,
  MemoryItem,
  OpenEditorSession,
  PartyItem,
  ProviderCredentialItem,
  ReviewTableItem,
  TaskItem,
  ThreadItem,
  UserInfo,
  WorkspaceInfo,
  WorkspaceSessionItem
} from "./types"

const emptyChat: ReadonlyArray<ChatMessage> = []

export function App() {
  const [actor, setActor] = useState("owner")
  const [users, setUsers] = useState<ReadonlyArray<UserInfo>>([])
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null)
  const [needsInit, setNeedsInit] = useState(false)
  const [initFirm, setInitFirm] = useState("My Law Chambers")
  const [initRoot, setInitRoot] = useState("C:/mvryks-workspace")
  const [initOwnerName, setInitOwnerName] = useState("Advocate")
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [area, setArea] = useState<Area>("home")
  const [matters, setMatters] = useState<ReadonlyArray<MatterInfo>>([])
  const [activeMatterId, setActiveMatterId] = useState<string | null>(null)
  const [scopeIds, setScopeIds] = useState<ReadonlyArray<string>>([])
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null)
  const [tasks, setTasks] = useState<ReadonlyArray<TaskItem>>([])
  const [agenda, setAgenda] = useState<ReadonlyArray<CalendarItem>>([])
  const [threads, setThreads] = useState<ReadonlyArray<ThreadItem>>([])
  const [clients, setClients] = useState<ReadonlyArray<ClientItem>>([])
  const [parties, setParties] = useState<ReadonlyArray<PartyItem>>([])
  const [extensions, setExtensions] = useState<ReadonlyArray<Record<string, unknown>>>([])
  const [sessions, setSessions] = useState<ReadonlyArray<WorkspaceSessionItem>>([])
  const [reviewTables, setReviewTables] = useState<ReadonlyArray<ReviewTableItem>>([])
  const [memory, setMemory] = useState<ReadonlyArray<MemoryItem>>([])
  const [legalContext, setLegalContext] = useState<LegalContext | null>(null)
  const [docs, setDocs] = useState<ReadonlyArray<DocItem>>([])
  const [matterTasks, setMatterTasks] = useState<ReadonlyArray<TaskItem>>([])
  const [matterParties, setMatterParties] = useState<ReadonlyArray<PartyItem>>([])

  const [matterViews, setMatterViews] = useState<Record<string, string>>({})
  const [rightTabs, setRightTabs] = useState<Record<string, string>>({})
  const [browserUrls, setBrowserUrls] = useState<Record<string, string>>({})
  const [sessionIds, setSessionIds] = useState<Record<string, string>>({})
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null)
  const [firmTab, setFirmTab] = useState("overview")

  const [chats, setChats] = useState<Record<string, ReadonlyArray<ChatMessage>>>({})
  const [chatInput, setChatInput] = useState("")
  const [agentStatus, setAgentStatus] = useState("idle")
  const [assignments, setAssignments] = useState<Record<string, string>>({})
  const activeChatKeyRef = useRef("home")
  const assignmentsRef = useRef<Record<string, string>>({})
  const chatEndRef = useRef<HTMLDivElement | null>(null)

  const [docTitle, setDocTitle] = useState("")
  const [history, setHistory] = useState<{ readonly document: DocItem; readonly versions: ReadonlyArray<DocVersionItem> } | null>(null)
  const [editorSession, setEditorSession] = useState<OpenEditorSession | null>(null)
  const [editorDirty, setEditorDirty] = useState(false)
  const [editorSaving, setEditorSaving] = useState(false)
  const editorFrameRef = useRef<HTMLIFrameElement | null>(null)
  const editorSessionRef = useRef<OpenEditorSession | null>(null)
  editorSessionRef.current = editorSession

  const [providerId, setProviderId] = useState("anthropic")
  const [apiKey, setApiKey] = useState("")
  const [providerStatus, setProviderStatus] = useState<string | null>(null)
  const [sharedAgentDir, setSharedAgentDir] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<ReadonlyArray<ProviderCredentialItem>>([])

  const activeMatter = matters.find((matter) => matter.id === activeMatterId) ?? null
  const scopeLabel =
    scopeIds.length === 0
      ? "General (no matter)"
      : scopeIds.length === 1
        ? (matters.find((matter) => matter.id === scopeIds[0])?.title ?? "1 matter")
        : `${scopeIds.length} matters (explicit cross-matter)`
  const chatKey = deriveChatKey(area, activeMatterId)
  useEffect(() => {
    activeChatKeyRef.current = chatKey
  }, [chatKey])
  useEffect(() => {
    assignmentsRef.current = assignments
  }, [assignments])
  const chat = chats[chatKey] ?? emptyChat

  const setError = (err: unknown) => setErrorMsg(err instanceof Error ? err.message : String(err))

  const refreshCore = async (currentActor: string) => {
    try {
      setErrorMsg(null)
      const ws = await invoke<WorkspaceInfo>("mvryks:workspace:status")
      setWorkspace(ws)
      setNeedsInit(false)
      const [userList, matterList, summary, allTasks, events, threadList, sessionList] = await Promise.all([
        invoke<ReadonlyArray<UserInfo>>("mvryks:actor:list", { actor: currentActor }),
        invoke<ReadonlyArray<MatterInfo>>("mvryks:matter:list", { actor: currentActor }),
        invoke<DashboardSummary>("mvryks:dashboard:summary", { actor: currentActor }),
        invoke<ReadonlyArray<TaskItem>>("mvryks:task:listAll", { actor: currentActor }),
        invoke<ReadonlyArray<CalendarItem>>("mvryks:schedule:agenda", { actor: currentActor, days: 120 }),
        invoke<ReadonlyArray<ThreadItem>>("mvryks:thread:list", { actor: currentActor }),
        invoke<ReadonlyArray<WorkspaceSessionItem>>("mvryks:workspaceSession:list", { actor: currentActor })
      ])
      setUsers(userList)
      setMatters(matterList)
      setDashboard(summary)
      setTasks(allTasks)
      setAgenda(events)
      setThreads(threadList)
      setSessions(sessionList)
      if (!activeMatterId && matterList[0]) setActiveMatterId(matterList[0].id)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message.includes("NotFound") && message.includes("Workspace")) {
        setNeedsInit(true)
        setWorkspace(null)
      } else {
        setErrorMsg(message)
      }
    }
  }

  const refreshFirm = async (currentActor: string) => {
    try {
      const [clientList, partyList, extensionList] = await Promise.all([
        invoke<ReadonlyArray<ClientItem>>("mvryks:client:list", { actor: currentActor }),
        invoke<ReadonlyArray<PartyItem>>("mvryks:party:list", { actor: currentActor }),
        invoke<ReadonlyArray<Record<string, unknown>>>("mvryks:extension:list", { actor: currentActor })
      ])
      setClients(clientList)
      setParties(partyList)
      setExtensions(extensionList)
    } catch (err) {
      setError(err)
    }
  }

  const refreshMatter = async (currentActor: string, matterId: string) => {
    try {
      const [taskList, partyList, documentList, tables, entries, context] = await Promise.all([
        invoke<ReadonlyArray<TaskItem>>("mvryks:task:list", { actor: currentActor, matterId }),
        invoke<ReadonlyArray<PartyItem>>("mvryks:party:list", { actor: currentActor, matterId }),
        invoke<ReadonlyArray<DocItem>>("mvryks:document:list", { actor: currentActor, matterId }),
        invoke<ReadonlyArray<ReviewTableItem>>("mvryks:reviewTable:list", { actor: currentActor, matterId }),
        invoke<ReadonlyArray<MemoryItem>>("mvryks:memory:list", { actor: currentActor, matterId }),
        invoke<LegalContext>("mvryks:matter:legalContext", { actor: currentActor, matterId })
      ])
      setMatterTasks(taskList)
      setMatterParties(partyList)
      setDocs(documentList)
      setReviewTables(tables)
      setMemory(entries)
      setLegalContext(context)
    } catch (err) {
      setError(err)
    }
  }

  const ensureSession = async (currentActor: string, matterId: string): Promise<WorkspaceSessionItem | null> => {
    const existingId = sessionIds[matterId]
    if (existingId) {
      const existing = sessions.find((session) => session.id === existingId)
      if (existing) return existing
    }
    const existing = sessions.find((session) => session.matterId === matterId)
    if (existing) {
      setSessionIds((prev) => ({ ...prev, [matterId]: existing.id }))
      return existing
    }
    try {
      const created = await invoke<WorkspaceSessionItem>("mvryks:workspaceSession:create", {
        actor: currentActor,
        matterId,
        selectedView: "overview"
      })
      setSessionIds((prev) => ({ ...prev, [matterId]: created.id }))
      setSessions((prev) => [created, ...prev])
      setMatterViews((prev) => ({ ...prev, [matterId]: created.selectedView }))
      const browserUrl = typeof created.browserState.url === "string" ? created.browserState.url : ""
      setBrowserUrls((prev) => ({ ...prev, [matterId]: browserUrl }))
      return created
    } catch (err) {
      setError(err)
      return null
    }
  }

  const persistSession = async (matterId: string, patch: { view?: string; rightTab?: string; browserUrl?: string }) => {
    const sessionId = sessionIds[matterId]
    if (!sessionId) return
    try {
      await invoke("mvryks:workspaceSession:update", {
        actor,
        sessionId,
        ...(patch.view !== undefined ? { selectedView: patch.view } : {}),
        ...(patch.rightTab !== undefined ? { activeTab: patch.rightTab } : {}),
        ...(patch.browserUrl !== undefined ? { browserState: { url: patch.browserUrl } } : {})
      })
    } catch (err) {
      setError(err)
    }
  }

  useEffect(() => {
    void refreshCore(actor)
  }, [actor])

  useEffect(() => {
    if (area === "firm" || area === "options") void refreshFirm(actor)
  }, [area, actor])

  useEffect(() => {
    if (!activeMatterId) return
    void refreshMatter(actor, activeMatterId)
    void ensureSession(actor, activeMatterId)
  }, [activeMatterId, actor])

  useEffect(() => {
    const unsubMaverick = window.mvryks.onMaverickEvent((event) => {
      const item = asRecord(event)
      const assignmentId = typeof item.assignmentId === "string" ? item.assignmentId : undefined
      if (item.type === "message_update" && typeof item.delta === "string") appendAssistant(item.delta, assignmentId)
      if (item.type === "agent_start") setAgentStatus("running")
      if (item.type === "agent_end") setAgentStatus("idle")
    })
    const unsubAgui = window.mvryks.onAguiEvent?.((event) => {
      const item = asRecord(event)
      const assignmentId = typeof item.assignmentId === "string" ? item.assignmentId : undefined
      if (item.type === "TEXT_MESSAGE_CONTENT" && typeof item.delta === "string") appendAssistant(item.delta, assignmentId)
      if (item.type === "TOOL_CALL_START" && typeof item.toolName === "string") {
        appendSystem(`tool: ${item.toolName}`, assignmentId)
      }
      if (item.type === "RUN_FINISHED") setAgentStatus("idle")
      if (item.type === "RUN_ERROR" && typeof item.message === "string") {
        appendSystem(`error: ${item.message}`, assignmentId)
        setAgentStatus("idle")
      }
    })
    return () => {
      unsubMaverick()
      unsubAgui?.()
    }
  }, [])

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const data = asRecord(event.data)
      const session = editorSessionRef.current
      if (!session || data.doc !== session.token) return
      if (data.type === "mvryks-eo/dirty") setEditorDirty(Boolean(data.modified))
      if (data.type === "mvryks-eo/save-request") {
        const buffer = data.bytes as ArrayBuffer | undefined
        if (!buffer || !(buffer instanceof ArrayBuffer)) return
        setEditorSaving(true)
        try {
          const saved = await window.mvryks.saveEditor({
            token: session.token,
            actor,
            documentId: session.document.id,
            expectedSha256: session.baseSha256,
            bytes: new Uint8Array(buffer)
          })
          setEditorSession((prev) => (prev && prev.token === session.token ? { ...prev, latestVersion: saved, baseSha256: saved.sha256 } : prev))
          setEditorDirty(false)
          setEditorSaving(false)
          if (activeMatterId) void refreshMatter(actor, activeMatterId)
        } catch (err) {
          setEditorSaving(false)
          setError(err)
        }
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [actor, activeMatterId])

  const appendToChat = (key: string, message: ChatMessage) => {
    setChats((prev) => {
      const current = prev[key] ?? []
      const last = current[current.length - 1]
      if (message.role === "assistant" && last?.role === "assistant") {
        return { ...prev, [key]: [...current.slice(0, -1), { role: "assistant", text: last.text + message.text }] }
      }
      return { ...prev, [key]: [...current, message] }
    })
  }
  const appendToActive = (message: ChatMessage, assignmentId?: string) => {
    const mappedKey = assignmentId
      ? Object.entries(assignmentsRef.current).find(([, id]) => id === assignmentId)?.[0]
      : undefined
    appendToChat(mappedKey ?? activeChatKeyRef.current, message)
  }
  const appendAssistant = (text: string, assignmentId?: string) => appendToActive({ role: "assistant", text }, assignmentId)
  const appendSystem = (text: string, assignmentId?: string) => appendToActive({ role: "system", text }, assignmentId)

  const sendChat = async (options: {
    key: string
    prefix?: string
    matterIds: ReadonlyArray<string>
    profileId?: string
    purpose?: "general" | "research" | "drafting" | "review" | "planning" | "other"
  }) => {
    const message = chatInput.trim()
    if (!message) return
    activeChatKeyRef.current = options.key
    setChatInput("")
    setChats((prev) => ({ ...prev, [options.key]: [...(prev[options.key] ?? []), { role: "user", text: `${options.prefix ?? ""}${message}` }] }))
    try {
      let assignmentId = assignmentsRef.current[options.key]
      if (!assignmentId) {
        const started = await invoke<Record<string, unknown>>("mvryks:maverick:start", {
          actor,
          workspaceCwd: workspace?.rootPath ?? ".",
          matterIds: options.matterIds,
          profileId: options.profileId ?? "maverick-legal",
          purpose: options.purpose ?? "general"
        })
        const assignment = asRecord(started.assignment)
        assignmentId = typeof assignment.assignmentId === "string" ? assignment.assignmentId : undefined
        if (!assignmentId) throw new Error("Agent start did not return an assignment")
        const nextAssignments = { ...assignmentsRef.current, [options.key]: assignmentId }
        assignmentsRef.current = nextAssignments
        setAssignments(nextAssignments)
      }
      await invoke("mvryks:agent:submitRun", {
        prompt: `${options.prefix ?? ""}${message}`,
        assignmentId,
        wait: false
      })
      setAgentStatus("running")
    } catch (err) {
      setError(err)
      setAgentStatus("idle")
    }
  }

  const switchMatter = async (matterId: string) => {
    if (editorSessionRef.current) {
      await window.mvryks.closeEditor({ token: editorSessionRef.current.token }).catch(() => undefined)
      setEditorSession(null)
    }
    setActiveMatterId(matterId)
    setArea("matter")
    const session = await ensureSession(actor, matterId)
    if (session) {
      setMatterViews((prev) => ({ ...prev, [matterId]: session.selectedView }))
      setRightTabs((prev) => ({ ...prev, [matterId]: session.activeTab ?? "context" }))
      const url = typeof session.browserState.url === "string" ? session.browserState.url : ""
      setBrowserUrls((prev) => ({ ...prev, [matterId]: url }))
    }
  }

  const setMatterView = (view: string) => {
    if (!activeMatterId) return
    setMatterViews((prev) => ({ ...prev, [activeMatterId]: view }))
    void persistSession(activeMatterId, { view })
  }

  const setRightTab = (rightTab: string) => {
    if (!activeMatterId) return
    setRightTabs((prev) => ({ ...prev, [activeMatterId]: rightTab }))
    void persistSession(activeMatterId, { rightTab })
  }

  const setBrowserUrl = (url: string) => {
    if (!activeMatterId) return
    setBrowserUrls((prev) => ({ ...prev, [activeMatterId]: url }))
    void persistSession(activeMatterId, { browserUrl: url })
  }

  const initWorkspace = async () => {
    try {
      await invoke("mvryks:workspace:init", {
        firmName: initFirm,
        rootPath: initRoot,
        ownerHandle: "owner",
        ownerDisplayName: initOwnerName
      })
      setActor("owner")
      await refreshCore("owner")
    } catch (err) {
      setError(err)
    }
  }

  const createMatter = async (title: string) => {
    if (!title.trim()) return
    try {
      const created = await invoke<MatterInfo>("mvryks:matter:open", { actor, title })
      await refreshCore(actor)
      await switchMatter(created.id)
    } catch (err) {
      setError(err)
    }
  }

  const createClient = async (name: string) => {
    try {
      await invoke("mvryks:client:create", { actor, name })
      await refreshFirm(actor)
    } catch (err) {
      setError(err)
    }
  }

  const createParty = async (input: { name: string; role: string; matterId?: string; email?: string }) => {
    try {
      await invoke("mvryks:party:create", { actor, ...input })
      await refreshFirm(actor)
      if (activeMatterId) await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const createTask = async (input: { title: string; matterId?: string; dueAt?: string; priority?: string }) => {
    try {
      await invoke("mvryks:task:assign", { actor, ...input })
      await refreshCore(actor)
      if (activeMatterId) await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const updateTask = async (taskId: string, status: string) => {
    try {
      await invoke("mvryks:task:status", { actor, taskId, status })
      await refreshCore(actor)
      if (activeMatterId) await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const createThread = async (purpose: string) => {
    const matterIds = scopeIds.length > 0 ? scopeIds : activeMatterId ? [activeMatterId] : []
    const scope = matterIds.length === 0 ? "global" : matterIds.length === 1 ? "single_matter" : "multi_matter"
    try {
      const thread = await invoke<ThreadItem>("mvryks:thread:create", {
        actor,
        title: `${purpose} thread`,
        purpose,
        scope,
        matterIds
      })
      setThreads((prev) => [thread, ...prev])
      setArea("threads")
    } catch (err) {
      setError(err)
    }
  }

  const summarizeThread = async (threadId: string, summary: string) => {
    try {
      const updated = await invoke<ThreadItem>("mvryks:thread:updateSummary", { actor, threadId, summary })
      setThreads((prev) => prev.map((thread) => (thread.id === updated.id ? updated : thread)))
    } catch (err) {
      setError(err)
    }
  }

  const createReviewTable = async (title: string) => {
    if (!activeMatterId) return
    try {
      const table = await invoke<ReviewTableItem>("mvryks:reviewTable:create", {
        actor,
        matterId: activeMatterId,
        title: title || "Review table",
        tableKind: "general",
        schema: { columns: ["item", "source", "status"] }
      })
      setReviewTables((prev) => [table, ...prev])
      setSelectedTableId(table.id)
    } catch (err) {
      setError(err)
    }
  }

  const addReviewRow = async (rowJson: string) => {
    const table = reviewTables.find((candidate) => candidate.id === selectedTableId) ?? reviewTables[0]
    if (!table) return
    try {
      const cells = JSON.parse(rowJson) as Record<string, unknown>
      await invoke("mvryks:reviewTable:addRow", {
        actor,
        tableId: table.id,
        cells,
        provenance: [{ note: `manual entry by ${actor}` }]
      })
      if (activeMatterId) await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const setRowStatus = async (rowId: string, status: string) => {
    try {
      await invoke("mvryks:reviewTable:updateRow", { actor, rowId, status })
      if (activeMatterId) await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const approveReviewTable = async (tableId: string) => {
    try {
      await invoke("mvryks:reviewTable:approve", { actor, tableId })
      if (activeMatterId) await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const proposeSummary = async () => {
    if (!activeMatterId) return
    try {
      await invoke("mvryks:memory:propose", {
        actor,
        scopeKind: "matter",
        matterId: activeMatterId,
        category: "summary",
        content: "CaseManager summary: review the current position and outstanding work."
      })
      await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const openDocument = async (documentId: string, readOnly: boolean) => {
    try {
      if (editorSessionRef.current) {
        await window.mvryks.closeEditor({ token: editorSessionRef.current.token }).catch(() => undefined)
      }
      const session = await window.mvryks.openEditor({ actor, documentId, readOnly })
      setEditorSession(session)
      setEditorDirty(false)
      setRightTab("editor")
    } catch (err) {
      setError(err)
    }
  }

  const createDraft = async () => {
    if (!activeMatterId) return
    const title = docTitle.trim() || "New Draft"
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "draft"
    try {
      const result = await invoke<{ document: DocItem }>("mvryks:document:register", {
        actor,
        matterId: activeMatterId,
        relativePath: `Drafts/${slug}-${Date.now().toString(36)}.docx`,
        title,
        docType: "pleading",
        template: "docx"
      })
      setDocTitle("")
      await refreshMatter(actor, activeMatterId)
      await openDocument(result.document.id, false)
    } catch (err) {
      setError(err)
    }
  }

  const importDocument = async () => {
    if (!activeMatterId) return
    try {
      const picked = await window.mvryks.pickDocumentFile()
      if (!picked) return
      const parts = picked.split(/[\\/]/)
      const fileName = parts[parts.length - 1] || "document.docx"
      const isPdf = fileName.toLowerCase().endsWith(".pdf")
      const result = await invoke<{ document: DocItem }>("mvryks:document:register", {
        actor,
        matterId: activeMatterId,
        relativePath: `${isPdf ? "Orders" : "Drafts"}/${fileName}`,
        title: fileName,
        docType: isPdf ? "order" : "pleading",
        sourcePath: picked
      })
      await refreshMatter(actor, activeMatterId)
      await openDocument(result.document.id, isPdf)
    } catch (err) {
      setError(err)
    }
  }

  const showHistory = async (documentId: string) => {
    try {
      const result = await invoke<{ document: DocItem; versions: ReadonlyArray<DocVersionItem> }>("mvryks:document:history", {
        actor,
        documentId
      })
      setHistory(result)
    } catch (err) {
      setError(err)
    }
  }

  const exportPdf = async (documentId: string) => {
    try {
      await invoke("mvryks:document:exportPdf", { actor, documentId })
      if (activeMatterId) await refreshMatter(actor, activeMatterId)
    } catch (err) {
      setError(err)
    }
  }

  const refreshProviders = async () => {
    try {
      const result = await invoke<{ sharedAgentDir: string; credentials: ReadonlyArray<ProviderCredentialItem> }>(
        "mvryks:provider:list",
        {}
      )
      setSharedAgentDir(result.sharedAgentDir)
      setCredentials(result.credentials)
    } catch (err) {
      setError(err)
    }
  }

  const saveProvider = async () => {
    try {
      await invoke("mvryks:provider:set", { actor, providerId, apiKey })
      setApiKey("")
      setProviderStatus(`Saved shared API key for ${providerId}`)
      await refreshProviders()
    } catch (err) {
      setError(err)
    }
  }

  const removeProvider = async (id: string) => {
    try {
      await invoke("mvryks:provider:remove", { actor, providerId: id })
      await refreshProviders()
    } catch (err) {
      setError(err)
    }
  }

  const currentView = activeMatterId ? (matterViews[activeMatterId] ?? "overview") : "overview"
  const currentRightTab = activeMatterId ? (rightTabs[activeMatterId] ?? "context") : "context"
  const currentBrowserUrl = activeMatterId ? (browserUrls[activeMatterId] ?? "") : ""

  return (
    <div style={{ display: "flex", height: "100vh", background: "#0d1117", color: "#e6edf3", fontFamily: "system-ui, sans-serif" }}>
      <GlobalRail
        area={area}
        onArea={(next) => {
          setArea(next)
          if (next === "home" || next === "firm" || next === "tasks") setActiveMatterId(null)
        }}
        matters={matters}
        activeMatterId={activeMatterId}
        onMatter={(matterId) => void switchMatter(matterId)}
        workspaceName={workspace?.firmName ?? null}
        actor={actor}
        users={users}
        onActor={setActor}
      />
      <main style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "10px 18px", borderBottom: "1px solid #2b333f", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>
            {area === "matter" ? (activeMatter?.title ?? "Matter") : area}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 11, color: "#8b949e" }}>Agent: {agentStatus}</span>
            {area === "matter" && activeMatterId && (
              <select
                value={activeMatterId}
                onChange={(event) => void switchMatter(event.target.value)}
                style={{ padding: 5, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
              >
                {matters.map((matter) => <option key={matter.id} value={matter.id}>{matter.title}</option>)}
              </select>
            )}
          </div>
        </div>
        {errorMsg && (
          <div style={{ margin: 12, padding: 10, background: "#450a0a", border: "1px solid #ef4444", borderRadius: 6, fontSize: 12 }}>
            {errorMsg}
            <button onClick={() => setErrorMsg(null)} style={{ ...btn, marginLeft: 10 }}>Dismiss</button>
          </div>
        )}
        {needsInit ? (
          <div style={{ padding: 20, maxWidth: 460, display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Initialize workspace</h2>
            {[
              ["Firm name", initFirm, setInitFirm],
              ["Workspace root", initRoot, setInitRoot],
              ["Owner name", initOwnerName, setInitOwnerName]
            ].map(([label, value, setter]) => (
              <label key={String(label)} style={{ fontSize: 12 }}>
                {String(label)}
                <input
                  value={String(value)}
                  onChange={(event) => (setter as (value: string) => void)(event.target.value)}
                  style={{ width: "100%", marginTop: 4, padding: 6, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
                />
              </label>
            ))}
            <button onClick={() => void initWorkspace()} style={btn}>Initialize</button>
          </div>
        ) : (
          <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
            <div style={{ flex: 1, overflowY: "auto", padding: 18, minWidth: 0 }}>
              {area === "home" && (
                <HomeView
                  matters={matters}
                  scopeIds={scopeIds}
                  onToggleScope={(matterId) =>
                    setScopeIds((prev) => (prev.includes(matterId) ? prev.filter((id) => id !== matterId) : [...prev, matterId]))
                  }
                  dashboard={dashboard}
                  threads={threads}
                  chat={chat}
                  chatInput={chatInput}
                  onChatInput={setChatInput}
                  onSend={() =>
                    void sendChat({
                      key: "home",
                      matterIds: scopeIds,
                      purpose: scopeIds.length > 1 ? "review" : "general"
                    })
                  }
                  endRef={chatEndRef}
                  onOpenMatter={(matterId) => void switchMatter(matterId)}
                  scopeLabel={scopeLabel}
                />
              )}
              {area === "firm" && (
                <FirmView
                  tab={firmTab}
                  onTab={setFirmTab}
                  clients={clients}
                  parties={parties}
                  matters={matters}
                  chat={chat}
                  chatInput={chatInput}
                  onChatInput={setChatInput}
                  onSend={() => void sendChat({ key: "firm", prefix: "[Firm CRM Manager] ", matterIds: [], profileId: "maverick-admin", purpose: "general" })}
                  endRef={chatEndRef}
                  onCreateClient={(name) => void createClient(name)}
                  onCreateParty={(input) => void createParty(input)}
                  onCreateMatter={(title) => void createMatter(title)}
                />
              )}
              {area === "tasks" && (
                <TasksView tasks={tasks} onCreate={(input) => void createTask(input)} onStatus={(taskId, status) => void updateTask(taskId, status)} />
              )}
              {area === "threads" && (
                <ThreadsView
                  threads={threads}
                  scopeLabel={scopeLabel}
                  onOpenThread={(thread) => {
                    if (thread.matterIds[0]) void switchMatter(thread.matterIds[0])
                    setArea(thread.matterIds[0] ? "matter" : "threads")
                  }}
                  onCreate={(purpose) => void createThread(purpose)}
                  onSummarize={(threadId, summary) => void summarizeThread(threadId, summary)}
                />
              )}
              {area === "options" && (
                <OptionsView
                  extensions={extensions}
                  sessions={sessions}
                  onOpenExtensionBuilder={() => {
                    setScopeIds([])
                    void sendChat({ key: "creator", prefix: "[Creator] ", matterIds: [], profileId: "maverick-creator", purpose: "planning" })
                  }}
                />
              )}
              {area === "settings" && (
                <SettingsView
                  workspace={workspace}
                  actor={actor}
                  sharedAgentDir={sharedAgentDir}
                  credentials={credentials}
                  providerId={providerId}
                  apiKey={apiKey}
                  status={providerStatus}
                  onProviderId={setProviderId}
                  onApiKey={setApiKey}
                  onSave={() => void saveProvider()}
                  onRemove={(id) => void removeProvider(id)}
                  onRefresh={() => void refreshProviders()}
                />
              )}
              {area === "matter" && activeMatter && (
                <MatterWorkspace
                  matter={activeMatter}
                  view={currentView}
                  onView={setMatterView}
                  legalContext={legalContext}
                  tasks={matterTasks}
                  parties={matterParties}
                  docs={docs}
                  memory={memory}
                  threads={threads}
                  reviewTables={reviewTables}
                  selectedTableId={selectedTableId}
                  calendar={agenda}
                  chat={chat}
                  chatInput={chatInput}
                  onChatInput={setChatInput}
                  onSend={(prefix) =>
                    void sendChat({
                      key: `matter:${activeMatter.id}`,
                      prefix,
                      matterIds: [activeMatter.id],
                      purpose: currentView === "research" ? "research" : currentView === "drafting" ? "drafting" : "general"
                    })
                  }
                  endRef={chatEndRef}
                  onCreateThread={(purpose) => void createThread(purpose)}
                  onCreateReviewTable={(title) => void createReviewTable(title)}
                  onSelectReviewTable={setSelectedTableId}
                  onAddReviewRow={(rowJson) => void addReviewRow(rowJson)}
                  onRowStatus={(rowId, status) => void setRowStatus(rowId, status)}
                  onApproveReviewTable={(tableId) => void approveReviewTable(tableId)}
                  onProposeSummary={() => void proposeSummary()}
                  docTitle={docTitle}
                  onDocTitle={setDocTitle}
                  onCreateDraft={() => void createDraft()}
                  onImportDocument={() => void importDocument()}
                  onOpenDocument={(documentId, readOnly) => void openDocument(documentId, readOnly)}
                  onHistory={(documentId) => void showHistory(documentId)}
                  onExportPdf={(documentId) => void exportPdf(documentId)}
                  onKnowledgeStatus={() => {
                    void invoke("mvryks:knowledge:status", { actor, matterId: activeMatter.id }).catch(setError)
                  }}
                />
              )}
            </div>
            <aside style={{ width: 360, borderLeft: "1px solid #2b333f", padding: 12, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 13 }}>Right pane</strong>
                <select
                  value={currentRightTab}
                  onChange={(event) => setRightTab(event.target.value)}
                  style={{ padding: 4, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
                >
                  {["context", "browser", "editor", "preview"].map((tab) => <option key={tab}>{tab}</option>)}
                </select>
              </div>
              {currentRightTab === "browser" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                  <input
                    value={currentBrowserUrl}
                    onChange={(event) => setBrowserUrl(event.target.value)}
                    placeholder="https://..."
                    style={{ padding: 6, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
                  />
                  <iframe
                    title="Browser"
                    src={currentBrowserUrl || "about:blank"}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    style={{ flex: 1, border: "1px solid #2b333f", borderRadius: 6, background: "#11161d" }}
                  />
                </div>
              )}
              {currentRightTab === "editor" && editorSession && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                  <div style={{ fontSize: 11, color: "#8b949e" }}>
                    {editorSession.document.title} · v{editorSession.latestVersion.versionNo} · {editorSession.readOnly ? "read-only" : "editing"}
                    {editorDirty ? " · unsaved" : ""} {editorSaving ? " · saving" : ""}
                  </div>
                  <button
                    style={btn}
                    onClick={() =>
                      editorFrameRef.current?.contentWindow?.postMessage(
                        { type: "mvryks-eo/command", doc: editorSession.token, requestId: `cmd-${Date.now()}`, command: "save" },
                        "*"
                      )
                    }
                  >
                    Save version
                  </button>
                  <iframe
                    key={editorSession.token}
                    ref={editorFrameRef}
                    title={editorSession.document.title}
                    src={editorSession.url}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads"
                    style={{ flex: 1, border: "1px solid #2b333f", borderRadius: 6, background: "#11161d" }}
                  />
                </div>
              )}
              {currentRightTab === "preview" && (
                <Section title="Selected table">
                  <div style={{ fontSize: 12, color: "#8b949e" }}>
                    {reviewTables.find((table) => table.id === selectedTableId)?.title ?? "No table selected"}
                  </div>
                </Section>
              )}
              {currentRightTab === "context" && (
                <Section title="Matter context">
                  <div style={{ fontSize: 11 }}>Scope: {scopeLabel}</div>
                  <div style={{ fontSize: 11 }}>Documents: {docs.length}</div>
                  <div style={{ fontSize: 11 }}>Review tables: {reviewTables.length}</div>
                  <div style={{ fontSize: 11 }}>Memory entries: {memory.length}</div>
                  {history && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>Versions: {history.document.title}</div>
                      {history.versions.map((version) => (
                        <div key={version.id} style={{ fontSize: 11, color: "#8b949e" }}>
                          v{version.versionNo} · {version.sha256.slice(0, 12)} · {version.source}
                        </div>
                      ))}
                    </div>
                  )}
                </Section>
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  )
}
