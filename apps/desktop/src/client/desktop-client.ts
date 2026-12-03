import { defineCommand, defineEmptyCommand } from "@mvryks/client-framework"
import { AGENT_CHANNELS, capabilityChannel } from "../../shared/channels"
import type {
  ApprovalItem,
  CalendarItem,
  ClientItem,
  DashboardSummary,
  DocItem,
  DocVersionItem,
  DocumentAnchorItem,
  DocumentAnchorReplyItem,
  DocumentDiffItem,
  DocumentMergeItem,
  EditorAdapterItem,
  EditorRefItem,
  LegalContext,
  MatterInfo,
  MatterCaseManagerItem,
  MemoryItem,
  MvryksBridge,
  OpenEditorSession,
  PartyItem,
  PickedDocumentBytes,
  ProviderCredentialItem,
  ReviewTableItem,
  TaskItem,
  ThreadItem,
  UserInfo,
  VerificationDetailItem,
  VerificationItem,
  WorkspaceInfo,
  WorkspaceSessionItem
} from "../../shared/ipc"

export interface DesktopClient {
  readonly workspace: {
    readonly status: () => Promise<WorkspaceInfo>
    readonly init: (input: {
      readonly firmName: string
      readonly rootPath: string
      readonly ownerHandle: string
      readonly ownerDisplayName: string
    }) => Promise<unknown>
  }
  readonly actor: {
    readonly list: (input: { readonly actor: string }) => Promise<ReadonlyArray<UserInfo>>
  }
  readonly dashboard: {
    readonly summary: (input: { readonly actor: string }) => Promise<DashboardSummary>
  }
  readonly matter: {
    readonly list: (input: { readonly actor: string }) => Promise<ReadonlyArray<MatterInfo>>
    readonly open: (input: { readonly actor: string; readonly title: string }) => Promise<MatterInfo>
    readonly caseManager: (input: {
      readonly actor: string
      readonly matterId: string
    }) => Promise<MatterCaseManagerItem>
    readonly legalContext: (input: { readonly actor: string; readonly matterId: string }) => Promise<LegalContext>
  }
  readonly task: {
    readonly listAll: (input: { readonly actor: string }) => Promise<ReadonlyArray<TaskItem>>
    readonly list: (input: { readonly actor: string; readonly matterId: string }) => Promise<ReadonlyArray<TaskItem>>
    readonly assign: (input: {
      readonly actor: string
      readonly title: string
      readonly matterId?: string
      readonly dueAt?: string
      readonly priority?: string
    }) => Promise<unknown>
    readonly status: (input: { readonly actor: string; readonly taskId: string; readonly status: string }) => Promise<unknown>
  }
  readonly schedule: {
    readonly agenda: (input: { readonly actor: string; readonly days: number }) => Promise<ReadonlyArray<CalendarItem>>
  }
  readonly thread: {
    readonly list: (input: { readonly actor: string }) => Promise<ReadonlyArray<ThreadItem>>
    readonly create: (input: {
      readonly actor: string
      readonly title: string
      readonly purpose: string
      readonly scope: string
      readonly matterIds: ReadonlyArray<string>
    }) => Promise<ThreadItem>
    readonly updateSummary: (input: {
      readonly actor: string
      readonly threadId: string
      readonly summary: string
    }) => Promise<ThreadItem>
  }
  readonly client: {
    readonly list: (input: { readonly actor: string }) => Promise<ReadonlyArray<ClientItem>>
    readonly create: (input: { readonly actor: string; readonly name: string }) => Promise<unknown>
  }
  readonly party: {
    readonly list: (input: { readonly actor: string; readonly matterId?: string }) => Promise<ReadonlyArray<PartyItem>>
    readonly create: (input: {
      readonly actor: string
      readonly name: string
      readonly role: string
      readonly matterId?: string
      readonly email?: string
    }) => Promise<unknown>
  }
  readonly extension: {
    readonly list: (input: { readonly actor: string }) => Promise<ReadonlyArray<Record<string, unknown>>>
  }
  readonly workspaceSession: {
    readonly list: (input: { readonly actor: string }) => Promise<ReadonlyArray<WorkspaceSessionItem>>
    readonly create: (input: {
      readonly actor: string
      readonly matterId: string
      readonly activeThreadId?: string
      readonly selectedView: string
    }) => Promise<WorkspaceSessionItem>
    readonly update: (input: {
      readonly actor: string
      readonly sessionId: string
      readonly activeThreadId?: string | null
      readonly selectedView?: string
      readonly activeTab?: string
      readonly browserState?: { readonly url: string }
      readonly editorRefs?: ReadonlyArray<EditorRefItem>
    }) => Promise<unknown>
  }
  readonly reviewTable: {
    readonly list: (input: { readonly actor: string; readonly matterId: string }) => Promise<ReadonlyArray<ReviewTableItem>>
    readonly create: (input: {
      readonly actor: string
      readonly matterId: string
      readonly title: string
      readonly tableKind: string
      readonly schema: Record<string, unknown>
    }) => Promise<ReviewTableItem>
    readonly addRow: (input: {
      readonly actor: string
      readonly tableId: string
      readonly cells: Record<string, unknown>
      readonly provenance: ReadonlyArray<unknown>
    }) => Promise<unknown>
    readonly updateRow: (input: { readonly actor: string; readonly rowId: string; readonly status: string }) => Promise<unknown>
    readonly approve: (input: { readonly actor: string; readonly tableId: string }) => Promise<unknown>
  }
  readonly memory: {
    readonly list: (input: { readonly actor: string; readonly matterId: string }) => Promise<ReadonlyArray<MemoryItem>>
    readonly propose: (input: {
      readonly actor: string
      readonly scopeKind: string
      readonly matterId: string
      readonly category: string
      readonly content: string
    }) => Promise<unknown>
  }
  readonly document: {
    readonly list: (input: { readonly actor: string; readonly matterId: string }) => Promise<ReadonlyArray<DocItem>>
    readonly register: (input: {
      readonly actor: string
      readonly matterId: string
      readonly relativePath: string
      readonly title: string
      readonly docType: string
      readonly template?: string
      readonly bytesBase64?: string
    }) => Promise<{ readonly document: DocItem }>
    readonly history: (input: {
      readonly actor: string
      readonly documentId: string
    }) => Promise<{ readonly document: DocItem; readonly versions: ReadonlyArray<DocVersionItem> }>
    readonly exportPdf: (input: { readonly actor: string; readonly documentId: string }) => Promise<unknown>
    readonly anchorCreate: (input: {
      readonly actor: string
      readonly documentId: string
      readonly kind?: "text_range" | "structural" | "page_region" | "cell_range"
      readonly locator: Record<string, unknown>
      readonly quote?: string
      readonly title?: string
      readonly body?: string
    }) => Promise<DocumentAnchorItem>
    readonly anchorList: (input: { readonly actor: string; readonly documentId: string }) => Promise<ReadonlyArray<DocumentAnchorItem>>
    readonly anchorReply: (input: {
      readonly actor: string
      readonly anchorId: string
      readonly body: string
    }) => Promise<DocumentAnchorReplyItem>
    readonly anchorResolve: (input: {
      readonly actor: string
      readonly anchorId: string
      readonly resolved?: boolean
    }) => Promise<DocumentAnchorItem>
    readonly diff: (input: {
      readonly actor: string
      readonly documentId: string
      readonly baseVersionNo?: number
      readonly targetVersionNo?: number
      readonly targetDocumentId?: string
    }) => Promise<DocumentDiffItem>
    readonly fork: (input: {
      readonly actor: string
      readonly documentId: string
      readonly relativePath: string
      readonly title?: string
    }) => Promise<{ readonly document: DocItem }>
    readonly proposeMerge: (input: {
      readonly actor: string
      readonly sourceDocumentId: string
      readonly targetDocumentId: string
      readonly summary?: string
    }) => Promise<DocumentMergeItem>
    readonly applyMerge: (input: {
      readonly actor: string
      readonly mergeId: string
      readonly expectedTargetSha256: string
      readonly approvalId?: string
    }) => Promise<{ readonly merge: DocumentMergeItem; readonly version: DocVersionItem }>
    readonly mergeList: (input: {
      readonly actor: string
      readonly documentId?: string
      readonly matterId?: string
    }) => Promise<ReadonlyArray<DocumentMergeItem>>
    readonly mergeReject: (input: {
      readonly actor: string
      readonly mergeId: string
      readonly reason?: string
    }) => Promise<DocumentMergeItem>
    readonly openOs: (input: { readonly actor: string; readonly documentId: string }) => Promise<unknown>
    readonly pickFile: () => Promise<PickedDocumentBytes | null>
  }
  readonly approval: {
    readonly list: (input: {
      readonly actor: string
      readonly status?: string
      readonly matterId?: string
    }) => Promise<ReadonlyArray<ApprovalItem>>
    readonly decide: (input: {
      readonly actor: string
      readonly approvalId: string
      readonly decision: "approved" | "rejected"
      readonly rationale?: string
    }) => Promise<ApprovalItem>
  }
  readonly verification: {
    readonly list: (input: {
      readonly actor: string
      readonly matterId?: string
      readonly status?: string
    }) => Promise<ReadonlyArray<VerificationItem>>
    readonly get: (input: { readonly actor: string; readonly verificationId: string }) => Promise<VerificationDetailItem>
    readonly request: (input: {
      readonly actor: string
      readonly matterId: string
      readonly subjectKind: string
      readonly subjectId: string
      readonly title: string
      readonly claim?: string
      readonly targetSha256?: string
    }) => Promise<VerificationItem>
    readonly submitEvidence: (input: {
      readonly actor: string
      readonly verificationId: string
      readonly sourceKind: "document" | "anchor" | "citation" | "external_hash"
      readonly documentId?: string
      readonly sha256: string
      readonly excerpt?: string
      readonly provenance?: Record<string, unknown>
    }) => Promise<VerificationDetailItem>
    readonly decide: (input: {
      readonly actor: string
      readonly verificationId: string
      readonly decision: "verified" | "rejected" | "needs_more_evidence"
      readonly rationale?: string
    }) => Promise<VerificationDetailItem>
  }
  readonly knowledge: {
    readonly status: (input: { readonly actor: string; readonly matterId: string }) => Promise<unknown>
  }
  readonly provider: {
    readonly list: () => Promise<{
      readonly sharedAgentDir: string
      readonly credentials: ReadonlyArray<ProviderCredentialItem>
    }>
    readonly set: (input: { readonly actor: string; readonly providerId: string; readonly apiKey: string }) => Promise<unknown>
    readonly remove: (input: { readonly actor: string; readonly providerId: string }) => Promise<unknown>
  }
  readonly agent: {
    readonly start: (input: {
      readonly actor: string
      readonly workspaceCwd: string
      readonly matterIds: ReadonlyArray<string>
      readonly profileId: string
      readonly purpose: "general" | "research" | "drafting" | "review" | "planning" | "other"
      readonly threadId?: string
      readonly sessionId?: string
    }) => Promise<Record<string, unknown>>
    readonly submitRun: (input: {
      readonly prompt: string
      readonly assignmentId: string
      readonly threadId?: string
      readonly sessionId?: string
      readonly wait: boolean
    }) => Promise<unknown>
  }
  readonly editor: {
    readonly open: (input: {
      readonly actor: string
      readonly documentId: string
      readonly readOnly?: boolean
      readonly mode?: "view" | "edit"
      readonly approvalId?: string
    }) => Promise<OpenEditorSession>
    readonly getBinary: (input: { readonly token: string }) => Promise<Uint8Array>
    readonly save: (input: {
      readonly token: string
      readonly actor: string
      readonly documentId: string
      readonly expectedSha256: string
      readonly bytes: Uint8Array
      readonly approvalId?: string
    }) => Promise<DocVersionItem>
    readonly close: (input: { readonly token: string }) => Promise<void>
    readonly adapters: (input: { readonly actor: string; readonly format?: string }) => Promise<ReadonlyArray<EditorAdapterItem>>
  }
  readonly browser: {
    readonly fetchUrlBytes: (input: { readonly url: string }) => Promise<{
      readonly contentType: string
      readonly bytes: Uint8Array
    }>
  }
  readonly events: {
    readonly onAguiEvent: (listener: (event: unknown) => void) => () => void
  }
}

export function createDesktopClient(bridge: MvryksBridge): DesktopClient {
  return {
    workspace: {
      status: defineEmptyCommand(bridge, capabilityChannel("workspace.status")),
      init: defineCommand(bridge, capabilityChannel("workspace.init"))
    },
    actor: {
      list: defineCommand(bridge, capabilityChannel("actor.list"))
    },
    dashboard: {
      summary: defineCommand(bridge, capabilityChannel("dashboard.summary"))
    },
    matter: {
      list: defineCommand(bridge, capabilityChannel("matter.list")),
      open: defineCommand(bridge, capabilityChannel("matter.open")),
      caseManager: defineCommand(bridge, capabilityChannel("matter.caseManager")),
      legalContext: defineCommand(bridge, capabilityChannel("matter.legalContext.get"))
    },
    task: {
      listAll: defineCommand(bridge, capabilityChannel("task.listAll")),
      list: defineCommand(bridge, capabilityChannel("task.list")),
      assign: defineCommand(bridge, capabilityChannel("task.assign")),
      status: defineCommand(bridge, capabilityChannel("task.status"))
    },
    schedule: {
      agenda: defineCommand(bridge, capabilityChannel("schedule.agenda"))
    },
    thread: {
      list: defineCommand(bridge, capabilityChannel("thread.list")),
      create: defineCommand(bridge, capabilityChannel("thread.create")),
      updateSummary: defineCommand(bridge, capabilityChannel("thread.updateSummary"))
    },
    client: {
      list: defineCommand(bridge, capabilityChannel("client.list")),
      create: defineCommand(bridge, capabilityChannel("client.create"))
    },
    party: {
      list: defineCommand(bridge, capabilityChannel("party.list")),
      create: defineCommand(bridge, capabilityChannel("party.create"))
    },
    extension: {
      list: defineCommand(bridge, capabilityChannel("extension.list"))
    },
    workspaceSession: {
      list: defineCommand(bridge, capabilityChannel("workspaceSession.list")),
      create: defineCommand(bridge, capabilityChannel("workspaceSession.create")),
      update: defineCommand(bridge, capabilityChannel("workspaceSession.update"))
    },
    reviewTable: {
      list: defineCommand(bridge, capabilityChannel("reviewTable.list")),
      create: defineCommand(bridge, capabilityChannel("reviewTable.create")),
      addRow: defineCommand(bridge, capabilityChannel("reviewTable.addRow")),
      updateRow: defineCommand(bridge, capabilityChannel("reviewTable.updateRow")),
      approve: defineCommand(bridge, capabilityChannel("reviewTable.approve"))
    },
    memory: {
      list: defineCommand(bridge, capabilityChannel("memory.list")),
      propose: defineCommand(bridge, capabilityChannel("memory.propose"))
    },
    document: {
      list: defineCommand(bridge, capabilityChannel("document.list")),
      register: defineCommand(bridge, capabilityChannel("document.register")),
      history: defineCommand(bridge, capabilityChannel("document.history")),
      exportPdf: defineCommand(bridge, capabilityChannel("document.exportPdf")),
      anchorCreate: defineCommand(bridge, capabilityChannel("document.anchor.create")),
      anchorList: defineCommand(bridge, capabilityChannel("document.anchor.list")),
      anchorReply: defineCommand(bridge, capabilityChannel("document.anchor.reply")),
      anchorResolve: defineCommand(bridge, capabilityChannel("document.anchor.resolve")),
      diff: defineCommand(bridge, capabilityChannel("document.diff")),
      fork: defineCommand(bridge, capabilityChannel("document.fork")),
      proposeMerge: defineCommand(bridge, capabilityChannel("document.proposeMerge")),
      applyMerge: defineCommand(bridge, capabilityChannel("document.applyMerge")),
      mergeList: defineCommand(bridge, capabilityChannel("document.merge.list")),
      mergeReject: defineCommand(bridge, capabilityChannel("document.merge.reject")),
      openOs: (input) => bridge.openDocumentInOs(input),
      pickFile: () => bridge.pickDocumentFile()
    },
    approval: {
      list: defineCommand(bridge, capabilityChannel("approval.list")),
      decide: defineCommand(bridge, capabilityChannel("approval.decide"))
    },
    verification: {
      list: defineCommand(bridge, capabilityChannel("verification.list")),
      get: defineCommand(bridge, capabilityChannel("verification.get")),
      request: defineCommand(bridge, capabilityChannel("verification.request")),
      submitEvidence: defineCommand(bridge, capabilityChannel("verification.submitEvidence")),
      decide: defineCommand(bridge, capabilityChannel("verification.decide"))
    },
    knowledge: {
      status: defineCommand(bridge, capabilityChannel("knowledge.status"))
    },
    provider: {
      list: defineEmptyCommand(bridge, capabilityChannel("provider.credentials.list")),
      set: defineCommand(bridge, capabilityChannel("provider.credentials.set")),
      remove: defineCommand(bridge, capabilityChannel("provider.credentials.remove"))
    },
    agent: {
      start: defineCommand(bridge, AGENT_CHANNELS.start),
      submitRun: defineCommand(bridge, AGENT_CHANNELS.submitRun)
    },
    editor: {
      open: (input) => bridge.openEditor(input),
      getBinary: (input) => bridge.getEditorBinary(input),
      save: (input) => bridge.saveEditor(input),
      close: (input) => bridge.closeEditor(input),
      adapters: defineCommand(bridge, capabilityChannel("editor.adapters"))
    },
    browser: {
      fetchUrlBytes: async (input) => {
        if (bridge.fetchUrlBytes) {
          return await bridge.fetchUrlBytes(input)
        }
        const res = await fetch(input.url)
        if (!res.ok) throw new Error(`Failed to fetch URL (${res.status})`)
        const contentType = res.headers.get("content-type") ?? "application/octet-stream"
        const ab = await res.arrayBuffer()
        return { contentType, bytes: new Uint8Array(ab) }
      }
    },
    events: {
      onAguiEvent: (listener) => bridge.onAguiEvent(listener)
    }
  }
}
