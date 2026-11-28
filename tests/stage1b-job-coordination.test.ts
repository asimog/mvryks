import { describe, expect, it } from "@effect/vitest"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { Unauthorized, ValidationFailed } from "../src/domain/errors.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeCoreAppLayer, makeRuntimeAppLayer } from "../src/services/AppLayer.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { JobService } from "../src/services/JobService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { MaverickSupervisor } from "../src/services/MaverickSupervisor.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-stage1b-"))
  return {
    dir,
    dbPath: path.join(dir, "mvryks.db"),
    rootPath: path.join(dir, "workspace")
  }
}

describe("Stage 1B — JobService & Unified AppLayer", () => {
  it.effect(
    "runs async document.exportPdf jobs, persists across layer rebuilds, enforces actor auth, and cancels active fibers",
    () =>
      Effect.gen(function*() {
        const env = makeTempEnv()
        try {
          const coreLayer = makeCoreAppLayer(env.dbPath)
          const gate = yield* Deferred.make<void>()

          const phase1 = yield* Effect.gen(function*() {
            const ws = yield* WorkspaceService
            const actors = yield* ActorService
            const matters = yield* MatterService
            const docs = yield* DocumentService
            const jobs = yield* JobService
            const audit = yield* AuditService

            yield* ws.initWorkspace({
              firmName: "Job Chambers",
              rootPath: env.rootPath,
              ownerHandle: "owner",
              ownerDisplayName: "Owner"
            })
            const owner = yield* actors.resolveActor("owner", "human")
            const aliceUser = yield* actors.createStaffUser(owner, {
              handle: "alice",
              displayName: "Alice"
            })
            const bobUser = yield* actors.createStaffUser(owner, {
              handle: "bob",
              displayName: "Bob"
            })
            const alice = yield* actors.resolveActor(aliceUser.id, "human")
            const bob = yield* actors.resolveActor(bobUser.id, "human")

            const mShared = yield* matters.openMatter(owner, { title: "Shared Matter" })
            const mPrivate = yield* matters.openMatter(owner, { title: "Private Owner Matter" })
            yield* matters.assignStaff(owner, mShared.id, alice.userId)

            const docxReg = yield* docs.registerDocument(owner, {
              matterId: mShared.id,
              relativePath: "Drafts/submission.docx",
              title: "Submission",
              docType: "pleading",
              template: "docx"
            })

            // 1. Async document.exportPdf job
            const exportJob = yield* jobs.submit(owner, {
              kind: "document.exportPdf",
              documentId: docxReg.document.id
            })
            const completed = yield* jobs.awaitJob(owner, exportJob.id)
            const resultBundle = yield* jobs.getJobResult(owner, exportJob.id)

            // 2. Private job on mPrivate (Alice must NOT see or cancel it)
            const privateJob = yield* jobs.submit(owner, {
              kind: "test.private",
              matterId: mPrivate.id,
              run: Effect.succeed({ ok: true })
            })
            yield* jobs.awaitJob(owner, privateJob.id)

            // 3. Long-running fiber job submitted by Alice, then cancelled
            const startedSignal = yield* Deferred.make<void>()
            const cancellableJob = yield* jobs.submit(alice, {
              kind: "test.cancellable",
              matterId: mShared.id,
              run: Effect.gen(function*() {
                yield* Deferred.succeed(startedSignal, undefined)
                yield* Deferred.await(gate)
                return { finished: true }
              })
            })
            yield* Deferred.await(startedSignal)
            const cancelled = yield* jobs.cancelJob(alice, cancellableJob.id)

            // 4. Failing job
            const failingJob = yield* jobs.submit(bob, {
              kind: "test.fail",
              run: Effect.fail(new ValidationFailed({ field: "x", reason: "boom" }))
            })
            const failed = yield* jobs.awaitJob(bob, failingJob.id)

            // 5. Authorization checks
            const aliceUnauthorizedGet = yield* Effect.flip(jobs.getJob(alice, privateJob.id))
            const bobUnauthorizedGet = yield* Effect.flip(jobs.getJob(bob, exportJob.id))
            const cancelSucceededErr = yield* Effect.flip(jobs.cancelJob(owner, exportJob.id))

            const ownerList = yield* jobs.listJobs(owner)
            const aliceList = yield* jobs.listJobs(alice)
            const bobList = yield* jobs.listJobs(bob)
            const events = yield* audit.listRecent(50)

            return {
              exportJob,
              completed,
              resultBundle,
              privateJob,
              cancelled,
              failed,
              aliceUnauthorizedGet,
              bobUnauthorizedGet,
              cancelSucceededErr,
              ownerList,
              aliceList,
              bobList,
              events
            }
          }).pipe(Effect.provide(coreLayer))

          expect(phase1.completed.status).toBe("succeeded")
          expect(phase1.completed.progress).toBe(100)
          expect((phase1.resultBundle.result as { readonly document: { readonly relativePath: string } }).document.relativePath).toBe(
            "Drafts/submission.pdf"
          )
          expect(phase1.cancelled.status).toBe("cancelled")
          expect(phase1.failed.status).toBe("failed")
          expect(phase1.failed.errorMessage).toContain("boom")
          expect(phase1.aliceUnauthorizedGet).toBeInstanceOf(Unauthorized)
          expect(phase1.bobUnauthorizedGet).toBeInstanceOf(Unauthorized)
          expect(phase1.cancelSucceededErr).toBeInstanceOf(ValidationFailed)
          expect(phase1.ownerList).toHaveLength(4)
          expect(phase1.aliceList.map((j) => j.id)).toContain(phase1.exportJob.id)
          expect(phase1.aliceList.map((j) => j.id)).not.toContain(phase1.privateJob.id)
          expect(phase1.bobList).toHaveLength(1)
          expect(phase1.events.some((e) => e.action === "job.submitted")).toBe(true)
          expect(phase1.events.some((e) => e.action === "job.succeeded")).toBe(true)
          expect(phase1.events.some((e) => e.action === "job.cancelled")).toBe(true)
          expect(phase1.events.some((e) => e.action === "job.failed")).toBe(true)

          // Verify persistence across a fresh runtime layer (makeRuntimeAppLayer)
          const runtimeLayer = makeRuntimeAppLayer(env.dbPath)
          const persisted = yield* Effect.gen(function*() {
            const actors = yield* ActorService
            const jobs = yield* JobService
            const supervisor = yield* MaverickSupervisor
            const owner = yield* actors.resolveActor("owner", "human")
            const persistedJob = yield* jobs.getJob(owner, phase1.exportJob.id)
            const persistedResult = yield* jobs.getJobResult(owner, phase1.exportJob.id)
            return { persistedJob, persistedResult, hasSupervisor: typeof supervisor.startSession === "function" }
          }).pipe(Effect.provide(runtimeLayer))

          expect(persisted.persistedJob.status).toBe("succeeded")
          expect(persisted.persistedResult.job.id).toBe(phase1.exportJob.id)
          expect(persisted.hasSupervisor).toBe(true)
        } finally {
          fs.rmSync(env.dir, { recursive: true, force: true })
        }
      }),
    30_000
  )
})
