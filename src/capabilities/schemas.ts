import * as Tool from "effect/ai/Tool"
import { Schema } from "effect"
import {
  Document,
  DocumentVersion,
  ExecutionChannel
} from "../domain/models.ts"
import { CAPABILITY_AUTHORITIES, CAPABILITY_DELEGATIONS } from "../domain/permissions.ts"

export const EmptyInputSchema = Tool.EmptyParams

export const CustomFieldDataType = Schema.Literals([
  "text",
  "long_text",
  "number",
  "currency",
  "date",
  "datetime",
  "boolean",
  "single_select",
  "multi_select",
  "url"
])
export type CustomFieldDataType = typeof CustomFieldDataType.Type

export const ActorInputSchema = Schema.Struct({
  actor: Schema.String
})

export const CapabilityEnvelopeSchema = Schema.Struct({
  capability: Schema.NonEmptyString,
  actor: Schema.optional(Schema.String),
  channel: Schema.optional(ExecutionChannel),
  approvalId: Schema.optional(Schema.String),
  payload: Schema.optional(Schema.Unknown)
})

export const MatterIdInputSchema = Schema.Struct({
  matterId: Schema.String
})

export const DocumentWithVersionsOutputSchema = Schema.Struct({
  document: Document,
  versions: Schema.Array(DocumentVersion)
})

export const GenericRecordOutputSchema = Schema.Record(Schema.String, Schema.Unknown)

export const GenericArrayOutputSchema = Schema.Array(Schema.Unknown)

export const JsonSchemaDocumentOutputSchema = Schema.Struct({
  dialect: Schema.String,
  schema: GenericRecordOutputSchema,
  definitions: GenericRecordOutputSchema
})

export const CapabilitySummaryOutputSchema = Schema.Struct({
  name: Schema.String,
  category: Schema.String,
  description: Schema.String,
  permissions: Schema.Struct({
    actorRequired: Schema.Boolean,
    authority: Schema.Literals([...CAPABILITY_AUTHORITIES]),
    delegation: Schema.Literals([...CAPABILITY_DELEGATIONS]),
    approvalRequired: Schema.Boolean
  }),
  actorRequired: Schema.Boolean,
  authority: Schema.Literals([...CAPABILITY_AUTHORITIES]),
  delegation: Schema.Literals([...CAPABILITY_DELEGATIONS]),
  errorTags: Schema.Array(Schema.String),
  executionType: Schema.Literals(["sync", "job", "runtime"]),
  supportsCancellation: Schema.Boolean,
  skill: Schema.optional(Schema.String),
  cliAlias: Schema.optional(Schema.String),
  desktopChannel: Schema.optional(Schema.String),
  mcpExposedByDefault: Schema.Boolean,
  inputFields: Schema.Array(Schema.String)
})

export const CapabilityDescriptorOutputSchema = Schema.Struct({
  ...CapabilitySummaryOutputSchema.fields,
  inputJsonSchema: Schema.Struct({
    draft2020_12: JsonSchemaDocumentOutputSchema,
    draft07: JsonSchemaDocumentOutputSchema
  }),
  outputJsonSchema: Schema.Struct({
    draft2020_12: JsonSchemaDocumentOutputSchema,
    draft07: JsonSchemaDocumentOutputSchema
  })
})
