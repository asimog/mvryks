import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { ExtensionCandidateInputSchema, ExtensionIdInputSchema, ExtensionInstallInputSchema, ExtensionProposeInputSchema, ExtensionStagingInputSchema, ExtensionValidateInputSchema, ExtensionVersionInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["extension"] as const

export const extensionListContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericArrayOutputSchema> = {
      name: "extension.list",
      category: "extension",
      description: "List installed extensions, versions, trust levels, and lifecycle status",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension list",
      desktopChannel: "mvryks:extension:list",
      mcpExposedByDefault: false
    }

export const extensionInspectContract: CapabilityContract<typeof ExtensionIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.inspect",
      category: "extension",
      description: "Inspect one installed extension, its versions, and its contributions",
      inputSchema: ExtensionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension inspect",
      mcpExposedByDefault: false
    }

export const extensionValidateContract: CapabilityContract<typeof ExtensionValidateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.validate",
      category: "extension",
      description: "Validate an extension manifest, contributions, and artifact hash from a local path",
      inputSchema: ExtensionValidateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension validate",
      mcpExposedByDefault: false
    }

export const extensionCandidateCreateContract: CapabilityContract<typeof ExtensionCandidateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.candidate.create",
      category: "extension",
      description: "Copy an extension source into the creator staging workspace as an install candidate",
      inputSchema: ExtensionCandidateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension candidate",
      mcpExposedByDefault: false
    }

export const extensionStageContract: CapabilityContract<typeof ExtensionStagingInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.stage",
      category: "extension",
      description: "Validate and stage an extension candidate in the isolated staging workspace",
      inputSchema: ExtensionStagingInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension stage",
      mcpExposedByDefault: false
    }

export const extensionProposeContract: CapabilityContract<typeof ExtensionProposeInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.propose",
      category: "extension",
      description: "Propose installation of a staged extension version for human owner approval",
      inputSchema: ExtensionProposeInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension propose",
      mcpExposedByDefault: false
    }

export const extensionInstallContract: CapabilityContract<typeof ExtensionInstallInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.install",
      category: "extension",
      description: "Install an approved staged extension version (workspace owner authority, hash-bound approval required)",
      inputSchema: ExtensionInstallInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: true },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension install",
      mcpExposedByDefault: false
    }

export const extensionDisableContract: CapabilityContract<typeof ExtensionIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.disable",
      category: "extension",
      description: "Disable an extension, deactivating contributions while preserving contributed data",
      inputSchema: ExtensionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension disable",
      mcpExposedByDefault: false
    }

export const extensionEnableContract: CapabilityContract<typeof ExtensionIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.enable",
      category: "extension",
      description: "Re-enable a disabled extension and restore its contributed fields",
      inputSchema: ExtensionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension enable",
      mcpExposedByDefault: false
    }

export const extensionRollbackContract: CapabilityContract<typeof ExtensionVersionInputSchema, typeof GenericRecordOutputSchema> = {
      name: "extension.rollback",
      category: "extension",
      description: "Roll an extension back to a previously installed version",
      inputSchema: ExtensionVersionInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension rollback",
      mcpExposedByDefault: false
    }

export const extensionContributionsContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericArrayOutputSchema> = {
      name: "extension.contributions",
      category: "extension",
      description: "List active extension contributions grouped by public contract",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call extension.contributions",
      mcpExposedByDefault: false
    }

