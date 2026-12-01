import { defineCommand, defineEmptyCommand } from "@mvryks/client-framework"
import { AGENT_CHANNELS, capabilityChannel } from "../../shared/channels"
import type {
  CalendarItem,
  ClientItem,
  DashboardSummary,
  DocItem,
  DocVersionItem,
  LegalContext,
  MatterInfo,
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
      readonly selectedView: string
    }) => Promise<WorkspaceSessionItem>
    readonly update: (input: {
      readonly actor: string
      readonly sessionId: string
      readonly selectedView?: string
      readonly activeTab?: string
      readonly browserState?: { readonly url: string }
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
    readonly openOs: (input: { readonly actor: string; readonly documentId: string }) => Promise<unknown>
    readonly pickFile: () => Promise<PickedDocumentBytes | null>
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
    }) => Promise<Record<string, unknown>>
    readonly submitRun: (input: {
      readonly prompt: string
      readonly assignmentId: string
      readonly wait: boolean
    }) => Promise<unknown>
  }
  readonly editor: {
    readonly open: (input: {
      readonly actor: string
      readonly documentId: string
      readonly readOnly?: boolean
    }) => Promise<OpenEditorSession>
    readonly save: (input: {
      readonly token: string
      readonly actor: string
      readonly documentId: string
      readonly expectedSha256: string
      readonly bytes: Uint8Array
    }) => Promise<DocVersionItem>
    readonly close: (input: { readonly token: string }) => Promise<void>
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
      openOs: (input) => bridge.openDocumentInOs(input),
      pickFile: () => bridge.pickDocumentFile()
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
      save: (input) => bridge.saveEditor(input),
      close: (input) => bridge.closeEditor(input)
    },
    events: {
      onAguiEvent: (listener) => bridge.onAguiEvent(listener)
    }
  }
}
