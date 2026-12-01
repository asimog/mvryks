import type { MvryksBridge } from "../../shared/ipc"
import { AGENT_CHANNELS, CAPABILITY_CHANNEL_MAP } from "../../shared/channels"

export interface RecordedCall {
  readonly channel: string
  readonly payload: unknown
}

export function createFakeBridge(options?: { readonly needsInit?: boolean }) {
  const calls: Array<RecordedCall> = []
  let aguiListener: ((event: unknown) => void) | null = null
  let initialized = !(options?.needsInit ?? false)

  const matters = [
    { id: "mat_1", title: "Acme v Beta", slug: "acme-v-beta", status: "active", summary: "" },
    { id: "mat_2", title: "Delta Matter", slug: "delta-matter", status: "active", summary: "" }
  ]
  const clients = [{ id: "cli_1", name: "Acme Corp", kind: "organisation", email: "legal@acme.test" }]
  const parties = [{ id: "par_1", name: "Beta LLC", role: "defendant", matterId: "mat_1" }]
  const tasks = [
    { id: "tsk_1", title: "File motion", status: "open", dueAt: null, matterId: "mat_1", scope: "matter", priority: "high" }
  ]
  const threads = [
    { id: "thr_1", title: "research thread", purpose: "research", scope: "single_matter", matterIds: ["mat_1"], summary: "", active: true }
  ]
  const docs = [
    { id: "doc_1", relativePath: "Drafts/motion.docx", title: "Motion.docx", docType: "pleading", status: "draft" }
  ]
  const tables = [
    {
      id: "rt_1",
      title: "Diligence grid",
      tableKind: "general",
      status: "draft",
      schema: { columns: ["item", "source", "status"] },
      rows: [{ id: "row_1", rowNo: 1, cells: { item: "Clause 1" }, status: "unreviewed", provenance: [] }]
    }
  ]

  const bridge: MvryksBridge = {
    invoke: async (channel, payload) => {
      calls.push({ channel, payload })
      const capability =
        channel in CAPABILITY_CHANNEL_MAP
          ? CAPABILITY_CHANNEL_MAP[channel as keyof typeof CAPABILITY_CHANNEL_MAP].capability
          : channel

      switch (capability) {
        case "workspace.status":
          if (!initialized) throw new Error("NotFound: Workspace not initialized")
          return { firmName: "Test Chambers", rootPath: "C:/firm" }
        case "workspace.init":
          initialized = true
          return { firmName: "New Chambers", rootPath: "C:/new" }
        case "actor.list":
          return [{ id: "usr_1", handle: "owner", displayName: "Advocate", role: "owner" }]
        case "matter.list":
          return matters
        case "matter.open":
          return { id: "mat_2", title: "Gamma Matter", slug: "gamma", status: "active", summary: "" }
        case "matter.legalContext.get":
          return {
            matterId: "mat_1",
            matterTypeId: "litigation",
            practiceAreaIds: ["commercial"],
            jurisdictions: ["IN-DL"],
            governingLaws: ["Contract Act"],
            forums: ["High Court"]
          }
        case "dashboard.summary":
          return {
            matters: matters.length,
            tasks: tasks.length,
            upcomingEvents: 1,
            pendingApprovals: 0,
            clients: clients.length,
            contacts: 1,
            parties: parties.length,
            activeMatters: 1
          }
        case "task.listAll":
        case "task.list":
          return tasks
        case "task.assign":
          return { id: "tsk_2", title: "Review order", status: "open", dueAt: null, matterId: null }
        case "task.status":
          return { id: "tsk_1", status: "done" }
        case "schedule.agenda":
          return [{ kind: "hearing", entryId: "cal_1", matterId: "mat_1", matterTitle: "Acme v Beta", title: "Directions", at: "2026-12-10" }]
        case "thread.list":
          return threads
        case "thread.create":
          return { id: "thr_2", title: "drafting thread", purpose: "drafting", scope: "single_matter", matterIds: ["mat_1"], summary: "", active: true }
        case "thread.updateSummary":
          return { ...threads[0]!, summary: "Updated summary" }
        case "workspaceSession.list":
          return [
            {
              id: "ws_1",
              matterId: "mat_1",
              selectedView: "overview",
              rightPaneTabs: ["context"],
              activeTab: "context",
              browserState: {},
              editorRefs: []
            }
          ]
        case "workspaceSession.create":
          return {
            id: "ws_new",
            matterId: "mat_1",
            selectedView: "overview",
            rightPaneTabs: ["context"],
            activeTab: "context",
            browserState: {},
            editorRefs: []
          }
        case "workspaceSession.update":
          return {}
        case "client.list":
          return clients
        case "client.create":
          return { id: "cli_2", name: "Beta Client", kind: "person", email: null }
        case "party.list":
          return parties
        case "party.create":
          return { id: "par_2", name: "Gamma Party", role: "buyer", matterId: null }
        case "extension.list":
          return [{ id: "ext_1", name: "India Legal", activeVersion: "1.0.0", status: "active" }]
        case "document.list":
          return docs
        case "document.register":
          return { document: { id: "doc_2", relativePath: "Drafts/new.docx", title: "New Draft", docType: "pleading", status: "draft" } }
        case "document.history":
          return {
            document: docs[0],
            versions: [{ id: "ver_1", versionNo: 1, sha256: "abcdef1234567890", byteSize: 42, source: "import", createdAt: "2026-12-01" }]
          }
        case "document.exportPdf":
          return { ok: true }
        case "reviewTable.list":
          return tables
        case "reviewTable.create":
          return { id: "rt_2", title: "Contracts", tableKind: "general", status: "draft", schema: { columns: [] }, rows: [] }
        case "reviewTable.addRow":
        case "reviewTable.updateRow":
        case "reviewTable.approve":
          return { ok: true }
        case "memory.list":
          return [{ id: "mem_1", category: "fact", verificationState: "accepted", content: "Signed on Jan 1" }]
        case "memory.propose":
          return { id: "mem_2" }
        case "knowledge.status":
          return { indexed: 1 }
        case "provider.credentials.list":
          return { sharedAgentDir: "C:/agent", credentials: [{ providerId: "anthropic", configured: true, source: "auth.json" }] }
        case "provider.credentials.set":
        case "provider.credentials.remove":
          return { ok: true }
        case AGENT_CHANNELS.start:
          return { assignment: { assignmentId: "asg_1" } }
        case AGENT_CHANNELS.submitRun:
          return { runId: "run_1", status: "running" }
        default:
          return {}
      }
    },
    openDocumentInOs: async () => ({ absPath: "C:/firm/doc.docx", error: null }),
    pickDocumentFile: async () => ({ fileName: "Order.pdf", bytesBase64: "JVBERi0=" }),
    openEditor: async (input) => {
      calls.push({ channel: "editor:open", payload: input })
      return {
        token: "tok_1",
        url: "mvryks-eo://app/host/host.html?doc=tok_1",
        document: docs[0]!,
        latestVersion: { id: "ver_1", versionNo: 1, sha256: "sha_v1", byteSize: 10, source: "init", createdAt: "2026-12-01" },
        kind: "word",
        fileType: "docx",
        readOnly: Boolean(input.readOnly),
        baseSha256: "sha_v1"
      }
    },
    saveEditor: async (input) => {
      calls.push({ channel: "editor:save", payload: input })
      return { id: "ver_2", versionNo: 2, sha256: "sha_v2", byteSize: input.bytes.byteLength, source: "editor", createdAt: "2026-12-01" }
    },
    closeEditor: async (input) => {
      calls.push({ channel: "editor:close", payload: input })
    },
    onAguiEvent: (listener) => {
      aguiListener = listener
      return () => {
        aguiListener = null
      }
    }
  }

  return {
    bridge,
    calls,
    emitAgui: (event: unknown) => aguiListener?.(event)
  }
}
