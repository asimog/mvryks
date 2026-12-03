import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import type { DomainError } from "../../domain/errors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { asJobId, asMatterId, asUserId, makeId } from "../../domain/ids.ts"
import type { ActorContext, JobRecord, JobStatus } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"
import { DocumentService } from "../documents/public.ts"

export type SubmitJobInput =
  | {
      readonly kind: "document.exportPdf"
      readonly documentId: string
      readonly targetRelativePath?: string
    }
  | {
      readonly kind: string
      readonly matterId?: string
      readonly run: Effect.Effect<unknown, DomainError>
    }

export interface ListJobsFilter {
  readonly matterId?: string
  readonly status?: JobStatus
  readonly limit?: number
}

export interface JobResultBundle {
  readonly job: JobRecord
  readonly result: unknown
}

interface JobRow {
  readonly id: string
  readonly kind: string
  readonly matter_id: string | null
  readonly actor_user_id: string
  readonly status: JobStatus
  readonly progress: number
  readonly result_json: string | null
  readonly error_message: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapJob = (row: JobRow): JobRecord => ({
  id: asJobId(row.id),
  kind: row.kind,
  matterId: row.matter_id === null ? null : asMatterId(row.matter_id),
  actorUserId: asUserId(row.actor_user_id),
  status: row.status,
  progress: row.progress,
  resultJson: row.result_json,
  errorMessage: row.error_message,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class JobService extends Context.Service<
  JobService,
  {
    readonly submit: (
      actor: ActorContext,
      input: SubmitJobInput
    ) => Effect.Effect<JobRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly getJob: (
      actor: ActorContext,
      jobId: string
    ) => Effect.Effect<JobRecord, NotFound | Unauthorized | StorageError>
    readonly listJobs: (
      actor: ActorContext,
      filter?: ListJobsFilter
    ) => Effect.Effect<ReadonlyArray<JobRecord>, NotFound | Unauthorized | StorageError>
    readonly getJobResult: (
      actor: ActorContext,
      jobId: string
    ) => Effect.Effect<JobResultBundle, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly awaitJob: (
      actor: ActorContext,
      jobId: string
    ) => Effect.Effect<JobRecord, NotFound | Unauthorized | StorageError>
    readonly cancelJob: (
      actor: ActorContext,
      jobId: string
    ) => Effect.Effect<JobRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly subscribe: (listener: (job: JobRecord) => void) => () => void
  }
>()("mvryks/JobService") {
  static readonly layer: Layer.Layer<
    JobService,
    never,
    SqlClient.SqlClient | AuditService | DocumentService
  > = Layer.effect(
    JobService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const docs = yield* DocumentService
      const scope = yield* Effect.scope
      const activeFibers = new Map<string, Fiber.Fiber<void, never>>()
      const listeners = new Set<(job: JobRecord) => void>()

      const emitJob = (job: JobRecord) => {
        for (const listener of listeners) {
          try {
            listener(job)
          } catch {
            // Listener failures must never disrupt job coordination
          }
        }
      }

      const findJobRow = (jobId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<JobRow>`
            SELECT id, kind, matter_id, actor_user_id, status, progress, result_json, error_message, created_at, updated_at
            FROM jobs
            WHERE id = ${jobId}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("JobService.findJob")))
          const row = rows[0]
          if (!row) {
            return yield* new NotFound({ entity: "Job", id: jobId })
          }
          return row
        })

      const requireJobAccess = (actor: ActorContext, row: JobRow, action: string) =>
        Effect.gen(function*() {
          if (actor.role === "owner" || row.actor_user_id === actor.userId) {
            return mapJob(row)
          }
          if (row.matter_id !== null) {
            const assigned = yield* sql<{ readonly user_id: string }>`
              SELECT user_id
              FROM matter_assignments
              WHERE matter_id = ${row.matter_id} AND user_id = ${actor.userId}
              LIMIT 1
            `.pipe(Effect.mapError(toStorageError("JobService.checkAssignment")))
            if (assigned.length > 0) {
              return mapJob(row)
            }
          }
          return yield* new Unauthorized({
            actorId: actor.userId,
            action,
            reason: `User "${actor.handle}" is not authorized to access job "${row.id}"`
          })
        })

      const submit = Effect.fn("JobService.submit")(function*(
        actor: ActorContext,
        input: SubmitJobInput
      ) {
        const kind = input.kind.trim()
        if (!kind) {
          return yield* new ValidationFailed({ field: "kind", reason: "Job kind is required" })
        }

        let matterId: string | null = null
        let work: Effect.Effect<unknown, DomainError>

        if ("run" in input) {
          if (input.matterId !== undefined) {
            const matter = yield* requireMatterAccess(sql, actor, input.matterId, "job.submit")
            matterId = matter.id
          }
          work = input.run
        } else {
          const history = yield* docs.getDocumentHistory(actor, input.documentId)
          matterId = history.document.matterId
          work = docs.exportDocumentPdf(actor, {
            documentId: input.documentId,
            ...(input.targetRelativePath !== undefined ? { targetRelativePath: input.targetRelativePath } : {})
          })
        }

        const jobId = makeId("job")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO jobs (
                  id, kind, matter_id, actor_user_id, status, progress, result_json, error_message, created_at, updated_at
                ) VALUES (
                  ${jobId}, ${kind}, ${matterId}, ${actor.userId}, 'queued', 0, NULL, NULL, ${now}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId,
                action: "job.submitted",
                subjectKind: "Job",
                subjectId: jobId,
                detail: { kind }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("JobService.submit.tx")(err)
            )
          )

        const fiberEffect = Effect.uninterruptibleMask((restore) =>
          Effect.gen(function*() {
            const startNow = new Date().toISOString()
            yield* sql`
              UPDATE jobs
              SET status = 'running', progress = 10, updated_at = ${startNow}
              WHERE id = ${jobId} AND status = 'queued'
            `.pipe(
              Effect.andThen(
                Effect.sync(() =>
                  emitJob({
                    id: asJobId(jobId),
                    kind,
                    matterId: matterId === null ? null : asMatterId(matterId),
                    actorUserId: actor.userId,
                    status: "running",
                    progress: 10,
                    resultJson: null,
                    errorMessage: null,
                    createdAt: now,
                    updatedAt: startNow
                  })
                )
              ),
              Effect.ignore
            )

            const exit = yield* Effect.exit(restore(work))
            const endNow = new Date().toISOString()

            if (Exit.isSuccess(exit)) {
              const resultJson = JSON.stringify(exit.value ?? null)
              yield* sql
                .withTransaction(
                  Effect.gen(function*() {
                    const current = yield* sql<{ readonly status: JobStatus }>`
                      SELECT status FROM jobs WHERE id = ${jobId} LIMIT 1
                    `
                    if (current[0]?.status === "cancelled") return
                    yield* sql`
                      UPDATE jobs
                      SET status = 'succeeded', progress = 100, result_json = ${resultJson}, updated_at = ${endNow}
                      WHERE id = ${jobId}
                    `
                    yield* audit.append({
                      actorUserId: actor.userId,
                      performerKind: actor.performerKind,
                      matterId,
                      action: "job.succeeded",
                      subjectKind: "Job",
                      subjectId: jobId,
                      detail: { kind }
                    })
                    emitJob({
                      id: asJobId(jobId),
                      kind,
                      matterId: matterId === null ? null : asMatterId(matterId),
                      actorUserId: actor.userId,
                      status: "succeeded",
                      progress: 100,
                      resultJson,
                      errorMessage: null,
                      createdAt: now,
                      updatedAt: endNow
                    })
                  })
                )
                .pipe(Effect.ignore)
            } else if (Cause.hasInterruptsOnly(exit.cause)) {
              yield* sql
                .withTransaction(
                  Effect.gen(function*() {
                    const current = yield* sql<{ readonly status: JobStatus }>`
                      SELECT status FROM jobs WHERE id = ${jobId} LIMIT 1
                    `
                    if (current[0]?.status === "cancelled") return
                    yield* sql`
                      UPDATE jobs
                      SET status = 'cancelled', error_message = 'Job cancelled', updated_at = ${endNow}
                      WHERE id = ${jobId} AND status IN ('queued', 'running')
                    `
                    yield* audit.append({
                      actorUserId: actor.userId,
                      performerKind: actor.performerKind,
                      matterId,
                      action: "job.cancelled",
                      subjectKind: "Job",
                      subjectId: jobId,
                      detail: { kind }
                    })
                    emitJob({
                      id: asJobId(jobId),
                      kind,
                      matterId: matterId === null ? null : asMatterId(matterId),
                      actorUserId: actor.userId,
                      status: "cancelled",
                      progress: 10,
                      resultJson: null,
                      errorMessage: "Job cancelled",
                      createdAt: now,
                      updatedAt: endNow
                    })
                  })
                )
                .pipe(Effect.ignore)
            } else {
              const maybeErr = Cause.findErrorOption(exit.cause)
              const errMsg = (
                Option.isSome(maybeErr)
                  ? `${maybeErr.value._tag}: ${JSON.stringify(maybeErr.value)}`
                  : Cause.pretty(exit.cause)
              ).slice(0, 2000)
              yield* sql
                .withTransaction(
                  Effect.gen(function*() {
                    const current = yield* sql<{ readonly status: JobStatus }>`
                      SELECT status FROM jobs WHERE id = ${jobId} LIMIT 1
                    `
                    if (current[0]?.status === "cancelled") return
                    yield* sql`
                      UPDATE jobs
                      SET status = 'failed', error_message = ${errMsg}, updated_at = ${endNow}
                      WHERE id = ${jobId}
                    `
                    yield* audit.append({
                      actorUserId: actor.userId,
                      performerKind: actor.performerKind,
                      matterId,
                      action: "job.failed",
                      subjectKind: "Job",
                      subjectId: jobId,
                      detail: { kind, error: errMsg }
                    })
                    emitJob({
                      id: asJobId(jobId),
                      kind,
                      matterId: matterId === null ? null : asMatterId(matterId),
                      actorUserId: actor.userId,
                      status: "failed",
                      progress: 10,
                      resultJson: null,
                      errorMessage: errMsg,
                      createdAt: now,
                      updatedAt: endNow
                    })
                  })
                )
                .pipe(Effect.ignore)
            }
          }).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                activeFibers.delete(jobId)
              })
            )
          )
        )

        const queuedJob: JobRecord = {
          id: asJobId(jobId),
          kind,
          matterId: matterId === null ? null : asMatterId(matterId),
          actorUserId: actor.userId,
          status: "queued" as const,
          progress: 0,
          resultJson: null,
          errorMessage: null,
          createdAt: now,
          updatedAt: now
        }
        emitJob(queuedJob)

        const fiber = yield* Effect.forkIn(fiberEffect, scope)
        activeFibers.set(jobId, fiber)

        return queuedJob
      })

      const getJob = Effect.fn("JobService.getJob")(function*(actor: ActorContext, jobId: string) {
        const row = yield* findJobRow(jobId)
        return yield* requireJobAccess(actor, row, "job.get")
      })

      const listJobs = Effect.fn("JobService.listJobs")(function*(
        actor: ActorContext,
        filter?: ListJobsFilter
      ) {
        const limit = Math.max(1, Math.min(filter?.limit ?? 50, 200))
        if (filter?.matterId !== undefined) {
          const matter = yield* requireMatterAccess(sql, actor, filter.matterId, "job.list")
          const rows =
            filter.status !== undefined
              ? yield* sql<JobRow>`
                  SELECT id, kind, matter_id, actor_user_id, status, progress, result_json, error_message, created_at, updated_at
                  FROM jobs
                  WHERE matter_id = ${matter.id} AND status = ${filter.status}
                  ORDER BY updated_at DESC
                  LIMIT ${limit}
                `.pipe(Effect.mapError(toStorageError("JobService.listJobs.matterStatus")))
              : yield* sql<JobRow>`
                  SELECT id, kind, matter_id, actor_user_id, status, progress, result_json, error_message, created_at, updated_at
                  FROM jobs
                  WHERE matter_id = ${matter.id}
                  ORDER BY updated_at DESC
                  LIMIT ${limit}
                `.pipe(Effect.mapError(toStorageError("JobService.listJobs.matter")))
          return rows.map(mapJob)
        }

        const rows =
          actor.role === "owner"
            ? filter?.status !== undefined
              ? yield* sql<JobRow>`
                  SELECT id, kind, matter_id, actor_user_id, status, progress, result_json, error_message, created_at, updated_at
                  FROM jobs
                  WHERE status = ${filter.status}
                  ORDER BY updated_at DESC
                  LIMIT ${limit}
                `.pipe(Effect.mapError(toStorageError("JobService.listJobs.ownerStatus")))
              : yield* sql<JobRow>`
                  SELECT id, kind, matter_id, actor_user_id, status, progress, result_json, error_message, created_at, updated_at
                  FROM jobs
                  ORDER BY updated_at DESC
                  LIMIT ${limit}
                `.pipe(Effect.mapError(toStorageError("JobService.listJobs.owner")))
            : filter?.status !== undefined
              ? yield* sql<JobRow>`
                  SELECT j.id, j.kind, j.matter_id, j.actor_user_id, j.status, j.progress, j.result_json, j.error_message, j.created_at, j.updated_at
                  FROM jobs j
                  WHERE j.status = ${filter.status}
                    AND (
                      j.actor_user_id = ${actor.userId}
                      OR EXISTS (
                        SELECT 1 FROM matter_assignments ma
                        WHERE ma.matter_id = j.matter_id AND ma.user_id = ${actor.userId}
                      )
                    )
                  ORDER BY j.updated_at DESC
                  LIMIT ${limit}
                `.pipe(Effect.mapError(toStorageError("JobService.listJobs.staffStatus")))
              : yield* sql<JobRow>`
                  SELECT j.id, j.kind, j.matter_id, j.actor_user_id, j.status, j.progress, j.result_json, j.error_message, j.created_at, j.updated_at
                  FROM jobs j
                  WHERE j.actor_user_id = ${actor.userId}
                    OR EXISTS (
                      SELECT 1 FROM matter_assignments ma
                      WHERE ma.matter_id = j.matter_id AND ma.user_id = ${actor.userId}
                    )
                  ORDER BY j.updated_at DESC
                  LIMIT ${limit}
                `.pipe(Effect.mapError(toStorageError("JobService.listJobs.staff")))

        return rows.map(mapJob)
      })

      const getJobResult = Effect.fn("JobService.getJobResult")(function*(
        actor: ActorContext,
        jobId: string
      ) {
        const job = yield* getJob(actor, jobId)
        if (job.status !== "succeeded") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Job "${job.id}" is in status "${job.status}" and has no result`
          })
        }
        let parsed: unknown = null
        if (job.resultJson !== null) {
          parsed = yield* Effect.try({
            try: () => JSON.parse(job.resultJson!) as unknown,
            catch: (err) =>
              new StorageError({
                operation: "JobService.getJobResult.parse",
                detail: err instanceof Error ? err.message : String(err)
              })
          })
        }
        return { job, result: parsed }
      })

      const awaitJob = Effect.fn("JobService.awaitJob")(function*(actor: ActorContext, jobId: string) {
        yield* getJob(actor, jobId)
        const fiber = activeFibers.get(jobId)
        if (fiber) {
          yield* Fiber.await(fiber)
        }
        return yield* getJob(actor, jobId)
      })

      const cancelJob = Effect.fn("JobService.cancelJob")(function*(actor: ActorContext, jobId: string) {
        const row = yield* findJobRow(jobId)
        const job = yield* requireJobAccess(actor, row, "job.cancel")
        if (actor.role !== "owner" && job.actorUserId !== actor.userId) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "job.cancel",
            reason: "Only the job submitter or workspace owner may cancel this job"
          })
        }

        if (job.status === "succeeded" || job.status === "failed") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Cannot cancel job in status "${job.status}"`
          })
        }
        if (job.status === "cancelled") {
          return job
        }

        const fiber = activeFibers.get(jobId)
        if (fiber) {
          yield* Fiber.interrupt(fiber)
        } else {
          const now = new Date().toISOString()
          yield* sql
            .withTransaction(
              Effect.gen(function*() {
                yield* sql`
                  UPDATE jobs
                  SET status = 'cancelled', error_message = 'Job cancelled', updated_at = ${now}
                  WHERE id = ${jobId} AND status IN ('queued', 'running')
                `
                yield* audit.append({
                  actorUserId: actor.userId,
                  performerKind: actor.performerKind,
                  matterId: job.matterId,
                  action: "job.cancelled",
                  subjectKind: "Job",
                  subjectId: jobId,
                  detail: { kind: job.kind }
                })
              })
            )
            .pipe(
              Effect.mapError((err) =>
                err instanceof StorageError ? err : toStorageError("JobService.cancelJob.tx")(err)
              )
            )
        }

        const updatedJob = yield* getJob(actor, jobId)
        if (!fiber) {
          emitJob(updatedJob)
        }
        return updatedJob
      })

      const subscribe = (listener: (job: JobRecord) => void) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      }

      return JobService.of({
        submit,
        getJob,
        listJobs,
        getJobResult,
        awaitJob,
        cancelJob,
        subscribe
      })
    })
  )
}
