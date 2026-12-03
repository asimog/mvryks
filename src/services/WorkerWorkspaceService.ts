import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Result from "effect/Result"
import * as SqlClient from "effect/sql/SqlClient"
import { createHash } from "node:crypto"
import * as fs from "node:fs"
import * as nodePath from "node:path"
import { toStorageError } from "../domain/storageErrors.ts"
import type {
  TrustedAssignmentContext,
  WorkerWorkspaceLayout,
  WorkerWorkspaceMode
} from "../domain/assignment.ts"
import { StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { AuditService } from "./AuditService.ts"
import { resolveMaverickPackageRoot } from "./RuntimePaths.ts"
import { WorkspaceService } from "../features/workspace/public.ts"

export interface ProvisionWorkspaceInput {
  readonly context: TrustedAssignmentContext
  readonly mode?: WorkerWorkspaceMode
  readonly maverickDataRoot?: string
}

export interface ProvisionedWorkspaceResult {
  readonly layout: WorkerWorkspaceLayout
  readonly matterDirs: ReadonlyArray<{
    readonly matterId: string
    readonly rootDir: string
    readonly evidenceDir: string
    readonly approvedContextDir: string
    readonly workingDraftsDir: string
    readonly proposedChangesDir: string
    readonly scratchDir: string
  }>
}

const isPathWithin = (rootDir: string, candidate: string): boolean => {
  const resolvedRoot = nodePath.resolve(rootDir)
  const resolvedCandidate = nodePath.resolve(candidate)
  if (process.platform === "win32") {
    const r = resolvedRoot.toLowerCase()
    const c = resolvedCandidate.toLowerCase()
    return c === r || c.startsWith(`${r}${nodePath.sep}`)
  }
  return resolvedCandidate === resolvedRoot || resolvedCandidate.startsWith(`${resolvedRoot}${nodePath.sep}`)
}

const checkNoReparsePointsSync = (
  rootBoundary: string,
  targetPath: string
): { readonly ok: true } | { readonly ok: false; readonly reason: string } => {
  const resolvedRoot = nodePath.resolve(rootBoundary)
  const resolvedTarget = nodePath.resolve(targetPath)
  if (!isPathWithin(resolvedRoot, resolvedTarget)) {
    return { ok: false, reason: `Path "${targetPath}" escapes boundary "${rootBoundary}"` }
  }

  const rootStat = fs.existsSync(resolvedRoot) ? fs.lstatSync(resolvedRoot) : null
  if (rootStat?.isSymbolicLink()) {
    return { ok: false, reason: `Workspace root "${resolvedRoot}" cannot be a symbolic link or reparse point` }
  }

  const canonicalRoot = fs.existsSync(resolvedRoot) ? fs.realpathSync(resolvedRoot) : resolvedRoot
  const rel = nodePath.relative(resolvedRoot, resolvedTarget)
  if (!rel) return { ok: true }

  const segments = rel.split(nodePath.sep).filter(Boolean)
  let current = resolvedRoot
  for (const segment of segments) {
    if (segment === "..") {
      return { ok: false, reason: `Path traversal segment ".." is forbidden in "${targetPath}"` }
    }
    current = nodePath.join(current, segment)
    if (!fs.existsSync(current)) {
      continue
    }
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink()) {
      return { ok: false, reason: `Reparse point / symbolic link rejected at "${current}"` }
    }
    const real = fs.realpathSync(current)
    if (!isPathWithin(canonicalRoot, real)) {
      return { ok: false, reason: `Canonical path "${real}" escapes "${canonicalRoot}"` }
    }
  }
  return { ok: true }
}

export const resolveSafeSubpath = (
  rootBoundary: string,
  rawRelativePath: string
): Effect.Effect<string, ValidationFailed | Unauthorized> =>
  Effect.gen(function*() {
    const normalized = rawRelativePath.trim().replaceAll("\\", "/")
    if (!normalized || nodePath.isAbsolute(normalized) || normalized.startsWith("/")) {
      return yield* new ValidationFailed({
        field: "relativePath",
        reason: "Relative path must be a non-empty path inside the assigned workspace"
      })
    }
    const parts = normalized.split("/").filter(Boolean)
    if (parts.some((p) => p === "..")) {
      return yield* new Unauthorized({
        actorId: "worker",
        action: "workspace.resolveSafeSubpath",
        reason: `Path traversal ".." rejected in "${rawRelativePath}"`
      })
    }
    const candidate = nodePath.resolve(rootBoundary, ...parts)
    if (!isPathWithin(rootBoundary, candidate)) {
      return yield* new Unauthorized({
        actorId: "worker",
        action: "workspace.resolveSafeSubpath",
        reason: `Path "${rawRelativePath}" escapes "${rootBoundary}"`
      })
    }
    const check = checkNoReparsePointsSync(rootBoundary, candidate)
    if (!check.ok) {
      return yield* new Unauthorized({
        actorId: "worker",
        action: "workspace.resolveSafeSubpath",
        reason: check.reason
      })
    }
    return candidate
  })

const inferWorkspaceMode = (profileId: string): WorkerWorkspaceMode => {
  if (profileId === "maverick-creator") return "creator-staging"
  if (profileId === "maverick-admin") return "firm-crm"
  return "matter"
}

export class WorkerWorkspaceService extends Context.Service<
  WorkerWorkspaceService,
  {
    readonly getMaverickDataRoot: (overrideRoot?: string) => Effect.Effect<string, StorageError>
    readonly provisionAssignmentWorkspace: (
      input: ProvisionWorkspaceInput
    ) => Effect.Effect<ProvisionedWorkspaceResult, ValidationFailed | Unauthorized | StorageError>
    readonly assertNoReparsePoints: (
      rootBoundary: string,
      targetPath: string
    ) => Effect.Effect<void, Unauthorized>
  }
>()("mvryks/WorkerWorkspaceService") {
  static readonly layer: Layer.Layer<
    WorkerWorkspaceService,
    never,
    SqlClient.SqlClient | FileSystem.FileSystem | Path.Path | WorkspaceService | AuditService
  > = Layer.effect(
    WorkerWorkspaceService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const effFs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const workspace = yield* WorkspaceService
      const audit = yield* AuditService

      const getMaverickDataRoot = Effect.fn("WorkerWorkspaceService.getMaverickDataRoot")(function*(
        overrideRoot?: string
      ) {
        if (overrideRoot?.trim()) {
          return path.resolve(overrideRoot.trim())
        }
        const wsRes = yield* Effect.result(workspace.getWorkspace)
        if (Result.isSuccess(wsRes)) {
          return path.resolve(wsRes.success.rootPath, "MaverickData")
        }
        return path.resolve("MaverickData")
      })

      const assertNoReparsePoints = (
        rootBoundary: string,
        targetPath: string
      ): Effect.Effect<void, Unauthorized> => {
        const check = checkNoReparsePointsSync(rootBoundary, targetPath)
        return check.ok
          ? Effect.void
          : Effect.fail(
              new Unauthorized({
                actorId: "worker",
                action: "workspace.reparseCheck",
                reason: check.reason
              })
            )
      }

      const ensureDir = (dirPath: string, op: string) =>
        effFs
          .makeDirectory(dirPath, { recursive: true })
          .pipe(Effect.mapError(toStorageError(op)))

      const copyMatterReadOnlyArtifacts = (options: {
        readonly matterId: string
        readonly wsRootPath: string
        readonly evidenceDir: string
        readonly approvedContextDir: string
      }) =>
        Effect.gen(function*() {
          const matterRows = yield* sql<{ readonly slug: string }>`
            SELECT slug FROM matters WHERE id = ${options.matterId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("WorkerWorkspaceService.findMatterSlug")))
          const matterSlug = matterRows[0]?.slug
          if (!matterSlug) return

          const sourceMatterDir = path.resolve(options.wsRootPath, "Matters", matterSlug)
          const docRows = yield* sql<{
            readonly relative_path: string
            readonly doc_type: string
            readonly status: string
            readonly expected_sha256: string | null
          }>`
            SELECT d.relative_path,
                   d.doc_type,
                   d.status,
                   (
                     SELECT v.sha256
                     FROM document_versions v
                     WHERE v.document_id = d.id
                     ORDER BY v.version_no DESC
                     LIMIT 1
                   ) AS expected_sha256
            FROM documents d
            WHERE d.matter_id = ${options.matterId}
          `.pipe(Effect.mapError(toStorageError("WorkerWorkspaceService.listMatterDocs")))

          for (const doc of docRows) {
            const isEvidence =
              doc.doc_type === "evidence" ||
              doc.doc_type === "order" ||
              doc.relative_path.toLowerCase().startsWith("orders/") ||
              doc.relative_path.toLowerCase().startsWith("evidence/")
            const destBase = isEvidence
              ? options.evidenceDir
              : doc.status === "approved"
                ? options.approvedContextDir
                : null
            if (!destBase) continue

            const srcFile = path.resolve(sourceMatterDir, doc.relative_path)
            if (!isPathWithin(sourceMatterDir, srcFile)) {
              return yield* new StorageError({
                operation: "WorkerWorkspaceService.copyArtifact.containment",
                detail: `Document path "${doc.relative_path}" escapes matter directory`
              })
            }
            const srcReparseCheck = checkNoReparsePointsSync(sourceMatterDir, srcFile)
            if (!srcReparseCheck.ok) {
              return yield* new StorageError({
                operation: "WorkerWorkspaceService.copyArtifact.reparse",
                detail: srcReparseCheck.reason
              })
            }
            if (!fs.existsSync(srcFile)) {
              if (isEvidence && doc.expected_sha256) {
                return yield* new StorageError({
                  operation: "WorkerWorkspaceService.copyArtifact.missing",
                  detail: `Recorded evidence file missing: "${doc.relative_path}"`
                })
              }
              continue
            }
            const stat = fs.lstatSync(srcFile)
            if (stat.isSymbolicLink() || !stat.isFile()) {
              return yield* new StorageError({
                operation: "WorkerWorkspaceService.copyArtifact.type",
                detail: `Document "${doc.relative_path}" is not a regular file`
              })
            }
            const srcBytes = yield* Effect.try({
              try: () => fs.readFileSync(srcFile),
              catch: (err) =>
                new StorageError({
                  operation: "WorkerWorkspaceService.copyArtifact.read",
                  detail: err instanceof Error ? err.message : String(err)
                })
            })
            const actualSha256 = createHash("sha256").update(srcBytes).digest("hex")
            if (doc.expected_sha256 && actualSha256 !== doc.expected_sha256) {
              return yield* new StorageError({
                operation: "WorkerWorkspaceService.copyArtifact.sha256Mismatch",
                detail: `SHA-256 mismatch for "${doc.relative_path}": expected ${doc.expected_sha256}, actual ${actualSha256}`
              })
            }

            const destFile = path.resolve(destBase, doc.relative_path)
            const destReparseCheck = checkNoReparsePointsSync(destBase, destFile)
            if (!destReparseCheck.ok) {
              return yield* new StorageError({
                operation: "WorkerWorkspaceService.copyArtifact.destContainment",
                detail: destReparseCheck.reason
              })
            }
            yield* ensureDir(path.dirname(destFile), "WorkerWorkspaceService.copyArtifact.mkdir")
            yield* effFs
              .copyFile(srcFile, destFile)
              .pipe(Effect.mapError(toStorageError("WorkerWorkspaceService.copyArtifact")))

            const copiedBytes = yield* Effect.try({
              try: () => fs.readFileSync(destFile),
              catch: (err) =>
                new StorageError({
                  operation: "WorkerWorkspaceService.copyArtifact.verifyDestRead",
                  detail: err instanceof Error ? err.message : String(err)
                })
            })
            const copiedSha256 = createHash("sha256").update(copiedBytes).digest("hex")
            if (copiedSha256 !== actualSha256 || (doc.expected_sha256 && copiedSha256 !== doc.expected_sha256)) {
              fs.rmSync(destFile, { force: true })
              return yield* new StorageError({
                operation: "WorkerWorkspaceService.copyArtifact.destSha256Mismatch",
                detail: `Copied SHA-256 verification failed for "${doc.relative_path}"`
              })
            }
          }
        })

      const provisionAssignmentWorkspace = Effect.fn("WorkerWorkspaceService.provisionAssignmentWorkspace")(
        function*(input: ProvisionWorkspaceInput) {
          const { context } = input
          const mode = input.mode ?? inferWorkspaceMode(context.profileId)
          const maverickDataRoot = yield* getMaverickDataRoot(input.maverickDataRoot)
          yield* ensureDir(maverickDataRoot, "WorkerWorkspaceService.mkdirDataRoot")

          // Per-worker mutable state strictly outside any Matter folder
          const workerStateDir = path.resolve(maverickDataRoot, "workers", context.workerId)
          const sessionsDir = path.join(workerStateDir, "sessions")
          const logsDir = path.join(workerStateDir, "logs")
          const compactionDir = path.join(workerStateDir, "compaction")
          const agentDir = path.join(workerStateDir, "agent")

          for (const dir of [workerStateDir, sessionsDir, logsDir, compactionDir, agentDir]) {
            yield* ensureDir(dir, "WorkerWorkspaceService.mkdirWorkerState")
          }

          const wsRes = yield* Effect.result(workspace.getWorkspace)
          const wsRootPath = Result.isSuccess(wsRes) ? wsRes.success.rootPath : null

          const matterDirs: Array<{
            readonly matterId: string
            readonly rootDir: string
            readonly evidenceDir: string
            readonly approvedContextDir: string
            readonly workingDraftsDir: string
            readonly proposedChangesDir: string
            readonly scratchDir: string
          }> = []

          let workspaceRoot: string
          let evidenceDir: string | null = null
          let approvedContextDir: string | null = null
          let workingDraftsDir: string | null = null
          let proposedChangesDir: string | null = null
          let scratchDir: string

          if (mode === "matter") {
            for (const matterId of context.matterIds) {
              const safeMatterId = matterId.replace(/[^a-zA-Z0-9_-]/g, "")
              if (!safeMatterId) {
                return yield* new ValidationFailed({
                  field: "matterIds",
                  reason: `Invalid matterId "${matterId}"`
                })
              }
              // Canonical user-specified path: MaverickData/Matter<ID> (no MaverickData/Matters directory)
              const rootDir = path.resolve(maverickDataRoot, `Matter${safeMatterId}`)
              const mEvidenceDir = path.join(rootDir, "evidence")
              const mApprovedContextDir = path.join(rootDir, "approved-context")
              const mWorkingDraftsDir = path.join(rootDir, "working-drafts")
              const mProposedChangesDir = path.join(rootDir, "proposed-changes")
              const mScratchDir = path.join(rootDir, "scratch")

              for (const dir of [
                rootDir,
                mEvidenceDir,
                mApprovedContextDir,
                mWorkingDraftsDir,
                mProposedChangesDir,
                mScratchDir
              ]) {
                yield* ensureDir(dir, "WorkerWorkspaceService.mkdirMatterDir")
                yield* assertNoReparsePoints(maverickDataRoot, dir)
              }

              if (wsRootPath) {
                yield* copyMatterReadOnlyArtifacts({
                  matterId,
                  wsRootPath,
                  evidenceDir: mEvidenceDir,
                  approvedContextDir: mApprovedContextDir
                })
              }

              matterDirs.push({
                matterId,
                rootDir,
                evidenceDir: mEvidenceDir,
                approvedContextDir: mApprovedContextDir,
                workingDraftsDir: mWorkingDraftsDir,
                proposedChangesDir: mProposedChangesDir,
                scratchDir: mScratchDir
              })
            }

            if (matterDirs.length === 0) {
              workspaceRoot = path.resolve(maverickDataRoot, "assignments", context.assignmentId)
              scratchDir = path.join(workspaceRoot, "scratch")
              yield* ensureDir(workspaceRoot, "WorkerWorkspaceService.mkdirGeneralLegalRoot")
              yield* ensureDir(scratchDir, "WorkerWorkspaceService.mkdirGeneralLegalScratch")
              yield* assertNoReparsePoints(maverickDataRoot, workspaceRoot)
            } else {
              const primary = matterDirs[0]!
              workspaceRoot = primary.rootDir
              evidenceDir = primary.evidenceDir
              approvedContextDir = primary.approvedContextDir
              workingDraftsDir = primary.workingDraftsDir
              proposedChangesDir = primary.proposedChangesDir
              scratchDir = primary.scratchDir
            }
          } else if (mode === "creator-staging") {
            workspaceRoot = path.resolve(maverickDataRoot, "creator", context.assignmentId)
            scratchDir = path.join(workspaceRoot, "scratch")
            yield* ensureDir(workspaceRoot, "WorkerWorkspaceService.mkdirCreatorRoot")
            yield* ensureDir(scratchDir, "WorkerWorkspaceService.mkdirCreatorScratch")
            yield* ensureDir(path.join(workspaceRoot, "staging"), "WorkerWorkspaceService.mkdirCreatorStaging")
            const sdkDir = path.join(workspaceRoot, "sdk")
            yield* ensureDir(sdkDir, "WorkerWorkspaceService.mkdirCreatorSdk")
            yield* Effect.try({
              try: () => {
                const maverickPkgRoot = resolveMaverickPackageRoot()
                for (const entry of ["docs", "examples", "schemas"]) {
                  const source = nodePath.join(maverickPkgRoot, entry)
                  if (fs.existsSync(source)) {
                    fs.cpSync(source, path.join(sdkDir, entry), { recursive: true })
                  }
                }
              },
              catch: (err) =>
                new StorageError({
                  operation: "WorkerWorkspaceService.copyCreatorSdk",
                  detail: err instanceof Error ? err.message : String(err)
                })
            })
            yield* assertNoReparsePoints(maverickDataRoot, workspaceRoot)
          } else {
            workspaceRoot = path.resolve(maverickDataRoot, "admin", context.assignmentId)
            scratchDir = path.join(workspaceRoot, "scratch")
            yield* ensureDir(workspaceRoot, "WorkerWorkspaceService.mkdirAdminRoot")
            yield* ensureDir(scratchDir, "WorkerWorkspaceService.mkdirAdminScratch")
            yield* assertNoReparsePoints(maverickDataRoot, workspaceRoot)
          }

          const layout: WorkerWorkspaceLayout = {
            workspaceId: context.workspaceId,
            assignmentId: context.assignmentId,
            workerId: context.workerId,
            profileId: context.profileId,
            mode,
            maverickDataRoot,
            workspaceRoot,
            evidenceDir,
            approvedContextDir,
            workingDraftsDir,
            proposedChangesDir,
            scratchDir,
            workerStateDir,
            sessionsDir,
            logsDir,
            compactionDir,
            agentDir
          }

          // Best-effort audit when workspace DB is initialized
          yield* Effect.ignore(
            audit.append({
              actorUserId: context.actorId,
              performerKind: "system",
              matterId: context.matterIds[0] ?? null,
              action: "worker_workspace.provisioned",
              subjectKind: "WorkerWorkspace",
              subjectId: context.workspaceId,
              detail: {
                assignmentId: context.assignmentId,
                workerId: context.workerId,
                profileId: context.profileId,
                mode,
                workspaceRoot,
                correlationId: context.correlationId
              }
            })
          )

          return { layout, matterDirs }
        }
      )

      return WorkerWorkspaceService.of({
        getMaverickDataRoot,
        provisionAssignmentWorkspace,
        assertNoReparsePoints
      })
    })
  )
}
