import { Schema } from "effect"

export const AuthorityRecordInputSchema = Schema.Struct({
  citation: Schema.String,
  title: Schema.String,
  court: Schema.optional(Schema.String),
  decidedAt: Schema.optional(Schema.String),
  hierarchyRank: Schema.optional(Schema.Finite),
  authorityKind: Schema.optional(Schema.String),
  binding: Schema.optional(Schema.Boolean),
  treatment: Schema.optional(Schema.String),
  sourceRef: Schema.optional(Schema.String),
  extensionId: Schema.optional(Schema.String)
})

export const AuthorityCitationInputSchema = Schema.Struct({
  citation: Schema.String
})

export const AuthorityCompareInputSchema = Schema.Struct({
  leftId: Schema.String,
  rightId: Schema.String
})
