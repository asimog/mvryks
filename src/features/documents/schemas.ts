import { Schema } from "effect"
import {
  AnchorKind,
  AnchorLocator,
  ArtifactRole,
  Document,
  DocumentAnchor,
  DocumentLifecycleState,
  DocumentMerge,
  DocumentScopeKind,
  DocumentVersion
} from "../../domain/models.ts"

export const DocumentTemplateKindSchema = Schema.Literals(["docx", "xlsx"])

const documentScopeFields = {
  scopeKind: Schema.optional(DocumentScopeKind),
  matterId: Schema.optional(Schema.String),
  legalSourceId: Schema.optional(Schema.String)
} as const

export const DocumentScopeInput = Schema.Struct(documentScopeFields)

export const DocumentListInputSchema = Schema.Struct(documentScopeFields)

export const RegisterDocumentInputSchema = Schema.Struct({
  ...documentScopeFields,
  relativePath: Schema.String,
  title: Schema.String,
  docType: Schema.String,
  bytesBase64: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  template: Schema.optional(DocumentTemplateKindSchema),
  artifactRole: Schema.optional(ArtifactRole),
  lifecycleState: Schema.optional(DocumentLifecycleState)
})

export const DocumentIdInputSchema = Schema.Struct({
  documentId: Schema.String
})

export const DocumentSaveBytesInputSchema = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String,
  source: Schema.optional(Schema.String),
  approvalId: Schema.optional(Schema.String)
})

export const DocumentApproveInputSchema = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  targetLifecycleState: Schema.optional(Schema.Literals(["lawyer_approved", "approved_version"])),
  approvalId: Schema.optional(Schema.String)
})

export const DocumentExportPdfInputSchema = Schema.Struct({
  documentId: Schema.String,
  targetRelativePath: Schema.optional(Schema.String)
})

export const DocumentListOutputSchema = Schema.Array(Document)

export const DocumentAnchorCreateInputSchema = Schema.Struct({
  documentId: Schema.String,
  kind: Schema.optional(AnchorKind),
  locator: AnchorLocator,
  quote: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  body: Schema.optional(Schema.String),
  expectedSha256: Schema.optional(Schema.String)
})

export const DocumentAnchorReplyInputSchema = Schema.Struct({
  anchorId: Schema.String,
  body: Schema.String
})

export const DocumentAnchorResolveInputSchema = Schema.Struct({
  anchorId: Schema.String,
  resolved: Schema.optional(Schema.Boolean)
})

export const DocumentAnchorListOutputSchema = Schema.Array(DocumentAnchor)

export const DocumentDiffInputSchema = Schema.Struct({
  documentId: Schema.String,
  baseVersionNo: Schema.optional(Schema.Finite),
  targetVersionNo: Schema.optional(Schema.Finite),
  targetDocumentId: Schema.optional(Schema.String)
})

export const DocumentDiffOutputSchema = Schema.Struct({
  leftDocumentId: Schema.String,
  leftVersionNo: Schema.Finite,
  leftSha256: Schema.String,
  rightDocumentId: Schema.String,
  rightVersionNo: Schema.Finite,
  rightSha256: Schema.String,
  added: Schema.Finite,
  removed: Schema.Finite,
  unchanged: Schema.Finite,
  hunks: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["equal", "add", "remove"]),
      line: Schema.String,
      leftLine: Schema.optional(Schema.Finite),
      rightLine: Schema.optional(Schema.Finite)
    })
  )
})

export const DocumentForkInputSchema = Schema.Struct({
  documentId: Schema.String,
  relativePath: Schema.String,
  title: Schema.optional(Schema.String),
  versionNo: Schema.optional(Schema.Finite),
  docType: Schema.optional(Schema.String)
})

export const DocumentProposeMergeInputSchema = Schema.Struct({
  sourceDocumentId: Schema.String,
  targetDocumentId: Schema.String,
  summary: Schema.optional(Schema.String),
  expectedTargetSha256: Schema.optional(Schema.String)
})

export const DocumentApplyMergeInputSchema = Schema.Struct({
  mergeId: Schema.String,
  expectedTargetSha256: Schema.String,
  approvalId: Schema.optional(Schema.String)
})

export const DocumentApplyMergeOutputSchema = Schema.Struct({
  merge: DocumentMerge,
  version: DocumentVersion
})

export const DocumentMergeListInputSchema = Schema.Struct({
  documentId: Schema.optional(Schema.String),
  ...documentScopeFields,
  status: Schema.optional(Schema.Literals(["proposed", "applied", "rejected"]))
})

export const DocumentMergeListOutputSchema = Schema.Array(DocumentMerge)

export const DocumentMergeRejectInputSchema = Schema.Struct({
  mergeId: Schema.String,
  reason: Schema.optional(Schema.String)
})
