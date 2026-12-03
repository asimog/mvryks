import { Schema } from "effect"

export const ThreadCreateInputSchema = Schema.Struct({
  title: Schema.String,
  purpose: Schema.Literals(["general", "research", "drafting", "review", "planning", "other"]),
  scope: Schema.Literals(["global", "single_matter", "multi_matter"]),
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  agentProfile: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String)
})

export const ThreadListInputSchema = Schema.Struct({
  purpose: Schema.optional(Schema.String),
  scope: Schema.optional(Schema.String),
  matterId: Schema.optional(Schema.String),
  activeOnly: Schema.optional(Schema.Boolean)
})

export const ThreadIdInputSchema = Schema.Struct({
  threadId: Schema.String
})

export const ThreadLinkMatterInputSchema = Schema.Struct({
  threadId: Schema.String,
  matterId: Schema.String,
  confirmed: Schema.Boolean
})

export const ThreadUpdateSummaryInputSchema = Schema.Struct({
  threadId: Schema.String,
  summary: Schema.String,
  sessionId: Schema.optional(Schema.String)
})
