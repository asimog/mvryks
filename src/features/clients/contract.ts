import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema } from "../../capabilities/schemas.ts"
import { ClientIdInputSchema, ClientListOutputSchema, CreateClientInputSchema } from "./schemas.ts"
import { Client } from "../../domain/models.ts"

export const capabilityNamespaces = ["client"] as const

export const clientCreateContract: CapabilityContract<typeof CreateClientInputSchema, typeof Client> = {
      name: "client.create",
      category: "client",
      description: "Create a contact and client record",
      inputSchema: CreateClientInputSchema,
      outputSchema: Client,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-intake",
      cliAlias: "mvryks client create",
      desktopChannel: "mvryks:client:create",
      mcpExposedByDefault: true
    }

export const clientGetContract: CapabilityContract<typeof ClientIdInputSchema, typeof Client> = {
      name: "client.get",
      category: "client",
      description: "Get a client record by ID",
      inputSchema: ClientIdInputSchema,
      outputSchema: Client,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks client get",
      mcpExposedByDefault: false
    }

export const clientListContract: CapabilityContract<typeof EmptyInputSchema, typeof ClientListOutputSchema> = {
      name: "client.list",
      category: "client",
      description: "List clients in the workspace",
      inputSchema: EmptyInputSchema,
      outputSchema: ClientListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks client list",
      desktopChannel: "mvryks:client:list",
      mcpExposedByDefault: true
    }

