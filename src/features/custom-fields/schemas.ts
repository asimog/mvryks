import { Schema } from "effect"
import { CustomFieldDataType } from "../../capabilities/schemas.ts"

export const CustomFieldDefineInputSchema = Schema.Struct({
  name: Schema.String,
  label: Schema.String,
  description: Schema.optional(Schema.String),
  dataType: CustomFieldDataType,
  entityKind: Schema.String,
  required: Schema.optional(Schema.Boolean),
  defaultValue: Schema.optional(Schema.Unknown),
  validationJson: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  allowedValues: Schema.optional(Schema.Array(Schema.String)),
  matterTypes: Schema.optional(Schema.Array(Schema.String)),
  visibility: Schema.optional(Schema.Literals(["all", "owner", "staff"])),
  editPermission: Schema.optional(Schema.Literals(["owner", "owner_and_staff", "agents_with_approval"])),
  approvalRequired: Schema.optional(Schema.Boolean),
  sourceKind: Schema.optional(Schema.Literals(["core", "user_firm"])),
  sourceRef: Schema.optional(Schema.String)
})

export const CustomFieldUpdateInputSchema = Schema.Struct({
  definitionId: Schema.String,
  label: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  required: Schema.optional(Schema.Boolean),
  validationJson: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  allowedValues: Schema.optional(Schema.Array(Schema.String)),
  matterTypes: Schema.optional(Schema.Array(Schema.String)),
  visibility: Schema.optional(Schema.Literals(["all", "owner", "staff"])),
  editPermission: Schema.optional(Schema.Literals(["owner", "owner_and_staff", "agents_with_approval"])),
  approvalRequired: Schema.optional(Schema.Boolean),
  active: Schema.optional(Schema.Boolean)
})

export const CustomFieldIdInputSchema = Schema.Struct({
  definitionId: Schema.String
})

export const CustomFieldListInputSchema = Schema.Struct({
  entityKind: Schema.optional(Schema.String)
})

export const CustomFieldValuesInputSchema = Schema.Struct({
  entityKind: Schema.String,
  entityId: Schema.String
})

export const CustomFieldSetValueInputSchema = Schema.Struct({
  definitionId: Schema.String,
  entityKind: Schema.String,
  entityId: Schema.String,
  value: Schema.Unknown,
  approvalId: Schema.optional(Schema.String)
})

export const CustomFieldSuggestInputSchema = Schema.Struct({
  payload: Schema.Record(Schema.String, Schema.Unknown),
  rationale: Schema.String
})
