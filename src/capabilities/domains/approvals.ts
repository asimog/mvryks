/** Generated capability domain: Approvals. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { ApprovalRequestInputSchema, ApprovalListInputSchema, ApprovalListOutputSchema, ApprovalDecideInputSchema, ApprovalRevokeInputSchema } from "../schemas.ts";
import { Approval } from "../../domain/models.ts";
import * as Effect from "effect/Effect";
import { AgentApprovalCoordinator } from "../../services/AgentApprovalCoordinator.ts";
import { ApprovalService } from "../../services/ApprovalService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Approvals
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "approval.request",
      category: "approval",
      description: "Request a hash-bound human approval for a protected action",
      inputSchema: ApprovalRequestInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval request",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      ApprovalService.use((s) =>
        s.requestApproval(requireActor(actor, "approval.request"), {
          assignmentId: assignment?.assignmentId ?? null,
          workerId: assignment?.workerId ?? null,
          matterId: input.matterId ?? null,
          resource: input.resource,
          operation: input.operation,
          targetDocId: input.targetDocId ?? null,
          targetVersion: input.targetVersion ?? null,
          contentHash: input.contentHash,
          policyVersion: assignment?.policyVersion ?? "v1",
          expiresAt: input.expiresAt ?? null,
          correlationId: assignment?.correlationId ?? null,
          threadId: input.threadId ?? assignment?.threadId ?? null
        })
      )
  ),
  defineExecutable(
    {
      name: "approval.list",
      category: "approval",
      description: "List hash-bound approval requests",
      inputSchema: ApprovalListInputSchema,
      outputSchema: ApprovalListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval list",
      desktopChannel: "mvryks:approval:list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      ApprovalService.use((s) =>
        s.listApprovals(requireActor(actor, "approval.list"), {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "approval.decide",
      category: "approval",
      description: "Approve or reject a pending hash-bound approval (human owner only)",
      inputSchema: ApprovalDecideInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval decide",
      desktopChannel: "mvryks:approval:decide",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      Effect.gen(function*() {
        const approvals = yield* ApprovalService
        const coordinator = yield* AgentApprovalCoordinator
        const decidedActor = requireActor(actor, "approval.decide")
        const decided = yield* approvals.decideApproval(decidedActor, {
          approvalId: input.approvalId,
          decision: input.decision,
          ...(input.rationale !== undefined ? { rationale: input.rationale } : {})
        })
        yield* coordinator.afterDecision({
          actor: decidedActor,
          approvalId: decided.id,
          decision: input.decision,
          ...(input.rationale !== undefined ? { rationale: input.rationale } : {})
        })
        return decided
      })
  ),
  defineExecutable(
    {
      name: "approval.revoke",
      category: "approval",
      description: "Revoke an existing approval (human owner only)",
      inputSchema: ApprovalRevokeInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks approval revoke",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ApprovalService.use((s) =>
        s.revokeApproval(requireActor(actor, "approval.revoke"), input.approvalId, input.rationale)
      )
  ),





];
