import type { DocItem, MvryksBridge, ReviewTableItem } from "../../shared/ipc"
import { AGENT_CHANNELS, CAPABILITY_CHANNEL_MAP } from "../../shared/channels"

export interface RecordedCall {
  readonly channel: string
  readonly payload: unknown
}

export function createFakeBridge(options?: {
  readonly needsInit?: boolean
  readonly pendingApprovals?: ReadonlyArray<Record<string, unknown>>
}) {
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
    {
      id: "thr_case",
      title: "Case manager",
      purpose: "planning",
      scope: "single_matter",
      matterIds: ["mat_1"],
      agentProfile: "maverick-legal",
      sessionId: "ses_1",
      summary: "",
      active: true
    },
    {
      id: "thr_1",
      title: "research thread",
      purpose: "research",
      scope: "single_matter",
      matterIds: ["mat_1"],
      agentProfile: null,
      sessionId: null,
      summary: "",
      active: true
    }
  ]
  const docs: ReadonlyArray<DocItem> = [
    {
      id: "doc_1",
      scopeKind: "matter",
      matterId: "mat_1",
      scopeOwnerId: null,
      legalSourceId: null,
      relativePath: "Drafts/motion.docx",
      title: "Motion.docx",
      docType: "pleading",
      artifactRole: "working_draft",
      reviewStatus: "draft",
      status: "draft"
    }
  ]
  const tables: ReadonlyArray<ReviewTableItem> = [
    {
      id: "rt_1",
      scopeKind: "matter",
      matterId: "mat_1",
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
        case "matter.caseManager": {
          const matterId =
            (payload as { readonly matterId?: string } | undefined)?.matterId ?? "mat_1"
          return {
            matterId,
            threadId: matterId === "mat_1" ? "thr_case" : "thr_case_2",
            sessionId: matterId === "mat_1" ? "ses_1" : null,
            title: "Case manager",
            purpose: "planning",
            active: true
          }
        }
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
          return { id: "thr_2", title: "drafting thread", purpose: "drafting", scope: "single_matter", matterIds: ["mat_1"], agentProfile: null, sessionId: null, summary: "", active: true }
        case "thread.updateSummary":
          return { ...threads[0]!, summary: "Updated summary" }
        case "workspaceSession.list":
          return [
            {
              id: "ws_1",
              matterId: "mat_1",
              activeThreadId: "thr_case",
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
            activeThreadId: "thr_case",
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
          return {
            document: {
              id: "doc_2",
              scopeKind: "matter",
              matterId: "mat_1",
              scopeOwnerId: null,
              legalSourceId: null,
              relativePath: "Drafts/new.docx",
              title: "New Draft",
              docType: "pleading",
              artifactRole: "working_draft",
              reviewStatus: "draft",
              status: "draft"
            }
          }
        case "document.history":
          return {
            document: docs[0],
            versions: [{ id: "ver_1", versionNo: 1, sha256: "abcdef1234567890", byteSize: 42, source: "import", createdAt: "2026-12-01" }]
          }
        case "document.exportPdf":
          return { ok: true }
        case "document.anchor.list":
          return [
            {
              id: "anc_1",
              documentId: "doc_1",
              versionNo: 1,
              versionSha256: "abcdef1234567890",
              originVersionNo: 1,
              originSha256: "abcdef1234567890",
              kind: "text_range",
              locator: { quote: "Payment clause" },
              quote: "Payment clause",
              status: "anchored",
              title: "Payment clause",
              body: "",
              createdBy: "usr_1",
              createdAt: "2026-12-01",
              updatedAt: "2026-12-01",
              replies: []
            }
          ]
        case "document.anchor.create":
          return {
            id: "anc_2",
            documentId: "doc_1",
            versionNo: 1,
            versionSha256: "abcdef1234567890",
            originVersionNo: 1,
            originSha256: "abcdef1234567890",
            kind: "text_range",
            locator: { quote: "Termination" },
            quote: "Termination",
            status: "anchored",
            title: "Termination",
            body: "",
            createdBy: "usr_1",
            createdAt: "2026-12-01",
            updatedAt: "2026-12-01",
            replies: []
          }
        case "document.anchor.reply":
          return { id: "anr_1", anchorId: "anc_1", documentId: "doc_1", body: "Reviewed", createdBy: "usr_1", createdAt: "2026-12-01" }
        case "document.resolveAnchor":
        case "document.anchor.resolve":
          return {
            id: "anc_1",
            documentId: "doc_1",
            versionNo: 1,
            versionSha256: "abcdef1234567890",
            originVersionNo: 1,
            originSha256: "abcdef1234567890",
            kind: "text_range",
            locator: { quote: "Payment clause" },
            quote: "Payment clause",
            status: "resolved",
            title: "Payment clause",
            body: "",
            createdBy: "usr_1",
            createdAt: "2026-12-01",
            updatedAt: "2026-12-01",
            replies: []
          }
        case "document.diff":
          return {
            leftDocumentId: "doc_1",
            leftVersionNo: 1,
            leftSha256: "sha_v1",
            rightDocumentId: "doc_1",
            rightVersionNo: 2,
            rightSha256: "sha_v2",
            added: 1,
            removed: 1,
            unchanged: 2,
            hunks: [
              { kind: "equal", line: "Heading", leftLine: 1, rightLine: 1 },
              { kind: "remove", line: "Old term 5 years", leftLine: 2 },
              { kind: "add", line: "New term 7 years", rightLine: 2 }
            ]
          }
        case "document.fork":
          return {
            document: {
              id: "doc_fork_1",
              scopeKind: "matter",
              matterId: "mat_1",
              scopeOwnerId: null,
              legalSourceId: null,
              relativePath: "Drafts/motion.fork.docx",
              title: "Motion.docx (Fork)",
              docType: "pleading",
              artifactRole: "working_draft",
              reviewStatus: "draft",
              status: "draft"
            }
          }
        case "document.proposeMerge":
          return {
            id: "dmg_1",
            sourceDocumentId: "doc_fork_1",
            sourceVersionNo: 1,
            sourceSha256: "sha_fork",
            targetDocumentId: "doc_1",
            targetBaseVersionNo: 1,
            targetBaseSha256: "abcdef1234567890",
            mergedVersionNo: null,
            mergedSha256: null,
            summary: "Proposed working draft merge",
            status: "proposed",
            approvalId: null,
            proposedBy: "usr_1",
            decidedBy: null,
            createdAt: "2026-12-02",
            updatedAt: "2026-12-02"
          }
        case "document.applyMerge":
          return {
            merge: { id: "dmg_1", status: "applied" },
            version: { id: "ver_2", versionNo: 2, sha256: "sha_v2", byteSize: 42, source: "merge", createdAt: "2026-12-02" }
          }
        case "document.merge.list":
          return []
        case "document.merge.reject":
          return { id: "dmg_1", status: "rejected" }
        case "editor.adapters":
          return [
            {
              id: "mvryks.viewer.pdfjs",
              label: "PDF.js Embedded Reader",
              formats: ["pdf"],
              modes: ["view", "annotate"],
              host: "embedded",
              requiresConsent: false,
              permissions: ["document.readBytes"],
              selected: true
            },
            {
              id: "mvryks.editor.euro-office",
              label: "Euro-Office 9.3.8",
              formats: ["docx", "xlsx", "pdf"],
              modes: ["edit"],
              host: "embedded",
              requiresConsent: false,
              permissions: ["document.readBytes", "document.saveBytes"],
              selected: true
            }
          ]
        case "approval.list":
          return options?.pendingApprovals ?? []
        case "approval.decide":
          return {
            id: (payload as { readonly approvalId?: string } | undefined)?.approvalId ?? "apr_1",
            status: (payload as { readonly decision?: string } | undefined)?.decision ?? "approved",
            decision: (payload as { readonly decision?: string } | undefined)?.decision ?? "approved",
            rationale: (payload as { readonly rationale?: string } | undefined)?.rationale ?? null,
            assignmentId: "asg_1"
          }
        case "verification.list":
          return [
            {
              id: "ver_1",
              matterId: "mat_1",
              subjectKind: "Matter",
              subjectId: "mat_1",
              title: "Verify filing deadline",
              claim: "30 days from service",
              status: "unverified",
              targetSha256: null,
              targetVersionNo: null,
              assignmentId: null,
              workerId: null,
              requestedBy: "usr_1",
              decidedBy: null,
              decisionRationale: null,
              decidedAt: null,
              createdAt: "2026-12-01",
              updatedAt: "2026-12-01"
            }
          ]
        case "verification.request":
          return {
            id: "ver_2",
            matterId: "mat_1",
            subjectKind: "Matter",
            subjectId: "mat_1",
            title: "New verification",
            claim: "Check statute",
            status: "unverified",
            targetSha256: null,
            targetVersionNo: null,
            assignmentId: null,
            workerId: null,
            requestedBy: "usr_1",
            decidedBy: null,
            decisionRationale: null,
            decidedAt: null,
            createdAt: "2026-12-01",
            updatedAt: "2026-12-01"
          }
        case "verification.get":
        case "verification.submitEvidence":
        case "verification.decide": {
          const decision = (payload as { readonly decision?: string } | undefined)?.decision
          const status = decision ?? (capability === "verification.submitEvidence" ? "in_review" : "unverified")
          return {
            record: {
              id: "ver_1",
              matterId: "mat_1",
              subjectKind: "Matter",
              subjectId: "mat_1",
              title: "Verify filing deadline",
              claim: "30 days from service",
              status,
              targetSha256: null,
              targetVersionNo: null,
              assignmentId: null,
              workerId: null,
              requestedBy: "usr_1",
              decidedBy: decision ? "usr_1" : null,
              decisionRationale: null,
              decidedAt: decision ? "2026-12-02" : null,
              createdAt: "2026-12-01",
              updatedAt: "2026-12-02"
            },
            evidence:
              capability === "verification.submitEvidence" || decision
                ? [
                    {
                      id: "vev_1",
                      verificationId: "ver_1",
                      documentId: null,
                      versionNo: null,
                      anchorId: null,
                      sha256: "a".repeat(64),
                      sourceKind: "citation",
                      provenance: { source: "desktop" },
                      excerpt: "",
                      submittedBy: "usr_1",
                      createdAt: "2026-12-02"
                    }
                  ]
                : [],
            checks: []
          }
        }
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
          return { assignment: { assignmentId: "asg_1" }, sessionId: "ses_1", threadId: "thr_case" }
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
      const isView = Boolean(input.readOnly) || input.mode === "view"
      return {
        token: "tok_1",
        url: isView ? "" : "mvryks-eo://app/host/host.html?doc=tok_1",
        document: docs[0]!,
        latestVersion: { id: "ver_1", versionNo: 1, sha256: "sha_v1", byteSize: 10, source: "init", createdAt: "2026-12-01" },
        kind: "word",
        fileType: "docx",
        readOnly: isView,
        baseSha256: "sha_v1",
        adapterId: isView ? "mvryks.viewer.mammoth" : "mvryks.editor.euro-office",
        supportedModes: isView ? ["view", "annotate", "compare"] : ["edit"]
      }
    },
    getEditorBinary: async (input) => {
      calls.push({ channel: "editor:getBinary", payload: input })
      return new TextEncoder().encode("Fake document preview body")
    },
    fetchUrlBytes: async (input) => {
      calls.push({ channel: "browser:fetchUrlBytes", payload: input })
      return { contentType: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4\n%%EOF") }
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
