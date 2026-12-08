import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import {
  ApprovalRequired,
  NotFound,
  StorageError,
  Unauthorized,
  ValidationFailed
} from "../domain/errors.ts"
import { asApprovalId, asDocumentId, asMatterId, asUserId, makeId } from "../domain/ids.ts"
import type {
  ActorContext,
  Approval,
  ApprovalDecision,
  ApprovalStatus
} from "../domain/models.ts"
import { AuditService } from "./AuditService.ts"
import { hasMatterAuthority } from "./Authorization.ts"

export interface RequestApprovalInput {
  readonly assignmentId?: string | null
  readonly workerId?: string | null
  readonly matterId?: string | null
  readonly resource: string
  readonly operation: string
  readonly targetDocId?: string | null
  readonly targetVersion?: number | null
  readonly contentHash: string
  readonly policyVersion?: string
  readonly expiresAt?: string | null
  readonly correlationId?: string | null
  readonly interruptId?: string | null
  readonly runId?: string | null
  readonly capability?: string | null
  readonly payloadJson?: string | null
  readonly channel?: "direct" | "codemode" | null
  readonly threadId?: string | null
}

export interface ApprovalInterruptContext {
  readonly approvalId: string
  readonly interruptId: string
  readonly runId: string | null
  readonly assignmentId: string
  readonly capability: string
  readonly payload: unknown
  readonly channel: "direct" | "codemode"
  readonly threadId: string | null
}

export interface DecideApprovalInput {
  readonly approvalId: string
  readonly decision: ApprovalDecision
  readonly rationale?: string
}

export interface VerifyApprovalInput {
  readonly approvalId: string
  readonly actorId: string
  readonly assignmentId?: string | null
  readonly matterId?: string | null
  readonly resource: string
  readonly operation: string
  readonly targetDocId?: string | null
  readonly targetVersion?: number | null
  readonly contentHash: string
  readonly policyVersion: string
  readonly consume?: boolean
  readonly correlationId?: string | null
}

export interface ListApprovalsFilter {
  readonly status?: ApprovalStatus
  readonly matterId?: string
  readonly limit?: number
}

interface ApprovalRow {
  readonly id: string
  readonly actor_id: string
  readonly assignment_id: string | null
  readonly worker_id: string | null
  readonly matter_id: string | null
  readonly resource: string
  readonly operation: string
  readonly target_doc_id: string | null
  readonly target_version: number | null
  readonly content_hash: string
  readonly policy_version: string
  readonly status: ApprovalStatus
  readonly decided_by: string | null
  readonly decided_at: string | null
  readonly decision: ApprovalDecision | null
  readonly rationale: string | null
  readonly expires_at: string | null
  readonly interrupt_id: string | null
  readonly run_id: string | null
  readonly capability: string | null
  readonly payload_json: string | null
  readonly channel: "direct" | "codemode" | null
  readonly thread_id: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapApproval = (row: ApprovalRow): Approval => ({
  id: asApprovalId(row.id),
  actorId: asUserId(row.actor_id),
  assignmentId: row.assignment_id,
  workerId: row.worker_id,
  matterId: row.matter_id === null ? null : asMatterId(row.matter_id),
  resource: row.resource,
  operation: row.operation,
  targetDocId: row.target_doc_id === null ? null : asDocumentId(row.target_doc_id),
  targetVersion: row.target_version,
  contentHash: row.content_hash,
  policyVersion: row.policy_version,
  status: row.status,
  decidedBy: row.decided_by === null ? null : asUserId(row.decided_by),
  decidedAt: row.decided_at,
  decision: row.decision,
  rationale: row.rationale,
  expiresAt: row.expires_at,
  interruptId: row.interrupt_id,
  runId: row.run_id,
  capability: row.capability,
  channel: row.channel,
  threadId: row.thread_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class ApprovalService extends Context.Service<
  ApprovalService,
  {
    readonly requestApproval: (
      actor: ActorContext,
      input: RequestApprovalInput
    ) => Effect.Effect<Approval, ValidationFailed | StorageError>
    readonly decideApproval: (
      actor: ActorContext,
      input: DecideApprovalInput
    ) => Effect.Effect<Approval, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly revokeApproval: (
      actor: ActorContext,
      approvalId: string,
      rationale?: string
    ) => Effect.Effect<Approval, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly getApproval: (
      actor: ActorContext,
      approvalId: string
    ) => Effect.Effect<Approval, NotFound | Unauthorized | StorageError>
    readonly listApprovals: (
      actor: ActorContext,
      filter?: ListApprovalsFilter
    ) => Effect.Effect<ReadonlyArray<Approval>, StorageError>
    readonly countPending: (actor: ActorContext) => Effect.Effect<number, StorageError>
    readonly verifyAndConsume: (
      input: VerifyApprovalInput
    ) => Effect.Effect<Approval, ApprovalRequired | StorageError>
    readonly verifyUnboundApproval: (input: {
      readonly approvalId: string
      readonly resource: string
      readonly operation: string
      readonly contentHash: string
      readonly policyVersion: string
    }) => Effect.Effect<Approval, ApprovalRequired | StorageError>
    readonly getInterruptContext: (
      approvalId: string
    ) => Effect.Effect<ApprovalInterruptContext | null, StorageError>
  }
>()("mvryks/ApprovalService") {
  static readonly layer: Layer.Layer<
    ApprovalService,
    never,
    SqlClient.SqlClient | AuditService
  > = Layer.effect(
    ApprovalService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const loadById = (id: string) =>
        sql<ApprovalRow>`
          SELECT id, actor_id, assignment_id, worker_id, matter_id, resource, operation,
                 target_doc_id, target_version, content_hash, policy_version, status,
                 decided_by, decided_at, decision, rationale, expires_at,
                 interrupt_id, run_id, capability, payload_json, channel, thread_id,
                 created_at, updated_at
          FROM approvals
          WHERE id = ${id}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ApprovalService.loadById")))

      const requestApproval = Effect.fn("ApprovalService.requestApproval")(function*(
        actor: ActorContext,
        input: RequestApprovalInput
      ) {
        const resource = input.resource.trim()
        const operation = input.operation.trim()
        const contentHash = input.contentHash.trim()
        if (!resource) {
          return yield* new ValidationFailed({ field: "resource", reason: "Approval resource is required" })
        }
        if (!operation) {
          return yield* new ValidationFailed({ field: "operation", reason: "Approval operation is required" })
        }
        if (!contentHash) {
          return yield* new ValidationFailed({ field: "contentHash", reason: "Approval contentHash is required" })
        }

        const id = makeId("apr")
        const now = new Date().toISOString()
        const policyVersion = input.policyVersion?.trim() || "v1"
        const assignmentId = input.assignmentId ?? null
        const workerId = input.workerId ?? null
        const matterId = input.matterId ?? null
        const targetDocId = input.targetDocId ?? null
        const targetVersion = input.targetVersion ?? null
        const expiresAt = input.expiresAt ?? null
        const interruptId = input.interruptId ?? null
        const runId = input.runId ?? null
        const capability = input.capability ?? null
        const payloadJson = input.payloadJson ?? null
        const channel = input.channel ?? null
        const threadId = input.threadId ?? null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO approvals (
                  id, actor_id, assignment_id, worker_id, matter_id, resource, operation,
                  target_doc_id, target_version, content_hash, policy_version, status,
                  decided_by, decided_at, decision, rationale, expires_at,
                  interrupt_id, run_id, capability, payload_json, channel, thread_id,
                  created_at, updated_at
                ) VALUES (
                  ${id}, ${actor.userId}, ${assignmentId}, ${workerId}, ${matterId}, ${resource}, ${operation},
                  ${targetDocId}, ${targetVersion}, ${contentHash}, ${policyVersion}, 'pending',
                  ${null}, ${null}, ${null}, ${null}, ${expiresAt},
                  ${interruptId}, ${runId}, ${capability}, ${payloadJson}, ${channel}, ${threadId},
                  ${now}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId,
                action: "approval.requested",
                subjectKind: "Approval",
                subjectId: id,
                correlationId: input.correlationId ?? null,
                assignmentId,
                workerId,
                policyVersion,
                detail: { resource, operation, targetDocId, targetVersion, contentHash, interruptId, capability, threadId }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ApprovalService.requestApproval.tx")(err)
            )
          )

        return mapApproval({
          id,
          actor_id: actor.userId,
          assignment_id: assignmentId,
          worker_id: workerId,
          matter_id: matterId,
          resource,
          operation,
          target_doc_id: targetDocId,
          target_version: targetVersion,
          content_hash: contentHash,
          policy_version: policyVersion,
          status: "pending",
          decided_by: null,
          decided_at: null,
          decision: null,
          rationale: null,
          expires_at: expiresAt,
          interrupt_id: interruptId,
          run_id: runId,
          capability,
          payload_json: payloadJson,
          channel,
          thread_id: threadId,
          created_at: now,
          updated_at: now
        })
      })

      const decideApproval = Effect.fn("ApprovalService.decideApproval")(function*(
        actor: ActorContext,
        input: DecideApprovalInput
      ) {
        if (actor.performerKind !== "human") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "approval.decide",
            reason: "Only a human actor may approve or reject protected actions"
          })
        }

        const rows = yield* loadById(input.approvalId)
        const existing = rows[0]
        if (!existing) {
          return yield* new NotFound({ entity: "Approval", id: input.approvalId })
        }
        if (actor.role !== "owner") {
          if (existing.matter_id === null) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "approval.decide",
              reason: "Only a human workspace owner may approve or reject non-matter governance actions"
            })
          }
          const permitted = yield* hasMatterAuthority(sql, actor, existing.matter_id)
          if (!permitted) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "approval.decide",
              reason: `Action "approval.decide" requires workspace owner or matter authority delegation on matter "${existing.matter_id}"`
            })
          }
        }
        if (existing.status !== "pending") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Approval "${input.approvalId}" is "${existing.status}" and cannot be decided`
          })
        }
        if (existing.expires_at && Date.parse(existing.expires_at) <= Date.now()) {
          yield* sql`
            UPDATE approvals SET status = 'expired', updated_at = ${new Date().toISOString()}
            WHERE id = ${existing.id}
          `.pipe(Effect.mapError(toStorageError("ApprovalService.decide.expire")))
          return yield* new ValidationFailed({
            field: "expiresAt",
            reason: `Approval "${input.approvalId}" has expired`
          })
        }

        const now = new Date().toISOString()
        const nextStatus: ApprovalStatus = input.decision === "approved" ? "approved" : "rejected"
        const rationale = input.rationale?.trim() || null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE approvals
                SET status = ${nextStatus},
                    decided_by = ${actor.userId},
                    decided_at = ${now},
                    decision = ${input.decision},
                    rationale = ${rationale},
                    updated_at = ${now}
                WHERE id = ${existing.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: existing.matter_id,
                action: `approval.${nextStatus}`,
                subjectKind: "Approval",
                subjectId: existing.id,
                assignmentId: existing.assignment_id,
                workerId: existing.worker_id,
                policyVersion: existing.policy_version,
                detail: {
                  decision: input.decision,
                  rationale,
                  targetDocId: existing.target_doc_id,
                  targetVersion: existing.target_version,
                  contentHash: existing.content_hash
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ApprovalService.decideApproval.tx")(err)
            )
          )

        return mapApproval({
          ...existing,
          status: nextStatus,
          decided_by: actor.userId,
          decided_at: now,
          decision: input.decision,
          rationale,
          updated_at: now
        })
      })

      const revokeApproval = Effect.fn("ApprovalService.revokeApproval")(function*(
        actor: ActorContext,
        approvalId: string,
        rationale?: string
      ) {
        if (actor.performerKind !== "human") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "approval.revoke",
            reason: "Only a human actor may revoke an approval"
          })
        }

        const rows = yield* loadById(approvalId)
        const existing = rows[0]
        if (!existing) {
          return yield* new NotFound({ entity: "Approval", id: approvalId })
        }
        if (actor.role !== "owner") {
          if (existing.matter_id === null) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "approval.revoke",
              reason: "Only a human workspace owner may revoke non-matter governance approvals"
            })
          }
          const permitted = yield* hasMatterAuthority(sql, actor, existing.matter_id)
          if (!permitted) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "approval.revoke",
              reason: `Action "approval.revoke" requires workspace owner or matter authority delegation on matter "${existing.matter_id}"`
            })
          }
        }
        if (existing.status !== "approved" && existing.status !== "pending") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Approval "${approvalId}" is "${existing.status}" and cannot be revoked`
          })
        }

        const now = new Date().toISOString()
        const reason = rationale?.trim() || existing.rationale
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE approvals
                SET status = 'revoked', rationale = ${reason}, updated_at = ${now}
                WHERE id = ${existing.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: existing.matter_id,
                action: "approval.revoked",
                subjectKind: "Approval",
                subjectId: existing.id,
                assignmentId: existing.assignment_id,
                workerId: existing.worker_id,
                policyVersion: existing.policy_version,
                detail: { rationale: reason }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ApprovalService.revokeApproval.tx")(err)
            )
          )

        return mapApproval({
          ...existing,
          status: "revoked",
          rationale: reason,
          updated_at: now
        })
      })

      const getApproval = Effect.fn("ApprovalService.getApproval")(function*(
        actor: ActorContext,
        approvalId: string
      ) {
        const rows = yield* loadById(approvalId)
        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "Approval", id: approvalId })
        }
        if (actor.role !== "owner" && row.actor_id !== actor.userId) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "approval.get",
            reason: "Staff actors may only inspect their own approval requests"
          })
        }
        return mapApproval(row)
      })

      const listApprovals = Effect.fn("ApprovalService.listApprovals")(function*(
        actor: ActorContext,
        filter?: ListApprovalsFilter
      ) {
        const statusFilter = filter?.status ?? null
        const matterFilter = filter?.matterId ?? null
        const limit = filter?.limit ?? 100
        const actorFilter = actor.role === "owner" ? null : actor.userId

        const rows = yield* sql<ApprovalRow>`
          SELECT id, actor_id, assignment_id, worker_id, matter_id, resource, operation,
                 target_doc_id, target_version, content_hash, policy_version, status,
                 decided_by, decided_at, decision, rationale, expires_at,
                 interrupt_id, run_id, capability, payload_json, channel, thread_id,
                 created_at, updated_at
          FROM approvals
          WHERE (${statusFilter} IS NULL OR status = ${statusFilter})
            AND (${matterFilter} IS NULL OR matter_id = ${matterFilter})
            AND (${actorFilter} IS NULL OR actor_id = ${actorFilter})
          ORDER BY created_at DESC
          LIMIT ${limit}
        `.pipe(Effect.mapError(toStorageError("ApprovalService.listApprovals")))

        return rows.map(mapApproval)
      })

      const countPending = Effect.fn("ApprovalService.countPending")(function*(actor: ActorContext) {
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const rows = yield* sql<{ readonly count: number }>`
          SELECT COUNT(*) AS count FROM approvals
          WHERE status = 'pending' AND (${actorFilter} IS NULL OR actor_id = ${actorFilter})
        `.pipe(Effect.mapError(toStorageError("ApprovalService.countPending")))
        return rows[0]?.count ?? 0
      })

      const verifyAndConsume = Effect.fn("ApprovalService.verifyAndConsume")(function*(
        input: VerifyApprovalInput
      ) {
        const rows = yield* loadById(input.approvalId)
        const row = rows[0]
        const failApproval = (reason: string) =>
          Effect.gen(function*() {
            yield* Effect.ignore(
              audit.append({
                actorUserId: input.actorId,
                performerKind: "system",
                matterId: input.matterId ?? null,
                action: "approval.verification_failed",
                subjectKind: "Approval",
                subjectId: input.approvalId,
                correlationId: input.correlationId ?? null,
                assignmentId: input.assignmentId ?? null,
                policyVersion: input.policyVersion,
                detail: { reason, operation: input.operation, resource: input.resource }
              })
            )
            return yield* new ApprovalRequired({
              subjectKind: row?.resource ?? input.resource,
              subjectId: input.targetDocId ?? input.approvalId,
              action: `${input.operation} (${reason})`
            })
          })

        if (!row) {
          return yield* failApproval("approval not found")
        }
        if (row.status !== "approved" || row.decision !== "approved") {
          return yield* failApproval(`approval status is "${row.status}"`)
        }
        if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
          yield* sql`
            UPDATE approvals SET status = 'expired', updated_at = ${new Date().toISOString()}
            WHERE id = ${row.id}
          `.pipe(Effect.mapError(toStorageError("ApprovalService.verify.expire")))
          return yield* failApproval("approval expired")
        }

        // Strict hash & binding check: actor, assignment (if bound), matter, resource, operation, doc, version, contentHash, policyVersion
        const mismatch =
          row.actor_id !== input.actorId ||
          (row.assignment_id !== null && input.assignmentId !== undefined && row.assignment_id !== input.assignmentId) ||
          (row.matter_id ?? null) !== (input.matterId ?? null) ||
          row.resource !== input.resource ||
          row.operation !== input.operation ||
          (row.target_doc_id ?? null) !== (input.targetDocId ?? null) ||
          (row.target_version ?? null) !== (input.targetVersion ?? null) ||
          row.content_hash !== input.contentHash ||
          row.policy_version !== input.policyVersion

        if (mismatch) {
          return yield* failApproval("binding mismatch (target, operation, policyVersion, or contentHash changed)")
        }

        if (input.consume !== false) {
          const now = new Date().toISOString()
          yield* sql`
            UPDATE approvals SET status = 'consumed', updated_at = ${now}
            WHERE id = ${row.id}
          `.pipe(Effect.mapError(toStorageError("ApprovalService.verify.consume")))
          yield* audit.append({
            actorUserId: input.actorId,
            performerKind: "system",
            matterId: row.matter_id,
            action: "approval.consumed",
            subjectKind: "Approval",
            subjectId: row.id,
            correlationId: input.correlationId ?? null,
            assignmentId: input.assignmentId ?? row.assignment_id,
            workerId: row.worker_id,
            policyVersion: row.policy_version,
            detail: {
              operation: input.operation,
              resource: input.resource,
              targetDocId: input.targetDocId ?? null,
              contentHash: input.contentHash
            }
          })
          return mapApproval({ ...row, status: "consumed", updated_at: now })
        }

        return mapApproval(row)
      })

      const verifyUnboundApproval = Effect.fn("ApprovalService.verifyUnboundApproval")(function*(input: {
        readonly approvalId: string
        readonly resource: string
        readonly operation: string
        readonly contentHash: string
        readonly policyVersion: string
      }) {
        const rows = yield* loadById(input.approvalId)
        const row = rows[0]
        const failApproval = (reason: string) =>
          Effect.gen(function*() {
            yield* Effect.ignore(
              audit.append({
                actorUserId: row?.actor_id ?? "unknown",
                performerKind: "system",
                action: "approval.verification_failed",
                subjectKind: "Approval",
                subjectId: input.approvalId,
                detail: { reason, operation: input.operation, resource: input.resource }
              })
            )
            return yield* new ApprovalRequired({
              subjectKind: row?.resource ?? input.resource,
              subjectId: input.approvalId,
              action: `${input.operation} (${reason})`
            })
          })

        if (!row) return yield* failApproval("approval not found")
        if (row.status !== "approved" || row.decision !== "approved") {
          return yield* failApproval(`approval status is "${row.status}"`)
        }
        if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
          yield* sql`
            UPDATE approvals SET status = 'expired', updated_at = ${new Date().toISOString()}
            WHERE id = ${row.id}
          `.pipe(Effect.mapError(toStorageError("ApprovalService.verifyUnbound.expire")))
          return yield* failApproval("approval expired")
        }
        if (
          row.resource !== input.resource ||
          row.operation !== input.operation ||
          row.content_hash !== input.contentHash ||
          row.policy_version !== input.policyVersion
        ) {
          return yield* failApproval("binding mismatch (resource, operation, policyVersion, or contentHash changed)")
        }

        const now = new Date().toISOString()
        yield* sql`
          UPDATE approvals SET status = 'consumed', updated_at = ${now} WHERE id = ${row.id}
        `.pipe(Effect.mapError(toStorageError("ApprovalService.verifyUnbound.consume")))
        yield* audit.append({
          actorUserId: row.actor_id,
          performerKind: "system",
          action: "approval.consumed",
          subjectKind: "Approval",
          subjectId: row.id,
          matterId: row.matter_id,
          assignmentId: row.assignment_id,
          workerId: row.worker_id,
          policyVersion: row.policy_version,
          detail: {
            operation: input.operation,
            resource: input.resource,
            contentHash: input.contentHash
          }
        })
        return mapApproval({ ...row, status: "consumed", updated_at: now })
      })

      const parseInterruptPayload = (raw: string | null): unknown => {
        if (!raw) return {}
        try {
          return JSON.parse(raw) as unknown
        } catch {
          return {}
        }
      }

      const getInterruptContext = Effect.fn("ApprovalService.getInterruptContext")(function*(
        approvalId: string
      ) {
        const rows = yield* loadById(approvalId)
        const row = rows[0]
        if (!row || !row.interrupt_id || !row.assignment_id || !row.capability) {
          return null
        }
        return {
          approvalId: row.id,
          interruptId: row.interrupt_id,
          runId: row.run_id,
          assignmentId: row.assignment_id,
          capability: row.capability,
          payload: parseInterruptPayload(row.payload_json),
          channel: row.channel === "codemode" ? "codemode" : "direct",
          threadId: row.thread_id
        } satisfies ApprovalInterruptContext
      })

      return ApprovalService.of({
        requestApproval,
        decideApproval,
        revokeApproval,
        getApproval,
        listApprovals,
        countPending,
        verifyAndConsume,
        verifyUnboundApproval,
        getInterruptContext
      })
    })
  )
}
