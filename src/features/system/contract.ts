import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { ServiceStartInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["system","service"] as const

export const serviceStartContract: CapabilityContract<typeof ServiceStartInputSchema, typeof GenericRecordOutputSchema> = {
    name: "service.start",
    category: "service",
    description: "Start the long-lived headless mvryks application service",
    inputSchema: ServiceStartInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks service start",
    mcpExposedByDefault: false
  }

export const serviceStatusContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
    name: "service.status",
    category: "service",
    description: "Check whether the headless mvryks service is running for the target database",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks service status",
    mcpExposedByDefault: false
  }

export const serviceStopContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
    name: "service.stop",
    category: "service",
    description: "Gracefully stop the running mvryks service daemon",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks service stop",
    mcpExposedByDefault: false
  }

export const systemStatusContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
    name: "system.status",
    category: "system",
    description: "Show workspace metadata, database path, and active service/Maverick status",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks status",
    mcpExposedByDefault: false
  }

