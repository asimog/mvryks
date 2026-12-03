import { Schema } from "effect"
import {
  Approval,
  ApprovalDecision,
  ApprovalStatus
} from "../../domain/models.ts"

export const ApprovalRequestInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  resource: Schema.String,
  operation: Schema.String,
  targetDocId: Schema.optional(Schema.String),
  targetVersion: Schema.optional(Schema.Finite),
  contentHash: Schema.String,
  expiresAt: Schema.optional(Schema.String),
  threadId: Schema.optional(Schema.String)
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
