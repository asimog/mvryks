import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { PracticeInstallInputSchema, PracticePlanInputSchema, ProviderListInputSchema, ProviderRouteInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["practice","provider"] as const

export const practicePlanContract: CapabilityContract<typeof PracticePlanInputSchema, typeof GenericRecordOutputSchema> = {
      name: "practice.plan",
      category: "practice",
      description: "Turn a natural-language practice description into an approvable installation plan",
      inputSchema: PracticePlanInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice plan",
      mcpExposedByDefault: false
    }

export const practiceInstallContract: CapabilityContract<typeof PracticeInstallInputSchema, typeof GenericRecordOutputSchema> = {
      name: "practice.install",
      category: "practice",
      description: "Install an approved practice configuration plan (workspace owner authority, hash-bound approval)",
      inputSchema: PracticeInstallInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: true },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice install",
      mcpExposedByDefault: false
    }

export const providerListContract: CapabilityContract<typeof ProviderListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "provider.list",
      category: "practice",
      description: "List provider contracts, contributing providers, routing, and selection state",
      inputSchema: ProviderListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call provider.list",
      desktopChannel: "mvryks:provider:registry:list",
      mcpExposedByDefault: true
    }

export const providerRouteContract: CapabilityContract<typeof ProviderRouteInputSchema, typeof GenericRecordOutputSchema> = {
      name: "provider.route",
      category: "practice",
      description: "Route one provider contract to a specific provider (workspace owner authority)",
      inputSchema: ProviderRouteInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call provider.route",
      desktopChannel: "mvryks:provider:registry:route",
      mcpExposedByDefault: false
    }

