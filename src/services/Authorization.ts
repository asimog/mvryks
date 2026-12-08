import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import type { CapabilityAuthority, CapabilityDelegation, CapabilityPermissions } from "../domain/permissions.ts"
import { toStorageError } from "../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized } from "../domain/errors.ts"
import { asClientId, asMatterId, asUserId } from "../domain/ids.ts"
import type { ActorContext, Matter, MatterStatus } from "../domain/models.ts"

export interface MatterRow {
  readonly id: string
  readonly title: string
  readonly slug: string
  readonly client_id: string | null
  readonly status: MatterStatus
  readonly summary: string
  readonly close_disposition: string | null
  readonly opened_by: string
  readonly matter_type_id: string | null
  readonly created_at: string
  readonly updated_at: string
}

export const mapMatterRow = (row: MatterRow): Matter => ({
  id: asMatterId(row.id),
  title: row.title,
  slug: row.slug,
  clientId: row.client_id === null ? null : asClientId(row.client_id),
  status: row.status,
  summary: row.summary,
  closeDisposition: row.close_disposition,
  openedBy: asUserId(row.opened_by),
  matterTypeId: row.matter_type_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export interface AuthorityCheckOptions {
  readonly action: string
  readonly authority: CapabilityAuthority
  readonly delegation: CapabilityDelegation
  readonly delegatedHuman?: boolean
}

export const requireOwner = (actor: ActorContext, action: string): Effect.Effect<void, Unauthorized> =>
  actor.role === "owner" && actor.performerKind === "human"
    ? Effect.void
    : Effect.fail(
        new Unauthorized({
          actorId: actor.userId,
          action,
          reason: `Action "${action}" requires human workspace owner authority`
        })
      )

export const requireAuthority = (
  actor: ActorContext,
  options: AuthorityCheckOptions
): Effect.Effect<void, Unauthorized> => {
  if (options.authority === "public") {
    return Effect.void
  }
  if (options.authority === "authenticated_actor") {
    if (options.delegation === "none" && actor.performerKind !== "human") {
      return Effect.fail(
        new Unauthorized({
          actorId: actor.userId,
          action: options.action,
          reason: `Action "${options.action}" cannot be delegated to non-human performers`
        })
      )
    }
    return Effect.void
  }
  if (actor.role === "owner" && actor.performerKind === "human") {
    return Effect.void
  }
  if (
    options.delegation === "human_delegate" &&
    actor.performerKind === "human" &&
    options.delegatedHuman === true
  ) {
    return Effect.void
  }
  return Effect.fail(
    new Unauthorized({
      actorId: actor.userId,
      action: options.action,
      reason:
        options.authority === "matter_authority"
          ? `Action "${options.action}" requires matter decision authority or an authorized human delegation`
          : `Action "${options.action}" requires human workspace owner authority`
    })
  )
}

export const requireCapabilityAuthority = (
  actor: ActorContext | undefined,
  action: string,
  permissions: CapabilityPermissions
): Effect.Effect<void, Unauthorized> => {
  if (permissions.authority === "public") {
    return Effect.void
  }
  if (!actor) {
    return Effect.fail(
      new Unauthorized({
        actorId: "anonymous",
        action,
        reason: `Action "${action}" requires an authenticated actor`
      })
    )
  }
  if (permissions.authority === "workspace_owner" || permissions.authority === "matter_authority") {
    return requireAuthority(actor, {
      action,
      authority: permissions.authority,
      delegation: permissions.delegation
    })
  }
  return Effect.void
}

export const requireMatterAccess = (
  sql: SqlClient.SqlClient,
  actor: ActorContext,
  matterId: string,
  action: string
): Effect.Effect<Matter, NotFound | Unauthorized | StorageError> =>
  Effect.gen(function*() {
    const rows = yield* sql<MatterRow>`
      SELECT id, title, slug, client_id, status, summary, close_disposition, opened_by, matter_type_id, created_at, updated_at
      FROM matters
      WHERE id = ${matterId} OR slug = ${matterId}
      LIMIT 1
    `.pipe(Effect.mapError(toStorageError("Authorization.findMatter")))

    const row = rows[0]
    if (!row) {
      return yield* new NotFound({ entity: "Matter", id: matterId })
    }

    if (actor.role !== "owner") {
      const assigned = yield* sql<{ readonly user_id: string }>`
        SELECT user_id
        FROM matter_assignments
        WHERE matter_id = ${row.id} AND user_id = ${actor.userId}
        LIMIT 1
      `.pipe(Effect.mapError(toStorageError("Authorization.checkAssignment")))

      if (assigned.length === 0) {
        return yield* new Unauthorized({
          actorId: actor.userId,
          action,
          reason: `User "${actor.handle}" is not assigned to Matter "${row.slug}"`
        })
      }
    }

    return mapMatterRow(row)
  })

export type ContentScope =
  | { readonly kind: "matter"; readonly matterId: string }
  | { readonly kind: "personal"; readonly ownerId: string }
  | { readonly kind: "firm" }
  | { readonly kind: "legal_source"; readonly legalSourceId: string }

export const requireContentScopeAccess = (
  sql: SqlClient.SqlClient,
  actor: ActorContext,
  scope: ContentScope,
  mode: "read" | "write",
  action: string
): Effect.Effect<Matter | null, NotFound | Unauthorized | StorageError> => {
  if (scope.kind === "matter") {
    return requireMatterAccess(sql, actor, scope.matterId, action)
  }
  if (scope.kind === "personal") {
    if (
      actor.role !== "owner" ||
      actor.performerKind !== "human" ||
      actor.userId !== scope.ownerId
    ) {
      return Effect.fail(
        new Unauthorized({
          actorId: actor.userId,
          action,
          reason: "Personal content is accessible only by its human workspace owner"
        })
      )
    }
    return Effect.succeed(null)
  }
  if (scope.kind === "firm") {
    if (mode === "write") {
      return requireOwner(actor, action).pipe(Effect.as(null))
    }
    return Effect.succeed(null)
  }
  if (mode === "write") {
    return requireOwner(actor, action).pipe(Effect.as(null))
  }
  return Effect.succeed(null)
}
