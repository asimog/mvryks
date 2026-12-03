import { createHash } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import type { ActorContext } from "../domain/models.ts"
import { makeId } from "../domain/ids.ts"
import { StorageError } from "../domain/errors.ts"
import { CapabilityExecutor } from "../capabilities/executor.ts"
import { DocumentService } from "../features/documents/public.ts"
import { ActorService } from "../features/actors/public.ts"
import { ApprovalService } from "./ApprovalService.ts"
import { AuditService } from "./AuditService.ts"
import { MaverickProcessManager } from "./MaverickProcessManager.ts"
import { MaverickSessionCoordinator } from "./MaverickSessionCoordinator.ts"
import { PolicyService } from "./PolicyService.ts"
import { ThreadService } from "../features/threads/public.ts"

export interface ApprovalInterruptRegistration {
  readonly interruptId: string
  readonly approvalId: string | null
  readonly runId: string | null
  readonly matterId: string | null
  readonly threadId: string | null
  readonly sessionId: string | null
}

export interface ApprovalDecisionContext {
  readonly approvalId: string
  readonly assignmentId: string | null
  readonly actorHandle: string | null
  readonly threadId: string | null
  readonly sessionId: string | null
  readonly interruptId: string | null
  readonly runId: string | null
  readonly capability: string | null
  readonly payload: unknown
  readonly channel: "direct" | "codemode"
}

export interface ApprovalDecisionOutcome {
  readonly assignmentId: string | null
  readonly threadId: string | null
  readonly sessionId: string | null
  readonly resumed: boolean
  readonly deferred: boolean
  readonly reinvoked: boolean
}

const deriveContentHash = (capability: string, payload: unknown): string => {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>
    if (typeof record.bytesBase64 === "string" && record.bytesBase64.length > 0) {
      return createHash("sha256").update(Buffer.from(record.bytesBase64, "base64")).digest("hex")
    }
    if (typeof record.newContent === "string") {
      return createHash("sha256").update(Buffer.from(record.newContent, "utf8")).digest("hex")
    }
    if (typeof record.content === "string") {
      return createHash("sha256").update(Buffer.from(record.content, "utf8")).digest("hex")
    }
    if (typeof record.expectedSha256 === "string" && record.expectedSha256.length > 0) {
      return record.expectedSha256
    }
    if (typeof record.expectedTargetSha256 === "string" && record.expectedTargetSha256.length > 0) {
      return record.expectedTargetSha256
    }
  }
  return createHash("sha256").update(JSON.stringify({ capability, payload })).digest("hex")
}

const payloadJson = (payload: unknown): string => {
  try {
    return JSON.stringify(payload ?? {})
  } catch {
    return "{}"
  }
}

export class AgentApprovalCoordinator extends Context.Service<
  AgentApprovalCoordinator,
  {
    readonly registerInterrupt: (input: {
      readonly assignment: TrustedAssignmentContext
      readonly capability: string
      readonly payload: unknown
      readonly channel: "direct" | "codemode"
      readonly action: string
      readonly subjectKind: string
      readonly subjectId: string
      readonly contentHash?: string
      readonly targetDocId?: string
      readonly targetVersion?: number
    }) => Effect.Effect<ApprovalInterruptRegistration, StorageError>
    readonly decisionContext: (
      actor: ActorContext,
      approvalId: string
    ) => Effect.Effect<ApprovalDecisionContext | null, StorageError>
    readonly afterDecision: (input: {
      readonly actor: ActorContext
      readonly approvalId: string
      readonly decision: "approved" | "rejected"
      readonly rationale?: string
    }) => Effect.Effect<ApprovalDecisionOutcome, StorageError>
  }
>()("mvryks/AgentApprovalCoordinator") {
  static readonly layer: Layer.Layer<
    AgentApprovalCoordinator,
    never,
    | ApprovalService
    | PolicyService
    | ActorService
    | ThreadService
    | DocumentService
    | AuditService
    | CapabilityExecutor
  > = Layer.effect(
    AgentApprovalCoordinator,
    Effect.gen(function*() {
      const approvals = yield* ApprovalService
      const policy = yield* PolicyService
      const actors = yield* ActorService
      const threads = yield* ThreadService
      const docs = yield* DocumentService
      const audit = yield* AuditService
      const executor = yield* CapabilityExecutor

      const threadSession = (actor: ActorContext, threadId: string | null) =>
        threadId === null
          ? Effect.succeed<string | null>(null)
          : threads.get(actor, threadId).pipe(
              Effect.map((thread) => thread.sessionId),
              Effect.orElseSucceed(() => null)
            )

      const registerInterrupt = Effect.fn("AgentApprovalCoordinator.registerInterrupt")(function*(input: {
        readonly assignment: TrustedAssignmentContext
        readonly capability: string
        readonly payload: unknown
        readonly channel: "direct" | "codemode"
        readonly action: string
        readonly subjectKind: string
        readonly subjectId: string
        readonly contentHash?: string
        readonly targetDocId?: string
        readonly targetVersion?: number
      }) {
        const actorOpt = yield* Effect.option(actors.resolveAssignmentActor(input.assignment.actorHandle))
        const actor = Option.isSome(actorOpt) ? actorOpt.value : null
        const threadId = input.assignment.threadId ?? null
        const sessionId = actor ? yield* threadSession(actor, threadId) : null
        let matterId: string | null = input.assignment.matterIds[0] ?? null
        let targetVersion: number | null = input.targetVersion ?? null
        const resolvedDocId =
          input.targetDocId ??
          (input.subjectKind === "Document" && input.subjectId.trim().length > 0 ? input.subjectId : null)
        if (actor && resolvedDocId !== null) {
          const history = yield* docs.getDocumentHistory(actor, resolvedDocId).pipe(Effect.option)
          if (Option.isSome(history)) {
            matterId = history.value.document.matterId
            targetVersion ??= history.value.versions[0]?.versionNo ?? null
          }
        }

        const interruptId = makeId("intr")
        const sessionCoordinatorOpt = yield* Effect.serviceOption(MaverickSessionCoordinator)
        const processManagerOpt = yield* Effect.serviceOption(MaverickProcessManager)
        const pausedRunId = Option.isSome(sessionCoordinatorOpt)
          ? yield* sessionCoordinatorOpt.value.pauseActiveRunForAssignment(input.assignment.assignmentId)
          : null
        const contentHash = input.contentHash ?? deriveContentHash(input.capability, input.payload)

        const approvalOpt = actor
          ? yield* Effect.option(
              approvals.requestApproval(actor, {
                assignmentId: input.assignment.assignmentId,
                workerId: input.assignment.workerId,
                matterId,
                resource: input.subjectKind,
                operation: input.action,
                targetDocId: resolvedDocId,
                targetVersion,
                contentHash,
                policyVersion: input.assignment.policyVersion,
                correlationId: input.assignment.correlationId,
                interruptId,
                runId: pausedRunId,
                capability: input.capability,
                payloadJson: payloadJson(input.payload),
                channel: input.channel,
                threadId
              })
            )
          : Option.none()
        const approvalId = Option.isSome(approvalOpt) ? approvalOpt.value.id : null

        if (Option.isSome(processManagerOpt)) {
          processManagerOpt.value.emitRuntimeEvent({
            type: "approval_required",
            interruptId,
            ...(approvalId !== null ? { approvalId } : {}),
            ...(pausedRunId !== null ? { runId: pausedRunId } : {}),
            ...(sessionId !== null ? { sessionId } : {}),
            capability: input.capability,
            action: input.action,
            subjectKind: input.subjectKind,
            subjectId: input.subjectId,
            reason: `Approval required for ${input.capability} (${input.action})`,
            assignmentId: input.assignment.assignmentId
          })
        }

        return {
          interruptId,
          approvalId,
          runId: pausedRunId,
          matterId,
          threadId,
          sessionId
        } satisfies ApprovalInterruptRegistration
      })

      const decisionContext = Effect.fn("AgentApprovalCoordinator.decisionContext")(function*(
        actor: ActorContext,
        approvalId: string
      ) {
        const approvalOpt = yield* Effect.option(approvals.getApproval(actor, approvalId))
        if (Option.isNone(approvalOpt)) return null
        const approval = approvalOpt.value
        const interruptOpt = yield* Effect.option(approvals.getInterruptContext(approvalId))
        const interrupt = Option.isSome(interruptOpt) ? interruptOpt.value : null

        const assignmentId = interrupt?.assignmentId ?? approval.assignmentId
        const assignmentOpt =
          assignmentId !== null
            ? yield* Effect.option(policy.resolveTrustedAssignment(assignmentId))
            : Option.none<TrustedAssignmentContext>()
        const assignment = Option.isSome(assignmentOpt) ? assignmentOpt.value : null
        const fallbackActorOpt = yield* Effect.option(actors.resolveActor(approval.actorId))
        const actorHandle =
          assignment?.actorHandle ?? (Option.isSome(fallbackActorOpt) ? fallbackActorOpt.value.handle : null)
        const threadId = interrupt?.threadId ?? approval.threadId ?? assignment?.threadId ?? null
        const sessionId = yield* threadSession(actor, threadId)

        return {
          approvalId,
          assignmentId,
          actorHandle,
          threadId,
          sessionId,
          interruptId: interrupt?.interruptId ?? null,
          runId: interrupt?.runId ?? null,
          capability: interrupt?.capability ?? null,
          payload: interrupt?.payload ?? {},
          channel: interrupt?.channel ?? "direct"
        } satisfies ApprovalDecisionContext
      })

      const afterDecision = Effect.fn("AgentApprovalCoordinator.afterDecision")(function*(input: {
        readonly actor: ActorContext
        readonly approvalId: string
        readonly decision: "approved" | "rejected"
        readonly rationale?: string
      }) {
        const context = yield* decisionContext(input.actor, input.approvalId)
        if (context === null || context.assignmentId === null) {
          return {
            assignmentId: context?.assignmentId ?? null,
            threadId: context?.threadId ?? null,
            sessionId: context?.sessionId ?? null,
            resumed: false,
            deferred: false,
            reinvoked: false
          } satisfies ApprovalDecisionOutcome
        }

        let reinvoked = false
        let continuationSummary = `Approval ${input.approvalId} was ${input.decision}.`
        if (input.decision === "approved" && context.capability !== null) {
          const assignmentOpt = yield* Effect.option(
            policy.resolveTrustedAssignment(context.assignmentId)
          )
          const basePayload =
            typeof context.payload === "object" && context.payload !== null && !Array.isArray(context.payload)
              ? (context.payload as Record<string, unknown>)
              : {}
          const reinvokeResult = yield* Effect.result(
            executor.execute(
              context.capability,
              context.actorHandle ?? input.actor.handle,
              { ...basePayload, approvalId: input.approvalId },
              {
                ...(Option.isSome(assignmentOpt) ? { assignment: assignmentOpt.value } : {}),
                channel: context.channel
              }
            )
          )
          reinvoked = reinvokeResult._tag === "Success"
          continuationSummary =
            reinvokeResult._tag === "Success"
              ? `Approval ${input.approvalId} approved; ${context.capability} re-executed automatically.`
              : `Approval ${input.approvalId} approved, but ${context.capability} failed on re-invocation: ${reinvokeResult.failure._tag}`
        } else if (input.decision === "rejected") {
          const reason = input.rationale ? ` (${input.rationale})` : ""
          continuationSummary = `Approval ${input.approvalId} for ${context.capability ?? "the protected action"} was rejected by the human owner${reason}. Do not retry.`
        }

        const sessionCoordinatorOpt = yield* Effect.serviceOption(MaverickSessionCoordinator)
        const processManagerOpt = yield* Effect.serviceOption(MaverickProcessManager)
        const resumeOutcome = Option.isSome(sessionCoordinatorOpt)
          ? yield* sessionCoordinatorOpt.value
              .resumeAssignmentRun(
                context.assignmentId,
                continuationSummary,
                context.sessionId ?? undefined
              )
              .pipe(Effect.orElseSucceed(() => ({ resumed: false, runId: null })))
          : { resumed: false, runId: null }
        const resumed = resumeOutcome.resumed
        const deferred = !resumed

        yield* audit.append({
          actorUserId: input.actor.userId,
          performerKind: input.actor.performerKind,
          action: resumed ? "approval.resume_completed" : "approval.resume_deferred",
          subjectKind: "Approval",
          subjectId: input.approvalId,
          assignmentId: context.assignmentId,
          detail: {
            approvalId: input.approvalId,
            decision: input.decision,
            rationale: input.rationale ?? null,
            threadId: context.threadId,
            sessionId: context.sessionId,
            runId: resumeOutcome.runId,
            reinvoked,
            continuationSummary
          }
        })

        if (Option.isSome(processManagerOpt)) {
          processManagerOpt.value.emitRuntimeEvent({
            type: "run_resumed",
            ...(context.interruptId !== null ? { interruptId: context.interruptId } : {}),
            ...(context.runId !== null ? { runId: context.runId } : {}),
            approvalId: input.approvalId,
            decision: input.decision,
            assignmentId: context.assignmentId,
            ...(context.sessionId !== null ? { sessionId: context.sessionId } : {})
          })
        }

        return {
          assignmentId: context.assignmentId,
          threadId: context.threadId,
          sessionId: context.sessionId,
          resumed,
          deferred,
          reinvoked
        } satisfies ApprovalDecisionOutcome
      })

      return AgentApprovalCoordinator.of({ registerInterrupt, decisionContext, afterDecision })
    })
  )
}
