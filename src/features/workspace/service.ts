import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, ValidationFailed } from "../../domain/errors.ts"
import type { User, Workspace } from "../../domain/models.ts"
import { isUncPath, isUnsafeWorkspaceRoot } from "../../domain/workspacePath.ts"
import { ActorService } from "../actors/public.ts"
import { AuditService } from "../../services/AuditService.ts"

export interface InitWorkspaceInput {
  readonly firmName: string
  readonly rootPath: string
  readonly ownerHandle: string
  readonly ownerDisplayName: string
  readonly ownerEmail?: string
}

export interface InitWorkspaceResult {
  readonly workspace: Workspace
  readonly owner: User
}

interface WorkspaceRow {
  readonly id: number
  readonly firm_name: string
  readonly root_path: string
  readonly schema_version: number
  readonly created_at: string
  readonly updated_at: string
}

const mapWorkspace = (row: WorkspaceRow): Workspace => ({
  id: row.id,
  firmName: row.firm_name,
  rootPath: row.root_path,
  schemaVersion: row.schema_version,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class WorkspaceService extends Context.Service<
  WorkspaceService,
  {
    readonly initWorkspace: (
      input: InitWorkspaceInput
    ) => Effect.Effect<InitWorkspaceResult, ValidationFailed | StorageError>
    readonly getWorkspace: Effect.Effect<Workspace, NotFound | StorageError>
  }
>()("mvryks/WorkspaceService") {
  static readonly layer: Layer.Layer<
    WorkspaceService,
    never,
    SqlClient.SqlClient | FileSystem.FileSystem | Path.Path | AuditService | ActorService
  > = Layer.effect(
    WorkspaceService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const audit = yield* AuditService
      const actors = yield* ActorService

      const getWorkspace = Effect.gen(function*() {
        const rows = yield* sql<WorkspaceRow>`
          SELECT id, firm_name, root_path, schema_version, created_at, updated_at
          FROM workspace
          WHERE id = 1
        `.pipe(Effect.mapError(toStorageError("WorkspaceService.getWorkspace")))

        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "Workspace", id: "1" })
        }
        return mapWorkspace(row)
      }).pipe(Effect.withSpan("WorkspaceService.getWorkspace"))

      const initWorkspace = Effect.fn("WorkspaceService.initWorkspace")(function*(input: InitWorkspaceInput) {
        const firmName = input.firmName.trim()
        const rawRootPath = input.rootPath.trim()
        const rootPath = path.resolve(rawRootPath)
        const ownerHandle = input.ownerHandle.trim().toLowerCase()
        const ownerDisplayName = input.ownerDisplayName.trim()
        const ownerEmail = input.ownerEmail?.trim() || null

        if (!firmName) {
          return yield* new ValidationFailed({ field: "firmName", reason: "Firm name is required" })
        }
        if (!rawRootPath) {
          return yield* new ValidationFailed({ field: "rootPath", reason: "Root path is required" })
        }
        if (isUncPath(rawRootPath)) {
          return yield* new ValidationFailed({
            field: "rootPath",
            reason: "Workspace root must be a local folder, not a UNC/SMB path"
          })
        }
        if (isUnsafeWorkspaceRoot(rootPath, path.resolve(process.cwd()))) {
          return yield* new ValidationFailed({
            field: "rootPath",
            reason: "Workspace root must be outside the mvryks install tree and must not be a drive root"
          })
        }
        if (!ownerHandle) {
          return yield* new ValidationFailed({ field: "ownerHandle", reason: "Owner handle is required" })
        }
        if (!ownerDisplayName) {
          return yield* new ValidationFailed({ field: "ownerDisplayName", reason: "Owner display name is required" })
        }

        const existing = yield* sql<{ readonly id: number }>`SELECT id FROM workspace WHERE id = 1`.pipe(
          Effect.mapError(toStorageError("WorkspaceService.initWorkspace.check"))
        )
        if (existing.length > 0) {
          return yield* new ValidationFailed({
            field: "workspace",
            reason: "Workspace is already initialized"
          })
        }

        for (const dir of [
          path.join(rootPath, "Matters"),
          path.join(rootPath, "Libraries", "firm"),
          path.join(rootPath, "LegalSources")
        ]) {
          yield* fs.makeDirectory(dir, { recursive: true }).pipe(
            Effect.mapError(toStorageError("WorkspaceService.initWorkspace.mkdir"))
          )
        }

        const now = new Date().toISOString()

        const owner = yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO workspace (id, firm_name, root_path, schema_version, created_at, updated_at)
                VALUES (1, ${firmName}, ${rootPath}, 1, ${now}, ${now})
              `
              const created = yield* actors.createOwner({
                handle: ownerHandle,
                displayName: ownerDisplayName,
                ...(ownerEmail !== null ? { email: ownerEmail } : {})
              })
              yield* audit.append({
                actorUserId: created.id,
                performerKind: "human",
                action: "workspace.initialized",
                subjectKind: "Workspace",
                subjectId: "1",
                detail: { firmName, rootPath, ownerHandle }
              })
              return created
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("WorkspaceService.initWorkspace.tx")(err)
            )
          )

        yield* fs.makeDirectory(path.join(rootPath, "Libraries", "personal", owner.id), { recursive: true }).pipe(
          Effect.mapError(toStorageError("WorkspaceService.initWorkspace.mkdirPersonal"))
        )

        const workspace: Workspace = {
          id: 1,
          firmName,
          rootPath,
          schemaVersion: 1,
          createdAt: now,
          updatedAt: now
        }

        return { workspace, owner }
      })

      return WorkspaceService.of({ initWorkspace, getWorkspace })
    })
  )
}
