import * as Tool from "effect/ai/Tool"
import { Schema } from "effect"
import {
  AuditEvent,
  CalendarEntry,
  Client,
  ContactKind,
  Document,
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
  template: Schema.optional(DocumentTemplateKindSchema)
})

export const DocumentIdInputSchema = Schema.Struct({
  documentId: Schema.String
})

export const DocumentSaveBytesInputSchema = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String,
  source: Schema.optional(Schema.String)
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
  limit: Schema.optional(Schema.Finite)
})

export const AuditListOutputSchema = Schema.Array(AuditEvent)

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

export const AgentPromptInputSchema = Schema.Struct({
  message: Schema.String
})

export const AgentRunInputSchema = Schema.Struct({
  prompt: Schema.String,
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
