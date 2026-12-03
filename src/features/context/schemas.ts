import { Schema } from "effect"

export const ContextAssembleInputSchema = Schema.Struct({
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  threadId: Schema.optional(Schema.String),
  purpose: Schema.optional(Schema.Literals(["general", "research", "drafting", "review", "planning", "other"]))
})

const ContextFieldsSchema = Schema.Struct({
  jurisdiction: Schema.optional(Schema.NullOr(Schema.String)),
  governingLaw: Schema.optional(Schema.NullOr(Schema.String)),
  practiceArea: Schema.optional(Schema.NullOr(Schema.String)),
  matterType: Schema.optional(Schema.NullOr(Schema.String)),
  forum: Schema.optional(Schema.NullOr(Schema.String))
})

export const ContextSetFirmPolicyInputSchema = Schema.Struct({
  id: Schema.optional(Schema.String),
  name: Schema.String,
  jurisdiction: Schema.optional(Schema.String),
  matterTypeSlug: Schema.optional(Schema.String),
  practiceAreaSlug: Schema.optional(Schema.String),
  fields: ContextFieldsSchema,
  active: Schema.optional(Schema.Boolean)
})

export const ContextSetLawyerProfileInputSchema = Schema.Struct({
  userHandle: Schema.String,
  fields: ContextFieldsSchema
})
