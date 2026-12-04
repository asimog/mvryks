import { Schema } from "effect"
import { DocumentScopeKind } from "../../domain/models.ts"

const knowledgeScopeFields = {
  scopeKind: Schema.optional(DocumentScopeKind),
  matterId: Schema.optional(Schema.String),
  legalSourceId: Schema.optional(Schema.String)
} as const

export const KnowledgeIndexInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  documentId: Schema.String,
  providerId: Schema.optional(Schema.String)
})

export const KnowledgeQueryInputSchema = Schema.Struct({
  ...knowledgeScopeFields,
  query: Schema.String,
  limit: Schema.optional(Schema.Finite),
  providerId: Schema.optional(Schema.String)
})

export const KnowledgeRemoveInputSchema = Schema.Struct({
  documentId: Schema.String
})

export const KnowledgeStatusInputSchema = Schema.Struct(knowledgeScopeFields)
