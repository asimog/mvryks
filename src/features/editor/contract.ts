/** Capability descriptors owned by the editor feature. */
import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EditorAdaptersInputSchema, EditorAdaptersOutputSchema, EditorCloseOutputSchema, EditorOpenInputSchema, EditorOpenOutputSchema, EditorSaveInputSchema, EditorSessionInfoOutputSchema, EditorTokenInputSchema } from "./schemas.ts"
import { DocumentVersion } from "../../domain/models.ts"

export const editorOpenContract: CapabilityContract<
  typeof EditorOpenInputSchema,
  typeof EditorOpenOutputSchema
> = {
  name: "editor.open",
  category: "editor",
  description: "Open a document editor session via the registry-selected adapter with read-only policy enforcement",
  inputSchema: EditorOpenInputSchema,
  outputSchema: EditorOpenOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call editor.open",
  mcpExposedByDefault: false
}

export const editorSaveBytesContract: CapabilityContract<
  typeof EditorSaveInputSchema,
  typeof DocumentVersion
> = {
  name: "editor.saveBytes",
  category: "editor",
  description: "Save edited session bytes back as a new document version with SHA-256 concurrency check",
  inputSchema: EditorSaveInputSchema,
  outputSchema: DocumentVersion,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call editor.saveBytes",
  mcpExposedByDefault: false
}

export const editorCloseContract: CapabilityContract<
  typeof EditorTokenInputSchema,
  typeof EditorCloseOutputSchema
> = {
  name: "editor.close",
  category: "editor",
  description: "Close an active editor session by token",
  inputSchema: EditorTokenInputSchema,
  outputSchema: EditorCloseOutputSchema,
  errorTags: ["Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call editor.close",
  mcpExposedByDefault: false
}

export const editorGetInfoContract: CapabilityContract<
  typeof EditorTokenInputSchema,
  typeof EditorSessionInfoOutputSchema
> = {
  name: "editor.getInfo",
  category: "editor",
  description: "Get metadata for an active editor session by token",
  inputSchema: EditorTokenInputSchema,
  outputSchema: EditorSessionInfoOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call editor.getInfo",
  mcpExposedByDefault: false
}

export const editorAdaptersContract: CapabilityContract<
  typeof EditorAdaptersInputSchema,
  typeof EditorAdaptersOutputSchema
> = {
  name: "editor.adapters",
  category: "editor",
  description: "List registered editor adapters and their active provider selection for document formats",
  inputSchema: EditorAdaptersInputSchema,
  outputSchema: EditorAdaptersOutputSchema,
  errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call editor.adapters",
  desktopChannel: "mvryks:editor:adapters",
  mcpExposedByDefault: true
}

export const capabilityNamespaces = ["editor"] as const
