import { Schema } from "effect"
import {
  Document,
  DocumentVersion
} from "../../domain/models.ts"

export const EditorDocKindSchema = Schema.Literals(["word", "cell", "pdf", "text"])

export const EditorModeSchema = Schema.Literals(["view", "edit", "annotate", "compare"])

export const EditorAdapterDescriptorSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  formats: Schema.Array(Schema.String),
  modes: Schema.Array(EditorModeSchema),
  host: Schema.Literals(["embedded", "external-app", "addin", "headless"]),
  requiresConsent: Schema.Boolean,
  permissions: Schema.Array(Schema.String),
  selected: Schema.Boolean
})

export const EditorOpenInputSchema = Schema.Struct({
  documentId: Schema.String,
  readOnly: Schema.optional(Schema.Boolean),
  mode: Schema.optional(Schema.Literals(["view", "edit"])),
  approvalId: Schema.optional(Schema.String)
})

export const EditorOpenOutputSchema = Schema.Struct({
  token: Schema.String,
  document: Document,
  latestVersion: DocumentVersion,
  kind: EditorDocKindSchema,
  fileType: Schema.String,
  readOnly: Schema.Boolean,
  baseSha256: Schema.String,
  adapterId: Schema.optional(Schema.String),
  supportedModes: Schema.optional(Schema.Array(EditorModeSchema))
})

export const EditorSaveInputSchema = Schema.Struct({
  token: Schema.String,
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String,
  approvalId: Schema.optional(Schema.String)
})

export const EditorTokenInputSchema = Schema.Struct({
  token: Schema.String
})

export const EditorCloseOutputSchema = Schema.Struct({
  closed: Schema.Boolean
})

export const EditorSessionInfoOutputSchema = Schema.Struct({
  token: Schema.String,
  documentId: Schema.String,
  relativePath: Schema.String,
  name: Schema.String,
  kind: EditorDocKindSchema,
  fileType: Schema.String,
  readOnly: Schema.Boolean,
  actorHandle: Schema.String,
  actorName: Schema.String,
  baseSha256: Schema.String,
  adapterId: Schema.optional(Schema.String),
  supportedModes: Schema.optional(Schema.Array(EditorModeSchema))
})

export const EditorAdaptersInputSchema = Schema.Struct({
  format: Schema.optional(Schema.String)
})

export const EditorAdaptersOutputSchema = Schema.Array(EditorAdapterDescriptorSchema)
