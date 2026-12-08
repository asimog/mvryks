import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { MemoryListInputSchema, MemoryPromoteInputSchema, MemoryProposeInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["memory"] as const

export const memoryProposeContract: CapabilityContract<typeof MemoryProposeInputSchema, typeof GenericRecordOutputSchema> = {
      name: "memory.propose",
      category: "memory",
      description: "Propose a structured matter or firm memory entry with provenance",
      inputSchema: MemoryProposeInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks memory propose",
      desktopChannel: "mvryks:memory:propose",
      mcpExposedByDefault: false
    }

export const memoryListContract: CapabilityContract<typeof MemoryListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "memory.list",
      category: "memory",
      description: "List structured memory entries with verification state and provenance",
      inputSchema: MemoryListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks memory list",
      desktopChannel: "mvryks:memory:list",
      mcpExposedByDefault: false
    }

export const memoryPromoteContract: CapabilityContract<typeof MemoryPromoteInputSchema, typeof GenericRecordOutputSchema> = {
      name: "memory.promote",
      category: "memory",
      description: "Promote a memory entry; accepted facts and decisions require human approval for agents",
      inputSchema: MemoryPromoteInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks memory promote",
      mcpExposedByDefault: false
    }

