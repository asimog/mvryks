import { randomUUID } from "node:crypto"
import * as Brand from "effect/Brand"
import { Schema } from "effect"

export const UserId = Schema.NonEmptyString.pipe(Schema.brand("UserId"))
export type UserId = typeof UserId.Type
export const asUserId = Brand.nominal<UserId>()

export const ContactId = Schema.NonEmptyString.pipe(Schema.brand("ContactId"))
export type ContactId = typeof ContactId.Type
export const asContactId = Brand.nominal<ContactId>()

export const ClientId = Schema.NonEmptyString.pipe(Schema.brand("ClientId"))
export type ClientId = typeof ClientId.Type
export const asClientId = Brand.nominal<ClientId>()

export const MatterId = Schema.NonEmptyString.pipe(Schema.brand("MatterId"))
export type MatterId = typeof MatterId.Type
export const asMatterId = Brand.nominal<MatterId>()

export const NoteId = Schema.NonEmptyString.pipe(Schema.brand("NoteId"))
export type NoteId = typeof NoteId.Type
export const asNoteId = Brand.nominal<NoteId>()

export const TaskId = Schema.NonEmptyString.pipe(Schema.brand("TaskId"))
export type TaskId = typeof TaskId.Type
export const asTaskId = Brand.nominal<TaskId>()

export const HearingId = Schema.NonEmptyString.pipe(Schema.brand("HearingId"))
export type HearingId = typeof HearingId.Type
export const asHearingId = Brand.nominal<HearingId>()

export const DocumentId = Schema.NonEmptyString.pipe(Schema.brand("DocumentId"))
export type DocumentId = typeof DocumentId.Type
export const asDocumentId = Brand.nominal<DocumentId>()

export const DocumentVersionId = Schema.NonEmptyString.pipe(Schema.brand("DocumentVersionId"))
export type DocumentVersionId = typeof DocumentVersionId.Type
export const asDocumentVersionId = Brand.nominal<DocumentVersionId>()

export const AuditEventId = Schema.NonEmptyString.pipe(Schema.brand("AuditEventId"))
export type AuditEventId = typeof AuditEventId.Type
export const asAuditEventId = Brand.nominal<AuditEventId>()

export const JobId = Schema.NonEmptyString.pipe(Schema.brand("JobId"))
export type JobId = typeof JobId.Type
export const asJobId = Brand.nominal<JobId>()

export const AssignmentId = Schema.NonEmptyString.pipe(Schema.brand("AssignmentId"))
export type AssignmentId = typeof AssignmentId.Type
export const asAssignmentId = Brand.nominal<AssignmentId>()

export const WorkerId = Schema.NonEmptyString.pipe(Schema.brand("WorkerId"))
export type WorkerId = typeof WorkerId.Type
export const asWorkerId = Brand.nominal<WorkerId>()

export const WorkspaceId = Schema.NonEmptyString.pipe(Schema.brand("WorkspaceId"))
export type WorkspaceId = typeof WorkspaceId.Type
export const asWorkspaceId = Brand.nominal<WorkspaceId>()

export const ApprovalId = Schema.NonEmptyString.pipe(Schema.brand("ApprovalId"))
export type ApprovalId = typeof ApprovalId.Type
export const asApprovalId = Brand.nominal<ApprovalId>()

export const ExtensionId = Schema.NonEmptyString.pipe(Schema.brand("ExtensionId"))
export type ExtensionId = typeof ExtensionId.Type
export const asExtensionId = Brand.nominal<ExtensionId>()

export const ExtensionVersionId = Schema.NonEmptyString.pipe(Schema.brand("ExtensionVersionId"))
export type ExtensionVersionId = typeof ExtensionVersionId.Type
export const asExtensionVersionId = Brand.nominal<ExtensionVersionId>()

export const MatterTypeId = Schema.NonEmptyString.pipe(Schema.brand("MatterTypeId"))
export type MatterTypeId = typeof MatterTypeId.Type
export const asMatterTypeId = Brand.nominal<MatterTypeId>()

export const PracticeAreaId = Schema.NonEmptyString.pipe(Schema.brand("PracticeAreaId"))
export type PracticeAreaId = typeof PracticeAreaId.Type
export const asPracticeAreaId = Brand.nominal<PracticeAreaId>()

export const PartyId = Schema.NonEmptyString.pipe(Schema.brand("PartyId"))
export type PartyId = typeof PartyId.Type
export const asPartyId = Brand.nominal<PartyId>()

export const CustomFieldDefinitionId = Schema.NonEmptyString.pipe(Schema.brand("CustomFieldDefinitionId"))
export type CustomFieldDefinitionId = typeof CustomFieldDefinitionId.Type
export const asCustomFieldDefinitionId = Brand.nominal<CustomFieldDefinitionId>()

export const CustomFieldValueId = Schema.NonEmptyString.pipe(Schema.brand("CustomFieldValueId"))
export type CustomFieldValueId = typeof CustomFieldValueId.Type
export const asCustomFieldValueId = Brand.nominal<CustomFieldValueId>()

export const AnchorId = Schema.NonEmptyString.pipe(Schema.brand("AnchorId"))
export type AnchorId = typeof AnchorId.Type
export const asAnchorId = Brand.nominal<AnchorId>()

export const AnchorReplyId = Schema.NonEmptyString.pipe(Schema.brand("AnchorReplyId"))
export type AnchorReplyId = typeof AnchorReplyId.Type
export const asAnchorReplyId = Brand.nominal<AnchorReplyId>()

export const DocumentMergeId = Schema.NonEmptyString.pipe(Schema.brand("DocumentMergeId"))
export type DocumentMergeId = typeof DocumentMergeId.Type
export const asDocumentMergeId = Brand.nominal<DocumentMergeId>()

export const VerificationId = Schema.NonEmptyString.pipe(Schema.brand("VerificationId"))
export type VerificationId = typeof VerificationId.Type
export const asVerificationId = Brand.nominal<VerificationId>()

export const VerificationEvidenceId = Schema.NonEmptyString.pipe(Schema.brand("VerificationEvidenceId"))
export type VerificationEvidenceId = typeof VerificationEvidenceId.Type
export const asVerificationEvidenceId = Brand.nominal<VerificationEvidenceId>()

export const VerificationCheckId = Schema.NonEmptyString.pipe(Schema.brand("VerificationCheckId"))
export type VerificationCheckId = typeof VerificationCheckId.Type
export const asVerificationCheckId = Brand.nominal<VerificationCheckId>()

export const makeId = (prefix: string): string => `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`
