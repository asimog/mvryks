import { Schema } from "effect"
import {
  ApprovalId,
  AuditEventId,
  ClientId,
  ContactId,
  DocumentId,
  DocumentVersionId,
  HearingId,
  JobId,
  MatterId,
  NoteId,
  TaskId,
  UserId
} from "./ids.ts"

export const Role = Schema.Literals(["owner", "staff"])
export type Role = typeof Role.Type

export const PerformerKind = Schema.Literals(["human", "agent", "system"])
export type PerformerKind = typeof PerformerKind.Type

export const ActorContext = Schema.Struct({
  userId: UserId,
  handle: Schema.NonEmptyString,
  displayName: Schema.NonEmptyString,
  role: Role,
  performerKind: PerformerKind
})
export type ActorContext = typeof ActorContext.Type

export const Workspace = Schema.Struct({
  id: Schema.Finite,
  firmName: Schema.NonEmptyString,
  rootPath: Schema.NonEmptyString,
  schemaVersion: Schema.Finite,
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Workspace = typeof Workspace.Type

export const User = Schema.Struct({
  id: UserId,
  handle: Schema.NonEmptyString,
  displayName: Schema.NonEmptyString,
  email: Schema.NullOr(Schema.String),
  role: Role,
  active: Schema.Boolean,
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type User = typeof User.Type

export const AuditEvent = Schema.Struct({
  id: AuditEventId,
  occurredAt: Schema.String,
  actorUserId: UserId,
  performerKind: PerformerKind,
  matterId: Schema.NullOr(Schema.String),
  action: Schema.NonEmptyString,
  subjectKind: Schema.NonEmptyString,
  subjectId: Schema.NonEmptyString,
  detailJson: Schema.String,
  correlationId: Schema.optional(Schema.NullOr(Schema.String)),
  assignmentId: Schema.optional(Schema.NullOr(Schema.String)),
  workerId: Schema.optional(Schema.NullOr(Schema.String)),
  policyVersion: Schema.optional(Schema.NullOr(Schema.String))
})
export type AuditEvent = typeof AuditEvent.Type

export const ContactKind = Schema.Literals(["person", "organisation"])
export type ContactKind = typeof ContactKind.Type

export const Contact = Schema.Struct({
  id: ContactId,
  kind: ContactKind,
  name: Schema.NonEmptyString,
  email: Schema.NullOr(Schema.String),
  phone: Schema.NullOr(Schema.String),
  notes: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Contact = typeof Contact.Type

export const Client = Schema.Struct({
  id: ClientId,
  contactId: ContactId,
  referenceCode: Schema.NullOr(Schema.String),
  name: Schema.NonEmptyString,
  kind: ContactKind,
  email: Schema.NullOr(Schema.String),
  phone: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Client = typeof Client.Type

export const MatterStatus = Schema.Literals(["active", "closed", "archived"])
export type MatterStatus = typeof MatterStatus.Type

export const Matter = Schema.Struct({
  id: MatterId,
  title: Schema.NonEmptyString,
  slug: Schema.NonEmptyString,
  clientId: Schema.NullOr(ClientId),
  status: MatterStatus,
  summary: Schema.String,
  closeDisposition: Schema.NullOr(Schema.String),
  openedBy: UserId,
  matterTypeId: Schema.optional(Schema.NullOr(Schema.String)),
  practiceAreaIds: Schema.optional(Schema.Array(Schema.String)),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Matter = typeof Matter.Type

export const MatterAssignment = Schema.Struct({
  matterId: MatterId,
  userId: UserId,
  assignedBy: UserId,
  assignedAt: Schema.String
})
export type MatterAssignment = typeof MatterAssignment.Type

export const Note = Schema.Struct({
  id: NoteId,
  matterId: MatterId,
  title: Schema.NonEmptyString,
  body: Schema.String,
  authorId: UserId,
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Note = typeof Note.Type

export const TaskStatus = Schema.Literals(["open", "in_progress", "done", "cancelled"])
export type TaskStatus = typeof TaskStatus.Type

export const Task = Schema.Struct({
  id: TaskId,
  matterId: Schema.NullOr(MatterId),
  scope: Schema.optional(Schema.Literals(["firm", "matter"])),
  ownerId: Schema.optional(Schema.NullOr(UserId)),
  priority: Schema.optional(Schema.Literals(["low", "normal", "high", "urgent"])),
  title: Schema.NonEmptyString,
  description: Schema.String,
  assigneeId: Schema.NullOr(UserId),
  assignedBy: UserId,
  dueAt: Schema.NullOr(Schema.String),
  status: TaskStatus,
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Task = typeof Task.Type

export const Hearing = Schema.Struct({
  id: HearingId,
  matterId: MatterId,
  forum: Schema.NonEmptyString,
  caseNumber: Schema.NullOr(Schema.String),
  scheduledAt: Schema.String,
  purpose: Schema.String,
  outcome: Schema.NullOr(Schema.String),
  createdBy: UserId,
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Hearing = typeof Hearing.Type

export const CalendarEntryKind = Schema.String
export type CalendarEntryKind = typeof CalendarEntryKind.Type

export const CalendarEntry = Schema.Struct({
  kind: CalendarEntryKind,
  entryId: Schema.String,
  matterId: Schema.NullOr(MatterId),
  matterTitle: Schema.String,
  title: Schema.String,
  at: Schema.String,
  detail: Schema.String
})
export type CalendarEntry = typeof CalendarEntry.Type

export const DocumentStatus = Schema.Literals(["draft", "in_review", "approved"])
export type DocumentStatus = typeof DocumentStatus.Type

export const DocumentLifecycleState = Schema.Literals([
  "original_evidence",
  "lawyer_approved",
  "agent_working",
  "proposed_change",
  "approved_version"
])
export type DocumentLifecycleState = typeof DocumentLifecycleState.Type

export const Document = Schema.Struct({
  id: DocumentId,
  matterId: MatterId,
  relativePath: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  docType: Schema.NonEmptyString,
  status: DocumentStatus,
  lifecycleState: Schema.optional(DocumentLifecycleState),
  originKind: Schema.optional(Schema.String),
  ownerAssignmentId: Schema.optional(Schema.NullOr(Schema.String)),
  ownerWorkerId: Schema.optional(Schema.NullOr(Schema.String)),
  parentDocumentId: Schema.optional(Schema.NullOr(DocumentId)),
  parentVersionNo: Schema.optional(Schema.NullOr(Schema.Finite)),
  createdBy: UserId,
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Document = typeof Document.Type

export const DocumentVersion = Schema.Struct({
  id: DocumentVersionId,
  documentId: DocumentId,
  versionNo: Schema.Finite,
  sha256: Schema.NonEmptyString,
  byteSize: Schema.Finite,
  mtimeMs: Schema.Finite,
  source: Schema.NonEmptyString,
  lifecycleState: Schema.optional(DocumentLifecycleState),
  assignmentId: Schema.optional(Schema.NullOr(Schema.String)),
  workerId: Schema.optional(Schema.NullOr(Schema.String)),
  approvalId: Schema.optional(Schema.NullOr(ApprovalId)),
  createdBy: UserId,
  createdAt: Schema.String
})
export type DocumentVersion = typeof DocumentVersion.Type

export const PolicyDecisionSchema = Schema.Literals(["ALLOW", "DENY", "REQUIRE_APPROVAL"])
export type PolicyDecision = typeof PolicyDecisionSchema.Type

export const ExecutionChannel = Schema.Literals(["direct", "codemode"])
export type ExecutionChannel = typeof ExecutionChannel.Type

export const CodemodeRunOutcome = Schema.Literals(["ok", "error", "timeout", "cancelled"])
export type CodemodeRunOutcome = typeof CodemodeRunOutcome.Type

export const ApprovalStatus = Schema.Literals([
  "pending",
  "approved",
  "rejected",
  "revoked",
  "expired",
  "consumed"
])
export type ApprovalStatus = typeof ApprovalStatus.Type

export const ApprovalDecision = Schema.Literals(["approved", "rejected"])
export type ApprovalDecision = typeof ApprovalDecision.Type

export const Approval = Schema.Struct({
  id: ApprovalId,
  actorId: UserId,
  assignmentId: Schema.NullOr(Schema.String),
  workerId: Schema.NullOr(Schema.String),
  matterId: Schema.NullOr(MatterId),
  resource: Schema.NonEmptyString,
  operation: Schema.NonEmptyString,
  targetDocId: Schema.NullOr(DocumentId),
  targetVersion: Schema.NullOr(Schema.Finite),
  contentHash: Schema.NonEmptyString,
  policyVersion: Schema.NonEmptyString,
  status: ApprovalStatus,
  decidedBy: Schema.NullOr(UserId),
  decidedAt: Schema.NullOr(Schema.String),
  decision: Schema.NullOr(ApprovalDecision),
  rationale: Schema.NullOr(Schema.String),
  expiresAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type Approval = typeof Approval.Type

export const JobStatus = Schema.Literals(["queued", "running", "succeeded", "failed", "cancelled"])
export type JobStatus = typeof JobStatus.Type

export const JobRecord = Schema.Struct({
  id: JobId,
  kind: Schema.NonEmptyString,
  matterId: Schema.NullOr(MatterId),
  actorUserId: UserId,
  status: JobStatus,
  progress: Schema.Finite,
  resultJson: Schema.NullOr(Schema.String),
  errorMessage: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type JobRecord = typeof JobRecord.Type
