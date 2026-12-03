import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { approvalRequestContract, approvalListContract, approvalDecideContract, approvalRevokeContract } from "./contract.ts"
import * as Effect from "effect/Effect"
import { AgentApprovalCoordinator } from "../../services/AgentApprovalCoordinator.ts"
import { ApprovalService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(approvalRequestContract, ({ input, actor, assignment }) =>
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
      )),
  defineExecutable(approvalListContract, ({ input, actor }) =>
      ApprovalService.use((s) =>
        s.listApprovals(requireActor(actor, "approval.list"), {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {})
        })
      )),
  defineExecutable(approvalDecideContract, ({ input, actor }) =>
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
      })),
  defineExecutable(approvalRevokeContract, ({ input, actor }) =>
      ApprovalService.use((s) =>
        s.revokeApproval(requireActor(actor, "approval.revoke"), input.approvalId, input.rationale)
      )),
]

