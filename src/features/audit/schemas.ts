import { Schema } from "effect"
import {
  AuditEvent
} from "../../domain/models.ts"

export const AuditListInputSchema = Schema.Struct({
  limit: Schema.optional(Schema.Finite),
  matterId: Schema.optional(Schema.String),
  correlationId: Schema.optional(Schema.String),
  assignmentId: Schema.optional(Schema.String)
})

export const AuditListOutputSchema = Schema.Array(AuditEvent)
