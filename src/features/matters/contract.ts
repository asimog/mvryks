/** Capability descriptors owned by the matters feature. */
import { Schema } from "effect"
import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { DocumentWithVersionsOutputSchema, EmptyInputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema, MatterIdInputSchema } from "../../capabilities/schemas.ts"
import { BrokerAssignedFileEntrySchema, BrokerExtractTextOutputSchema, BrokerReadFileOutputSchema, MatterAssignInputSchema, MatterAssignmentListOutputSchema, MatterBrokerCreateDraftInputSchema, MatterBrokerEditDraftInputSchema, MatterBrokerExtractTextInputSchema, MatterBrokerProposeChangeInputSchema, MatterBrokerReadInputSchema, MatterBrokerSubmitApprovalInputSchema, MatterCloseInputSchema, MatterContextOutputSchema, MatterLegalContextSetInputSchema, MatterListOutputSchema, MatterResolveContextInputSchema, MatterSummaryOutputSchema, MatterTypeCreateInputSchema, MatterTypeUpdateInputSchema, MatterUnassignOutputSchema, OpenMatterInputSchema, PracticeAreaCreateInputSchema, PracticeAreaUpdateInputSchema } from "./schemas.ts"
import { Approval, DocumentVersion, Matter, MatterAssignment } from "../../domain/models.ts"

const BrokerAssignedFilesOutputSchema = Schema.Array(BrokerAssignedFileEntrySchema)

export const MatterLegalContextProposeInputSchema = Schema.Struct({
  matterId: Schema.String,
  jurisdictions: Schema.optional(Schema.Array(Schema.String)),
  governingLaws: Schema.optional(Schema.Array(Schema.String)),
  forums: Schema.optional(Schema.Array(Schema.String)),
  matterTypeId: Schema.optional(Schema.NullOr(Schema.String)),
  practiceAreaIds: Schema.optional(Schema.Array(Schema.String)),
  rationale: Schema.optional(Schema.String)
})

const MatterLegalContextProposalSchema = Schema.Struct({
  jurisdictions: Schema.Array(Schema.String),
  governingLaws: Schema.Array(Schema.String),
  forums: Schema.Array(Schema.String),
  matterTypeId: Schema.NullOr(Schema.String),
  practiceAreaIds: Schema.Array(Schema.String)
})

export const MatterLegalContextProposeOutputSchema = Schema.Struct({
  approval: Approval,
  proposal: MatterLegalContextProposalSchema,
  contentHash: Schema.String
})

export const matterOpenContract: CapabilityContract<typeof OpenMatterInputSchema, typeof Matter> = {
  name: "matter.open",
  category: "matter",
  description: "Open a new Matter (client-linked or notes-first)",
  inputSchema: OpenMatterInputSchema,
  outputSchema: Matter,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  skill: "matter-intake",
  cliAlias: "mvryks matter open",
  desktopChannel: "mvryks:matter:open",
  mcpExposedByDefault: true
}

export const matterCaseManagerContract: CapabilityContract<
  typeof MatterIdInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "matter.caseManager",
  category: "matter",
  description: "Get or create the primary planning thread for an authorized Matter",
  inputSchema: MatterIdInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.caseManager",
  desktopChannel: "mvryks:matter:caseManager",
  mcpExposedByDefault: true
}

export const matterGetContract: CapabilityContract<typeof MatterIdInputSchema, typeof Matter> = {  name: "matter.get",
  category: "matter",
  description: "Get an authorized Matter by ID or slug",
  inputSchema: MatterIdInputSchema,
  outputSchema: Matter,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter get",
  mcpExposedByDefault: false
}

export const matterListContract: CapabilityContract<typeof EmptyInputSchema, typeof MatterListOutputSchema> = {
  name: "matter.list",
  category: "matter",
  description: "List Matters visible to the acting user",
  inputSchema: EmptyInputSchema,
  outputSchema: MatterListOutputSchema,
  errorTags: ["Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter list",
  desktopChannel: "mvryks:matter:list",
  mcpExposedByDefault: true
}

export const matterContextContract: CapabilityContract<
  typeof MatterIdInputSchema,
  typeof MatterContextOutputSchema
> = {
  name: "matter.context",
  category: "matter",
  description: "Get full structured context bundle for an authorized Matter",
  inputSchema: MatterIdInputSchema,
  outputSchema: MatterContextOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  skill: "matter-briefing",
  cliAlias: "mvryks matter context",
  desktopChannel: "mvryks:matter:context",
  mcpTool: "matter_get_context",
  mcpExposedByDefault: true
}

export const matterSummarizeContract: CapabilityContract<
  typeof MatterIdInputSchema,
  typeof MatterSummaryOutputSchema
> = {
  name: "matter.summarize",
  category: "matter",
  description: "Generate a structured summary for an authorized Matter",
  inputSchema: MatterIdInputSchema,
  outputSchema: MatterSummaryOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  skill: "matter-briefing",
  cliAlias: "mvryks matter summarize",
  mcpExposedByDefault: true
}

export const matterAssignContract: CapabilityContract<
  typeof MatterAssignInputSchema,
  typeof MatterAssignment
> = {
  name: "matter.assign",
  category: "matter",
  description: "Assign a staff user to a Matter (human matter authority)",
  inputSchema: MatterAssignInputSchema,
  outputSchema: MatterAssignment,
  errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter assign",
  desktopChannel: "mvryks:matter:assign",
  mcpExposedByDefault: false
}

export const matterUnassignContract: CapabilityContract<
  typeof MatterAssignInputSchema,
  typeof MatterUnassignOutputSchema
> = {
  name: "matter.unassign",
  category: "matter",
  description: "Remove a staff assignment from a Matter (human matter authority)",
  inputSchema: MatterAssignInputSchema,
  outputSchema: MatterUnassignOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter unassign",
  mcpExposedByDefault: false
}

export const matterAssignmentsContract: CapabilityContract<
  typeof MatterIdInputSchema,
  typeof MatterAssignmentListOutputSchema
> = {
  name: "matter.assignments",
  category: "matter",
  description: "List staff assignments on an authorized Matter",
  inputSchema: MatterIdInputSchema,
  outputSchema: MatterAssignmentListOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter assignments",
  mcpExposedByDefault: false
}

export const matterCloseContract: CapabilityContract<typeof MatterCloseInputSchema, typeof Matter> = {
  name: "matter.close",
  category: "matter",
  description: "Close a Matter with optional disposition (human matter authority)",
  inputSchema: MatterCloseInputSchema,
  outputSchema: Matter,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter close",
  mcpExposedByDefault: false
}

export const matterArchiveContract: CapabilityContract<typeof MatterIdInputSchema, typeof Matter> = {
  name: "matter.archive",
  category: "matter",
  description: "Archive a Matter (human matter authority)",
  inputSchema: MatterIdInputSchema,
  outputSchema: Matter,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter archive",
  mcpExposedByDefault: false
}

export const matterFolderContract: CapabilityContract<typeof MatterIdInputSchema, typeof Schema.String> = {
  name: "matter.folder",
  category: "matter",
  description: "Resolve the local folder path for an authorized Matter",
  inputSchema: MatterIdInputSchema,
  outputSchema: Schema.String,
  errorTags: ["Unauthorized", "NotFound", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks matter folder",
  mcpExposedByDefault: false
}

export const matterListAssignedFilesContract: CapabilityContract<
  typeof MatterIdInputSchema,
  typeof BrokerAssignedFilesOutputSchema
> = {
  name: "matter.list_assigned_files",
  category: "matter",
  description: "List assigned matter files through the policy-enforced file broker",
  inputSchema: MatterIdInputSchema,
  outputSchema: BrokerAssignedFilesOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.list_assigned_files",
  mcpExposedByDefault: true
}

export const matterReadEvidenceContract: CapabilityContract<
  typeof MatterBrokerReadInputSchema,
  typeof BrokerReadFileOutputSchema
> = {
  name: "matter.read_evidence",
  category: "matter",
  description: "Read an immutable original_evidence document via the file broker",
  inputSchema: MatterBrokerReadInputSchema,
  outputSchema: BrokerReadFileOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.read_evidence",
  mcpExposedByDefault: true
}

export const matterReadDocumentContract: CapabilityContract<
  typeof MatterBrokerReadInputSchema,
  typeof BrokerReadFileOutputSchema
> = {
  name: "matter.read_document",
  category: "matter",
  description: "Read a tracked matter document via the file broker",
  inputSchema: MatterBrokerReadInputSchema,
  outputSchema: BrokerReadFileOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.read_document",
  mcpExposedByDefault: true
}

export const matterExtractTextContract: CapabilityContract<
  typeof MatterBrokerExtractTextInputSchema,
  typeof BrokerExtractTextOutputSchema
> = {
  name: "matter.extract_text",
  category: "matter",
  description: "Extract text from an assigned matter document without mutating original evidence",
  inputSchema: MatterBrokerExtractTextInputSchema,
  outputSchema: BrokerExtractTextOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.extract_text",
  mcpExposedByDefault: true
}

export const matterResolveContextContract: CapabilityContract<
  typeof MatterResolveContextInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "matter.resolveContext",
  category: "matter",
  description:
    "Resolve jurisdiction, governing law, practice area, skill/capability scope, and missing-context clarification prompts using 6-tier precedence",
  inputSchema: MatterResolveContextInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.resolveContext",
  mcpExposedByDefault: true
}

export const matterCreateDraftContract: CapabilityContract<
  typeof MatterBrokerCreateDraftInputSchema,
  typeof DocumentWithVersionsOutputSchema
> = {
  name: "matter.create_draft",
  category: "matter",
  description: "Create a new agent_working draft inside an assigned matter",
  inputSchema: MatterBrokerCreateDraftInputSchema,
  outputSchema: DocumentWithVersionsOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.create_draft",
  mcpExposedByDefault: true
}

export const matterEditOwnDraftContract: CapabilityContract<
  typeof MatterBrokerEditDraftInputSchema,
  typeof DocumentVersion
> = {
  name: "matter.edit_own_draft",
  category: "matter",
  description: "Edit an agent_working draft owned by the current assignment",
  inputSchema: MatterBrokerEditDraftInputSchema,
  outputSchema: DocumentVersion,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.edit_own_draft",
  mcpExposedByDefault: true
}

export const matterProposeDocumentChangeContract: CapabilityContract<
  typeof MatterBrokerProposeChangeInputSchema,
  typeof DocumentWithVersionsOutputSchema
> = {
  name: "matter.propose_document_change",
  category: "matter",
  description: "Create a proposed_change document linked to a target document without altering it",
  inputSchema: MatterBrokerProposeChangeInputSchema,
  outputSchema: DocumentWithVersionsOutputSchema,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.propose_document_change",
  mcpExposedByDefault: true
}

export const matterSubmitForApprovalContract: CapabilityContract<
  typeof MatterBrokerSubmitApprovalInputSchema,
  typeof Approval
> = {
  name: "matter.submit_for_approval",
  category: "matter",
  description: "Submit a document or proposed change for hash-bound owner approval",
  inputSchema: MatterBrokerSubmitApprovalInputSchema,
  outputSchema: Approval,
  errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.submit_for_approval",
  mcpExposedByDefault: true
}

export const matterLegalContextGetContract: CapabilityContract<
  typeof MatterIdInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "matter.legalContext.get",
  category: "matter",
  description: "Get a Matter's matter type, practice areas, jurisdictions, governing laws, and forums",
  inputSchema: MatterIdInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.legalContext.get",
  desktopChannel: "mvryks:matter:legalContext",
  mcpExposedByDefault: false
}

export const matterSetLegalContextContract: CapabilityContract<
  typeof MatterLegalContextSetInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "matter.setLegalContext",
  category: "matter",
  description: "Set a Matter's matter type, practice areas, jurisdictions, governing laws, and forums",
  inputSchema: MatterLegalContextSetInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.setLegalContext",
  mcpExposedByDefault: false
}

export const matterProposeLegalContextContract: CapabilityContract<
  typeof MatterLegalContextProposeInputSchema,
  typeof MatterLegalContextProposeOutputSchema
> = {
  name: "matter.proposeLegalContext",
  category: "matter",
  description: "Propose a complete matter legal-context snapshot for human owner approval",
  inputSchema: MatterLegalContextProposeInputSchema,
  outputSchema: MatterLegalContextProposeOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks call matter.proposeLegalContext",
  mcpTool: "matter_propose_legal_context",
  mcpExposedByDefault: true
}

export const capabilityNamespaces = ["matter", "matterType", "practiceArea"] as const
export const matterTypeListContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericArrayOutputSchema> = {
      name: "matterType.list",
      category: "matterType",
      description: "List configurable matter types",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter-type list",
      desktopChannel: "mvryks:matterType:list",
      mcpExposedByDefault: false
    }

export const matterTypeCreateContract: CapabilityContract<typeof MatterTypeCreateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "matterType.create",
      category: "matterType",
      description: "Create a configurable matter type without a schema change (owner only)",
      inputSchema: MatterTypeCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter-type add",
      mcpExposedByDefault: false
    }

export const matterTypeUpdateContract: CapabilityContract<typeof MatterTypeUpdateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "matterType.update",
      category: "matterType",
      description: "Rename, reorder, or deactivate a matter type (owner only)",
      inputSchema: MatterTypeUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matterType.update",
      mcpExposedByDefault: false
    }

export const practiceAreaListContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericArrayOutputSchema> = {
      name: "practiceArea.list",
      category: "practiceArea",
      description: "List configurable practice areas",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice-area list",
      desktopChannel: "mvryks:practiceArea:list",
      mcpExposedByDefault: false
    }

export const practiceAreaCreateContract: CapabilityContract<typeof PracticeAreaCreateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "practiceArea.create",
      category: "practiceArea",
      description: "Create a configurable practice area (owner only)",
      inputSchema: PracticeAreaCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice-area add",
      mcpExposedByDefault: false
    }

export const practiceAreaUpdateContract: CapabilityContract<typeof PracticeAreaUpdateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "practiceArea.update",
      category: "practiceArea",
      description: "Rename or deactivate a practice area (owner only)",
      inputSchema: PracticeAreaUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call practiceArea.update",
      mcpExposedByDefault: false
    }
