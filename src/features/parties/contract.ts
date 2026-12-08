import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { PartyCreateInputSchema, PartyLinkInputSchema, PartyListInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["party"] as const

export const partyCreateContract: CapabilityContract<typeof PartyCreateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "party.create",
      category: "party",
      description: "Create a party (distinct from clients) linked to a deduplicated contact",
      inputSchema: PartyCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks party add",
      desktopChannel: "mvryks:party:create",
      mcpExposedByDefault: false
    }

export const partyListContract: CapabilityContract<typeof PartyListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "party.list",
      category: "party",
      description: "List parties visible to the actor, optionally filtered by matter",
      inputSchema: PartyListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks party list",
      desktopChannel: "mvryks:party:list",
      mcpExposedByDefault: false
    }

export const partyLinkToMatterContract: CapabilityContract<typeof PartyLinkInputSchema, typeof GenericRecordOutputSchema> = {
      name: "party.linkToMatter",
      category: "party",
      description: "Link a party to a Matter with a litigation or transaction role",
      inputSchema: PartyLinkInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks party link",
      mcpExposedByDefault: false
    }

