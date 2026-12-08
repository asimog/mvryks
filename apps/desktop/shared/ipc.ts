export interface OpenEditorSession {
  readonly token: string
  readonly url: string
  readonly document: DocItem
  readonly latestVersion: DocVersionItem
  readonly kind: "word" | "cell" | "pdf" | "text"
  readonly fileType: string
  readonly readOnly: boolean
  readonly baseSha256: string
  readonly adapterId?: string
  readonly supportedModes?: ReadonlyArray<"view" | "edit" | "annotate" | "compare">
}

export interface EditorAdapterItem {
  readonly id: string
  readonly label: string
  readonly formats: ReadonlyArray<string>
  readonly modes: ReadonlyArray<"view" | "edit" | "annotate" | "compare">
  readonly host: "embedded" | "external-app" | "addin" | "headless"
  readonly requiresConsent: boolean
  readonly permissions: ReadonlyArray<string>
  readonly selected: boolean
}

export interface EditorRefItem {
  readonly documentId: string
  readonly title: string
  readonly versionNo: number
  readonly baseSha256: string
  readonly adapterId?: string
  readonly readOnly: boolean
  readonly anchorId?: string
}

export interface DocumentAnchorReplyItem {
  readonly id: string
  readonly anchorId: string
  readonly documentId: string
  readonly body: string
  readonly createdBy: string
  readonly createdAt: string
}

export interface DocumentAnchorItem {
  readonly id: string
  readonly documentId: string
  readonly versionNo: number
  readonly versionSha256: string
  readonly originVersionNo: number
  readonly originSha256: string
  readonly kind: "text_range" | "structural" | "page_region" | "cell_range"
  readonly locator: Record<string, unknown>
  readonly quote: string
  readonly status: "anchored" | "reanchored" | "detached" | "resolved"
  readonly title: string
  readonly body: string
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly replies?: ReadonlyArray<DocumentAnchorReplyItem>
}

export interface VerificationEvidenceItem {
  readonly id: string
  readonly verificationId: string
  readonly documentId: string | null
  readonly versionNo: number | null
  readonly anchorId: string | null
  readonly sha256: string
  readonly sourceKind: "document" | "anchor" | "citation" | "external_hash"
  readonly provenance: Record<string, unknown>
  readonly excerpt: string
  readonly submittedBy: string
  readonly createdAt: string
}

export interface VerificationCheckItem {
  readonly id: string
  readonly verificationId: string
  readonly checkName: string
  readonly outcome: "pending" | "passed" | "failed" | "waived"
  readonly detail: Record<string, unknown>
  readonly checkedBy: string
  readonly createdAt: string
}

export interface VerificationItem {
  readonly id: string
  readonly matterId: string
  readonly subjectKind: string
  readonly subjectId: string
  readonly title: string
  readonly claim: string
  readonly status: "unverified" | "in_review" | "verified" | "rejected" | "needs_more_evidence"
  readonly targetSha256: string | null
  readonly targetVersionNo: number | null
  readonly assignmentId: string | null
  readonly workerId: string | null
  readonly requestedBy: string
  readonly decidedBy: string | null
  readonly decisionRationale: string | null
  readonly decidedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface VerificationDetailItem {
  readonly record: VerificationItem
  readonly evidence: ReadonlyArray<VerificationEvidenceItem>
  readonly checks: ReadonlyArray<VerificationCheckItem>
}

export interface ApprovalItem {
  readonly id: string
  readonly resource?: string
  readonly operation?: string
  readonly targetDocId?: string | null
  readonly matterId?: string | null
  readonly status: string
  readonly decision: string | null
  readonly rationale: string | null
  readonly assignmentId: string | null
  readonly interruptId?: string | null
  readonly runId?: string | null
  readonly capability?: string | null
  readonly threadId?: string | null
}

export interface DocumentDiffHunkItem {
  readonly kind: "equal" | "add" | "remove"
  readonly line: string
  readonly leftLine?: number
  readonly rightLine?: number
}

export interface DocumentDiffItem {
  readonly leftDocumentId: string
  readonly leftVersionNo: number
  readonly leftSha256: string
  readonly rightDocumentId: string
  readonly rightVersionNo: number
  readonly rightSha256: string
  readonly added: number
  readonly removed: number
  readonly unchanged: number
  readonly hunks: ReadonlyArray<DocumentDiffHunkItem>
}

export interface DocumentMergeItem {
  readonly id: string
  readonly sourceDocumentId: string
  readonly sourceVersionNo: number
  readonly sourceSha256: string
  readonly targetDocumentId: string
  readonly targetBaseVersionNo: number
  readonly targetBaseSha256: string
  readonly mergedVersionNo: number | null
  readonly mergedSha256: string | null
  readonly summary: string
  readonly status: "proposed" | "applied" | "rejected"
  readonly approvalId: string | null
  readonly proposedBy: string
  readonly decidedBy: string | null
  readonly createdAt: string
  readonly updatedAt: string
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
    readonly mode?: "view" | "edit"
    readonly approvalId?: string
  }) => Promise<OpenEditorSession>
  readonly getEditorBinary: (payload: { readonly token: string }) => Promise<Uint8Array>
  readonly saveEditor: (payload: {
    readonly token: string
    readonly actor: string
    readonly documentId: string
    readonly expectedSha256: string
    readonly bytes: Uint8Array
    readonly approvalId?: string
  }) => Promise<DocVersionItem>
  readonly closeEditor: (payload: { readonly token: string }) => Promise<void>
  readonly fetchUrlBytes?: (payload: { readonly url: string }) => Promise<{
    readonly contentType: string
    readonly bytes: Uint8Array
  }>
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
  readonly agentProfile: string | null
  readonly sessionId: string | null
  readonly summary: string
  readonly active: boolean
}

export interface MatterCaseManagerItem {
  readonly matterId: string
  readonly threadId: string
  readonly sessionId: string | null
  readonly title: string
  readonly purpose: string
  readonly active: boolean
}

export interface ReviewRowItem {
  readonly id: string
  readonly rowNo: number
  readonly cells: Record<string, unknown>
  readonly status: string
  readonly provenance: ReadonlyArray<unknown>
}

export type DocumentScopeKind = "matter" | "personal" | "firm" | "legal_source"

export interface DocumentScopeSelection {
  readonly scopeKind: DocumentScopeKind
  readonly matterId?: string
  readonly legalSourceId?: string
}

export interface ReviewTableItem {
  readonly id: string
  readonly scopeKind: "matter" | "firm"
  readonly matterId: string | null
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
  readonly scopeKind: DocumentScopeKind
  readonly matterId: string | null
  readonly scopeOwnerId: string | null
  readonly legalSourceId: string | null
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly artifactRole: string
  readonly reviewStatus: string | null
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
  readonly activeThreadId: string | null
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

export interface ChatCardAction {
  readonly id: string
  readonly label: string
  readonly capability: string
  readonly payload?: unknown
  readonly requiresApproval?: boolean
}

export interface ChatConversationCard {
  readonly id: string
  readonly feature: string
  readonly kind: string
  readonly payload: unknown
  readonly actions: ReadonlyArray<ChatCardAction>
  readonly deepLink?: string
}

export interface ChatMessage {
  readonly role: "user" | "assistant" | "system"
  readonly text: string
  readonly cards?: ReadonlyArray<ChatConversationCard>
}

export type Area = "home" | "firm" | "personal" | "tasks" | "threads" | "options" | "settings" | "matter"
