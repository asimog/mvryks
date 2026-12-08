import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { AuditListInputSchema, AuditListOutputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["audit"] as const

export const auditListRecentContract: CapabilityContract<typeof AuditListInputSchema, typeof AuditListOutputSchema> = {
      name: "audit.listRecent",
      category: "audit",
      description: "List recent global audit events (workspace owner authority)",
      inputSchema: AuditListInputSchema,
      outputSchema: AuditListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks audit list",
      mcpExposedByDefault: false
    }

