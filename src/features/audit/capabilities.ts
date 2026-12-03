import { defineExecutable } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { auditListRecentContract } from "./contract.ts"
import { AuditService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(auditListRecentContract, ({ input }) =>
      AuditService.use((s) =>
        s.listRecent({
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.correlationId !== undefined ? { correlationId: input.correlationId } : {}),
          ...(input.assignmentId !== undefined ? { assignmentId: input.assignmentId } : {})
        })
      )),
]

