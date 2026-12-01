import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { makeId } from "../domain/ids.ts"
import type { ActorContext } from "../domain/models.ts"
import { ActorService } from "./ActorService.ts"
import { AuditService } from "./AuditService.ts"

export interface UserTokenSummary {
  readonly tokenId: string
  readonly userId: string
  readonly userHandle: string
  readonly name: string | null
  readonly createdAt: string
  readonly expiresAt: string | null
  readonly revokedAt: string | null
  readonly lastUsedAt: string | null
}

export interface IssuedUserToken {
  readonly token: string
  readonly tokenId: string
  readonly userId: string
  readonly userHandle: string
  readonly expiresAt: string | null
}

export interface IssuedWorkerToken {
  readonly token: string
  readonly tokenId: string
  readonly assignmentId: string
  readonly workerId: string
  readonly profileId: string
  readonly actor: ActorContext
  readonly expiresAt: string
}

export interface ResolvedWorkerToken {
  readonly tokenId: string
  readonly assignmentId: string
  readonly workerId: string
  readonly profileId: string
  readonly actor: ActorContext
  readonly expiresAt: string
}

interface WorkerTokenEntry {
  readonly tokenId: string
  readonly assignmentId: string
  readonly workerId: string
  readonly profileId: string
  readonly actor: ActorContext
  readonly digest: Buffer
  readonly expiresAt: string
  readonly expiresAtMs: number
}

interface TokenRow {
  readonly id: string
  readonly user_id: string
  readonly token_hash: string
  readonly name: string | null
  readonly created_at: string
  readonly expires_at: string | null
  readonly revoked_at: string | null
  readonly last_used_at: string | null
  readonly user_handle: string
}

const hashToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex")

const mapToken = (row: TokenRow): UserTokenSummary => ({
  tokenId: row.id,
  userId: row.user_id,
  userHandle: row.user_handle,
  name: row.name,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  revokedAt: row.revoked_at,
  lastUsedAt: row.last_used_at
})

export class AuthService extends Context.Service<
  AuthService,
  {
    readonly issueToken: (
      actor: ActorContext,
      input?: {
        readonly userHandle?: string
        readonly ttlHours?: number
        readonly name?: string
      }
    ) => Effect.Effect<IssuedUserToken, Unauthorized | NotFound | ValidationFailed | StorageError>
    readonly resolveToken: (
      rawToken: string
    ) => Effect.Effect<{ readonly actor: ActorContext; readonly tokenId: string } | null, StorageError>
    readonly revokeToken: (
      actor: ActorContext,
      tokenId: string
    ) => Effect.Effect<{ readonly revoked: boolean }, NotFound | Unauthorized | StorageError>
    readonly listTokens: (
      actor: ActorContext,
      input?: { readonly userHandle?: string }
    ) => Effect.Effect<ReadonlyArray<UserTokenSummary>, Unauthorized | NotFound | StorageError>
    readonly ensureOwnerBootstrapToken: Effect.Effect<
      IssuedUserToken | null,
      NotFound | Unauthorized | ValidationFailed | StorageError
    >
    readonly issueWorkerToken: (input: {
      readonly assignmentId: string
      readonly workerId: string
      readonly profileId: string
      readonly actorHandle: string
      readonly ttlMs?: number
    }) => Effect.Effect<IssuedWorkerToken, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly resolveWorkerToken: (rawToken: string) => Effect.Effect<ResolvedWorkerToken | null>
    readonly revokeWorkerTokensForAssignment: (assignmentId: string) => Effect.Effect<number>
    readonly revokeAllWorkerTokens: Effect.Effect<number>
  }
>()("mvryks/AuthService") {
  static readonly layer: Layer.Layer<AuthService, never, SqlClient.SqlClient | AuditService | ActorService> =
    Layer.effect(
      AuthService,
      Effect.gen(function*() {
        const sql = yield* SqlClient.SqlClient
        const audit = yield* AuditService
        const actors = yield* ActorService

        const issue = Effect.fn("AuthService.issueToken")(function*(
          actor: ActorContext,
          input?: {
            readonly userHandle?: string
            readonly ttlHours?: number
            readonly name?: string
          }
        ) {
          if (actor.performerKind === "agent") {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "auth.token.create",
              reason: "Agent actors cannot issue user tokens"
            })
          }
          const target = input?.userHandle?.trim()
            ? yield* actors.resolveActor(input.userHandle.trim(), "human")
            : actor
          if (actor.role !== "owner" && target.userId !== actor.userId) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "auth.token.create",
              reason: "Staff may only issue tokens for themselves"
            })
          }
          const ttlHours = input?.ttlHours ?? 720
          if (!Number.isFinite(ttlHours) || ttlHours < 1 || ttlHours > 8760) {
            return yield* new ValidationFailed({
              field: "ttlHours",
              reason: "ttlHours must be between 1 and 8760"
            })
          }
          const raw = `mvrk_${randomBytes(32).toString("base64url")}`
          const tokenId = makeId("tok")
          const now = new Date().toISOString()
          const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString()
          yield* sql`
            INSERT INTO user_tokens (id, user_id, token_hash, name, created_at, expires_at)
            VALUES (${tokenId}, ${target.userId}, ${hashToken(raw)}, ${input?.name?.trim() || null}, ${now}, ${expiresAt})
          `.pipe(Effect.mapError(toStorageError("AuthService.issueToken")))
          yield* audit.append({
            actorUserId: actor.userId,
            performerKind: actor.performerKind,
            action: "auth.token.created",
            subjectKind: "UserToken",
            subjectId: tokenId,
            detail: { userId: target.userId, userHandle: target.handle, expiresAt }
          })
          return {
            token: raw,
            tokenId,
            userId: target.userId,
            userHandle: target.handle,
            expiresAt
          }
        })

        const resolveToken = Effect.fn("AuthService.resolveToken")(function*(rawToken: string) {
          const token = rawToken.trim()
          if (!token) return null
          const rows = yield* sql<TokenRow>`
            SELECT t.id, t.user_id, t.token_hash, t.name, t.created_at, t.expires_at, t.revoked_at,
                   t.last_used_at, u.handle AS user_handle
            FROM user_tokens t
            JOIN users u ON u.id = t.user_id
            WHERE t.token_hash = ${hashToken(token)}
              AND t.revoked_at IS NULL
              AND u.active = 1
              AND (t.expires_at IS NULL OR t.expires_at > ${new Date().toISOString()})
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("AuthService.resolveToken")))
          const row = rows[0]
          if (!row) return null
          const now = new Date().toISOString()
          yield* sql`UPDATE user_tokens SET last_used_at = ${now} WHERE id = ${row.id}`.pipe(
            Effect.mapError(toStorageError("AuthService.resolveToken.touch"))
          )
          const actor = yield* Effect.result(actors.resolveActor(row.user_id, "human"))
          if (actor._tag === "Failure") return null
          return { actor: actor.success, tokenId: row.id }
        })

        const revokeToken = Effect.fn("AuthService.revokeToken")(function*(actor: ActorContext, tokenId: string) {
          if (actor.performerKind === "agent") {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "auth.token.revoke",
              reason: "Agent actors cannot revoke user tokens"
            })
          }
          const rows = yield* sql<{ readonly id: string; readonly user_id: string }>`
            SELECT id, user_id FROM user_tokens WHERE id = ${tokenId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("AuthService.revokeToken.lookup")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "UserToken", id: tokenId })
          if (actor.role !== "owner" && row.user_id !== actor.userId) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "auth.token.revoke",
              reason: "Staff may only revoke their own tokens"
            })
          }
          const now = new Date().toISOString()
          yield* sql`UPDATE user_tokens SET revoked_at = ${now} WHERE id = ${tokenId}`.pipe(
            Effect.mapError(toStorageError("AuthService.revokeToken"))
          )
          yield* audit.append({
            actorUserId: actor.userId,
            performerKind: actor.performerKind,
            action: "auth.token.revoked",
            subjectKind: "UserToken",
            subjectId: tokenId,
            detail: { revokedAt: now }
          })
          return { revoked: true as const }
        })

        const listTokens = Effect.fn("AuthService.listTokens")(function*(
          actor: ActorContext,
          input?: { readonly userHandle?: string }
        ) {
          if (actor.performerKind === "agent") {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "auth.token.list",
              reason: "Agent actors cannot list user tokens"
            })
          }
          const target = input?.userHandle?.trim()
            ? yield* actors.resolveActor(input.userHandle.trim(), "human")
            : actor
          if (actor.role !== "owner" && target.userId !== actor.userId) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "auth.token.list",
              reason: "Staff may only list their own tokens"
            })
          }
          const filterUserId =
            actor.role === "owner" && input?.userHandle === undefined ? null : target.userId
          const rows = yield* sql<TokenRow>`
            SELECT t.id, t.user_id, t.token_hash, t.name, t.created_at, t.expires_at, t.revoked_at,
                   t.last_used_at, u.handle AS user_handle
            FROM user_tokens t
            JOIN users u ON u.id = t.user_id
            WHERE (${filterUserId} IS NULL OR t.user_id = ${target.userId})
            ORDER BY t.created_at DESC
          `.pipe(Effect.mapError(toStorageError("AuthService.listTokens")))
          return rows.map(mapToken)
        })

        const ensureOwnerBootstrapToken = Effect.gen(function*() {
          const rows = yield* sql<{ readonly id: string }>`
            SELECT id FROM users WHERE role = 'owner' AND active = 1 ORDER BY created_at LIMIT 1
          `.pipe(Effect.mapError(toStorageError("AuthService.bootstrap.owner")))
          const owner = rows[0]
          if (!owner) return null
          const actor = yield* actors.resolveActor(owner.id, "human")
          const now = new Date().toISOString()
          yield* sql`
            UPDATE user_tokens SET revoked_at = ${now}
            WHERE user_id = ${owner.id} AND name = 'bootstrap' AND revoked_at IS NULL
          `.pipe(Effect.mapError(toStorageError("AuthService.bootstrap.revoke")))
          return yield* issue(actor, { name: "bootstrap", ttlHours: 8760 })
        })

        const workerTokens = new Map<string, WorkerTokenEntry>()

        const revokeWorkerTokensForAssignmentSync = (assignmentId: string): number => {
          let removed = 0
          for (const [id, entry] of workerTokens) {
            if (entry.assignmentId === assignmentId) {
              workerTokens.delete(id)
              removed += 1
            }
          }
          return removed
        }

        const issueWorkerToken = Effect.fn("AuthService.issueWorkerToken")(function*(input: {
          readonly assignmentId: string
          readonly workerId: string
          readonly profileId: string
          readonly actorHandle: string
          readonly ttlMs?: number
        }) {
          const assignmentId = input.assignmentId.trim()
          const workerId = input.workerId.trim()
          const profileId = input.profileId.trim()
          const actorHandle = input.actorHandle.trim()
          if (!assignmentId || !workerId || !profileId || !actorHandle) {
            return yield* new ValidationFailed({
              field: "assignmentId",
              reason: "assignmentId, workerId, profileId, and actorHandle are required to issue a worker token"
            })
          }
          const ttlMs = input.ttlMs ?? 12 * 60 * 60 * 1000
          if (!Number.isFinite(ttlMs) || ttlMs < 1000 || ttlMs > 24 * 60 * 60 * 1000) {
            return yield* new ValidationFailed({
              field: "ttlMs",
              reason: "Worker token ttlMs must be between 1000 and 86400000 ms"
            })
          }
          const actor = yield* actors.resolveActor(actorHandle, "agent")
          revokeWorkerTokensForAssignmentSync(assignmentId)
          const raw = `mvrkw_${randomBytes(32).toString("base64url")}`
          const digest = createHash("sha256").update(raw, "utf8").digest()
          const tokenId = makeId("wtok")
          const nowMs = Date.now()
          const expiresAtMs = nowMs + ttlMs
          const expiresAt = new Date(expiresAtMs).toISOString()
          workerTokens.set(tokenId, {
            tokenId,
            assignmentId,
            workerId,
            profileId,
            actor,
            digest,
            expiresAt,
            expiresAtMs
          })
          return {
            token: raw,
            tokenId,
            assignmentId,
            workerId,
            profileId,
            actor,
            expiresAt
          }
        })

        const resolveWorkerToken = (rawToken: string): Effect.Effect<ResolvedWorkerToken | null> =>
          Effect.sync(() => {
            const trimmed = rawToken.trim()
            if (!trimmed.startsWith("mvrkw_")) return null
            const candidate = createHash("sha256").update(trimmed, "utf8").digest()
            const nowMs = Date.now()
            let matched: WorkerTokenEntry | null = null
            for (const [id, entry] of workerTokens) {
              const digestMatches =
                entry.digest.length === candidate.length && timingSafeEqual(candidate, entry.digest)
              if (entry.expiresAtMs <= nowMs) {
                workerTokens.delete(id)
                continue
              }
              if (digestMatches) {
                matched = entry
              }
            }
            if (!matched) return null
            return {
              tokenId: matched.tokenId,
              assignmentId: matched.assignmentId,
              workerId: matched.workerId,
              profileId: matched.profileId,
              actor: matched.actor,
              expiresAt: matched.expiresAt
            }
          })

        const revokeWorkerTokensForAssignment = (assignmentId: string): Effect.Effect<number> =>
          Effect.sync(() => revokeWorkerTokensForAssignmentSync(assignmentId))

        const revokeAllWorkerTokens: Effect.Effect<number> = Effect.sync(() => {
          const count = workerTokens.size
          workerTokens.clear()
          return count
        })

        return AuthService.of({
          issueToken: issue,
          resolveToken,
          revokeToken,
          listTokens,
          ensureOwnerBootstrapToken,
          issueWorkerToken,
          resolveWorkerToken,
          revokeWorkerTokensForAssignment,
          revokeAllWorkerTokens
        })
      })
    )
}
