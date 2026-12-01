/** Generated capability domain: System & Today. */
import { defineRuntime, defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { EmptyInputSchema, GenericRecordOutputSchema, TodayQueueOutputSchema } from "../schemas.ts";
import { MatterContextService } from "../../services/MatterContextService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // System & Today
  // -------------------------------------------------------------------------
  defineRuntime({
    name: "system.status",
    category: "system",
    description: "Show workspace metadata, database path, and active service/Maverick status",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks status",
    mcpExposedByDefault: false
  }),
  defineExecutable(
    {
      name: "today.queue",
      category: "system",
      description: "Show combined upcoming calendar and open tasks queue for the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: TodayQueueOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-briefing",
      cliAlias: "mvryks today",
      desktopChannel: "mvryks:today:queue",
      mcpExposedByDefault: false
    },
    ({ actor }) => MatterContextService.use((s) => s.getTodayQueue(requireActor(actor, "today.queue")))
  ),





];
