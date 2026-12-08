/** Capability descriptors owned by the review-tables feature. */
import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { ReviewTableAddRowInputSchema, ReviewTableCreateInputSchema, ReviewTableIdInputSchema, ReviewTableListInputSchema, ReviewTableUpdateRowInputSchema } from "./schemas.ts"

export const reviewTableCreateContract: CapabilityContract<
  typeof ReviewTableCreateInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "reviewTable.create",
  category: "reviewTable",
  description: "Create a shared review table linked to a matter with source provenance",
  inputSchema: ReviewTableCreateInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks review-table create",
  desktopChannel: "mvryks:reviewTable:create",
  mcpExposedByDefault: false
}

export const reviewTableListContract: CapabilityContract<
  typeof ReviewTableListInputSchema,
  typeof GenericArrayOutputSchema
> = {
  name: "reviewTable.list",
  category: "reviewTable",
  description: "List review tables for a matter or across visible matters",
  inputSchema: ReviewTableListInputSchema,
  outputSchema: GenericArrayOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks review-table list",
  desktopChannel: "mvryks:reviewTable:list",
  mcpExposedByDefault: false
}

export const reviewTableGetContract: CapabilityContract<
  typeof ReviewTableIdInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "reviewTable.get",
  category: "reviewTable",
  description: "Get a review table with all rows, provenance, comments, and review status",
  inputSchema: ReviewTableIdInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks review-table get",
  desktopChannel: "mvryks:reviewTable:get",
  mcpExposedByDefault: false
}

export const reviewTableAddRowContract: CapabilityContract<
  typeof ReviewTableAddRowInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "reviewTable.addRow",
  category: "reviewTable",
  description: "Add a row; agent-generated rows must include source provenance",
  inputSchema: ReviewTableAddRowInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks review-table add-row",
  desktopChannel: "mvryks:reviewTable:addRow",
  mcpExposedByDefault: false
}

export const reviewTableUpdateRowContract: CapabilityContract<
  typeof ReviewTableUpdateRowInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "reviewTable.updateRow",
  category: "reviewTable",
  description: "Update row cells, review status, assignment, comments, or confidence",
  inputSchema: ReviewTableUpdateRowInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks review-table update-row",
  desktopChannel: "mvryks:reviewTable:updateRow",
  mcpExposedByDefault: false
}

export const reviewTableApproveContract: CapabilityContract<
  typeof ReviewTableIdInputSchema,
  typeof GenericRecordOutputSchema
> = {
  name: "reviewTable.approve",
  category: "reviewTable",
  description: "Approve a review table as a human matter authority",
  inputSchema: ReviewTableIdInputSchema,
  outputSchema: GenericRecordOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks review-table approve",
  desktopChannel: "mvryks:reviewTable:approve",
  mcpExposedByDefault: false
}

export const capabilityNamespaces = ["reviewTable"] as const
