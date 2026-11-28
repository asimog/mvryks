import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../db/errors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { asClientId, asMatterId, asUserId, makeId } from "../domain/ids.ts"
import type { ActorContext, Matter, MatterAssignment } from "../domain/models.ts"
import { AuditService } from "./AuditService.ts"
import { mapMatterRow, type MatterRow, requireMatterAccess, requireOwner } from "./Authorization.ts"
import { WorkspaceService } from "./WorkspaceService.ts"

export const MATTER_SUBFOLDERS = ["Pleadings", "Orders", "Notes", "Drafts", "External"] as const

export interface OpenMatterInput {
  readonly title: string
  readonly clientId?: string
  readonly summary?: string
}

interface AssignmentRow {
  readonly matter_id: string
  readonly user_id: string
  readonly assigned_by: string
  readonly assigned_at: string
}

const mapAssignment = (row: AssignmentRow): MatterAssignment => ({
  matterId: asMatterId(row.matter_id),
  userId: asUserId(row.user_id),
  assignedBy: asUserId(row.assigned_by),
  assignedAt: row.assigned_at
})

const toSlug = (title: string, id: string): string => {
  const kebab = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  const shortId = id.replace(/^mat_/, "").slice(0, 6)
  return `${kebab || "matter"}-${shortId}`
}

export class MatterService extends Context.Service<
  MatterService,
  {
    readonly openMatter: (
      actor: ActorContext,
      input: OpenMatterInput
    ) => Effect.Effect<Matter, NotFound | ValidationFailed | StorageError>
    readonly getMatter: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<Matter, NotFound | Unauthorized | StorageError>
    readonly listMatters: (actor: ActorContext) => Effect.Effect<ReadonlyArray<Matter>, StorageError>
    readonly assignStaff: (
      actor: ActorContext,
      matterId: string,
      userIdOrHandle: string
    ) => Effect.Effect<MatterAssignment, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly unassignStaff: (
      actor: ActorContext,
      matterId: string,
      userIdOrHandle: string
    ) => Effect.Effect<void, NotFound | Unauthorized | StorageError>
    readonly listAssignments: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<MatterAssignment>, NotFound | Unauthorized | StorageError>
    readonly closeMatter: (
      actor: ActorContext,
      matterId: string,
      disposition?: string
    ) => Effect.Effect<Matter, NotFound | Unauthorized | StorageError>
    readonly archiveMatter: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<Matter, NotFound | Unauthorized | StorageError>
    readonly resolveMatterFolder: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<string, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/MatterService") {
  static readonly layer: Layer.Layer<
    MatterService,
    never,
    SqlClient.SqlClient | FileSystem.FileSystem | Path.Path | AuditService | WorkspaceService
  > = Layer.effect(
    MatterService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const audit = yield* AuditService
      const workspace = yield* WorkspaceService

      const openMatter = Effect.fn("MatterService.openMatter")(function*(
        actor: ActorContext,
        input: OpenMatterInput
      ) {
        const title = input.title.trim()
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Matter title is required" })
        }

        const ws = yield* workspace.getWorkspace
        const clientId = input.clientId?.trim() || null
        if (clientId !== null) {
          const clientRows = yield* sql<{ readonly id: string }>`
            SELECT id FROM clients WHERE id = ${clientId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("MatterService.openMatter.checkClient")))
          if (clientRows.length === 0) {
            return yield* new NotFound({ entity: "Client", id: clientId })
          }
        }

        const id = makeId("mat")
        const slug = toSlug(title, id)
        const summary = input.summary?.trim() ?? ""
        const now = new Date().toISOString()

        const matterDir = path.join(ws.rootPath, "Matters", slug)
        for (const sub of MATTER_SUBFOLDERS) {
          yield* fs
            .makeDirectory(path.join(matterDir, sub), { recursive: true })
            .pipe(Effect.mapError(toStorageError("MatterService.openMatter.mkdir")))
        }

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO matters (
                  id, title, slug, client_id, status, summary, close_disposition, opened_by, created_at, updated_at
                ) VALUES (
                  ${id}, ${title}, ${slug}, ${clientId}, 'active', ${summary}, ${null}, ${actor.userId}, ${now}, ${now}
                )
              `
              if (actor.role === "staff") {
                yield* sql`
                  INSERT INTO matter_assignments (matter_id, user_id, assigned_by, assigned_at)
                  VALUES (${id}, ${actor.userId}, ${actor.userId}, ${now})
                `
              }
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: id,
                action: "matter.opened",
                subjectKind: "Matter",
                subjectId: id,
                detail: { title, slug, clientId }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.openMatter.tx")(err)
            )
          )

        return {
          id: asMatterId(id),
          title,
          slug,
          clientId: clientId === null ? null : asClientId(clientId),
          status: "active" as const,
          summary,
          closeDisposition: null,
          openedBy: actor.userId,
          createdAt: now,
          updatedAt: now
        }
      })

      const getMatter = Effect.fn("MatterService.getMatter")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        return yield* requireMatterAccess(sql, actor, matterId, "matter.get")
      })

      const listMatters = Effect.fn("MatterService.listMatters")(function*(actor: ActorContext) {
        const rows =
          actor.role === "owner"
            ? yield* sql<MatterRow>`
                SELECT id, title, slug, client_id, status, summary, close_disposition, opened_by, created_at, updated_at
                FROM matters
                ORDER BY updated_at DESC
              `.pipe(Effect.mapError(toStorageError("MatterService.listMatters.owner")))
            : yield* sql<MatterRow>`
                SELECT m.id, m.title, m.slug, m.client_id, m.status, m.summary, m.close_disposition, m.opened_by, m.created_at, m.updated_at
                FROM matters m
                JOIN matter_assignments ma ON ma.matter_id = m.id
                WHERE ma.user_id = ${actor.userId}
                ORDER BY m.updated_at DESC
              `.pipe(Effect.mapError(toStorageError("MatterService.listMatters.staff")))

        return rows.map(mapMatterRow)
      })

      const assignStaff = Effect.fn("MatterService.assignStaff")(function*(
        actor: ActorContext,
        matterId: string,
        userIdOrHandle: string
      ) {
        yield* requireOwner(actor, "matter.assignStaff")
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.assignStaff")

        const userRows = yield* sql<{ readonly id: string; readonly handle: string; readonly active: number }>`
          SELECT id, handle, active
          FROM users
          WHERE id = ${userIdOrHandle} OR LOWER(handle) = ${userIdOrHandle.toLowerCase()}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("MatterService.assignStaff.findUser")))

        const target = userRows[0]
        if (!target) {
          return yield* new NotFound({ entity: "User", id: userIdOrHandle })
        }
        if (target.active !== 1) {
          return yield* new ValidationFailed({
            field: "userId",
            reason: `Cannot assign inactive user "${target.handle}"`
          })
        }

        const now = new Date().toISOString()
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT OR IGNORE INTO matter_assignments (matter_id, user_id, assigned_by, assigned_at)
                VALUES (${matter.id}, ${target.id}, ${actor.userId}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.staff_assigned",
                subjectKind: "MatterAssignment",
                subjectId: `${matter.id}:${target.id}`,
                detail: { userId: target.id, handle: target.handle }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.assignStaff.tx")(err)
            )
          )

        return {
          matterId: matter.id,
          userId: asUserId(target.id),
          assignedBy: actor.userId,
          assignedAt: now
        }
      })

      const unassignStaff = Effect.fn("MatterService.unassignStaff")(function*(
        actor: ActorContext,
        matterId: string,
        userIdOrHandle: string
      ) {
        yield* requireOwner(actor, "matter.unassignStaff")
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.unassignStaff")

        const userRows = yield* sql<{ readonly id: string }>`
          SELECT id FROM users WHERE id = ${userIdOrHandle} OR LOWER(handle) = ${userIdOrHandle.toLowerCase()} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("MatterService.unassignStaff.findUser")))

        const target = userRows[0]
        if (!target) {
          return yield* new NotFound({ entity: "User", id: userIdOrHandle })
        }

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                DELETE FROM matter_assignments
                WHERE matter_id = ${matter.id} AND user_id = ${target.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.staff_unassigned",
                subjectKind: "MatterAssignment",
                subjectId: `${matter.id}:${target.id}`,
                detail: { userId: target.id }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.unassignStaff.tx")(err)
            )
          )
      })

      const listAssignments = Effect.fn("MatterService.listAssignments")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.listAssignments")
        const rows = yield* sql<AssignmentRow>`
          SELECT matter_id, user_id, assigned_by, assigned_at
          FROM matter_assignments
          WHERE matter_id = ${matter.id}
          ORDER BY assigned_at ASC
        `.pipe(Effect.mapError(toStorageError("MatterService.listAssignments")))
        return rows.map(mapAssignment)
      })

      const closeMatter = Effect.fn("MatterService.closeMatter")(function*(
        actor: ActorContext,
        matterId: string,
        disposition?: string
      ) {
        yield* requireOwner(actor, "matter.close")
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.close")
        const now = new Date().toISOString()
        const closeDisposition = disposition?.trim() || null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE matters
                SET status = 'closed', close_disposition = ${closeDisposition}, updated_at = ${now}
                WHERE id = ${matter.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.closed",
                subjectKind: "Matter",
                subjectId: matter.id,
                detail: { closeDisposition }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.closeMatter.tx")(err)
            )
          )

        return {
          ...matter,
          status: "closed" as const,
          closeDisposition,
          updatedAt: now
        }
      })

      const archiveMatter = Effect.fn("MatterService.archiveMatter")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        yield* requireOwner(actor, "matter.archive")
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.archive")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE matters
                SET status = 'archived', updated_at = ${now}
                WHERE id = ${matter.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.archived",
                subjectKind: "Matter",
                subjectId: matter.id,
                detail: {}
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.archiveMatter.tx")(err)
            )
          )

        return {
          ...matter,
          status: "archived" as const,
          updatedAt: now
        }
      })

      const resolveMatterFolder = Effect.fn("MatterService.resolveMatterFolder")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const ws = yield* workspace.getWorkspace
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.resolveFolder")
        return path.join(ws.rootPath, "Matters", matter.slug)
      })

      return MatterService.of({
        openMatter,
        getMatter,
        listMatters,
        assignStaff,
        unassignStaff,
        listAssignments,
        closeMatter,
        archiveMatter,
        resolveMatterFolder
      })
    })
  )
}
