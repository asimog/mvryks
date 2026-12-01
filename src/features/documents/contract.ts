/** Capability descriptors owned by the documents feature. */
import { Schema } from "effect"
import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import {
  DocumentApproveInputSchema,
  DocumentExportPdfInputSchema,
  DocumentIdInputSchema,
  DocumentListOutputSchema,
  DocumentSaveBytesInputSchema,
  DocumentWithVersionsOutputSchema,
  MatterIdInputSchema,
  RegisterDocumentInputSchema
} from "../../capabilities/schemas.ts"
import { Document, DocumentVersion } from "../../domain/models.ts"

export const documentRegisterContract: CapabilityContract<
  typeof RegisterDocumentInputSchema,
  typeof DocumentWithVersionsOutputSchema
> = {
  name: "document.register",
  category: "document",
  description: "Register, import from bytes, or create a tracked document from content or Euro-Office template",
  inputSchema: RegisterDocumentInputSchema,
  outputSchema: DocumentWithVersionsOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document register",
  desktopChannel: "mvryks:document:register",
  mcpExposedByDefault: true
}

export const documentListContract: CapabilityContract<
  typeof MatterIdInputSchema,
  typeof DocumentListOutputSchema
> = {
  name: "document.list",
  category: "document",
  description: "List tracked documents on an authorized Matter",
  inputSchema: MatterIdInputSchema,
  outputSchema: DocumentListOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document list",
  desktopChannel: "mvryks:document:list",
  mcpExposedByDefault: true
}

export const documentHistoryContract: CapabilityContract<
  typeof DocumentIdInputSchema,
  typeof DocumentWithVersionsOutputSchema
> = {
  name: "document.history",
  category: "document",
  description: "Inspect version history and SHA-256 hashes for a document",
  inputSchema: DocumentIdInputSchema,
  outputSchema: DocumentWithVersionsOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document history",
  desktopChannel: "mvryks:document:history",
  mcpExposedByDefault: true
}

export const documentSyncContract: CapabilityContract<typeof DocumentIdInputSchema, typeof DocumentVersion> = {
  name: "document.sync",
  category: "document",
  description: "Sync document SHA-256 from disk and record a new version if changed",
  inputSchema: DocumentIdInputSchema,
  outputSchema: DocumentVersion,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document sync",
  desktopChannel: "mvryks:document:sync",
  mcpExposedByDefault: true
}

export const documentResolvePathContract: CapabilityContract<
  typeof DocumentIdInputSchema,
  typeof Schema.String
> = {
  name: "document.resolvePath",
  category: "document",
  description: "Resolve the absolute local file path for a tracked document",
  inputSchema: DocumentIdInputSchema,
  outputSchema: Schema.String,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document path",
  desktopChannel: "mvryks:document:resolvePath",
  mcpExposedByDefault: false
}

export const documentSaveBytesContract: CapabilityContract<
  typeof DocumentSaveBytesInputSchema,
  typeof DocumentVersion
> = {
  name: "document.saveBytes",
  category: "document",
  description: "Commit a new document version from base64-encoded bytes with optimistic SHA-256 concurrency check",
  inputSchema: DocumentSaveBytesInputSchema,
  outputSchema: DocumentVersion,
  errorTags: ["Unauthorized", "NotFound", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document save-bytes",
  desktopChannel: "mvryks:document:saveBytes",
  mcpExposedByDefault: true
}

export const documentApproveContract: CapabilityContract<
  typeof DocumentApproveInputSchema,
  typeof Document
> = {
  name: "document.approve",
  category: "document",
  description: "Transition a document to lawyer_approved or approved_version (owner only)",
  inputSchema: DocumentApproveInputSchema,
  outputSchema: Document,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document approve",
  mcpExposedByDefault: false
}

export const documentExportPdfContract: CapabilityContract<
  typeof DocumentExportPdfInputSchema,
  typeof DocumentWithVersionsOutputSchema
> = {
  name: "document.exportPdf",
  category: "document",
  description: "Export a tracked document to PDF synchronously or asynchronously via JobService",
  inputSchema: DocumentExportPdfInputSchema,
  outputSchema: DocumentWithVersionsOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document export-pdf",
  desktopChannel: "mvryks:document:exportPdf",
  mcpExposedByDefault: true
}
