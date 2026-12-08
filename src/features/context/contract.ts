import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { ContextAssembleInputSchema, ContextSetFirmPolicyInputSchema, ContextSetLawyerProfileInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["context"] as const

export const contextAssembleContract: CapabilityContract<typeof ContextAssembleInputSchema, typeof GenericRecordOutputSchema> = {
      name: "context.assemble",
      category: "context",
      description: "Assemble authorized legal context (tiers, matter config, firm/lawyer profile, extensions) before a turn",
      inputSchema: ContextAssembleInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks context assemble",
      mcpExposedByDefault: false
    }

export const contextSetFirmPolicyContract: CapabilityContract<typeof ContextSetFirmPolicyInputSchema, typeof GenericRecordOutputSchema> = {
      name: "context.setFirmPolicy",
      category: "context",
      description: "Set firm legal context policy (jurisdiction/law defaults) for assembly",
      inputSchema: ContextSetFirmPolicyInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks context policy set",
      mcpExposedByDefault: false
    }

export const contextSetLawyerProfileContract: CapabilityContract<typeof ContextSetLawyerProfileInputSchema, typeof GenericRecordOutputSchema> = {
      name: "context.setLawyerProfile",
      category: "context",
      description: "Set a lawyer profile's legal context defaults",
      inputSchema: ContextSetLawyerProfileInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks context profile set",
      mcpExposedByDefault: false
    }

