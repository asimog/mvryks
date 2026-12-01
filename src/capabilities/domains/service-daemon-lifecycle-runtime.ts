/** Generated capability domain: Service Daemon Lifecycle (Runtime). */
import { defineRuntime } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { ServiceStartInputSchema, GenericRecordOutputSchema, EmptyInputSchema } from "../schemas.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Service Daemon Lifecycle (Runtime)
  // -------------------------------------------------------------------------
  defineRuntime({
    name: "service.start",
    category: "service",
    description: "Start the long-lived headless mvryks application service",
    inputSchema: ServiceStartInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks service start",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "service.status",
    category: "service",
    description: "Check whether the headless mvryks service is running for the target database",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks service status",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "service.stop",
    category: "service",
    description: "Gracefully stop the running mvryks service daemon",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks service stop",
    mcpExposedByDefault: false
  }),





];
