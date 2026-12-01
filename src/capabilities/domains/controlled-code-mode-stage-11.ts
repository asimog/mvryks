/** Generated capability domain: Controlled Code Mode (Stage 11). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { CodemodeRunStartInputSchema, CodemodeRunOutputSchema, CodemodeRunFinishInputSchema } from "../schemas.ts";
import * as Effect from "effect/Effect";
import { ValidationFailed } from "../../domain/errors.ts";
import { CodeModeService } from "../../services/CodeModeService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Controlled Code Mode (Stage 11)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "codemode.run.start",
      category: "codemode",
      description: "Record the start of a CodeMode script execution for correlated audit",
      inputSchema: CodemodeRunStartInputSchema,
      outputSchema: CodemodeRunOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks codemode run start",
      mcpExposedByDefault: false
    },
    ({ input, actor, assignment }) =>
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
      })
  ),
  defineExecutable(
    {
      name: "codemode.run.finish",
      category: "codemode",
      description: "Record the outcome of a CodeMode script execution (ok, error, timeout, cancelled)",
      inputSchema: CodemodeRunFinishInputSchema,
      outputSchema: CodemodeRunOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks codemode run finish",
      mcpExposedByDefault: false
    },
    ({ input, actor, assignment }) =>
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
      })
  ),





];
