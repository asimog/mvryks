import { Schema } from "effect"

export const ExtensionActiveInputSchema = Schema.Struct({
  extensionId: Schema.String,
  active: Schema.Boolean
})

export const ExtensionIdInputSchema = Schema.Struct({
  extensionId: Schema.String
})

export const ExtensionVersionInputSchema = Schema.Struct({
  extensionId: Schema.String,
  version: Schema.String
})

export const ExtensionValidateInputSchema = Schema.Struct({
  path: Schema.String,
  format: Schema.optional(Schema.Literals(["yaml", "json"]))
})

export const ExtensionCandidateInputSchema = Schema.Struct({
  path: Schema.String,
  format: Schema.optional(Schema.Literals(["yaml", "json"]))
})

export const ExtensionStagingInputSchema = Schema.Struct({
  stagingId: Schema.String
})

export const ExtensionProposeInputSchema = Schema.Struct({
  stagingId: Schema.String
})

export const ExtensionInstallInputSchema = Schema.Struct({
  stagingId: Schema.String,
  approvalId: Schema.String,
  activate: Schema.optional(Schema.Boolean)
})
