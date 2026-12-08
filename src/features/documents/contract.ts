/** Capability descriptors owned by the documents feature. */
import { Schema } from "effect"
import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { DocumentWithVersionsOutputSchema } from "../../capabilities/schemas.ts"
import { DocumentAnchorCreateInputSchema, DocumentAnchorListOutputSchema, DocumentAnchorReplyInputSchema, DocumentAnchorResolveInputSchema, DocumentApplyMergeInputSchema, DocumentApplyMergeOutputSchema, DocumentApproveInputSchema, DocumentDiffInputSchema, DocumentDiffOutputSchema, DocumentExportPdfInputSchema, DocumentForkInputSchema, DocumentIdInputSchema, DocumentListInputSchema, DocumentListOutputSchema, DocumentMergeListInputSchema, DocumentMergeListOutputSchema, DocumentMergeRejectInputSchema, DocumentProposeMergeInputSchema, DocumentSaveBytesInputSchema, RegisterDocumentInputSchema } from "./schemas.ts"
import {
  Document,
  DocumentAnchor,
  DocumentAnchorReply,
  DocumentMerge,
  DocumentVersion
} from "../../domain/models.ts"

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
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document register",
  desktopChannel: "mvryks:document:register",
  mcpExposedByDefault: true
}

export const documentListContract: CapabilityContract<
  typeof DocumentListInputSchema,
  typeof DocumentListOutputSchema
> = {
  name: "document.list",
  category: "document",
  description: "List tracked documents in a matter, personal, firm, or legal-source scope",
  inputSchema: DocumentListInputSchema,
  outputSchema: DocumentListOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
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
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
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
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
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
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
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
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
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
  description: "Transition a document to lawyer_approved or approved_version (human matter authority)",
  inputSchema: DocumentApproveInputSchema,
  outputSchema: Document,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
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
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks document export-pdf",
  desktopChannel: "mvryks:document:exportPdf",
  mcpExposedByDefault: true
}

export const documentAnchorCreateContract: CapabilityContract<
  typeof DocumentAnchorCreateInputSchema,
  typeof DocumentAnchor
> = {
  name: "document.anchor.create",
  category: "document",
  description: "Create a version-bound structural or text anchor on a tracked document",
  inputSchema: DocumentAnchorCreateInputSchema,
  outputSchema: DocumentAnchor,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.anchor.create",
  desktopChannel: "mvryks:document:anchorCreate",
  mcpExposedByDefault: true
}

export const documentAnchorListContract: CapabilityContract<
  typeof DocumentIdInputSchema,
  typeof DocumentAnchorListOutputSchema
> = {
  name: "document.anchor.list",
  category: "document",
  description: "List anchors and replies on a tracked document",
  inputSchema: DocumentIdInputSchema,
  outputSchema: DocumentAnchorListOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.anchor.list",
  desktopChannel: "mvryks:document:anchorList",
  mcpExposedByDefault: true
}

export const documentAnchorReplyContract: CapabilityContract<
  typeof DocumentAnchorReplyInputSchema,
  typeof DocumentAnchorReply
> = {
  name: "document.anchor.reply",
  category: "document",
  description: "Add a reply to an existing document anchor",
  inputSchema: DocumentAnchorReplyInputSchema,
  outputSchema: DocumentAnchorReply,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.anchor.reply",
  desktopChannel: "mvryks:document:anchorReply",
  mcpExposedByDefault: true
}

export const documentAnchorResolveContract: CapabilityContract<
  typeof DocumentAnchorResolveInputSchema,
  typeof DocumentAnchor
> = {
  name: "document.anchor.resolve",
  category: "document",
  description: "Mark a document anchor resolved or reopen it",
  inputSchema: DocumentAnchorResolveInputSchema,
  outputSchema: DocumentAnchor,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.anchor.resolve",
  desktopChannel: "mvryks:document:anchorResolve",
  mcpExposedByDefault: true
}

export const documentDiffContract: CapabilityContract<
  typeof DocumentDiffInputSchema,
  typeof DocumentDiffOutputSchema
> = {
  name: "document.diff",
  category: "document",
  description: "Compare two versions of a document or two documents by extracted text",
  inputSchema: DocumentDiffInputSchema,
  outputSchema: DocumentDiffOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.diff",
  desktopChannel: "mvryks:document:diff",
  mcpExposedByDefault: true
}

export const documentForkContract: CapabilityContract<
  typeof DocumentForkInputSchema,
  typeof DocumentWithVersionsOutputSchema
> = {
  name: "document.fork",
  category: "document",
  description: "Fork a tracked document into a child working document preserving lineage and active anchors",
  inputSchema: DocumentForkInputSchema,
  outputSchema: DocumentWithVersionsOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.fork",
  desktopChannel: "mvryks:document:fork",
  mcpExposedByDefault: true
}

export const documentProposeMergeContract: CapabilityContract<
  typeof DocumentProposeMergeInputSchema,
  typeof DocumentMerge
> = {
  name: "document.proposeMerge",
  category: "document",
  description: "Propose merging a forked or working document back into a target document",
  inputSchema: DocumentProposeMergeInputSchema,
  outputSchema: DocumentMerge,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.proposeMerge",
  desktopChannel: "mvryks:document:proposeMerge",
  mcpExposedByDefault: true
}

export const documentApplyMergeContract: CapabilityContract<
  typeof DocumentApplyMergeInputSchema,
  typeof DocumentApplyMergeOutputSchema
> = {
  name: "document.applyMerge",
  category: "document",
  description: "Apply a proposed document merge with SHA-256 conflict and approval enforcement",
  inputSchema: DocumentApplyMergeInputSchema,
  outputSchema: DocumentApplyMergeOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.applyMerge",
  desktopChannel: "mvryks:document:applyMerge",
  mcpExposedByDefault: true
}

export const documentListMergesContract: CapabilityContract<
  typeof DocumentMergeListInputSchema,
  typeof DocumentMergeListOutputSchema
> = {
  name: "document.merge.list",
  category: "document",
  description: "List proposed, applied, or rejected merges for a document or matter",
  inputSchema: DocumentMergeListInputSchema,
  outputSchema: DocumentMergeListOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.merge.list",
  desktopChannel: "mvryks:document:mergeList",
  mcpExposedByDefault: true
}

export const documentRejectMergeContract: CapabilityContract<
  typeof DocumentMergeRejectInputSchema,
  typeof DocumentMerge
> = {
  name: "document.merge.reject",
  category: "document",
  description: "Reject a proposed document merge without modifying the target document",
  inputSchema: DocumentMergeRejectInputSchema,
  outputSchema: DocumentMerge,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call document.merge.reject",
  desktopChannel: "mvryks:document:mergeReject",
  mcpExposedByDefault: true
}

export const capabilityNamespaces = ["document"] as const
