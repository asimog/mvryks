import { createHash } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { ApprovalRequired, NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext } from "../../domain/models.ts"
import { ApprovalService } from "../../services/ApprovalService.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"

export const MEMORY_CATEGORIES = [
  "summary",
  "accepted_fact",
  "chronology",
  "instruction",
  "lawyer_decision",
  "legal_issue",
  "open_question",
  "research_finding",
  "authority",
  "drafting_progress",
  "activity_summary"
] as const

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number]

export const MEMORY_VERIFICATION_STATES = [
  "unverified_suggestion",
  "research_finding",
  "accepted_fact",
  "approved_decision"
] as const

export type MemoryVerificationState = (typeof MEMORY_VERIFICATION_STATES)[number]

export interface MemoryEntryRecord {
  readonly id: string
  readonly scopeKind: "matter" | "firm"
  readonly matterId: string | null
  readonly category: MemoryCategory
  readonly verificationState: MemoryVerificationState
  readonly content: string
  readonly sourceRefs: ReadonlyArray<unknown>
  readonly proposedBy: string
  readonly approvedBy: string | null
  readonly approvalId: string | null
  readonly supersededBy: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface ProposeMemoryInput {
  readonly scopeKind: "matter" | "firm"
  readonly matterId?: string
  readonly category: MemoryCategory
  readonly content: string
  readonly sourceRefs?: ReadonlyArray<unknown>
  readonly verificationState?: MemoryVerificationState
  readonly approvalId?: string
}

interface MemoryRow {
  readonly id: string
  readonly scope_kind: "matter" | "firm"
  readonly matter_id: string | null
  readonly category: MemoryCategory
  readonly verification_state: MemoryVerificationState
  readonly content: string
  readonly source_refs_json: string
  readonly proposed_by: string
  readonly approved_by: string | null
  readonly approval_id: string | null
  readonly superseded_by: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapEntry = (row: MemoryRow): MemoryEntryRecord => ({
  id: row.id,
  scopeKind: row.scope_kind,
  matterId: row.matter_id,
  category: row.category,
  verificationState: row.verification_state,
  content: row.content,
  sourceRefs: JSON.parse(row.source_refs_json) as ReadonlyArray<unknown>,
  proposedBy: row.proposed_by,
  approvedBy: row.approved_by,
  approvalId: row.approval_id,
  supersededBy: row.superseded_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export const memoryPromotionHash = (input: {
  readonly scopeKind: "matter" | "firm"
  readonly matterId: string | null
  readonly category: MemoryCategory
  readonly content: string
  readonly verificationState: MemoryVerificationState
}): string =>
  createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex")

const isProtectedState = (state: MemoryVerificationState): boolean =>
  state === "accepted_fact" || state === "approved_decision"

export class StructuredMemoryService extends Context.Service<
  StructuredMemoryService,
  {
    readonly propose: (
      actor: ActorContext,
      input: ProposeMemoryInput
    ) => Effect.Effect<
      MemoryEntryRecord,
      NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError
    >
    readonly list: (
      actor: ActorContext,
      filter?: {
        readonly scopeKind?: "matter" | "firm"
        readonly matterId?: string
        readonly category?: MemoryCategory
        readonly verificationState?: MemoryVerificationState
      }
    ) => Effect.Effect<ReadonlyArray<MemoryEntryRecord>, NotFound | Unauthorized | StorageError>
    readonly promote: (
      actor: ActorContext,
      input: {
        readonly entryId: string
        readonly verificationState: MemoryVerificationState
        readonly approvalId?: string
      }
    ) => Effect.Effect<
      MemoryEntryRecord,
      NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError
    >
  }
>()("mvryks/StructuredMemoryService") {
  static readonly layer: Layer.Layer<
    StructuredMemoryService,
    never,
    SqlClient.SqlClient | AuditService | ApprovalService
  > = Layer.effect(
    StructuredMemoryService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const approvals = yield* ApprovalService

      const load = (entryId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<MemoryRow>`
            SELECT id, scope_kind, matter_id, category, verification_state, content, source_refs_json,
                   proposed_by, approved_by, approval_id, superseded_by, created_at, updated_at
            FROM memory_entries WHERE id = ${entryId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("StructuredMemoryService.load")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "MemoryEntry", id: entryId })
          return row
        })

      const requireScopeAccess = (
        actor: ActorContext,
        scopeKind: "matter" | "firm",
        matterId: string | null
      ) =>
        Effect.gen(function*() {
          if (scopeKind === "matter") {
            if (!matterId) {
              return yield* new ValidationFailed({
                field: "matterId",
                reason: "Matter-scoped memory requires a matterId"
              })
            }
            yield* requireMatterAccess(sql, actor, matterId, "memory")
          }
        })

      const verifyPromotion = (
        actor: ActorContext,
        input: {
          readonly scopeKind: "matter" | "firm"
          readonly matterId: string | null
          readonly category: MemoryCategory
          readonly content: string
          readonly verificationState: MemoryVerificationState
          readonly approvalId?: string
        }
      ) =>
        Effect.gen(function*() {
          if (actor.performerKind !== "agent" || !isProtectedState(input.verificationState)) {
            return null
          }
          if (!input.approvalId) {
            return yield* new ApprovalRequired({
              subjectKind: "MemoryEntry",
              subjectId: input.matterId ?? "firm",
              action: `structuredMemory.${input.verificationState}`
            })
          }
          const contentHash = memoryPromotionHash({
            scopeKind: input.scopeKind,
            matterId: input.matterId,
            category: input.category,
            content: input.content,
            verificationState: input.verificationState
          })
          yield* approvals.verifyAndConsume({
            approvalId: input.approvalId,
            actorId: actor.userId,
            matterId: input.matterId,
            resource: "MemoryEntry",
            operation: "structuredMemory.promote",
            contentHash,
            policyVersion: "v1",
            consume: true
          })
          return input.approvalId
        })

      const propose = Effect.fn("StructuredMemoryService.propose")(function*(
        actor: ActorContext,
        input: ProposeMemoryInput
      ) {
        const content = input.content.trim()
        if (!content) return yield* new ValidationFailed({ field: "content", reason: "Memory content is required" })
        if (input.scopeKind === "firm" && input.matterId !== undefined) {
          return yield* new ValidationFailed({
            field: "matterId",
            reason: "Firm-scoped memory cannot carry a matterId"
          })
        }
        const matterId = input.scopeKind === "matter" ? (input.matterId ?? null) : null
        yield* requireScopeAccess(actor, input.scopeKind, matterId)

        const requestedState = input.verificationState ??
          (actor.performerKind === "agent" ? "unverified_suggestion" : "unverified_suggestion")
        const approvalId = yield* verifyPromotion(actor, {
          scopeKind: input.scopeKind,
          matterId,
          category: input.category,
          content,
          verificationState: requestedState,
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        })

        const id = makeId("mem")
        const now = new Date().toISOString()
        const sourceRefs = input.sourceRefs ?? []
        const approvedBy = isProtectedState(requestedState) ? actor.userId : null
        yield* sql`
          INSERT INTO memory_entries (
            id, scope_kind, matter_id, category, verification_state, content, source_refs_json,
            proposed_by, approved_by, approval_id, superseded_by, created_at, updated_at
          ) VALUES (
            ${id}, ${input.scopeKind}, ${matterId}, ${input.category}, ${requestedState}, ${content},
            ${JSON.stringify(sourceRefs)}, ${actor.userId}, ${approvedBy}, ${approvalId}, ${null}, ${now}, ${now}
          )
        `.pipe(Effect.mapError(toStorageError("StructuredMemoryService.propose")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId,
          action: "memory.proposed",
          subjectKind: "MemoryEntry",
          subjectId: id,
          detail: { category: input.category, verificationState: requestedState, scopeKind: input.scopeKind }
        })
        return {
          id,
          scopeKind: input.scopeKind,
          matterId,
          category: input.category,
          verificationState: requestedState,
          content,
          sourceRefs,
          proposedBy: actor.userId,
          approvedBy,
          approvalId,
          supersededBy: null,
          createdAt: now,
          updatedAt: now
        }
      })

      const list = Effect.fn("StructuredMemoryService.list")(function*(
        actor: ActorContext,
        filter?: {
          readonly scopeKind?: "matter" | "firm"
          readonly matterId?: string
          readonly category?: MemoryCategory
          readonly verificationState?: MemoryVerificationState
        }
      ) {
        const matterId = filter?.matterId ?? null
        if (matterId) {
          yield* requireMatterAccess(sql, actor, matterId, "memory.list")
        }
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const rows = yield* sql<MemoryRow>`
          SELECT id, scope_kind, matter_id, category, verification_state, content, source_refs_json,
                 proposed_by, approved_by, approval_id, superseded_by, created_at, updated_at
          FROM memory_entries m
          WHERE (${filter?.scopeKind ?? null} IS NULL OR m.scope_kind = ${filter?.scopeKind ?? null})
            AND (${matterId} IS NULL OR m.matter_id = ${matterId})
            AND (${filter?.category ?? null} IS NULL OR m.category = ${filter?.category ?? null})
            AND (${filter?.verificationState ?? null} IS NULL OR m.verification_state = ${filter?.verificationState ?? null})
            AND (
              ${actorFilter} IS NULL
              OR m.matter_id IS NULL
              OR m.matter_id IN (SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter})
            )
          ORDER BY m.updated_at DESC
        `.pipe(Effect.mapError(toStorageError("StructuredMemoryService.list")))
        return rows.map(mapEntry)
      })

      const promote = Effect.fn("StructuredMemoryService.promote")(function*(
        actor: ActorContext,
        input: {
          readonly entryId: string
          readonly verificationState: MemoryVerificationState
          readonly approvalId?: string
        }
      ) {
        if (!isProtectedState(input.verificationState) && actor.performerKind === "agent") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "memory.promote",
            reason: "Agents may only promote memory through accepted fact/decision approval"
          })
        }
        const row = yield* load(input.entryId)
        yield* requireScopeAccess(actor, row.scope_kind, row.matter_id)
        const approvalId = yield* verifyPromotion(actor, {
          scopeKind: row.scope_kind,
          matterId: row.matter_id,
          category: row.category,
          content: row.content,
          verificationState: input.verificationState,
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        })
        const now = new Date().toISOString()
        const approvedBy = isProtectedState(input.verificationState) ? actor.userId : row.approved_by
        yield* sql`
          UPDATE memory_entries
          SET verification_state = ${input.verificationState}, approved_by = ${approvedBy},
              approval_id = COALESCE(${approvalId}, approval_id), updated_at = ${now}
          WHERE id = ${row.id}
        `.pipe(Effect.mapError(toStorageError("StructuredMemoryService.promote")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: row.matter_id,
          action: "memory.promoted",
          subjectKind: "MemoryEntry",
          subjectId: row.id,
          detail: { from: row.verification_state, to: input.verificationState }
        })
        return { ...mapEntry(row), verificationState: input.verificationState, approvedBy, approvalId, updatedAt: now }
      })

      return StructuredMemoryService.of({ propose, list, promote })
    })
  )
}
