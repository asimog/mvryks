/** Generated capability domain: Supervised heavy worker jobs (Stage 16). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { JobsSubmitWorkerInputSchema } from "../schemas.ts";
import { JobRecord } from "../../domain/models.ts";
import { JobService } from "../../services/JobService.ts";
import { HeavyWorkerService } from "../../services/HeavyWorkerService.ts";
import * as Effect from "effect/Effect";
import { StorageError } from "../../domain/errors.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Supervised heavy worker jobs (Stage 16)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "jobs.submitWorker",
      category: "jobs",
      description: "Run crash-prone OCR/conversion-style work in an isolated child process recorded as a job",
      inputSchema: JobsSubmitWorkerInputSchema,
      outputSchema: JobRecord,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "job",
      supportsCancellation: true,
      cliAlias: "mvryks call jobs.submitWorker",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      JobService.use((jobs) =>
        HeavyWorkerService.use((heavy) =>
          jobs.submit(requireActor(actor, "jobs.submitWorker"), {
            kind: `worker.${input.kind}`,
            run: heavy
              .run({
                kind: input.kind,
                ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {})
              })
              .pipe(
                Effect.filterOrFail(
                  (result) => result.exitCode === 0 && !result.timedOut,
                  (result) =>
                    new StorageError({
                      operation: "HeavyWorkerService.run",
                      detail: result.timedOut
                        ? `Worker timed out after ${input.timeoutMs ?? 10_000}ms`
                        : `Worker exited with code ${result.exitCode ?? "null"}: ${result.stderr}`
                    })
                )
              )
          })
        )
      )
  )



];
