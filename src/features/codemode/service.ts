import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type { TrustedAssignmentContext } from "../../domain/assignment.ts"
import { StorageError, ValidationFailed } from "../../domain/errors.ts"
import type { ActorContext, CodemodeRunOutcome } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"

export interface CodemodeRunStartInput {
  readonly actor: ActorContext
  readonly assignment: TrustedAssignmentContext
  readonly runId: string
  readonly scriptSha256: string
  readonly startedAt?: string
}

export interface CodemodeRunFinishInput {
  readonly actor: ActorContext
  readonly assignment: TrustedAssignmentContext
  readonly runId: string
  readonly outcome: CodemodeRunOutcome
  readonly durationMs: number
  readonly callCount: number
  readonly outputBytes: number
  readonly errorTag?: string
}

export interface CodemodeRunRecord {
  readonly runId: string
  readonly status: "running" | "finished"
  readonly outcome?: CodemodeRunOutcome
  readonly recordedAt: string
}

const RUN_BUDGET_WINDOW_MS = 60_000
const RUN_BUDGET_PER_WINDOW = 60

interface ActiveRun {
  readonly assignmentId: string
  readonly startedAtMs: number
}

export class CodeModeService extends Context.Service<
  CodeModeService,
  {
    readonly startRun: (
      input: CodemodeRunStartInput
    ) => Effect.Effect<CodemodeRunRecord, ValidationFailed | StorageError>
    readonly finishRun: (
      input: CodemodeRunFinishInput
    ) => Effect.Effect<CodemodeRunRecord, ValidationFailed | StorageError>
  }
>()("mvryks/CodeModeService") {
  static readonly layer: Layer.Layer<CodeModeService, never, AuditService> = Layer.effect(
    CodeModeService,
    Effect.gen(function*() {
      const audit = yield* AuditService
      const activeRuns = new Map<string, ActiveRun>()
      const starts = new Map<string, Array<number>>()

      const record = (input: { runId: string; status: "running" | "finished"; outcome?: CodemodeRunOutcome }): CodemodeRunRecord => ({
        runId: input.runId,
        status: input.status,
        ...(input.outcome !== undefined ? { outcome: input.outcome } : {}),
        recordedAt: new Date().toISOString()
      })

      const startRun = Effect.fn("CodeModeService.startRun")(function*(input: CodemodeRunStartInput) {
        const runId = input.runId.trim()
        const scriptSha256 = input.scriptSha256.trim()
        if (!/^[A-Za-z0-9_.:-]{4,128}$/.test(runId)) {
          return yield* new ValidationFailed({
            field: "runId",
            reason: "runId must be 4-128 characters of [A-Za-z0-9_.:-]"
          })
        }
        if (!/^[0-9a-f]{64}$/i.test(scriptSha256)) {
          return yield* new ValidationFailed({
            field: "scriptSha256",
            reason: "scriptSha256 must be a 64-character hexadecimal SHA-256 digest"
          })
        }
        if (activeRuns.has(runId)) {
          return yield* new ValidationFailed({
            field: "runId",
            reason: `CodeMode run "${runId}" is already active`
          })
        }

        const now = Date.now()
        const history = (starts.get(input.assignment.assignmentId) ?? []).filter(
          (at) => now - at < RUN_BUDGET_WINDOW_MS
        )
        if (history.length >= RUN_BUDGET_PER_WINDOW) {
          yield* Effect.ignore(
            audit.append({
              actorUserId: input.actor.userId,
              performerKind: input.actor.performerKind,
              action: "codemode.run.rejected",
              subjectKind: "CodeModeRun",
              subjectId: runId,
              correlationId: input.assignment.correlationId,
              assignmentId: input.assignment.assignmentId,
              workerId: input.assignment.workerId,
              policyVersion: input.assignment.policyVersion,
              detail: { reason: "run_budget_exceeded", windowMs: RUN_BUDGET_WINDOW_MS }
            })
          )
          return yield* new ValidationFailed({
            field: "runId",
            reason: `CodeMode run budget exceeded for assignment "${input.assignment.assignmentId}" (${RUN_BUDGET_PER_WINDOW} runs/minute)`
          })
        }
        history.push(now)
        starts.set(input.assignment.assignmentId, history)
        activeRuns.set(runId, {
          assignmentId: input.assignment.assignmentId,
          startedAtMs: now
        })

        yield* audit
          .append({
            actorUserId: input.actor.userId,
            performerKind: input.actor.performerKind,
            action: "codemode.run.started",
            subjectKind: "CodeModeRun",
            subjectId: runId,
            correlationId: input.assignment.correlationId,
            assignmentId: input.assignment.assignmentId,
            workerId: input.assignment.workerId,
            policyVersion: input.assignment.policyVersion,
            detail: {
              runId,
              scriptSha256,
              startedAt: input.startedAt ?? new Date(now).toISOString()
            }
          })
          .pipe(Effect.mapError((err) => err as StorageError))

        return record({ runId, status: "running" })
      })

      const finishRun = Effect.fn("CodeModeService.finishRun")(function*(input: CodemodeRunFinishInput) {
        const runId = input.runId.trim()
        const active = activeRuns.get(runId)
        if (!active || active.assignmentId !== input.assignment.assignmentId) {
          return yield* new ValidationFailed({
            field: "runId",
            reason: `CodeMode run "${runId}" is not active for assignment "${input.assignment.assignmentId}"`
          })
        }
        if (!Number.isFinite(input.durationMs) || input.durationMs < 0) {
          return yield* new ValidationFailed({ field: "durationMs", reason: "durationMs must be >= 0" })
        }
        if (!Number.isFinite(input.callCount) || input.callCount < 0) {
          return yield* new ValidationFailed({ field: "callCount", reason: "callCount must be >= 0" })
        }
        if (!Number.isFinite(input.outputBytes) || input.outputBytes < 0) {
          return yield* new ValidationFailed({ field: "outputBytes", reason: "outputBytes must be >= 0" })
        }

        activeRuns.delete(runId)
        yield* audit
          .append({
            actorUserId: input.actor.userId,
            performerKind: input.actor.performerKind,
            action: "codemode.run.finished",
            subjectKind: "CodeModeRun",
            subjectId: runId,
            correlationId: input.assignment.correlationId,
            assignmentId: input.assignment.assignmentId,
            workerId: input.assignment.workerId,
            policyVersion: input.assignment.policyVersion,
            detail: {
              runId,
              outcome: input.outcome,
              durationMs: input.durationMs,
              callCount: input.callCount,
              outputBytes: input.outputBytes,
              ...(input.errorTag !== undefined ? { errorTag: input.errorTag } : {})
            }
          })
          .pipe(Effect.mapError((err) => err as StorageError))

        return record({ runId, status: "finished", outcome: input.outcome })
      })

      return CodeModeService.of({ startRun, finishRun })
    })
  )
}
