import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { CustomFieldDefineInputSchema, CustomFieldIdInputSchema, CustomFieldListInputSchema, CustomFieldSetValueInputSchema, CustomFieldSuggestInputSchema, CustomFieldUpdateInputSchema, CustomFieldValuesInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["customField"] as const

export const customFieldDefineContract: CapabilityContract<typeof CustomFieldDefineInputSchema, typeof GenericRecordOutputSchema> = {
      name: "customField.define",
      category: "customField",
      description: "Define a typed custom field for core records, matter types, users, or extensions",
      inputSchema: CustomFieldDefineInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field define",
      mcpExposedByDefault: false
    }

export const customFieldUpdateDefinitionContract: CapabilityContract<typeof CustomFieldUpdateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "customField.updateDefinition",
      category: "customField",
      description: "Update a custom field definition (workspace owner authority; agents may suggest)",
      inputSchema: CustomFieldUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call customField.updateDefinition",
      mcpExposedByDefault: false
    }

export const customFieldListContract: CapabilityContract<typeof CustomFieldListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "customField.list",
      category: "customField",
      description: "List custom field definitions visible to the actor",
      inputSchema: CustomFieldListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field list",
      desktopChannel: "mvryks:customField:list",
      mcpExposedByDefault: false
    }

export const customFieldGetValuesContract: CapabilityContract<typeof CustomFieldValuesInputSchema, typeof GenericArrayOutputSchema> = {
      name: "customField.getValues",
      category: "customField",
      description: "Read custom field values for a matter, client, party, document, task, or hearing",
      inputSchema: CustomFieldValuesInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field values",
      desktopChannel: "mvryks:customField:values",
      mcpExposedByDefault: false
    }

export const customFieldSetValueContract: CapabilityContract<typeof CustomFieldSetValueInputSchema, typeof GenericRecordOutputSchema> = {
      name: "customField.setValue",
      category: "customField",
      description: "Set a validated custom field value subject to field permissions and approvals",
      inputSchema: CustomFieldSetValueInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field set",
      mcpExposedByDefault: false
    }

export const customFieldSuggestDefinitionContract: CapabilityContract<typeof CustomFieldSuggestInputSchema, typeof GenericRecordOutputSchema> = {
      name: "customField.suggestDefinition",
      category: "customField",
      description: "Propose a custom field definition without altering the authoritative definition",
      inputSchema: CustomFieldSuggestInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field suggest",
      mcpExposedByDefault: false
    }

export const customFieldSuggestionsContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericArrayOutputSchema> = {
      name: "customField.suggestions",
      category: "customField",
      description: "List proposed custom field definitions (workspace owner authority)",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field suggestions",
      mcpExposedByDefault: false
    }

export const customFieldAcceptSuggestionContract: CapabilityContract<typeof CustomFieldIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "customField.acceptSuggestion",
      category: "customField",
      description: "Accept a proposed custom field definition (workspace owner authority)",
      inputSchema: CustomFieldIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field accept-suggestion",
      mcpExposedByDefault: false
    }

