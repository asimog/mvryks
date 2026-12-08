import { Schema } from "effect"
import {
  AnchorId,
  AnchorReplyId,
  ApprovalId,
  AuditEventId,
  ClientId,
  ContactId,
  DocumentId,
  DocumentMergeId,
  DocumentVersionId,
  HearingId,
  JobId,
  MatterId,
  NoteId,
  TaskId,
  UserId,
  VerificationCheckId,
  VerificationEvidenceId,
  VerificationId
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

export const DocumentScopeKind = Schema.Literals(["matter", "personal", "firm", "legal_source"])
export type DocumentScopeKind = typeof DocumentScopeKind.Type

export const ArtifactRole = Schema.Literals([
  "original_evidence",
  "working_draft",
  "proposed_change",
  "approved_artifact",
  "filed_final",
  "legal_source"
])
export type ArtifactRole = typeof ArtifactRole.Type

export const DocumentReviewStatus = Schema.Literals(["draft", "in_review", "approved"])
export type DocumentReviewStatus = typeof DocumentReviewStatus.Type

export const Document = Schema.Struct({
  id: DocumentId,
  scopeKind: DocumentScopeKind,
  matterId: Schema.NullOr(MatterId),
  scopeOwnerId: Schema.NullOr(UserId),
  legalSourceId: Schema.NullOr(Schema.String),
  relativePath: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  docType: Schema.NonEmptyString,
  artifactRole: ArtifactRole,
  reviewStatus: Schema.NullOr(DocumentReviewStatus),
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
  interruptId: Schema.optional(Schema.NullOr(Schema.String)),
  runId: Schema.optional(Schema.NullOr(Schema.String)),
  capability: Schema.optional(Schema.NullOr(Schema.String)),
  channel: Schema.optional(Schema.NullOr(Schema.String)),
  threadId: Schema.optional(Schema.NullOr(Schema.String)),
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

export const AnchorKind = Schema.Literals(["text_range", "structural", "page_region", "cell_range"])
export type AnchorKind = typeof AnchorKind.Type

export const AnchorStatus = Schema.Literals(["anchored", "reanchored", "detached", "resolved"])
export type AnchorStatus = typeof AnchorStatus.Type

export const AnchorLocator = Schema.Struct({
  quote: Schema.optional(Schema.String),
  prefix: Schema.optional(Schema.String),
  suffix: Schema.optional(Schema.String),
  startOffset: Schema.optional(Schema.Finite),
  endOffset: Schema.optional(Schema.Finite),
  headingPath: Schema.optional(Schema.String),
  paragraphIndex: Schema.optional(Schema.Finite),
  pageNumber: Schema.optional(Schema.Finite),
  sheetName: Schema.optional(Schema.String),
  cellRange: Schema.optional(Schema.String)
})
export type AnchorLocator = typeof AnchorLocator.Type

export const DocumentAnchorReply = Schema.Struct({
  id: AnchorReplyId,
  anchorId: AnchorId,
  documentId: DocumentId,
  body: Schema.NonEmptyString,
  createdBy: UserId,
  createdAt: Schema.String
})
export type DocumentAnchorReply = typeof DocumentAnchorReply.Type

export const DocumentAnchor = Schema.Struct({
  id: AnchorId,
  documentId: DocumentId,
  versionNo: Schema.Finite,
  versionSha256: Schema.NonEmptyString,
  originVersionNo: Schema.Finite,
  originSha256: Schema.NonEmptyString,
  kind: AnchorKind,
  locator: AnchorLocator,
  quote: Schema.String,
  status: AnchorStatus,
  title: Schema.String,
  body: Schema.String,
  createdBy: UserId,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  replies: Schema.optional(Schema.Array(DocumentAnchorReply))
})
export type DocumentAnchor = typeof DocumentAnchor.Type

export const DocumentMergeStatus = Schema.Literals(["proposed", "applied", "rejected"])
export type DocumentMergeStatus = typeof DocumentMergeStatus.Type

export const DocumentMerge = Schema.Struct({
  id: DocumentMergeId,
  sourceDocumentId: DocumentId,
  sourceVersionNo: Schema.Finite,
  sourceSha256: Schema.NonEmptyString,
  targetDocumentId: DocumentId,
  targetBaseVersionNo: Schema.Finite,
  targetBaseSha256: Schema.NonEmptyString,
  mergedVersionNo: Schema.NullOr(Schema.Finite),
  mergedSha256: Schema.NullOr(Schema.String),
  summary: Schema.String,
  status: DocumentMergeStatus,
  approvalId: Schema.NullOr(ApprovalId),
  proposedBy: UserId,
  decidedBy: Schema.NullOr(UserId),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type DocumentMerge = typeof DocumentMerge.Type

export const VerificationStatus = Schema.Literals([
  "unverified",
  "in_review",
  "verified",
  "rejected",
  "needs_more_evidence"
])
export type VerificationStatus = typeof VerificationStatus.Type

export const VerificationDecision = Schema.Literals(["verified", "rejected", "needs_more_evidence"])
export type VerificationDecision = typeof VerificationDecision.Type

export const VerificationEvidenceSourceKind = Schema.Literals([
  "document",
  "anchor",
  "citation",
  "external_hash"
])
export type VerificationEvidenceSourceKind = typeof VerificationEvidenceSourceKind.Type

export const VerificationCheckOutcome = Schema.Literals(["pending", "passed", "failed", "waived"])
export type VerificationCheckOutcome = typeof VerificationCheckOutcome.Type

export const VerificationEvidence = Schema.Struct({
  id: VerificationEvidenceId,
  verificationId: VerificationId,
  documentId: Schema.NullOr(DocumentId),
  versionNo: Schema.NullOr(Schema.Finite),
  anchorId: Schema.NullOr(AnchorId),
  sha256: Schema.NonEmptyString,
  sourceKind: VerificationEvidenceSourceKind,
  provenance: Schema.Record(Schema.String, Schema.Unknown),
  excerpt: Schema.String,
  submittedBy: UserId,
  createdAt: Schema.String
})
export type VerificationEvidence = typeof VerificationEvidence.Type

export const VerificationCheck = Schema.Struct({
  id: VerificationCheckId,
  verificationId: VerificationId,
  checkName: Schema.NonEmptyString,
  outcome: VerificationCheckOutcome,
  detail: Schema.Record(Schema.String, Schema.Unknown),
  checkedBy: UserId,
  createdAt: Schema.String
})
export type VerificationCheck = typeof VerificationCheck.Type

export const VerificationRecord = Schema.Struct({
  id: VerificationId,
  matterId: MatterId,
  subjectKind: Schema.NonEmptyString,
  subjectId: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  claim: Schema.String,
  status: VerificationStatus,
  targetSha256: Schema.NullOr(Schema.String),
  targetVersionNo: Schema.NullOr(Schema.Finite),
  assignmentId: Schema.NullOr(Schema.String),
  workerId: Schema.NullOr(Schema.String),
  requestedBy: UserId,
  decidedBy: Schema.NullOr(UserId),
  decisionRationale: Schema.NullOr(Schema.String),
  decidedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
})
export type VerificationRecord = typeof VerificationRecord.Type

export const VerificationDetail = Schema.Struct({
  record: VerificationRecord,
  evidence: Schema.Array(VerificationEvidence),
  checks: Schema.Array(VerificationCheck)
})
export type VerificationDetail = typeof VerificationDetail.Type
