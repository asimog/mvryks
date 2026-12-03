import { Schema } from "effect"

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
