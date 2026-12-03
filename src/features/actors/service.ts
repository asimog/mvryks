import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { isUniqueConstraintError, toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { asUserId, makeId } from "../../domain/ids.ts"
import type { ActorContext, PerformerKind, Role, User } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireOwner } from "../../services/Authorization.ts"

export interface CreateStaffInput {
  readonly handle: string
  readonly displayName: string
  readonly email?: string
}

export interface CreateOwnerInput {
  readonly handle: string
  readonly displayName: string
  readonly email?: string
}

interface UserRow {
  readonly id: string
  readonly handle: string
  readonly display_name: string
  readonly email: string | null
  readonly role: Role
  readonly active: number
  readonly created_at: string
  readonly updated_at: string
}

const mapUser = (row: UserRow): User => ({
  id: asUserId(row.id),
  handle: row.handle,
  displayName: row.display_name,
  email: row.email,
  role: row.role,
  active: row.active === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class ActorService extends Context.Service<
  ActorService,
  {
    readonly resolveActor: (
      handleOrId: string,
      performerKind?: PerformerKind
    ) => Effect.Effect<ActorContext, Unauthorized | StorageError>
    readonly resolveAssignmentActor: (
      handleOrId: string
    ) => Effect.Effect<ActorContext, Unauthorized | StorageError>
    readonly createStaffUser: (
      actor: ActorContext,
      input: CreateStaffInput
    ) => Effect.Effect<User, Unauthorized | ValidationFailed | StorageError>
    readonly setUserActive: (
      actor: ActorContext,
      userId: string,
      active: boolean
    ) => Effect.Effect<User, Unauthorized | NotFound | ValidationFailed | StorageError>
    readonly listUsers: (actor: ActorContext) => Effect.Effect<ReadonlyArray<User>, Unauthorized | StorageError>
    readonly createOwner: (
      input: CreateOwnerInput
    ) => Effect.Effect<User, ValidationFailed | StorageError>
    readonly findUser: (
      actor: ActorContext,
      userIdOrHandle: string
    ) => Effect.Effect<User, NotFound | StorageError>
  }
>()("mvryks/ActorService") {
  static readonly layer: Layer.Layer<ActorService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    ActorService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const resolveActor = Effect.fn("ActorService.resolveActor")(function*(
        handleOrId: string,
        performerKind: PerformerKind = "human"
      ) {
        const key = handleOrId.trim().toLowerCase()
        if (!key) {
          return yield* new Unauthorized({
            actorId: handleOrId,
            action: "resolveActor",
            reason: "Actor identifier is empty"
          })
        }

        const rows = yield* sql<UserRow>`
          SELECT id, handle, display_name, email, role, active, created_at, updated_at
          FROM users
          WHERE LOWER(handle) = ${key} OR id = ${handleOrId.trim()}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ActorService.resolveActor")))

        const row = rows[0]
        if (!row) {
          return yield* new Unauthorized({
            actorId: handleOrId,
            action: "resolveActor",
            reason: `Unknown user "${handleOrId}"`
          })
        }
        if (row.active !== 1) {
          return yield* new Unauthorized({
            actorId: row.id,
            action: "resolveActor",
            reason: `User "${row.handle}" is inactive`
          })
        }

        return {
          userId: asUserId(row.id),
          handle: row.handle,
          displayName: row.display_name,
          role: row.role,
          performerKind
        }
      })

      const resolveAssignmentActor = Effect.fn("ActorService.resolveAssignmentActor")(function*(
        handleOrId: string
      ) {
        return yield* resolveActor(handleOrId, "agent")
      })

      const createStaffUser = Effect.fn("ActorService.createStaffUser")(function*(
        actor: ActorContext,
        input: CreateStaffInput
      ) {
        yield* requireOwner(actor, "staff.create")

        const handle = input.handle.trim().toLowerCase()
        const displayName = input.displayName.trim()
        const email = input.email?.trim() || null

        if (!handle || !/^[a-z0-9._-]+$/.test(handle)) {
          return yield* new ValidationFailed({
            field: "handle",
            reason: "Handle must be non-empty alphanumeric (a-z, 0-9, ., _, -)"
          })
        }
        if (!displayName) {
          return yield* new ValidationFailed({ field: "displayName", reason: "Display name is required" })
        }

        const id = makeId("usr")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO users (id, handle, display_name, email, role, active, created_at, updated_at)
                VALUES (${id}, ${handle}, ${displayName}, ${email}, 'staff', 1, ${now}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                action: "staff.created",
                subjectKind: "User",
                subjectId: id,
                detail: { handle, displayName, email }
              })
            })
          )
          .pipe(
            Effect.mapError((err) => {
              if (err instanceof StorageError) return err
              if (isUniqueConstraintError(err)) {
                return new ValidationFailed({ field: "handle", reason: `Handle "${handle}" already exists` })
              }
              return toStorageError("ActorService.createStaffUser")(err)
            })
          )

        return {
          id: asUserId(id),
          handle,
          displayName,
          email,
          role: "staff" as const,
          active: true,
          createdAt: now,
          updatedAt: now
        }
      })

      const setUserActive = Effect.fn("ActorService.setUserActive")(function*(
        actor: ActorContext,
        userId: string,
        active: boolean
      ) {
        yield* requireOwner(actor, "staff.setActive")

        const rows = yield* sql<UserRow>`
          SELECT id, handle, display_name, email, role, active, created_at, updated_at
          FROM users
          WHERE id = ${userId} OR LOWER(handle) = ${userId.toLowerCase()}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ActorService.setUserActive.find")))

        const target = rows[0]
        if (!target) {
          return yield* new NotFound({ entity: "User", id: userId })
        }
        if (target.role === "owner" && !active) {
          return yield* new ValidationFailed({
            field: "userId",
            reason: "Cannot deactivate the workspace owner"
          })
        }

        const now = new Date().toISOString()
        const activeInt = active ? 1 : 0

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE users SET active = ${activeInt}, updated_at = ${now}
                WHERE id = ${target.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                action: active ? "staff.activated" : "staff.deactivated",
                subjectKind: "User",
                subjectId: target.id,
                detail: { handle: target.handle, active }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ActorService.setUserActive.tx")(err)
            )
          )

        return mapUser({ ...target, active: activeInt, updated_at: now })
      })

      const listUsers = Effect.fn("ActorService.listUsers")(function*(_actor: ActorContext) {
        const rows = yield* sql<UserRow>`
          SELECT id, handle, display_name, email, role, active, created_at, updated_at
          FROM users
          ORDER BY CASE WHEN role = 'owner' THEN 0 ELSE 1 END, handle ASC
        `.pipe(Effect.mapError(toStorageError("ActorService.listUsers")))
        return rows.map(mapUser)
      })

      const createOwner = Effect.fn("ActorService.createOwner")(function*(input: CreateOwnerInput) {
        const existing = yield* sql<{ readonly id: string }>`SELECT id FROM users LIMIT 1`.pipe(
          Effect.mapError(toStorageError("ActorService.createOwner.check"))
        )
        if (existing.length > 0) {
          return yield* new ValidationFailed({
            field: "workspace",
            reason: "Workspace owner already exists"
          })
        }
        const handle = input.handle.trim().toLowerCase()
        const displayName = input.displayName.trim()
        const email = input.email?.trim() || null
        if (!handle || !/^[a-z0-9._-]+$/.test(handle)) {
          return yield* new ValidationFailed({
            field: "handle",
            reason: "Handle must be non-empty alphanumeric (a-z, 0-9, ., _, -)"
          })
        }
        if (!displayName) {
          return yield* new ValidationFailed({ field: "displayName", reason: "Display name is required" })
        }
        const id = makeId("usr")
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO users (id, handle, display_name, email, role, active, created_at, updated_at)
          VALUES (${id}, ${handle}, ${displayName}, ${email}, 'owner', 1, ${now}, ${now})
        `.pipe(Effect.mapError(toStorageError("ActorService.createOwner")))
        return {
          id: asUserId(id),
          handle,
          displayName,
          email,
          role: "owner" as const,
          active: true,
          createdAt: now,
          updatedAt: now
        }
      })

      const findUser = Effect.fn("ActorService.findUser")(function*(
        _actor: ActorContext,
        userIdOrHandle: string
      ) {
        const key = userIdOrHandle.trim()
        const rows = yield* sql<UserRow>`
          SELECT id, handle, display_name, email, role, active, created_at, updated_at
          FROM users
          WHERE id = ${key} OR LOWER(handle) = ${key.toLowerCase()}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ActorService.findUser")))
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "User", id: userIdOrHandle })
        return mapUser(row)
      })

      return ActorService.of({
        resolveActor,
        resolveAssignmentActor,
        createStaffUser,
        setUserActive,
        listUsers,
        createOwner,
        findUser
      })
    })
  )
}
