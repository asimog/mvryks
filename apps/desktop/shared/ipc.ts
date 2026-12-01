export interface OpenEditorSession {
  readonly token: string
  readonly url: string
  readonly document: DocItem
  readonly latestVersion: DocVersionItem
  readonly kind: "word" | "cell" | "pdf"
  readonly fileType: string
  readonly readOnly: boolean
  readonly baseSha256: string
}

export interface PickedDocumentBytes {
  readonly fileName: string
  readonly bytesBase64: string
}

export interface MvryksBridge {
  readonly invoke: (channel: string, payload?: unknown) => Promise<unknown>
  readonly openDocumentInOs: (payload: { readonly actor: string; readonly documentId: string }) => Promise<unknown>
  readonly pickDocumentFile: () => Promise<PickedDocumentBytes | null>
  readonly openEditor: (payload: {
    readonly actor: string
    readonly documentId: string
    readonly readOnly?: boolean
  }) => Promise<OpenEditorSession>
  readonly saveEditor: (payload: {
    readonly token: string
    readonly actor: string
    readonly documentId: string
    readonly expectedSha256: string
    readonly bytes: Uint8Array
  }) => Promise<DocVersionItem>
  readonly closeEditor: (payload: { readonly token: string }) => Promise<void>
  readonly onAguiEvent: (listener: (event: unknown) => void) => () => void
}

declare global {
  interface Window {
    readonly mvryks: MvryksBridge
  }
}

export interface WorkspaceInfo {
  readonly firmName: string
  readonly rootPath: string
}

export interface UserInfo {
  readonly id: string
  readonly handle: string
  readonly displayName: string
  readonly role: "owner" | "staff"
}

export interface MatterInfo {
  readonly id: string
  readonly title: string
  readonly slug: string
  readonly status: string
  readonly summary: string
  readonly matterTypeId?: string | null
  readonly practiceAreaIds?: ReadonlyArray<string>
}

export interface DashboardSummary {
  readonly matters: number
  readonly tasks: number
  readonly upcomingEvents: number
  readonly pendingApprovals: number
  readonly clients: number
  readonly contacts: number
  readonly parties: number
  readonly activeMatters: number
}

export interface TaskItem {
  readonly id: string
  readonly title: string
  readonly status: string
  readonly dueAt: string | null
  readonly matterId: string | null
  readonly scope?: string
  readonly priority?: string
}

export interface CalendarItem {
  readonly kind: string
  readonly entryId: string
  readonly matterId: string
  readonly matterTitle: string
  readonly title: string
  readonly at: string
}

export interface ThreadItem {
  readonly id: string
  readonly title: string
  readonly purpose: string
  readonly scope: string
  readonly matterIds: ReadonlyArray<string>
  readonly summary: string
  readonly active: boolean
}

export interface ReviewRowItem {
  readonly id: string
  readonly rowNo: number
  readonly cells: Record<string, unknown>
  readonly status: string
  readonly provenance: ReadonlyArray<unknown>
}

export interface ReviewTableItem {
  readonly id: string
  readonly title: string
  readonly tableKind: string
  readonly status: string
  readonly schema: Record<string, unknown>
  readonly rows: ReadonlyArray<ReviewRowItem>
}

export interface MemoryItem {
  readonly id: string
  readonly category: string
  readonly verificationState: string
  readonly content: string
}

export interface ClientItem {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly email: string | null
}

export interface PartyItem {
  readonly id: string
  readonly name: string
  readonly role: string
  readonly matterId: string | null
}

export interface DocItem {
  readonly id: string
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly status: string
}

export interface DocVersionItem {
  readonly id: string
  readonly versionNo: number
  readonly sha256: string
  readonly byteSize: number
  readonly source: string
  readonly createdAt: string
}

export interface LegalContext {
  readonly matterId: string
  readonly matterTypeId: string | null
  readonly practiceAreaIds: ReadonlyArray<string>
  readonly jurisdictions: ReadonlyArray<string>
  readonly governingLaws: ReadonlyArray<string>
  readonly forums: ReadonlyArray<string>
}

export interface WorkspaceSessionItem {
  readonly id: string
  readonly matterId: string | null
  readonly selectedView: string
  readonly rightPaneTabs: ReadonlyArray<string>
  readonly activeTab: string | null
  readonly browserState: Record<string, unknown>
  readonly editorRefs: ReadonlyArray<unknown>
}

export interface ProviderCredentialItem {
  readonly providerId: string
  readonly configured: boolean
  readonly source: string
}

export interface ChatMessage {
  readonly role: "user" | "assistant" | "system"
  readonly text: string
}

export type Area = "home" | "firm" | "tasks" | "threads" | "options" | "settings" | "matter"
