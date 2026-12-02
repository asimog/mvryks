import * as Tool from "effect/ai/Tool"
import { Schema } from "effect"
import {
  AnchorKind,
  AnchorLocator,
  Approval,
  ApprovalDecision,
  ApprovalStatus,
  AuditEvent,
  CalendarEntry,
  Client,
  ContactKind,
  CodemodeRunOutcome,
  Document,
  DocumentAnchor,
  DocumentAnchorReply,
  DocumentLifecycleState,
  DocumentMerge,
  DocumentVersion,
  ExecutionChannel,
  Hearing,
  JobRecord,
  JobStatus,
  Matter,
  MatterAssignment,
  Note,
  Task,
  TaskStatus,
  User,
  VerificationDecision,
  VerificationDetail,
  VerificationEvidenceSourceKind,
  VerificationRecord,
  VerificationStatus,
  Workspace
} from "../domain/models.ts"

// ---------------------------------------------------------------------------
// Shared / Envelope Input Schemas
// ---------------------------------------------------------------------------

export const EmptyInputSchema = Tool.EmptyParams

export const ActorInputSchema = Schema.Struct({
  actor: Schema.String
})

export const CapabilityEnvelopeSchema = Schema.Struct({
  capability: Schema.NonEmptyString,
  actor: Schema.optional(Schema.String),
  channel: Schema.optional(ExecutionChannel),
  payload: Schema.optional(Schema.Unknown)
})

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export const InitWorkspaceInputSchema = Schema.Struct({
  firmName: Schema.String,
  rootPath: Schema.String,
  ownerHandle: Schema.String,
  ownerDisplayName: Schema.String,
  ownerEmail: Schema.optional(Schema.String)
})

export const InitWorkspaceOutputSchema = Schema.Struct({
  workspace: Workspace,
  owner: User
})

// ---------------------------------------------------------------------------
// Actor / Staff
// ---------------------------------------------------------------------------

export const CreateStaffInputSchema = Schema.Struct({
  handle: Schema.String,
  displayName: Schema.String,
  email: Schema.optional(Schema.String)
})

export const AuthTokenCreateInputSchema = Schema.Struct({
  userHandle: Schema.optional(Schema.String),
  ttlHours: Schema.optional(Schema.Finite),
  name: Schema.optional(Schema.String)
})

export const AuthTokenRevokeInputSchema = Schema.Struct({
  tokenId: Schema.String
})

export const AuthTokenListInputSchema = Schema.Struct({
  userHandle: Schema.optional(Schema.String)
})

export const SetUserActiveInputSchema = Schema.Struct({
  userIdOrHandle: Schema.String,
  active: Schema.Boolean
})

export const UserListOutputSchema = Schema.Array(User)

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export const CreateClientInputSchema = Schema.Struct({
  name: Schema.String,
  kind: Schema.optional(ContactKind),
  email: Schema.optional(Schema.String),
  phone: Schema.optional(Schema.String),
  notes: Schema.optional(Schema.String),
  referenceCode: Schema.optional(Schema.String)
})

export const ClientIdInputSchema = Schema.Struct({
  clientId: Schema.String
})

export const ClientListOutputSchema = Schema.Array(Client)

// ---------------------------------------------------------------------------
// Matter
// ---------------------------------------------------------------------------

export const OpenMatterInputSchema = Schema.Struct({
  title: Schema.String,
  clientId: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  matterTypeId: Schema.optional(Schema.String),
  practiceAreaIds: Schema.optional(Schema.Array(Schema.String)),
  legalContext: Schema.optional(
    Schema.Struct({
      jurisdictions: Schema.optional(Schema.Array(Schema.String)),
      governingLaws: Schema.optional(Schema.Array(Schema.String)),
      forums: Schema.optional(Schema.Array(Schema.String))
    })
  )
})

export const MatterIdInputSchema = Schema.Struct({
  matterId: Schema.String
})

export const MatterAssignInputSchema = Schema.Struct({
  matterId: Schema.String,
  user: Schema.String
})

export const MatterCloseInputSchema = Schema.Struct({
  matterId: Schema.String,
  disposition: Schema.optional(Schema.String)
})

export const MatterListOutputSchema = Schema.Array(Matter)

export const MatterAssignmentListOutputSchema = Schema.Array(MatterAssignment)

export const MatterUnassignOutputSchema = Schema.Struct({
  unassigned: Schema.Boolean,
  matterId: Schema.String,
  user: Schema.String
})

export const MatterContextOutputSchema = Schema.Struct({
  matter: Matter,
  folderPath: Schema.String,
  client: Schema.NullOr(Client),
  assignments: Schema.Array(MatterAssignment)
})

export const MatterSummaryOutputSchema = Schema.Struct({
  matterId: Schema.String,
  slug: Schema.String,
  title: Schema.String,
  status: Schema.String,
  clientName: Schema.NullOr(Schema.String),
  assignedCount: Schema.Finite,
  briefText: Schema.String
})

// ---------------------------------------------------------------------------
// Today / Calendar
// ---------------------------------------------------------------------------

export const TodayQueueOutputSchema = Schema.Struct({
  calendar: Schema.Array(CalendarEntry),
  openTasks: Schema.Array(Task)
})

export const CalendarListOutputSchema = Schema.Array(CalendarEntry)

// ---------------------------------------------------------------------------
// Note
// ---------------------------------------------------------------------------

export const AddNoteInputSchema = Schema.Struct({
  matterId: Schema.String,
  title: Schema.String,
  body: Schema.String
})

export const NoteListOutputSchema = Schema.Array(Note)

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

export const AssignTaskInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  title: Schema.String,
  description: Schema.optional(Schema.String),
  assignee: Schema.optional(Schema.String),
  assigneeIdOrHandle: Schema.optional(Schema.String),
  dueAt: Schema.optional(Schema.String),
  priority: Schema.optional(Schema.Literals(["low", "normal", "high", "urgent"]))
})

export const TaskStatusInputSchema = Schema.Struct({
  taskId: Schema.String,
  status: TaskStatus
})

export const TaskRescheduleInputSchema = Schema.Struct({
  taskId: Schema.String,
  dueAt: Schema.NullOr(Schema.String)
})

export const TaskListOutputSchema = Schema.Array(Task)

// ---------------------------------------------------------------------------
// Hearing
// ---------------------------------------------------------------------------

export const UpsertHearingInputSchema = Schema.Struct({
  id: Schema.optional(Schema.String),
  matterId: Schema.String,
  forum: Schema.String,
  caseNumber: Schema.optional(Schema.String),
  scheduledAt: Schema.String,
  purpose: Schema.String,
  outcome: Schema.optional(Schema.String)
})

export const HearingOutcomeInputSchema = Schema.Struct({
  hearingId: Schema.String,
  outcome: Schema.String
})

export const HearingListOutputSchema = Schema.Array(Hearing)

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------

export const DocumentTemplateKindSchema = Schema.Literals(["docx", "xlsx"])

export const RegisterDocumentInputSchema = Schema.Struct({
  matterId: Schema.String,
  relativePath: Schema.String,
  title: Schema.String,
  docType: Schema.String,
  bytesBase64: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  template: Schema.optional(DocumentTemplateKindSchema),
  lifecycleState: Schema.optional(DocumentLifecycleState)
})

export const DocumentIdInputSchema = Schema.Struct({
  documentId: Schema.String
})

export const DocumentSaveBytesInputSchema = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String,
  source: Schema.optional(Schema.String),
  approvalId: Schema.optional(Schema.String)
})

export const DocumentApproveInputSchema = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  targetLifecycleState: Schema.optional(Schema.Literals(["lawyer_approved", "approved_version"])),
  approvalId: Schema.optional(Schema.String)
})

export const DocumentExportPdfInputSchema = Schema.Struct({
  documentId: Schema.String,
  targetRelativePath: Schema.optional(Schema.String)
})

export const DocumentWithVersionsOutputSchema = Schema.Struct({
  document: Document,
  versions: Schema.Array(DocumentVersion)
})

export const DocumentListOutputSchema = Schema.Array(Document)

export const DocumentAnchorCreateInputSchema = Schema.Struct({
  documentId: Schema.String,
  kind: Schema.optional(AnchorKind),
  locator: AnchorLocator,
  quote: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  body: Schema.optional(Schema.String),
  expectedSha256: Schema.optional(Schema.String)
})

export const DocumentAnchorReplyInputSchema = Schema.Struct({
  anchorId: Schema.String,
  body: Schema.String
})

export const DocumentAnchorResolveInputSchema = Schema.Struct({
  anchorId: Schema.String,
  resolved: Schema.optional(Schema.Boolean)
})

export const DocumentAnchorListOutputSchema = Schema.Array(DocumentAnchor)

export const DocumentDiffInputSchema = Schema.Struct({
  documentId: Schema.String,
  baseVersionNo: Schema.optional(Schema.Finite),
  targetVersionNo: Schema.optional(Schema.Finite),
  targetDocumentId: Schema.optional(Schema.String)
})

export const DocumentDiffOutputSchema = Schema.Struct({
  leftDocumentId: Schema.String,
  leftVersionNo: Schema.Finite,
  leftSha256: Schema.String,
  rightDocumentId: Schema.String,
  rightVersionNo: Schema.Finite,
  rightSha256: Schema.String,
  added: Schema.Finite,
  removed: Schema.Finite,
  unchanged: Schema.Finite,
  hunks: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["equal", "add", "remove"]),
      line: Schema.String,
      leftLine: Schema.optional(Schema.Finite),
      rightLine: Schema.optional(Schema.Finite)
    })
  )
})

export const DocumentForkInputSchema = Schema.Struct({
  documentId: Schema.String,
  relativePath: Schema.String,
  title: Schema.optional(Schema.String),
  versionNo: Schema.optional(Schema.Finite),
  docType: Schema.optional(Schema.String)
})

export const DocumentProposeMergeInputSchema = Schema.Struct({
  sourceDocumentId: Schema.String,
  targetDocumentId: Schema.String,
  summary: Schema.optional(Schema.String),
  expectedTargetSha256: Schema.optional(Schema.String)
})

export const DocumentApplyMergeInputSchema = Schema.Struct({
  mergeId: Schema.String,
  expectedTargetSha256: Schema.String,
  approvalId: Schema.optional(Schema.String)
})

export const DocumentApplyMergeOutputSchema = Schema.Struct({
  merge: DocumentMerge,
  version: DocumentVersion
})

export const DocumentMergeListInputSchema = Schema.Struct({
  documentId: Schema.optional(Schema.String),
  matterId: Schema.optional(Schema.String),
  status: Schema.optional(Schema.Literals(["proposed", "applied", "rejected"]))
})

export const DocumentMergeListOutputSchema = Schema.Array(DocumentMerge)

export const DocumentMergeRejectInputSchema = Schema.Struct({
  mergeId: Schema.String,
  reason: Schema.optional(Schema.String)
})

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export const AuditListInputSchema = Schema.Struct({
  limit: Schema.optional(Schema.Finite),
  matterId: Schema.optional(Schema.String),
  correlationId: Schema.optional(Schema.String),
  assignmentId: Schema.optional(Schema.String)
})

export const AuditListOutputSchema = Schema.Array(AuditEvent)

// ---------------------------------------------------------------------------
// File Broker (matter.*) & Approvals (Stage 8)
// ---------------------------------------------------------------------------

export const MatterBrokerReadInputSchema = Schema.Struct({
  matterId: Schema.String,
  documentId: Schema.optional(Schema.String),
  relativePath: Schema.optional(Schema.String)
})

export const MatterBrokerExtractTextInputSchema = Schema.Struct({
  matterId: Schema.String,
  documentId: Schema.String
})

export const MatterBrokerCreateDraftInputSchema = Schema.Struct({
  matterId: Schema.String,
  relativePath: Schema.String,
  title: Schema.String,
  content: Schema.String
})

export const MatterBrokerEditDraftInputSchema = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  content: Schema.String,
  approvalId: Schema.optional(Schema.String)
})

export const MatterBrokerProposeChangeInputSchema = Schema.Struct({
  targetDocumentId: Schema.String,
  proposedContent: Schema.String,
  summary: Schema.String,
  relativePath: Schema.optional(Schema.String)
})

export const MatterBrokerSubmitApprovalInputSchema = Schema.Struct({
  documentId: Schema.String,
  operation: Schema.String,
  proposedContent: Schema.optional(Schema.String),
  targetDocId: Schema.optional(Schema.String),
  expiresAt: Schema.optional(Schema.String)
})

export const BrokerAssignedFileEntrySchema = Schema.Struct({
  documentId: Schema.String,
  relativePath: Schema.String,
  title: Schema.String,
  docType: Schema.String,
  status: Schema.String,
  lifecycleState: Schema.String,
  ownerAssignmentId: Schema.NullOr(Schema.String)
})

export const BrokerReadFileOutputSchema = Schema.Struct({
  document: Document,
  version: DocumentVersion,
  content: Schema.String,
  sha256: Schema.String
})

export const BrokerExtractTextOutputSchema = Schema.Struct({
  documentId: Schema.String,
  sha256: Schema.String,
  extractedText: Schema.String,
  format: Schema.optional(Schema.String),
  pages: Schema.optional(
    Schema.Array(
      Schema.Struct({
        pageNumber: Schema.Finite,
        text: Schema.String,
        startOffset: Schema.Finite,
        endOffset: Schema.Finite
      })
    )
  )
})

export const ApprovalRequestInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  resource: Schema.String,
  operation: Schema.String,
  targetDocId: Schema.optional(Schema.String),
  targetVersion: Schema.optional(Schema.Finite),
  contentHash: Schema.String,
  expiresAt: Schema.optional(Schema.String)
})

export const ApprovalListInputSchema = Schema.Struct({
  status: Schema.optional(ApprovalStatus),
  matterId: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.Finite)
})

export const ApprovalDecideInputSchema = Schema.Struct({
  approvalId: Schema.String,
  decision: ApprovalDecision,
  rationale: Schema.optional(Schema.String)
})

export const ApprovalRevokeInputSchema = Schema.Struct({
  approvalId: Schema.String,
  rationale: Schema.optional(Schema.String)
})

export const ApprovalListOutputSchema = Schema.Array(Approval)

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

export const JobSubmitInputSchema = Schema.Struct({
  kind: Schema.Literals(["document.exportPdf"]),
  documentId: Schema.String,
  targetRelativePath: Schema.optional(Schema.String)
})

export const JobIdInputSchema = Schema.Struct({
  jobId: Schema.String
})

export const JobListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  status: Schema.optional(JobStatus),
  limit: Schema.optional(Schema.Finite)
})

export const JobListOutputSchema = Schema.Array(JobRecord)

export const JobResultBundleOutputSchema = Schema.Struct({
  job: JobRecord,
  result: Schema.Unknown
})

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

export const EditorDocKindSchema = Schema.Literals(["word", "cell", "pdf", "text"])

export const EditorModeSchema = Schema.Literals(["view", "edit", "annotate", "compare"])

export const EditorOpenInputSchema = Schema.Struct({
  documentId: Schema.String,
  readOnly: Schema.optional(Schema.Boolean),
  mode: Schema.optional(Schema.Literals(["view", "edit"])),
  approvalId: Schema.optional(Schema.String)
})

export const EditorOpenOutputSchema = Schema.Struct({
  token: Schema.String,
  document: Document,
  latestVersion: DocumentVersion,
  kind: EditorDocKindSchema,
  fileType: Schema.String,
  readOnly: Schema.Boolean,
  baseSha256: Schema.String,
  adapterId: Schema.optional(Schema.String),
  supportedModes: Schema.optional(Schema.Array(EditorModeSchema))
})

export const EditorSaveInputSchema = Schema.Struct({
  token: Schema.String,
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String,
  approvalId: Schema.optional(Schema.String)
})

export const EditorTokenInputSchema = Schema.Struct({
  token: Schema.String
})

export const EditorCloseOutputSchema = Schema.Struct({
  closed: Schema.Boolean
})

export const EditorSessionInfoOutputSchema = Schema.Struct({
  token: Schema.String,
  documentId: Schema.String,
  relativePath: Schema.String,
  name: Schema.String,
  kind: EditorDocKindSchema,
  fileType: Schema.String,
  readOnly: Schema.Boolean,
  actorHandle: Schema.String,
  actorName: Schema.String,
  baseSha256: Schema.String,
  adapterId: Schema.optional(Schema.String),
  supportedModes: Schema.optional(Schema.Array(EditorModeSchema))
})

export const EditorAdaptersInputSchema = Schema.Struct({
  format: Schema.optional(Schema.String)
})

export const EditorAdapterDescriptorSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  formats: Schema.Array(Schema.String),
  modes: Schema.Array(EditorModeSchema),
  host: Schema.Literals(["embedded", "external-app", "addin", "headless"]),
  requiresConsent: Schema.Boolean,
  permissions: Schema.Array(Schema.String),
  selected: Schema.Boolean
})

export const EditorAdaptersOutputSchema = Schema.Array(EditorAdapterDescriptorSchema)

// ---------------------------------------------------------------------------
// Verification (Workload #2)
// ---------------------------------------------------------------------------

export const VerificationRequestInputSchema = Schema.Struct({
  matterId: Schema.String,
  subjectKind: Schema.String,
  subjectId: Schema.String,
  title: Schema.String,
  claim: Schema.optional(Schema.String),
  targetSha256: Schema.optional(Schema.String),
  targetVersionNo: Schema.optional(Schema.Finite)
})

export const VerificationSubmitEvidenceInputSchema = Schema.Struct({
  verificationId: Schema.String,
  sourceKind: VerificationEvidenceSourceKind,
  documentId: Schema.optional(Schema.String),
  versionNo: Schema.optional(Schema.Finite),
  anchorId: Schema.optional(Schema.String),
  sha256: Schema.String,
  excerpt: Schema.optional(Schema.String),
  provenance: Schema.optional(Schema.Record(Schema.String, Schema.Unknown))
})

export const VerificationDecideInputSchema = Schema.Struct({
  verificationId: Schema.String,
  decision: VerificationDecision,
  rationale: Schema.optional(Schema.String)
})

export const VerificationListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  status: Schema.optional(VerificationStatus)
})

export const VerificationGetInputSchema = Schema.Struct({
  verificationId: Schema.String
})

export const VerificationListOutputSchema = Schema.Array(VerificationRecord)
export const VerificationDetailOutputSchema = VerificationDetail
export { DocumentAnchor, DocumentAnchorReply, DocumentMerge, VerificationRecord }

// ---------------------------------------------------------------------------
// System / Service / Agent / Capabilities Metadata Schemas
// ---------------------------------------------------------------------------

export const ServiceStartInputSchema = Schema.Struct({
  port: Schema.optional(Schema.Finite),
  foreground: Schema.optional(Schema.Boolean)
})

export const AgentStartInputSchema = Schema.Struct({
  actor: Schema.String,
  workspaceCwd: Schema.String,
  matterId: Schema.optional(Schema.String),
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  profileId: Schema.optional(Schema.String),
  purpose: Schema.optional(Schema.Literals(["general", "research", "drafting", "review", "planning", "other"])),
  threadId: Schema.optional(Schema.String),
  enforceOsIsolation: Schema.optional(Schema.Boolean),
  dbPath: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  noExtensions: Schema.optional(Schema.Boolean),
  noSession: Schema.optional(Schema.Boolean)
})

export const AgentProfileRegisterInputSchema = Schema.Struct({
  profileId: Schema.String,
  displayName: Schema.String,
  description: Schema.String,
  workspaceMode: Schema.Literals(["matter", "creator-staging", "firm-crm"]),
  capabilityAllowlist: Schema.Array(Schema.String),
  policyRuleset: Schema.optional(Schema.String),
  defaultSkills: Schema.optional(Schema.Array(Schema.String)),
  instructionSummary: Schema.optional(Schema.String)
})

export const AgentAssignInputSchema = Schema.Struct({
  profileId: Schema.String,
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  capabilities: Schema.optional(Schema.Array(Schema.String)),
  sharedAgentDir: Schema.optional(Schema.String),
  startWorker: Schema.optional(Schema.Boolean),
  enforceOsIsolation: Schema.optional(Schema.Boolean),
  noExtensions: Schema.optional(Schema.Boolean)
})

export const AgentAssignmentsListInputSchema = Schema.Struct({
  profileId: Schema.optional(Schema.String),
  status: Schema.optional(Schema.Literals(["pending", "running", "stopped", "failed", "terminated"]))
})

export const AgentWorkerStopInputSchema = Schema.Struct({
  assignmentId: Schema.String
})

export const ProviderCredentialsListInputSchema = Schema.Struct({
  sharedAgentDir: Schema.optional(Schema.String)
})

export const ProviderCredentialSetInputSchema = Schema.Struct({
  providerId: Schema.String,
  apiKey: Schema.String,
  env: Schema.optional(Schema.String),
  sharedAgentDir: Schema.optional(Schema.String)
})

export const ProviderCredentialRemoveInputSchema = Schema.Struct({
  providerId: Schema.String,
  sharedAgentDir: Schema.optional(Schema.String)
})

export const LegalContextFieldsSchema = Schema.Struct({
  jurisdiction: Schema.optional(Schema.NullOr(Schema.String)),
  governingLaw: Schema.optional(Schema.NullOr(Schema.String)),
  practiceArea: Schema.optional(Schema.NullOr(Schema.String)),
  matterType: Schema.optional(Schema.NullOr(Schema.String)),
  forum: Schema.optional(Schema.NullOr(Schema.String)),
  skills: Schema.optional(Schema.Array(Schema.String)),
  toolPrefixes: Schema.optional(Schema.Array(Schema.String))
})

export const MatterResolveContextInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.NullOr(Schema.String)),
  legalRecords: Schema.optional(LegalContextFieldsSchema),
  matterConfig: Schema.optional(LegalContextFieldsSchema),
  firmPolicies: Schema.optional(LegalContextFieldsSchema),
  lawyerProfile: Schema.optional(LegalContextFieldsSchema),
  extensionDefaults: Schema.optional(LegalContextFieldsSchema),
  agentSuggestions: Schema.optional(LegalContextFieldsSchema)
})

export const AgentPromptInputSchema = Schema.Struct({
  message: Schema.String
})

export const AgentRunInputSchema = Schema.Struct({
  prompt: Schema.String,
  assignmentId: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String),
  streamingBehavior: Schema.optional(Schema.Literals(["steer", "followUp"])),
  wait: Schema.optional(Schema.Boolean),
  matterId: Schema.optional(Schema.String),
  workspaceCwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

export const AgentRunIdInputSchema = Schema.Struct({
  runId: Schema.String
})

export const AgentMessageInputSchema = Schema.Struct({
  message: Schema.String,
  sessionId: Schema.optional(Schema.String)
})

export const AgentSessionDisposeInputSchema = Schema.Struct({
  sessionId: Schema.String
})

export const AgentSessionListInputSchema = Schema.Struct({
  cwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  all: Schema.optional(Schema.Boolean)
})

export const AgentSessionShowInputSchema = Schema.Struct({
  sessionId: Schema.String,
  cwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

export const AgentSessionForkInputSchema = Schema.Struct({
  sessionId: Schema.String,
  cwd: Schema.optional(Schema.String),
  targetCwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

export const CapabilitiesListInputSchema = Schema.Struct({
  category: Schema.optional(Schema.String)
})

export const CapabilitiesSearchInputSchema = Schema.Struct({
  query: Schema.String
})

export const CapabilitiesDescribeInputSchema = Schema.Struct({
  name: Schema.String
})

export const GenericRecordOutputSchema = Schema.Record(Schema.String, Schema.Unknown)
export const GenericArrayOutputSchema = Schema.Array(Schema.Unknown)

export const JsonSchemaDocumentOutputSchema = Schema.Struct({
  dialect: Schema.String,
  schema: GenericRecordOutputSchema,
  definitions: GenericRecordOutputSchema
})

export const CapabilitySummaryOutputSchema = Schema.Struct({
  name: Schema.String,
  category: Schema.String,
  description: Schema.String,
  permissions: Schema.Struct({
    actorRequired: Schema.Boolean,
    ownerOnly: Schema.Boolean,
    approvalRequired: Schema.Boolean
  }),
  actorRequired: Schema.Boolean,
  ownerOnly: Schema.Boolean,
  errorTags: Schema.Array(Schema.String),
  executionType: Schema.Literals(["sync", "job", "runtime"]),
  supportsCancellation: Schema.Boolean,
  skill: Schema.optional(Schema.String),
  cliAlias: Schema.optional(Schema.String),
  desktopChannel: Schema.optional(Schema.String),
  mcpExposedByDefault: Schema.Boolean,
  inputFields: Schema.Array(Schema.String)
})

export const CapabilityDescriptorOutputSchema = Schema.Struct({
  ...CapabilitySummaryOutputSchema.fields,
  inputJsonSchema: Schema.Struct({
    draft2020_12: JsonSchemaDocumentOutputSchema,
    draft07: JsonSchemaDocumentOutputSchema
  }),
  outputJsonSchema: Schema.Struct({
    draft2020_12: JsonSchemaDocumentOutputSchema,
    draft07: JsonSchemaDocumentOutputSchema
  })
})

// ---------------------------------------------------------------------------
// Controlled Code Mode (Stage 11)
// ---------------------------------------------------------------------------

export const CodemodeRunStartInputSchema = Schema.Struct({
  runId: Schema.String,
  scriptSha256: Schema.String,
  startedAt: Schema.optional(Schema.String)
})

export const CodemodeRunFinishInputSchema = Schema.Struct({
  runId: Schema.String,
  outcome: CodemodeRunOutcome,
  durationMs: Schema.Finite,
  callCount: Schema.Finite,
  outputBytes: Schema.Finite,
  errorTag: Schema.optional(Schema.String)
})

export const CodemodeRunOutputSchema = Schema.Struct({
  runId: Schema.String,
  status: Schema.Literals(["running", "finished"]),
  outcome: Schema.optional(CodemodeRunOutcome),
  recordedAt: Schema.String
})

// ---------------------------------------------------------------------------
// Extension Platform (Stage 12)
// ---------------------------------------------------------------------------

export const ExtensionIdInputSchema = Schema.Struct({
  extensionId: Schema.String
})

export const ExtensionVersionInputSchema = Schema.Struct({
  extensionId: Schema.String,
  version: Schema.String
})

export const ExtensionValidateInputSchema = Schema.Struct({
  path: Schema.String,
  format: Schema.optional(Schema.Literals(["yaml", "json"]))
})

export const ExtensionCandidateInputSchema = Schema.Struct({
  path: Schema.String,
  format: Schema.optional(Schema.Literals(["yaml", "json"]))
})

export const ExtensionStagingInputSchema = Schema.Struct({
  stagingId: Schema.String
})

export const ExtensionProposeInputSchema = Schema.Struct({
  stagingId: Schema.String
})

export const ExtensionInstallInputSchema = Schema.Struct({
  stagingId: Schema.String,
  approvalId: Schema.String,
  activate: Schema.optional(Schema.Boolean)
})

export const ExtensionActiveInputSchema = Schema.Struct({
  extensionId: Schema.String,
  active: Schema.Boolean
})

// ---------------------------------------------------------------------------
// Practice Configuration & Knowledge (Stage 13)
// ---------------------------------------------------------------------------

export const PracticePlanInputSchema = Schema.Struct({
  description: Schema.String
})

export const PracticeInstallInputSchema = Schema.Struct({
  planJson: Schema.String,
  approvalId: Schema.String
})

export const KnowledgeIndexInputSchema = Schema.Struct({
  matterId: Schema.String,
  documentId: Schema.String,
  providerId: Schema.optional(Schema.String)
})

export const KnowledgeQueryInputSchema = Schema.Struct({
  matterId: Schema.String,
  query: Schema.String,
  limit: Schema.optional(Schema.Finite),
  providerId: Schema.optional(Schema.String)
})

export const KnowledgeRemoveInputSchema = Schema.Struct({
  documentId: Schema.String
})

export const KnowledgeStatusInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String)
})

export const AuthorityRecordInputSchema = Schema.Struct({
  citation: Schema.String,
  title: Schema.String,
  court: Schema.optional(Schema.String),
  decidedAt: Schema.optional(Schema.String),
  hierarchyRank: Schema.optional(Schema.Finite),
  authorityKind: Schema.optional(Schema.String),
  binding: Schema.optional(Schema.Boolean),
  treatment: Schema.optional(Schema.String),
  sourceRef: Schema.optional(Schema.String),
  extensionId: Schema.optional(Schema.String)
})

export const AuthorityCitationInputSchema = Schema.Struct({
  citation: Schema.String
})

export const AuthorityCompareInputSchema = Schema.Struct({
  leftId: Schema.String,
  rightId: Schema.String
})

// ---------------------------------------------------------------------------
// Extensible Legal Domain (Stage 14)
// ---------------------------------------------------------------------------

export const MatterTypeCreateInputSchema = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite)
})

export const MatterTypeUpdateInputSchema = Schema.Struct({
  matterTypeId: Schema.String,
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite),
  active: Schema.optional(Schema.Boolean)
})

export const MatterTypeIdInputSchema = Schema.Struct({
  matterTypeId: Schema.String
})

export const PracticeAreaCreateInputSchema = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite)
})

export const PracticeAreaUpdateInputSchema = Schema.Struct({
  practiceAreaId: Schema.String,
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite),
  active: Schema.optional(Schema.Boolean)
})

export const MatterLegalContextSetInputSchema = Schema.Struct({
  matterId: Schema.String,
  jurisdictions: Schema.optional(Schema.Array(Schema.String)),
  governingLaws: Schema.optional(Schema.Array(Schema.String)),
  forums: Schema.optional(Schema.Array(Schema.String)),
  matterTypeId: Schema.optional(Schema.NullOr(Schema.String)),
  practiceAreaIds: Schema.optional(Schema.Array(Schema.String))
})

export const MatterLegalContextOutputSchema = Schema.Struct({
  matterId: Schema.String,
  matterTypeId: Schema.NullOr(Schema.String),
  practiceAreaIds: Schema.Array(Schema.String),
  jurisdictions: Schema.Array(Schema.String),
  governingLaws: Schema.Array(Schema.String),
  forums: Schema.Array(Schema.String)
})

export const PartyCreateInputSchema = Schema.Struct({
  name: Schema.String,
  kind: Schema.optional(ContactKind),
  role: Schema.String,
  matterId: Schema.optional(Schema.String),
  email: Schema.optional(Schema.String),
  phone: Schema.optional(Schema.String),
  notes: Schema.optional(Schema.String)
})

export const PartyListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String)
})

export const PartyLinkInputSchema = Schema.Struct({
  partyId: Schema.String,
  matterId: Schema.String,
  role: Schema.optional(Schema.String)
})

export const CustomFieldDataType = Schema.Literals([
  "text",
  "long_text",
  "number",
  "currency",
  "date",
  "datetime",
  "boolean",
  "single_select",
  "multi_select",
  "url"
])
export type CustomFieldDataType = typeof CustomFieldDataType.Type

export const CustomFieldDefineInputSchema = Schema.Struct({
  name: Schema.String,
  label: Schema.String,
  description: Schema.optional(Schema.String),
  dataType: CustomFieldDataType,
  entityKind: Schema.String,
  required: Schema.optional(Schema.Boolean),
  defaultValue: Schema.optional(Schema.Unknown),
  validationJson: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  allowedValues: Schema.optional(Schema.Array(Schema.String)),
  matterTypes: Schema.optional(Schema.Array(Schema.String)),
  visibility: Schema.optional(Schema.Literals(["all", "owner", "staff"])),
  editPermission: Schema.optional(Schema.Literals(["owner", "owner_and_staff", "agents_with_approval"])),
  approvalRequired: Schema.optional(Schema.Boolean),
  sourceKind: Schema.optional(Schema.Literals(["core", "user_firm"])),
  sourceRef: Schema.optional(Schema.String)
})

export const CustomFieldUpdateInputSchema = Schema.Struct({
  definitionId: Schema.String,
  label: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  required: Schema.optional(Schema.Boolean),
  validationJson: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  allowedValues: Schema.optional(Schema.Array(Schema.String)),
  matterTypes: Schema.optional(Schema.Array(Schema.String)),
  visibility: Schema.optional(Schema.Literals(["all", "owner", "staff"])),
  editPermission: Schema.optional(Schema.Literals(["owner", "owner_and_staff", "agents_with_approval"])),
  approvalRequired: Schema.optional(Schema.Boolean),
  active: Schema.optional(Schema.Boolean)
})

export const CustomFieldIdInputSchema = Schema.Struct({
  definitionId: Schema.String
})

export const CustomFieldListInputSchema = Schema.Struct({
  entityKind: Schema.optional(Schema.String)
})

export const CustomFieldValuesInputSchema = Schema.Struct({
  entityKind: Schema.String,
  entityId: Schema.String
})

export const CustomFieldSetValueInputSchema = Schema.Struct({
  definitionId: Schema.String,
  entityKind: Schema.String,
  entityId: Schema.String,
  value: Schema.Unknown,
  approvalId: Schema.optional(Schema.String)
})

export const CustomFieldSuggestInputSchema = Schema.Struct({
  payload: Schema.Record(Schema.String, Schema.Unknown),
  rationale: Schema.String
})

// ---------------------------------------------------------------------------
// Unified Scheduling, Memory, Threads, Workspace Sessions & Review Tables (Stages 15-17)
// ---------------------------------------------------------------------------

export const ScheduleCreateInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  kind: Schema.String,
  title: Schema.String,
  startsAt: Schema.String,
  endsAt: Schema.optional(Schema.String),
  location: Schema.optional(Schema.String),
  participants: Schema.optional(Schema.Array(Schema.String)),
  extensionId: Schema.optional(Schema.String),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Unknown))
})

export const ScheduleListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  from: Schema.optional(Schema.String),
  to: Schema.optional(Schema.String),
  kind: Schema.optional(Schema.String)
})

export const ScheduleCancelInputSchema = Schema.Struct({
  eventId: Schema.String
})

export const ScheduleAgendaInputSchema = Schema.Struct({
  days: Schema.optional(Schema.Finite)
})

export const MemoryProposeInputSchema = Schema.Struct({
  scopeKind: Schema.Literals(["matter", "firm"]),
  matterId: Schema.optional(Schema.String),
  category: Schema.Literals([
    "summary",
    "accepted_fact",
    "chronology",
    "instruction",
    "lawyer_decision",
    "legal_issue",
    "open_question",
    "research_finding",
    "authority",
    "drafting_progress",
    "activity_summary"
  ]),
  content: Schema.String,
  sourceRefs: Schema.optional(Schema.Array(Schema.Unknown)),
  verificationState: Schema.optional(
    Schema.Literals(["unverified_suggestion", "research_finding", "accepted_fact", "approved_decision"])
  ),
  approvalId: Schema.optional(Schema.String)
})

export const MemoryListInputSchema = Schema.Struct({
  scopeKind: Schema.optional(Schema.Literals(["matter", "firm"])),
  matterId: Schema.optional(Schema.String),
  category: Schema.optional(Schema.String),
  verificationState: Schema.optional(Schema.String)
})

export const MemoryPromoteInputSchema = Schema.Struct({
  entryId: Schema.String,
  verificationState: Schema.Literals(["unverified_suggestion", "research_finding", "accepted_fact", "approved_decision"]),
  approvalId: Schema.optional(Schema.String)
})

export const ReviewTableCreateInputSchema = Schema.Struct({
  matterId: Schema.String,
  title: Schema.String,
  tableKind: Schema.optional(Schema.String),
  schema: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  sourceRef: Schema.optional(Schema.String),
  rows: Schema.optional(
    Schema.Array(
      Schema.Struct({
        cells: Schema.Record(Schema.String, Schema.Unknown),
        provenance: Schema.optional(Schema.Array(Schema.Unknown)),
        status: Schema.optional(
          Schema.Literals(["unreviewed", "in_review", "accepted", "rejected", "flagged"])
        ),
        confidence: Schema.optional(Schema.String)
      })
    )
  )
})

export const ReviewTableListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String)
})

export const ReviewTableIdInputSchema = Schema.Struct({
  tableId: Schema.String
})

export const ReviewTableAddRowInputSchema = Schema.Struct({
  tableId: Schema.String,
  cells: Schema.Record(Schema.String, Schema.Unknown),
  provenance: Schema.optional(Schema.Array(Schema.Unknown)),
  status: Schema.optional(Schema.Literals(["unreviewed", "in_review", "accepted", "rejected", "flagged"])),
  confidence: Schema.optional(Schema.String)
})

export const ReviewTableUpdateRowInputSchema = Schema.Struct({
  rowId: Schema.String,
  cells: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  status: Schema.optional(Schema.Literals(["unreviewed", "in_review", "accepted", "rejected", "flagged"])),
  assignedTo: Schema.optional(Schema.NullOr(Schema.String)),
  comment: Schema.optional(Schema.String),
  provenance: Schema.optional(Schema.Array(Schema.Unknown)),
  confidence: Schema.optional(Schema.NullOr(Schema.String))
})

export const ThreadCreateInputSchema = Schema.Struct({
  title: Schema.String,
  purpose: Schema.Literals(["general", "research", "drafting", "review", "planning", "other"]),
  scope: Schema.Literals(["global", "single_matter", "multi_matter"]),
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  agentProfile: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String)
})

export const ThreadListInputSchema = Schema.Struct({
  purpose: Schema.optional(Schema.String),
  scope: Schema.optional(Schema.String),
  matterId: Schema.optional(Schema.String),
  activeOnly: Schema.optional(Schema.Boolean)
})

export const ThreadIdInputSchema = Schema.Struct({
  threadId: Schema.String
})

export const ThreadLinkMatterInputSchema = Schema.Struct({
  threadId: Schema.String,
  matterId: Schema.String,
  confirmed: Schema.Boolean
})

export const ThreadUpdateSummaryInputSchema = Schema.Struct({
  threadId: Schema.String,
  summary: Schema.String,
  sessionId: Schema.optional(Schema.String)
})

export const WorkspaceSessionCreateInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  activeThreadId: Schema.optional(Schema.String),
  selectedView: Schema.optional(Schema.String)
})

export const WorkspaceSessionListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  includeClosed: Schema.optional(Schema.Boolean)
})

export const WorkspaceSessionIdInputSchema = Schema.Struct({
  sessionId: Schema.String
})

export const WorkspaceSessionUpdateInputSchema = Schema.Struct({
  sessionId: Schema.String,
  activeThreadId: Schema.optional(Schema.NullOr(Schema.String)),
  selectedView: Schema.optional(Schema.String),
  rightPaneTabs: Schema.optional(Schema.Array(Schema.String)),
  activeTab: Schema.optional(Schema.NullOr(Schema.String)),
  browserState: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  editorRefs: Schema.optional(Schema.Array(Schema.Unknown))
})

export const TaskListAllInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  status: Schema.optional(TaskStatus),
  scope: Schema.optional(Schema.Literals(["firm", "matter"])),
  assigneeIdOrHandle: Schema.optional(Schema.String),
  dueBefore: Schema.optional(Schema.String)
})

export const JobsSubmitWorkerInputSchema = Schema.Struct({
  kind: Schema.Literals(["echo", "crash", "sleep"]),
  timeoutMs: Schema.optional(Schema.Finite)
})

export const ContextAssembleInputSchema = Schema.Struct({
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  threadId: Schema.optional(Schema.String),
  purpose: Schema.optional(Schema.Literals(["general", "research", "drafting", "review", "planning", "other"]))
})

const ContextFieldsSchema = Schema.Struct({
  jurisdiction: Schema.optional(Schema.NullOr(Schema.String)),
  governingLaw: Schema.optional(Schema.NullOr(Schema.String)),
  practiceArea: Schema.optional(Schema.NullOr(Schema.String)),
  matterType: Schema.optional(Schema.NullOr(Schema.String)),
  forum: Schema.optional(Schema.NullOr(Schema.String))
})

export const ContextSetFirmPolicyInputSchema = Schema.Struct({
  id: Schema.optional(Schema.String),
  name: Schema.String,
  jurisdiction: Schema.optional(Schema.String),
  matterTypeSlug: Schema.optional(Schema.String),
  practiceAreaSlug: Schema.optional(Schema.String),
  fields: ContextFieldsSchema,
  active: Schema.optional(Schema.Boolean)
})

export const ContextSetLawyerProfileInputSchema = Schema.Struct({
  userHandle: Schema.String,
  fields: ContextFieldsSchema
})
