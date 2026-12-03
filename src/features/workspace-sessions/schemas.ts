import { Schema } from "effect"

export const WorkspaceSessionCreateInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  activeThreadId: Schema.optional(Schema.String),
  selectedView: Schema.optional(Schema.String)
})

export const WorkspaceSessionListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  includeClosed: Schema.optional(Schema.Boolean)
})

export const WorkspaceSessionIdInputSchema = Schema.Struct({
  sessionId: Schema.String
})

export const WorkspaceSessionUpdateInputSchema = Schema.Struct({
  sessionId: Schema.String,
  activeThreadId: Schema.optional(Schema.NullOr(Schema.String)),
  selectedView: Schema.optional(Schema.String),
  rightPaneTabs: Schema.optional(Schema.Array(Schema.String)),
  activeTab: Schema.optional(Schema.NullOr(Schema.String)),
  browserState: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  editorRefs: Schema.optional(Schema.Array(Schema.Unknown))
})
