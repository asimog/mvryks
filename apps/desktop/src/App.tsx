import { useEffect, useRef, useState } from "react"

interface OpenEditorSession {
  readonly token: string
  readonly url: string
  readonly document: DocItem
  readonly latestVersion: DocVersionItem
  readonly kind: "word" | "cell" | "pdf"
  readonly fileType: string
  readonly readOnly: boolean
  readonly baseSha256: string
}

interface MvryksBridge {
  readonly invoke: (channel: string, payload?: unknown) => Promise<unknown>
  readonly openDocumentInOs: (payload: { actor: string; documentId: string }) => Promise<unknown>
  readonly pickDocumentFile: () => Promise<string | null>
  readonly openEditor: (payload: {
    actor: string
    documentId: string
    readOnly?: boolean
  }) => Promise<OpenEditorSession>
  readonly saveEditor: (payload: {
    token: string
    actor: string
    documentId: string
    expectedSha256: string
    bytes: Uint8Array
  }) => Promise<DocVersionItem>
  readonly closeEditor: (payload: { token: string }) => Promise<void>
  readonly onMaverickEvent: (listener: (event: unknown) => void) => () => void
}

declare global {
  interface Window {
    readonly mvryks: MvryksBridge
  }
}

interface WorkspaceInfo {
  readonly firmName: string
  readonly rootPath: string
}

interface UserInfo {
  readonly id: string
  readonly handle: string
  readonly displayName: string
  readonly role: "owner" | "staff"
}

interface MatterInfo {
  readonly id: string
  readonly title: string
  readonly slug: string
  readonly status: string
  readonly summary: string
}

interface CalendarItem {
  readonly kind: string
  readonly entryId: string
  readonly matterTitle: string
  readonly title: string
  readonly at: string
}

interface TaskItem {
  readonly id: string
  readonly title: string
  readonly status: string
  readonly dueAt: string | null
}

interface NoteItem {
  readonly id: string
  readonly title: string
  readonly body: string
  readonly createdAt: string
}

interface HearingItem {
  readonly id: string
  readonly forum: string
  readonly scheduledAt: string
  readonly purpose: string
}

interface DocItem {
  readonly id: string
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly status: string
}

interface DocVersionItem {
  readonly id: string
  readonly versionNo: number
  readonly sha256: string
  readonly byteSize: number
  readonly source: string
  readonly createdAt: string
}

interface ProviderCredentialItem {
  readonly providerId: string
  readonly type: "api_key" | "oauth"
  readonly configured: boolean
  readonly source: "auth.json" | "env" | "unconfigured"
}

export function App() {
  const [actor, setActor] = useState("owner")
  const [users, setUsers] = useState<ReadonlyArray<UserInfo>>([])
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null)
  const [matters, setMatters] = useState<ReadonlyArray<MatterInfo>>([])
  const [selectedMatterId, setSelectedMatterId] = useState<string | null>(null)
  const [view, setView] = useState<"today" | "matter" | "settings">("today")
  const [tab, setTab] = useState<"notes" | "tasks" | "hearings" | "docs">("notes")
  const [providerCreds, setProviderCreds] = useState<ReadonlyArray<ProviderCredentialItem>>([])
  const [sharedAgentDir, setSharedAgentDir] = useState<string | null>(null)
  const [providerIdInput, setProviderIdInput] = useState("anthropic")
  const [providerApiKeyInput, setProviderApiKeyInput] = useState("")
  const [providerStatusMsg, setProviderStatusMsg] = useState<string | null>(null)
  const [calendar, setCalendar] = useState<ReadonlyArray<CalendarItem>>([])
  const [openTasks, setOpenTasks] = useState<ReadonlyArray<TaskItem>>([])
  const [notes, setNotes] = useState<ReadonlyArray<NoteItem>>([])
  const [matterTasks, setMatterTasks] = useState<ReadonlyArray<TaskItem>>([])
  const [hearings, setHearings] = useState<ReadonlyArray<HearingItem>>([])
  const [docs, setDocs] = useState<ReadonlyArray<DocItem>>([])
  const [dockEvents, setDockEvents] = useState<ReadonlyArray<string>>([])
  const [promptText, setPromptText] = useState("")
  const [rpcActive, setRpcActive] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [needsInit, setNeedsInit] = useState(false)
  const [initFirm, setInitFirm] = useState("My Law Chambers")
  const [initRoot, setInitRoot] = useState("C:/mvryks-workspace")
  const [initOwnerName, setInitOwnerName] = useState("Advocate")
  const [newMatterTitle, setNewMatterTitle] = useState("")
  const [newDocTitle, setNewDocTitle] = useState("")

  const [editorSession, setEditorSession] = useState<OpenEditorSession | null>(null)
  const [editorStatus, setEditorStatus] = useState<string>("idle")
  const [editorDirty, setEditorDirty] = useState(false)
  const [editorSaving, setEditorSaving] = useState(false)
  const [historyModal, setHistoryModal] = useState<{
    readonly document: DocItem
    readonly versions: ReadonlyArray<DocVersionItem>
  } | null>(null)

  const editorFrameRef = useRef<HTMLIFrameElement | null>(null)
  const editorSessionRef = useRef<OpenEditorSession | null>(null)
  editorSessionRef.current = editorSession

  const refreshWorkspace = async (currentActor: string) => {
    try {
      setErrorMsg(null)
      const ws = (await window.mvryks.invoke("mvryks:workspace:status")) as WorkspaceInfo
      setWorkspace(ws)
      setNeedsInit(false)
      const userList = (await window.mvryks.invoke("mvryks:actor:list", { actor: currentActor })) as UserInfo[]
      setUsers(userList)
      const matterList = (await window.mvryks.invoke("mvryks:matter:list", { actor: currentActor })) as MatterInfo[]
      setMatters(matterList)
      const today = (await window.mvryks.invoke("mvryks:today:queue", { actor: currentActor })) as {
        calendar: CalendarItem[]
        openTasks: TaskItem[]
      }
      setCalendar(today.calendar)
      setOpenTasks(today.openTasks)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes("NotFound") && msg.includes("Workspace")) {
        setNeedsInit(true)
        setWorkspace(null)
      } else {
        setErrorMsg(msg)
      }
    }
  }

  const refreshMatterDetails = async (currentActor: string, matterId: string) => {
    try {
      const [n, t, h, d] = await Promise.all([
        window.mvryks.invoke("mvryks:note:list", { actor: currentActor, matterId }),
        window.mvryks.invoke("mvryks:task:list", { actor: currentActor, matterId }),
        window.mvryks.invoke("mvryks:hearing:list", { actor: currentActor, matterId }),
        window.mvryks.invoke("mvryks:document:list", { actor: currentActor, matterId })
      ])
      setNotes(n as NoteItem[])
      setMatterTasks(t as TaskItem[])
      setHearings(h as HearingItem[])
      setDocs(d as DocItem[])
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    void refreshWorkspace(actor)
  }, [actor])

  useEffect(() => {
    if (selectedMatterId) {
      void refreshMatterDetails(actor, selectedMatterId)
    }
  }, [actor, selectedMatterId])

  useEffect(() => {
    const unsub = window.mvryks.onMaverickEvent((event) => {
      setDockEvents((prev) => [...prev.slice(-40), JSON.stringify(event)])
    })
    return unsub
  }, [])

  const closeActiveEditor = async () => {
    const active = editorSessionRef.current
    if (active) {
      setEditorSession(null)
      setEditorDirty(false)
      setEditorStatus("idle")
      await window.mvryks.closeEditor({ token: active.token }).catch(() => undefined)
    }
  }

  const openInEuroOffice = async (documentId: string, readOnly?: boolean) => {
    try {
      setErrorMsg(null)
      await closeActiveEditor()
      setEditorStatus("loading")
      const session = await window.mvryks.openEditor({
        actor,
        documentId,
        ...(readOnly !== undefined ? { readOnly } : {})
      })
      setEditorSession(session)
      setEditorDirty(false)
      setEditorStatus("starting")
    } catch (err) {
      setEditorStatus("error")
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const exportDocumentPdf = async (documentId: string) => {
    try {
      setErrorMsg(null)
      await window.mvryks.invoke("mvryks:document:exportPdf", { actor, documentId })
      if (selectedMatterId) {
        await refreshMatterDetails(actor, selectedMatterId)
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const openHistory = async (documentId: string) => {
    try {
      const h = (await window.mvryks.invoke("mvryks:document:history", { actor, documentId })) as {
        document: DocItem
        versions: DocVersionItem[]
      }
      setHistoryModal(h)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const triggerEditorSave = () => {
    const session = editorSessionRef.current
    const win = editorFrameRef.current?.contentWindow
    if (!session || !win || session.readOnly) return
    setEditorSaving(true)
    win.postMessage(
      { type: "mvryks-eo/command", doc: session.token, requestId: `cmd-${Date.now()}`, command: "save" },
      "*"
    )
  }

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const data = event.data as Record<string, unknown> | null
      const session = editorSessionRef.current
      if (!data || typeof data !== "object" || !session) return
      if (data.doc !== session.token) return

      if (data.type === "mvryks-eo/state") {
        const st = typeof data.state === "string" ? data.state : ""
        setEditorStatus(st)
        if (st === "failed" || st === "error") {
          setErrorMsg(typeof data.detail === "string" ? data.detail : "Euro-Office error")
        }
      } else if (data.type === "mvryks-eo/dirty") {
        setEditorDirty(Boolean(data.modified))
      } else if (data.type === "mvryks-eo/save-request") {
        const requestId = typeof data.requestId === "string" ? data.requestId : ""
        const buffer = data.bytes as ArrayBuffer | undefined
        const frameWin = editorFrameRef.current?.contentWindow
        if (!buffer || !(buffer instanceof ArrayBuffer)) {
          setEditorSaving(false)
          frameWin?.postMessage(
            { type: "mvryks-eo/save-result", doc: session.token, requestId, ok: false, error: "No bytes received" },
            "*"
          )
          return
        }
        try {
          const savedVersion = await window.mvryks.saveEditor({
            token: session.token,
            actor,
            documentId: session.document.id,
            expectedSha256: session.baseSha256,
            bytes: new Uint8Array(buffer)
          })
          setEditorSession((prev) =>
            prev && prev.token === session.token
              ? {
                  ...prev,
                  latestVersion: savedVersion,
                  baseSha256: savedVersion.sha256,
                  document: {
                    ...prev.document,
                    status: prev.document.status === "approved" ? "draft" : prev.document.status
                  }
                }
              : prev
          )
          setEditorDirty(false)
          setEditorSaving(false)
          frameWin?.postMessage(
            { type: "mvryks-eo/save-result", doc: session.token, requestId, ok: true, result: savedVersion },
            "*"
          )
          if (selectedMatterId) {
            void refreshMatterDetails(actor, selectedMatterId)
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          setErrorMsg(msg)
          setEditorSaving(false)
          frameWin?.postMessage(
            { type: "mvryks-eo/save-result", doc: session.token, requestId, ok: false, error: msg },
            "*"
          )
        }
      } else if (data.type === "mvryks-eo/command-result") {
        setEditorSaving(false)
        if (data.ok !== true && typeof data.error === "string") {
          setErrorMsg(data.error)
        }
      }
    }

    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [actor, selectedMatterId])

  const initWorkspaceFromUi = async () => {
    try {
      setErrorMsg(null)
      await window.mvryks.invoke("mvryks:workspace:init", {
        firmName: initFirm,
        rootPath: initRoot,
        ownerHandle: "owner",
        ownerDisplayName: initOwnerName
      })
      setActor("owner")
      await refreshWorkspace("owner")
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const createMatterFromUi = async () => {
    const title = newMatterTitle.trim()
    if (!title) return
    try {
      setErrorMsg(null)
      const m = (await window.mvryks.invoke("mvryks:matter:open", { actor, title })) as MatterInfo
      setNewMatterTitle("")
      await refreshWorkspace(actor)
      setSelectedMatterId(m.id)
      setView("matter")
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const createBlankDoc = async (template: "docx" | "xlsx") => {
    if (!selectedMatterId) return
    const rawTitle = newDocTitle.trim() || (template === "docx" ? "New Draft" : "New Schedule")
    const slug = rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "doc"
    try {
      setErrorMsg(null)
      const res = (await window.mvryks.invoke("mvryks:document:register", {
        actor,
        matterId: selectedMatterId,
        relativePath: `Drafts/${slug}-${Date.now().toString(36)}.${template}`,
        title: rawTitle,
        docType: template === "docx" ? "pleading" : "schedule",
        template
      })) as { document: DocItem }
      setNewDocTitle("")
      await refreshMatterDetails(actor, selectedMatterId)
      await openInEuroOffice(res.document.id, false)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const importDocFromDisk = async () => {
    if (!selectedMatterId) return
    try {
      setErrorMsg(null)
      const picked = await window.mvryks.pickDocumentFile()
      if (!picked) return
      const parts = picked.split(/[\\/]/)
      const fileName = parts[parts.length - 1] || "document.docx"
      const isPdf = fileName.toLowerCase().endsWith(".pdf")
      const folder = isPdf ? "Orders" : "Drafts"
      const res = (await window.mvryks.invoke("mvryks:document:register", {
        actor,
        matterId: selectedMatterId,
        relativePath: `${folder}/${fileName}`,
        title: fileName,
        docType: isPdf ? "order" : "pleading",
        sourcePath: picked
      })) as { document: DocItem }
      await refreshMatterDetails(actor, selectedMatterId)
      await openInEuroOffice(res.document.id, isPdf)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const startMaverick = async () => {
    if (!workspace) return
    await window.mvryks.invoke("mvryks:maverick:start", {
      actor,
      workspaceCwd: workspace.rootPath,
      ...(selectedMatterId ? { matterId: selectedMatterId } : {})
    })
    setRpcActive(true)
  }

  const refreshProviderCredentials = async () => {
    try {
      const res = (await window.mvryks.invoke("mvryks:provider:list", {})) as {
        readonly sharedAgentDir: string
        readonly credentials: ReadonlyArray<ProviderCredentialItem>
      }
      setSharedAgentDir(res.sharedAgentDir)
      setProviderCreds(res.credentials)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const saveSharedProviderCredential = async () => {
    const providerId = providerIdInput.trim().toLowerCase()
    const apiKey = providerApiKeyInput.trim()
    if (!providerId || !apiKey) return
    try {
      setErrorMsg(null)
      setProviderStatusMsg(null)
      await window.mvryks.invoke("mvryks:provider:set", { actor, providerId, apiKey })
      setProviderApiKeyInput("")
      setProviderStatusMsg(`Saved shared API key for ${providerId}`)
      await refreshProviderCredentials()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const removeSharedProviderCredential = async (providerId: string) => {
    try {
      setErrorMsg(null)
      setProviderStatusMsg(null)
      await window.mvryks.invoke("mvryks:provider:remove", { actor, providerId })
      setProviderStatusMsg(`Removed stored credential for ${providerId}`)
      await refreshProviderCredentials()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const sendPrompt = async () => {
    const msg = promptText.trim()
    if (!msg) return
    setPromptText("")
    if (!rpcActive) {
      await startMaverick()
    }
    setDockEvents((prev) => [...prev, `[${actor}] > ${msg}`])
    await window.mvryks.invoke("mvryks:maverick:prompt", { message: msg })
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "240px 1fr 340px", height: "100vh", fontFamily: "system-ui, sans-serif", background: "#0d1117", color: "#e6edf3" }}>
      {/* Sidebar */}
      <aside style={{ borderRight: "1px solid #2b333f", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>mvryks</div>
        <div style={{ fontSize: 12, color: "#8b949e" }}>{workspace?.firmName ?? "Workspace not initialized"}</div>
        <label style={{ fontSize: 12 }}>
          Acting As
          <select
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            style={{ width: "100%", marginTop: 4, padding: 6, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f" }}
          >
            {users.length === 0 ? <option value={actor}>{actor}</option> : users.map((u) => (
              <option key={u.id} value={u.handle}>{u.displayName} ({u.role})</option>
            ))}
          </select>
        </label>
        <button onClick={() => { void closeActiveEditor(); setView("today") }} style={{ padding: "8px 10px", textAlign: "left", cursor: "pointer" }}>
          Today Queue ({calendar.length})
        </button>
        <button
          onClick={() => {
            void closeActiveEditor()
            setView("settings")
            void refreshProviderCredentials()
          }}
          style={{ padding: "8px 10px", textAlign: "left", cursor: "pointer" }}
        >
          Settings &amp; Model Providers
        </button>
        <div style={{ fontSize: 11, textTransform: "uppercase", color: "#8b949e", marginTop: 8 }}>Matters</div>
        {workspace && (
          <div style={{ display: "flex", gap: 4 }}>
            <input
              value={newMatterTitle}
              onChange={(e) => setNewMatterTitle(e.target.value)}
              placeholder="New matter title..."
              style={{ flex: 1, minWidth: 0, padding: "4px 6px", fontSize: 12, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f", borderRadius: 4 }}
            />
            <button onClick={() => void createMatterFromUi()} style={{ padding: "4px 8px", fontSize: 12, cursor: "pointer" }}>+</button>
          </div>
        )}
        <div style={{ overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
          {matters.map((m) => (
            <button
              key={m.id}
              onClick={() => { void closeActiveEditor(); setSelectedMatterId(m.id); setView("matter") }}
              style={{
                padding: "8px 10px",
                textAlign: "left",
                background: selectedMatterId === m.id ? "#1f2937" : "#161b22",
                color: "#e6edf3",
                border: "1px solid #2b333f",
                borderRadius: 6,
                cursor: "pointer"
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 13 }}>{m.title}</div>
              <div style={{ fontSize: 11, color: "#8b949e" }}>{m.slug} · {m.status}</div>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Content */}
      <main style={{ padding: 20, overflowY: "auto", display: "flex", flexDirection: "column", minWidth: 0 }}>
        {errorMsg && (
          <div style={{ padding: 10, marginBottom: 12, background: "#450a0a", border: "1px solid #ef4444", borderRadius: 6 }}>
            {errorMsg}
          </div>
        )}

        {needsInit && !editorSession ? (
          <div style={{ maxWidth: 460, padding: 20, background: "#161b22", border: "1px solid #2b333f", borderRadius: 8, display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Initialize mvryks Workspace</h2>
            <div style={{ fontSize: 13, color: "#8b949e" }}>Create the local SQLite database and Matter folder root to get started.</div>
            <label style={{ fontSize: 12 }}>
              Firm / Chambers Name
              <input value={initFirm} onChange={(e) => setInitFirm(e.target.value)} style={{ width: "100%", marginTop: 4, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Workspace Root Folder
              <input value={initRoot} onChange={(e) => setInitRoot(e.target.value)} style={{ width: "100%", marginTop: 4, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Owner Display Name
              <input value={initOwnerName} onChange={(e) => setInitOwnerName(e.target.value)} style={{ width: "100%", marginTop: 4, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
            </label>
            <button onClick={() => void initWorkspaceFromUi()} style={{ padding: "8px 14px", cursor: "pointer", alignSelf: "flex-start" }}>
              Initialize Workspace
            </button>
          </div>
        ) : editorSession ? (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: 10 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 12px", background: "#161b22", border: "1px solid #2b333f", borderRadius: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <strong style={{ fontSize: 14 }}>{editorSession.document.title}</strong>
                <span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 4, background: editorSession.readOnly ? "#1f2937" : "#14532d", border: "1px solid #2b333f" }}>
                  {editorSession.readOnly ? "READ-ONLY" : "EDITING"}
                </span>
                <span style={{ fontSize: 11, color: "#8b949e", fontFamily: "monospace" }}>
                  v{editorSession.latestVersion.versionNo} · {editorSession.baseSha256.slice(0, 10)}
                </span>
                <span data-eo-status={editorStatus} style={{ fontSize: 11, color: editorDirty ? "#f59e0b" : "#3fb950" }}>
                  {editorSaving ? "Saving…" : editorDirty ? "Unsaved changes" : editorStatus === "opened" ? "Ready" : editorStatus}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {!editorSession.readOnly && (
                  <button
                    onClick={triggerEditorSave}
                    disabled={editorSaving || editorStatus !== "opened"}
                    style={{ padding: "5px 10px", cursor: "pointer" }}
                  >
                    Save Version
                  </button>
                )}
                <button
                  onClick={() => void openInEuroOffice(editorSession.document.id, !editorSession.readOnly)}
                  style={{ padding: "5px 10px", cursor: "pointer" }}
                >
                  {editorSession.readOnly ? "Switch to Edit" : "Switch to Read-Only"}
                </button>
                {editorSession.kind !== "pdf" && (
                  <button onClick={() => void exportDocumentPdf(editorSession.document.id)} style={{ padding: "5px 10px", cursor: "pointer" }}>
                    Export PDF
                  </button>
                )}
                <button onClick={() => void closeActiveEditor()} style={{ padding: "5px 10px", cursor: "pointer" }}>
                  Close
                </button>
              </div>
            </div>
            <iframe
              key={editorSession.token}
              ref={editorFrameRef}
              title={editorSession.document.title}
              src={editorSession.url}
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads"
              style={{ flex: 1, width: "100%", minHeight: 540, border: "1px solid #2b333f", borderRadius: 6, background: "#11161d" }}
            />
          </div>
        ) : view === "today" ? (
          <div>
            <h2>Today Queue &amp; Upcoming Schedule</h2>
            <h3>Upcoming Calendar</h3>
            <ul>
              {calendar.map((c) => (
                <li key={c.entryId}>{c.at} — [{c.kind}] {c.matterTitle}: {c.title}</li>
              ))}
            </ul>
            <h3>Open Tasks ({openTasks.length})</h3>
            <ul>
              {openTasks.map((t) => (
                <li key={t.id}>{t.title} ({t.status}) {t.dueAt ? `— Due ${t.dueAt}` : ""}</li>
              ))}
            </ul>
          </div>
        ) : view === "settings" ? (
          <div style={{ maxWidth: 680 }}>
            <h2>Shared Model Provider Credentials (Pi SDK AuthStorage)</h2>
            <p style={{ fontSize: 13, color: "#8b949e" }}>
              Credentials saved here live in one shared Pi SDK <code>auth.json</code> harness store and are shared across all isolated profiles (<code>maverick-legal</code>, <code>maverick-creator</code>, <code>maverick-admin</code>) without exposing keys into matter files.
            </p>
            {sharedAgentDir && (
              <div style={{ fontSize: 12, color: "#8b949e", fontFamily: "monospace", marginBottom: 12 }}>
                Shared harness dir: {sharedAgentDir}
              </div>
            )}
            {providerStatusMsg && (
              <div style={{ padding: 8, marginBottom: 12, background: "#14532d", border: "1px solid #22c55e", borderRadius: 6, fontSize: 13 }}>
                {providerStatusMsg}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginBottom: 16, padding: 12, background: "#161b22", border: "1px solid #2b333f", borderRadius: 6 }}>
              <input
                value={providerIdInput}
                onChange={(e) => setProviderIdInput(e.target.value)}
                placeholder="Provider ID (e.g. anthropic, openai, google)"
                style={{ width: 180, padding: "6px 8px", background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f", borderRadius: 4 }}
              />
              <input
                type="password"
                value={providerApiKeyInput}
                onChange={(e) => setProviderApiKeyInput(e.target.value)}
                placeholder="API key (sk-...) — stored redacted from UI reads"
                style={{ flex: 1, padding: "6px 8px", background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f", borderRadius: 4 }}
              />
              <button onClick={() => void saveSharedProviderCredential()} style={{ padding: "6px 12px", cursor: "pointer" }}>
                Save Key
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {providerCreds.map((c) => (
                <div key={c.providerId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 10, background: "#161b22", border: "1px solid #2b333f", borderRadius: 6 }}>
                  <div>
                    <strong>{c.providerId}</strong>
                    <span style={{ marginLeft: 10, fontSize: 12, color: c.configured ? "#3fb950" : "#8b949e" }}>
                      {c.configured ? `Configured (${c.source})` : "Not configured"}
                    </span>
                  </div>
                  {c.source === "auth.json" && (
                    <button onClick={() => void removeSharedProviderCredential(c.providerId)} style={{ padding: "4px 8px", cursor: "pointer" }}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <h2>{matters.find((m) => m.id === selectedMatterId)?.title ?? "Matter"}</h2>
            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              {(["notes", "tasks", "hearings", "docs"] as const).map((t) => (
                <button key={t} onClick={() => setTab(t)} style={{ padding: "6px 12px", cursor: "pointer" }}>
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
            {tab === "notes" && notes.map((n) => (
              <div key={n.id} style={{ padding: 10, border: "1px solid #2b333f", marginBottom: 8, borderRadius: 6 }}>
                <strong>{n.title}</strong>
                <p style={{ margin: "4px 0 0", color: "#8b949e" }}>{n.body}</p>
              </div>
            ))}
            {tab === "tasks" && matterTasks.map((t) => (
              <div key={t.id} style={{ padding: 10, border: "1px solid #2b333f", marginBottom: 8, borderRadius: 6 }}>
                <strong>{t.title}</strong> · {t.status} {t.dueAt ? `· Due ${t.dueAt}` : ""}
              </div>
            ))}
            {tab === "hearings" && hearings.map((h) => (
              <div key={h.id} style={{ padding: 10, border: "1px solid #2b333f", marginBottom: 8, borderRadius: 6 }}>
                <strong>{h.forum}</strong> · {h.scheduledAt} — {h.purpose}
              </div>
            ))}
            {tab === "docs" && (
              <div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12, padding: 10, background: "#161b22", border: "1px solid #2b333f", borderRadius: 6 }}>
                  <input
                    value={newDocTitle}
                    onChange={(e) => setNewDocTitle(e.target.value)}
                    placeholder="Document title..."
                    style={{ flex: 1, minWidth: 160, padding: "5px 8px", background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f", borderRadius: 4 }}
                  />
                  <button onClick={() => void createBlankDoc("docx")} style={{ padding: "5px 10px", cursor: "pointer" }}>+ New DOCX</button>
                  <button onClick={() => void createBlankDoc("xlsx")} style={{ padding: "5px 10px", cursor: "pointer" }}>+ New XLSX</button>
                  <button onClick={() => void importDocFromDisk()} style={{ padding: "5px 10px", cursor: "pointer" }}>Import DOCX / PDF…</button>
                </div>
                {docs.map((d) => (
                  <div key={d.id} style={{ padding: 10, border: "1px solid #2b333f", marginBottom: 8, borderRadius: 6, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div>
                      <button
                        onClick={() => void openInEuroOffice(d.id, true)}
                        style={{ background: "none", border: "none", padding: 0, color: "#58a6ff", fontWeight: 600, cursor: "pointer", textAlign: "left" }}
                      >
                        {d.title}
                      </button>
                      <div style={{ fontSize: 12, color: "#8b949e" }}>{d.relativePath} · {d.docType} · {d.status}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      <button onClick={() => void openInEuroOffice(d.id, true)} style={{ padding: "4px 8px", cursor: "pointer" }}>View</button>
                      <button onClick={() => void openInEuroOffice(d.id, false)} style={{ padding: "4px 8px", cursor: "pointer" }}>Edit</button>
                      <button onClick={() => void openHistory(d.id)} style={{ padding: "4px 8px", cursor: "pointer" }}>History</button>
                      {!d.relativePath.toLowerCase().endsWith(".pdf") && (
                        <button onClick={() => void exportDocumentPdf(d.id)} style={{ padding: "4px 8px", cursor: "pointer" }}>Export PDF</button>
                      )}
                      <button onClick={() => void window.mvryks.openDocumentInOs({ actor, documentId: d.id })} style={{ padding: "4px 8px", cursor: "pointer", fontSize: 11 }}>OS</button>
                    </div>
                  </div>
                ))}
                {historyModal && (
                  <div style={{ marginTop: 12, padding: 12, background: "#161b22", border: "1px solid #2b333f", borderRadius: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                      <strong>Versions: {historyModal.document.title}</strong>
                      <button onClick={() => setHistoryModal(null)} style={{ cursor: "pointer" }}>Close</button>
                    </div>
                    {historyModal.versions.map((v) => (
                      <div key={v.id} style={{ fontSize: 12, padding: "4px 0", borderTop: "1px solid #2b333f", fontFamily: "monospace" }}>
                        v{v.versionNo} · {v.sha256.slice(0, 14)}… · {v.byteSize}B · {v.source} · {v.createdAt}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Maverick Dock */}
      <aside style={{ borderLeft: "1px solid #2b333f", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong>Maverick Dock (Pi RPC)</strong>
          <button onClick={() => void startMaverick()} style={{ fontSize: 11 }}>{rpcActive ? "Restart" : "Connect"}</button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", fontSize: 12, background: "#11161d", border: "1px solid #2b333f", borderRadius: 6, padding: 8 }}>
          {dockEvents.length === 0 ? <span style={{ color: "#8b949e" }}>Ready. Send a prompt or connect Maverick RPC.</span> : dockEvents.map((ev, i) => (
            <div key={i} style={{ marginBottom: 6, wordBreak: "break-word" }}>{ev}</div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            placeholder="Ask Maverick about this Matter..."
            style={{ flex: 1, padding: 8, background: "#161b22", color: "#e6edf3", border: "1px solid #2b333f", borderRadius: 6 }}
          />
          <button onClick={() => void sendPrompt()}>Send</button>
        </div>
      </aside>
    </div>
  )
}
