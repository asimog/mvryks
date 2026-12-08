/** Capability descriptors owned by the verification feature. */
import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { VerificationDecideInputSchema, VerificationDetailOutputSchema, VerificationGetInputSchema, VerificationListInputSchema, VerificationListOutputSchema, VerificationRecord, VerificationRequestInputSchema, VerificationSubmitEvidenceInputSchema } from "./schemas.ts"

export const verificationRequestContract: CapabilityContract<
  typeof VerificationRequestInputSchema,
  typeof VerificationRecord
> = {
  name: "verification.request",
  category: "verification",
  description: "Create an unverified verification record for a matter claim, document, or artifact",
  inputSchema: VerificationRequestInputSchema,
  outputSchema: VerificationRecord,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks verification request",
  desktopChannel: "mvryks:verification:request",
  mcpExposedByDefault: true
}

export const verificationSubmitEvidenceContract: CapabilityContract<
  typeof VerificationSubmitEvidenceInputSchema,
  typeof VerificationDetailOutputSchema
> = {
  name: "verification.submitEvidence",
  category: "verification",
  description: "Submit hash-validated and provenance-bound evidence to advance a verification record into review",
  inputSchema: VerificationSubmitEvidenceInputSchema,
  outputSchema: VerificationDetailOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks verification submit-evidence",
  desktopChannel: "mvryks:verification:submitEvidence",
  mcpExposedByDefault: true
}

export const verificationDecideContract: CapabilityContract<
  typeof VerificationDecideInputSchema,
  typeof VerificationDetailOutputSchema
> = {
  name: "verification.decide",
  category: "verification",
  description: "Decide an in-review verification record (verified, rejected, or needs_more_evidence; human matter authority)",
  inputSchema: VerificationDecideInputSchema,
  outputSchema: VerificationDetailOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "FileConflict", "StorageError"],
  permissions: { actorRequired: true, authority: "matter_authority", delegation: "human_delegate", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks verification decide",
  desktopChannel: "mvryks:verification:decide",
  mcpExposedByDefault: false
}

export const verificationListContract: CapabilityContract<
  typeof VerificationListInputSchema,
  typeof VerificationListOutputSchema
> = {
  name: "verification.list",
  category: "verification",
  description: "List verification records visible to the actor with optional matter and status filters",
  inputSchema: VerificationListInputSchema,
  outputSchema: VerificationListOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks verification list",
  desktopChannel: "mvryks:verification:list",
  mcpExposedByDefault: true
}

export const verificationGetContract: CapabilityContract<
  typeof VerificationGetInputSchema,
  typeof VerificationDetailOutputSchema
> = {
  name: "verification.get",
  category: "verification",
  description: "Get a verification record along with its submitted evidence and checks",
  inputSchema: VerificationGetInputSchema,
  outputSchema: VerificationDetailOutputSchema,
  errorTags: ["NotFound", "Unauthorized", "StorageError"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  cliAlias: "mvryks verification get",
  desktopChannel: "mvryks:verification:get",
  mcpExposedByDefault: true
}

export const capabilityNamespaces = ["verification"] as const
