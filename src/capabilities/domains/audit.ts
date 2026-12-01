/** Generated capability domain: Audit. */
import { defineExecutable } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { AuditListInputSchema, AuditListOutputSchema } from "../schemas.ts";
import { AuditService } from "../../services/AuditService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Audit
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "audit.listRecent",
      category: "audit",
      description: "List recent global audit events (owner only)",
      inputSchema: AuditListInputSchema,
      outputSchema: AuditListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks audit list",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      AuditService.use((s) =>
        s.listRecent({
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.correlationId !== undefined ? { correlationId: input.correlationId } : {}),
          ...(input.assignmentId !== undefined ? { assignmentId: input.assignmentId } : {})
        })
      )
  ),





];
