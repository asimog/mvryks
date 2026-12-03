import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { codemodeRunStartContract, codemodeRunFinishContract } from "./contract.ts"
import * as Effect from "effect/Effect"
import { ValidationFailed } from "../../domain/errors.ts"
import { CodeModeService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(codemodeRunStartContract, ({ input, actor, assignment }) =>
      Effect.gen(function*() {
        const acting = requireActor(actor, "codemode.run.start")
        if (!assignment) {
          return yield* new ValidationFailed({
            field: "assignment",
            reason: "CodeMode run records require a host-issued assignment context"
          })
        }
        return yield* CodeModeService.use((s) =>
          s.startRun({
            actor: acting,
            assignment,
            runId: input.runId,
            scriptSha256: input.scriptSha256,
            ...(input.startedAt !== undefined ? { startedAt: input.startedAt } : {})
          })
        )
      })),
  defineExecutable(codemodeRunFinishContract, ({ input, actor, assignment }) =>
      Effect.gen(function*() {
        const acting = requireActor(actor, "codemode.run.finish")
        if (!assignment) {
          return yield* new ValidationFailed({
            field: "assignment",
            reason: "CodeMode run records require a host-issued assignment context"
          })
        }
        return yield* CodeModeService.use((s) =>
          s.finishRun({
            actor: acting,
            assignment,
            runId: input.runId,
            outcome: input.outcome,
            durationMs: input.durationMs,
            callCount: input.callCount,
            outputBytes: input.outputBytes,
            ...(input.errorTag !== undefined ? { errorTag: input.errorTag } : {})
          })
        )
      })),
]

