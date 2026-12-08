import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { AuthorityCitationInputSchema, AuthorityCompareInputSchema, AuthorityRecordInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["authority"] as const

export const authorityRecordContract: CapabilityContract<typeof AuthorityRecordInputSchema, typeof GenericRecordOutputSchema> = {
      name: "authority.record",
      category: "authority",
      description: "Record legal authority metadata (binding status, court, hierarchy, treatment)",
      inputSchema: AuthorityRecordInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority record",
      mcpExposedByDefault: false
    }

export const authorityListContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericArrayOutputSchema> = {
      name: "authority.list",
      category: "authority",
      description: "List recorded legal authorities",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority list",
      mcpExposedByDefault: false
    }

export const authorityResolveCitationContract: CapabilityContract<typeof AuthorityCitationInputSchema, typeof GenericRecordOutputSchema> = {
      name: "authority.resolveCitation",
      category: "authority",
      description: "Resolve a citation against recorded legal authority metadata",
      inputSchema: AuthorityCitationInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority resolve",
      mcpExposedByDefault: false
    }

export const authorityCompareContract: CapabilityContract<typeof AuthorityCompareInputSchema, typeof GenericRecordOutputSchema> = {
      name: "authority.compare",
      category: "authority",
      description: "Compare two authorities: binding/newer/higher court outranks older pack material",
      inputSchema: AuthorityCompareInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority compare",
      mcpExposedByDefault: false
    }

