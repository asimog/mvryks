import { useEffect, useState } from "react"

interface MvryksBridge {
  readonly invoke: (channel: string, payload?: unknown) => Promise<unknown>
  readonly openDocumentInOs: (payload: { actor: string; documentId: string }) => Promise<unknown>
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
  readonly status: string
}

export function App() {
  const [actor, setActor] = useState("owner")
  const [users, setUsers] = useState<ReadonlyArray<UserInfo>>([])
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null)
  const [matters, setMatters] = useState<ReadonlyArray<MatterInfo>>([])
  const [selectedMatterId, setSelectedMatterId] = useState<string | null>(null)
  const [view, setView] = useState<"today" | "matter">("today")
  const [tab, setTab] = useState<"notes" | "tasks" | "hearings" | "docs">("notes")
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

  const refreshWorkspace = async (currentActor: string) => {
    try {
      setErrorMsg(null)
      const ws = (await window.mvryks.invoke("mvryks:workspace:status")) as WorkspaceInfo
      setWorkspace(ws)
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
      setErrorMsg(err instanceof Error ? err.message : String(err))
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

  const startMaverick = async () => {
    if (!workspace) return
    await window.mvryks.invoke("mvryks:maverick:start", {
      actor,
      workspaceCwd: workspace.rootPath,
      ...(selectedMatterId ? { matterId: selectedMatterId } : {})
    })
    setRpcActive(true)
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
        <button onClick={() => setView("today")} style={{ padding: "8px 10px", textAlign: "left", cursor: "pointer" }}>
          Today Queue ({calendar.length})
        </button>
        <div style={{ fontSize: 11, textTransform: "uppercase", color: "#8b949e", marginTop: 8 }}>Matters</div>
        <div style={{ overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
          {matters.map((m) => (
            <button
              key={m.id}
              onClick={() => { setSelectedMatterId(m.id); setView("matter") }}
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
      <main style={{ padding: 20, overflowY: "auto" }}>
        {errorMsg && (
          <div style={{ padding: 10, marginBottom: 12, background: "#450a0a", border: "1px solid #ef4444", borderRadius: 6 }}>
            {errorMsg}
          </div>
        )}

        {view === "today" ? (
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
            {tab === "docs" && docs.map((d) => (
              <div key={d.id} style={{ padding: 10, border: "1px solid #2b333f", marginBottom: 8, borderRadius: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong>{d.title}</strong>
                  <div style={{ fontSize: 12, color: "#8b949e" }}>{d.relativePath} · {d.status}</div>
                </div>
                <button onClick={() => void window.mvryks.openDocumentInOs({ actor, documentId: d.id })}>Open</button>
              </div>
            ))}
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
