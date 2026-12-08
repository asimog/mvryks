import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { CapabilityDescriptorOutputSchema, GenericArrayOutputSchema } from "../../capabilities/schemas.ts"
import { CapabilitiesDescribeInputSchema, CapabilitiesListInputSchema, CapabilitiesSearchInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["capabilities"] as const

export const capabilitiesListContract: CapabilityContract<typeof CapabilitiesListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "capabilities.list",
      category: "capabilities",
      description: "List available mvryks capabilities",
      inputSchema: CapabilitiesListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks capabilities list",
      mcpExposedByDefault: false
    }

export const capabilitiesSearchContract: CapabilityContract<typeof CapabilitiesSearchInputSchema, typeof GenericArrayOutputSchema> = {
      name: "capabilities.search",
      category: "capabilities",
      description: "Search capabilities by keyword",
      inputSchema: CapabilitiesSearchInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks capabilities search",
      mcpExposedByDefault: false
    }

export const capabilitiesDescribeContract: CapabilityContract<typeof CapabilitiesDescribeInputSchema, typeof CapabilityDescriptorOutputSchema> = {
      name: "capabilities.describe",
      category: "capabilities",
      description: "Describe a single capability, permissions, and Draft 2020-12 / Draft-07 JSON Schemas",
      inputSchema: CapabilitiesDescribeInputSchema,
      outputSchema: CapabilityDescriptorOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks capabilities describe",
      mcpExposedByDefault: false
    }

