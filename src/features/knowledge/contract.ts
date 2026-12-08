import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { KnowledgeIndexInputSchema, KnowledgeQueryInputSchema, KnowledgeRemoveInputSchema, KnowledgeStatusInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["knowledge"] as const

export const knowledgeIndexDocumentContract: CapabilityContract<typeof KnowledgeIndexInputSchema, typeof GenericRecordOutputSchema> = {
      name: "knowledge.indexDocument",
      category: "knowledge",
      description: "Index a tracked matter document for hybrid retrieval",
      inputSchema: KnowledgeIndexInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge index",
      mcpExposedByDefault: false
    }

export const knowledgeQueryContract: CapabilityContract<typeof KnowledgeQueryInputSchema, typeof GenericArrayOutputSchema> = {
      name: "knowledge.query",
      category: "knowledge",
      description: "Query the matter knowledge index with source-linked retrieval hits",
      inputSchema: KnowledgeQueryInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge query",
      mcpExposedByDefault: false
    }

export const knowledgeRemoveDocumentContract: CapabilityContract<typeof KnowledgeRemoveInputSchema, typeof GenericRecordOutputSchema> = {
      name: "knowledge.removeDocument",
      category: "knowledge",
      description: "Remove a document from the matter knowledge index",
      inputSchema: KnowledgeRemoveInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge remove",
      mcpExposedByDefault: false
    }

export const knowledgeStatusContract: CapabilityContract<typeof KnowledgeStatusInputSchema, typeof GenericRecordOutputSchema> = {
      name: "knowledge.status",
      category: "knowledge",
      description: "Show knowledge index status for a matter or the firm",
      inputSchema: KnowledgeStatusInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge status",
      desktopChannel: "mvryks:knowledge:status",
      mcpExposedByDefault: false
    }

