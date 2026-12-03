import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { jobsSubmitContract, jobsListContract, jobsGetContract, jobsCancelContract, jobsResultContract, jobsSubmitWorkerContract } from "./contract.ts"
import { JobService } from "./service.ts"
import { HeavyWorkerService } from "../../services/HeavyWorkerService.ts"
import * as Effect from "effect/Effect"
import { StorageError } from "../../domain/errors.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(jobsSubmitContract, ({ input, actor }) =>
      JobService.use((s) =>
        s.submit(requireActor(actor, "jobs.submit"), {
          kind: input.kind,
          documentId: input.documentId,
          ...(input.targetRelativePath !== undefined ? { targetRelativePath: input.targetRelativePath } : {})
        })
      )),
  defineExecutable(jobsListContract, ({ input, actor }) =>
      JobService.use((s) =>
        s.listJobs(requireActor(actor, "jobs.list"), {
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {})
        })
      )),
  defineExecutable(jobsGetContract, ({ input, actor }) => JobService.use((s) => s.getJob(requireActor(actor, "jobs.get"), input.jobId))),
  defineExecutable(jobsCancelContract, ({ input, actor }) => JobService.use((s) => s.cancelJob(requireActor(actor, "jobs.cancel"), input.jobId))),
  defineExecutable(jobsResultContract, ({ input, actor }) => JobService.use((s) => s.getJobResult(requireActor(actor, "jobs.result"), input.jobId))),
  defineExecutable(jobsSubmitWorkerContract, ({ input, actor }) =>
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
      )),
]

