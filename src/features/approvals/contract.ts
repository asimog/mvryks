import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { ApprovalDecideInputSchema, ApprovalListInputSchema, ApprovalListOutputSchema, ApprovalRequestInputSchema, ApprovalRevokeInputSchema } from "./schemas.ts"
import { Approval } from "../../domain/models.ts"

export const capabilityNamespaces = ["approval"] as const

export const approvalRequestContract: CapabilityContract<typeof ApprovalRequestInputSchema, typeof Approval> = {
      name: "approval.request",
      category: "approval",
      description: "Request a hash-bound human approval for a protected action",
      inputSchema: ApprovalRequestInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval request",
      mcpExposedByDefault: true
    }

export const approvalListContract: CapabilityContract<typeof ApprovalListInputSchema, typeof ApprovalListOutputSchema> = {
      name: "approval.list",
      category: "approval",
      description: "List hash-bound approval requests",
      inputSchema: ApprovalListInputSchema,
      outputSchema: ApprovalListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval list",
      desktopChannel: "mvryks:approval:list",
      mcpExposedByDefault: true
    }

export const approvalDecideContract: CapabilityContract<typeof ApprovalDecideInputSchema, typeof Approval> = {
      name: "approval.decide",
      category: "approval",
      description: "Approve or reject a pending hash-bound approval (human workspace owner authority)",
      inputSchema: ApprovalDecideInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval decide",
      desktopChannel: "mvryks:approval:decide",
      mcpExposedByDefault: false
    }

export const approvalRevokeContract: CapabilityContract<typeof ApprovalRevokeInputSchema, typeof Approval> = {
      name: "approval.revoke",
      category: "approval",
      description: "Revoke an existing approval (human workspace owner authority)",
      inputSchema: ApprovalRevokeInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval revoke",
      mcpExposedByDefault: false
    }

