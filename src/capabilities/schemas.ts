import * as Tool from "effect/ai/Tool"
import { Schema } from "effect"
import {
  Approval,
  ApprovalDecision,
  ApprovalStatus,
  AuditEvent,
  CalendarEntry,
  Client,
  ContactKind,
  Document,
  DocumentLifecycleState,
  DocumentVersion,
  Hearing,
  JobRecord,
  JobStatus,
  Matter,
  MatterAssignment,
  Note,
  Task,
  TaskStatus,
  User,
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
  summary: Schema.optional(Schema.String)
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
  matterId: Schema.String,
  title: Schema.String,
  description: Schema.optional(Schema.String),
  assignee: Schema.optional(Schema.String),
  assigneeIdOrHandle: Schema.optional(Schema.String),
  dueAt: Schema.optional(Schema.String)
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
  sourcePath: Schema.optional(Schema.String),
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
  extractedText: Schema.String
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

export const EditorDocKindSchema = Schema.Literals(["word", "cell", "pdf"])

export const EditorOpenInputSchema = Schema.Struct({
  documentId: Schema.String,
  readOnly: Schema.optional(Schema.Boolean)
})

export const EditorOpenOutputSchema = Schema.Struct({
  token: Schema.String,
  document: Document,
  latestVersion: DocumentVersion,
  kind: EditorDocKindSchema,
  fileType: Schema.String,
  readOnly: Schema.Boolean,
  baseSha256: Schema.String
})

export const EditorSaveInputSchema = Schema.Struct({
  token: Schema.String,
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String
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
  baseSha256: Schema.String
})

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

export const CapabilityDescriptorOutputSchema = Schema.Struct({
  name: Schema.String,
  category: Schema.String,
  cliCommand: Schema.String,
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
  relatedSkill: Schema.optional(Schema.String),
  mcpExposedByDefault: Schema.Boolean,
  inputFields: Schema.Array(Schema.String),
  inputJsonSchema: Schema.Struct({
    draft2020_12: JsonSchemaDocumentOutputSchema,
    draft07: JsonSchemaDocumentOutputSchema
  }),
  outputJsonSchema: Schema.Struct({
    draft2020_12: JsonSchemaDocumentOutputSchema,
    draft07: JsonSchemaDocumentOutputSchema
  })
})
