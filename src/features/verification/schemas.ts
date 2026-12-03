import { Schema } from "effect"
import {
  DocumentAnchor,
  DocumentAnchorReply,
  DocumentMerge,
  VerificationDecision,
  VerificationDetail,
  VerificationEvidenceSourceKind,
  VerificationRecord,
  VerificationStatus
} from "../../domain/models.ts"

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
