import { createHash } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import type { TrustedAssignmentContext } from "../../domain/assignment.ts"
import { FileConflict, NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import {
  asAnchorId,
  asDocumentId,
  asMatterId,
  asUserId,
  asVerificationCheckId,
  asVerificationEvidenceId,
  asVerificationId,
  makeId
} from "../../domain/ids.ts"
import type {
  ActorContext,
  VerificationCheck,
  VerificationCheckOutcome,
  VerificationDecision,
  VerificationDetail,
  VerificationEvidence,
  VerificationEvidenceSourceKind,
  VerificationRecord,
  VerificationStatus
} from "../../domain/models.ts"
import { toStorageError } from "../../domain/storageErrors.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess, requireMatterAuthority } from "../../services/Authorization.ts"
import { DocumentService } from "../documents/public.ts"
import {
  canTransitionVerificationStatus,
  isDecisionTransitionAllowed,
  isTerminalVerificationStatus
} from "./stateMachine.ts"

export interface RequestVerificationInput {
  readonly matterId: string
  readonly subjectKind: string
  readonly subjectId: string
  readonly title: string
  readonly claim?: string
  readonly targetSha256?: string
  readonly targetVersionNo?: number
  readonly assignment?: TrustedAssignmentContext
}

export interface SubmitVerificationEvidenceInput {
  readonly verificationId: string
  readonly sourceKind: VerificationEvidenceSourceKind
  readonly documentId?: string
  readonly versionNo?: number
  readonly anchorId?: string
  readonly sha256: string
  readonly excerpt?: string
  readonly provenance?: Readonly<Record<string, unknown>>
  readonly assignment?: TrustedAssignmentContext
}

export interface DecideVerificationInput {
  readonly verificationId: string
  readonly decision: VerificationDecision
  readonly rationale?: string
}

export interface ListVerificationsFilter {
  readonly matterId?: string
  readonly status?: VerificationStatus
}

interface VerificationRow {
  readonly id: string
  readonly matter_id: string
  readonly subject_kind: string
  readonly subject_id: string
  readonly title: string
  readonly claim: string
  readonly status: VerificationStatus
  readonly target_sha256: string | null
  readonly target_version_no: number | null
  readonly assignment_id: string | null
  readonly worker_id: string | null
  readonly requested_by: string
  readonly decided_by: string | null
  readonly decision_rationale: string | null
  readonly decided_at: string | null
  readonly created_at: string
  readonly updated_at: string
}

interface EvidenceRow {
  readonly id: string
  readonly verification_id: string
  readonly document_id: string | null
  readonly version_no: number | null
  readonly anchor_id: string | null
  readonly sha256: string
  readonly source_kind: VerificationEvidenceSourceKind
  readonly provenance_json: string
  readonly excerpt: string
  readonly submitted_by: string
  readonly created_at: string
}

interface CheckRow {
  readonly id: string
  readonly verification_id: string
  readonly check_name: string
  readonly outcome: VerificationCheckOutcome
  readonly detail_json: string
  readonly checked_by: string
  readonly created_at: string
}

const SHA256_RE = /^[0-9a-f]{64}$/i
const sha256Hex = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex")

const mapRecord = (row: VerificationRow): VerificationRecord => ({
  id: asVerificationId(row.id),
  matterId: asMatterId(row.matter_id),
  subjectKind: row.subject_kind,
  subjectId: row.subject_id,
  title: row.title,
  claim: row.claim,
  status: row.status,
  targetSha256: row.target_sha256,
  targetVersionNo: row.target_version_no,
  assignmentId: row.assignment_id,
  workerId: row.worker_id,
  requestedBy: asUserId(row.requested_by),
  decidedBy: row.decided_by === null ? null : asUserId(row.decided_by),
  decisionRationale: row.decision_rationale,
  decidedAt: row.decided_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const mapEvidence = (row: EvidenceRow): VerificationEvidence => ({
  id: asVerificationEvidenceId(row.id),
  verificationId: asVerificationId(row.verification_id),
  documentId: row.document_id === null ? null : asDocumentId(row.document_id),
  versionNo: row.version_no,
  anchorId: row.anchor_id === null ? null : asAnchorId(row.anchor_id),
  sha256: row.sha256,
  sourceKind: row.source_kind,
  provenance: JSON.parse(row.provenance_json) as Readonly<Record<string, unknown>>,
  excerpt: row.excerpt,
  submittedBy: asUserId(row.submitted_by),
  createdAt: row.created_at
})

const mapCheck = (row: CheckRow): VerificationCheck => ({
  id: asVerificationCheckId(row.id),
  verificationId: asVerificationId(row.verification_id),
  checkName: row.check_name,
  outcome: row.outcome,
  detail: JSON.parse(row.detail_json) as Readonly<Record<string, unknown>>,
  checkedBy: asUserId(row.checked_by),
  createdAt: row.created_at
})

export class VerificationService extends Context.Service<
  VerificationService,
  {
    readonly request: (
      actor: ActorContext,
      input: RequestVerificationInput
    ) => Effect.Effect<VerificationRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly submitEvidence: (
      actor: ActorContext,
      input: SubmitVerificationEvidenceInput
    ) => Effect.Effect<VerificationDetail, NotFound | Unauthorized | ValidationFailed | FileConflict | StorageError>
    readonly decide: (
      actor: ActorContext,
      input: DecideVerificationInput
    ) => Effect.Effect<VerificationDetail, NotFound | Unauthorized | ValidationFailed | FileConflict | StorageError>
    readonly list: (
      actor: ActorContext,
      filter?: ListVerificationsFilter
    ) => Effect.Effect<ReadonlyArray<VerificationRecord>, NotFound | Unauthorized | StorageError>
    readonly get: (
      actor: ActorContext,
      verificationId: string
    ) => Effect.Effect<VerificationDetail, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/VerificationService") {
  static readonly layer: Layer.Layer<
    VerificationService,
    never,
    SqlClient.SqlClient | AuditService | DocumentService
  > = Layer.effect(
    VerificationService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const docs = yield* DocumentService

      const loadRow = (verificationId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<VerificationRow>`
            SELECT id, matter_id, subject_kind, subject_id, title, claim, status,
                   target_sha256, target_version_no, assignment_id, worker_id,
                   requested_by, decided_by, decision_rationale, decided_at, created_at, updated_at
            FROM verification_records WHERE id = ${verificationId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("VerificationService.loadRow")))
          const row = rows[0]
          if (!row) {
            return yield* new NotFound({ entity: "VerificationRecord", id: verificationId })
          }
          return row
        })

      const loadChildren = (verificationId: string) =>
        Effect.gen(function*() {
          const evidenceRows = yield* sql<EvidenceRow>`
            SELECT id, verification_id, document_id, version_no, anchor_id, sha256, source_kind,
                   provenance_json, excerpt, submitted_by, created_at
            FROM verification_evidence WHERE verification_id = ${verificationId} ORDER BY created_at ASC
          `.pipe(Effect.mapError(toStorageError("VerificationService.loadEvidence")))
          const checkRows = yield* sql<CheckRow>`
            SELECT id, verification_id, check_name, outcome, detail_json, checked_by, created_at
            FROM verification_checks WHERE verification_id = ${verificationId} ORDER BY created_at ASC
          `.pipe(Effect.mapError(toStorageError("VerificationService.loadChecks")))
          return {
            evidence: evidenceRows.map(mapEvidence),
            checks: checkRows.map(mapCheck)
          }
        })

      const request = Effect.fn("VerificationService.request")(function*(
        actor: ActorContext,
        input: RequestVerificationInput
      ) {
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "verification.request")
        const subjectKind = input.subjectKind.trim()
        const subjectId = input.subjectId.trim()
        const title = input.title.trim()
        const claim = input.claim?.trim() ?? ""
        if (!subjectKind) {
          return yield* new ValidationFailed({ field: "subjectKind", reason: "subjectKind is required" })
        }
        if (!subjectId) {
          return yield* new ValidationFailed({ field: "subjectId", reason: "subjectId is required" })
        }
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "title is required" })
        }
        const targetSha = input.targetSha256?.trim() ?? null
        if (targetSha !== null && !SHA256_RE.test(targetSha)) {
          return yield* new ValidationFailed({
            field: "targetSha256",
            reason: "targetSha256 must be a valid 64-character SHA-256 hex digest"
          })
        }

        const id = makeId("ver")
        const checkId = makeId("vck")
        const now = new Date().toISOString()
        const assignmentId = input.assignment?.assignmentId ?? null
        const workerId = input.assignment?.workerId ?? null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO verification_records (
                  id, matter_id, subject_kind, subject_id, title, claim, status,
                  target_sha256, target_version_no, assignment_id, worker_id,
                  requested_by, decided_by, decision_rationale, decided_at, created_at, updated_at
                ) VALUES (
                  ${id}, ${matter.id}, ${subjectKind}, ${subjectId}, ${title}, ${claim}, 'unverified',
                  ${targetSha}, ${input.targetVersionNo ?? null}, ${assignmentId}, ${workerId},
                  ${actor.userId}, ${null}, ${null}, ${null}, ${now}, ${now}
                )
              `
              yield* sql`
                INSERT INTO verification_checks (
                  id, verification_id, check_name, outcome, detail_json, checked_by, created_at
                ) VALUES (
                  ${checkId}, ${id}, 'request_created', 'passed',
                  ${JSON.stringify({ subjectKind, subjectId, targetSha256: targetSha })},
                  ${actor.userId}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "verification.requested",
                subjectKind: "VerificationRecord",
                subjectId: id,
                correlationId: input.assignment?.correlationId ?? null,
                assignmentId,
                workerId,
                detail: { targetKind: subjectKind, targetId: subjectId, title, targetSha256: targetSha }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("VerificationService.request.tx")(err)
            )
          )

        return mapRecord({
          id,
          matter_id: matter.id,
          subject_kind: subjectKind,
          subject_id: subjectId,
          title,
          claim,
          status: "unverified",
          target_sha256: targetSha,
          target_version_no: input.targetVersionNo ?? null,
          assignment_id: assignmentId,
          worker_id: workerId,
          requested_by: actor.userId,
          decided_by: null,
          decision_rationale: null,
          decided_at: null,
          created_at: now,
          updated_at: now
        })
      })

      const submitEvidence = Effect.fn("VerificationService.submitEvidence")(function*(
        actor: ActorContext,
        input: SubmitVerificationEvidenceInput
      ) {
        const row = yield* loadRow(input.verificationId)
        yield* requireMatterAccess(sql, actor, row.matter_id, "verification.submitEvidence")

        if (isTerminalVerificationStatus(row.status)) {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Verification "${row.id}" is already "${row.status}" and cannot accept more evidence`
          })
        }
        const sha256 = input.sha256.trim().toLowerCase()
        if (!SHA256_RE.test(sha256)) {
          return yield* new ValidationFailed({
            field: "sha256",
            reason: "Evidence sha256 must be a valid 64-character SHA-256 hex digest"
          })
        }

        let resolvedDocId: string | null = input.documentId?.trim() || null
        let resolvedVersionNo: number | null = input.versionNo ?? null
        let resolvedAnchorId: string | null = input.anchorId?.trim() || null

        if ((input.sourceKind === "document" || input.sourceKind === "anchor") && !resolvedDocId) {
          return yield* new ValidationFailed({
            field: "documentId",
            reason: `documentId is required for sourceKind "${input.sourceKind}"`
          })
        }

        if (resolvedDocId !== null) {
          const hist = yield* docs.getDocumentHistory(actor, resolvedDocId)
          const isMatterDoc = hist.document.scopeKind === "matter" && hist.document.matterId === row.matter_id
          const isSharedLegalOrFirmDoc =
            hist.document.scopeKind === "firm" || hist.document.scopeKind === "legal_source"
          if (!isMatterDoc && !isSharedLegalOrFirmDoc) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "verification.submitEvidence",
              reason: `Evidence document "${resolvedDocId}" (scope "${hist.document.scopeKind}") is not valid evidence for Matter "${row.matter_id}"`
            })
          }
          const latest = hist.versions[0]
          const targetVer =
            resolvedVersionNo !== null
              ? hist.versions.find((v) => v.versionNo === resolvedVersionNo)
              : latest
          if (!targetVer) {
            return yield* new NotFound({
              entity: "DocumentVersion",
              id: `${resolvedDocId}@v${resolvedVersionNo ?? "latest"}`
            })
          }
          resolvedVersionNo = targetVer.versionNo
          if (targetVer.sha256.toLowerCase() !== sha256) {
            return yield* new FileConflict({
              documentId: hist.document.id,
              relativePath: hist.document.relativePath,
              expectedSha256: sha256,
              actualSha256: targetVer.sha256
            })
          }
          if (latest && targetVer.versionNo === latest.versionNo) {
            const snap = yield* docs.readDocumentBytes(actor, resolvedDocId)
            const diskSha = sha256Hex(snap.bytes).toLowerCase()
            if (diskSha !== sha256) {
              return yield* new FileConflict({
                documentId: hist.document.id,
                relativePath: hist.document.relativePath,
                expectedSha256: sha256,
                actualSha256: diskSha
              })
            }
          }
          if (resolvedAnchorId !== null) {
            const anchors = yield* docs.listAnchors(actor, resolvedDocId)
            const matchedAnchor = anchors.find((a) => a.id === resolvedAnchorId)
            if (!matchedAnchor) {
              return yield* new NotFound({ entity: "DocumentAnchor", id: resolvedAnchorId })
            }
            if (matchedAnchor.status === "detached") {
              return yield* new ValidationFailed({
                field: "anchorId",
                reason: `Anchor "${resolvedAnchorId}" is detached and cannot verify evidence until re-anchored`
              })
            }
          }
        } else if (input.sourceKind === "external_hash" || input.sourceKind === "citation") {
          const prov = input.provenance ?? {}
          const hasRef =
            (typeof prov.url === "string" && prov.url.trim().length > 0) ||
            (typeof prov.citation === "string" && prov.citation.trim().length > 0) ||
            (typeof prov.sourceRef === "string" && prov.sourceRef.trim().length > 0) ||
            (typeof prov.title === "string" && prov.title.trim().length > 0)
          if (!hasRef) {
            return yield* new ValidationFailed({
              field: "provenance",
              reason: `Non-empty citation/url/sourceRef/title provenance is required for sourceKind "${input.sourceKind}"`
            })
          }
        }

        let targetDriftCheck: { readonly name: string; readonly outcome: VerificationCheckOutcome; readonly detail: Record<string, unknown> } | null = null
        if (row.target_sha256 && row.subject_kind.toLowerCase() === "document") {
          const targetHist = yield* docs.getDocumentHistory(actor, row.subject_id)
          const currentTargetSha = targetHist.versions[0]?.sha256.toLowerCase() ?? null
          const matchesTarget = currentTargetSha === row.target_sha256.toLowerCase()
          targetDriftCheck = {
            name: "target_hash_match",
            outcome: matchesTarget ? "passed" : "failed",
            detail: {
              expectedTargetSha256: row.target_sha256,
              actualTargetSha256: currentTargetSha,
              targetVersionNo: targetHist.versions[0]?.versionNo ?? null
            }
          }
        }

        const nextStatus: VerificationStatus =
          row.status === "in_review"
            ? "in_review"
            : canTransitionVerificationStatus(row.status, "in_review")
              ? "in_review"
              : row.status
        const evidenceId = makeId("vev")
        const checkId = makeId("vck")
        const targetCheckId = makeId("vck")
        const now = new Date().toISOString()
        const provenance: Record<string, unknown> = {
          ...input.provenance,
          actorId: actor.userId,
          actorHandle: actor.handle,
          performerKind: actor.performerKind,
          ...(input.assignment ? { assignmentId: input.assignment.assignmentId, workerId: input.assignment.workerId } : {})
        }
        const excerpt = input.excerpt?.trim() ?? ""

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO verification_evidence (
                  id, verification_id, document_id, version_no, anchor_id, sha256, source_kind,
                  provenance_json, excerpt, submitted_by, created_at
                ) VALUES (
                  ${evidenceId}, ${row.id}, ${resolvedDocId}, ${resolvedVersionNo}, ${resolvedAnchorId},
                  ${sha256}, ${input.sourceKind}, ${JSON.stringify(provenance)}, ${excerpt}, ${actor.userId}, ${now}
                )
              `
              yield* sql`
                INSERT INTO verification_checks (
                  id, verification_id, check_name, outcome, detail_json, checked_by, created_at
                ) VALUES (
                  ${checkId}, ${row.id}, ${resolvedDocId ? "hash_and_provenance" : "provenance_recorded"},
                  'passed', ${JSON.stringify({ evidenceId, sha256, documentId: resolvedDocId, versionNo: resolvedVersionNo, anchorId: resolvedAnchorId })},
                  ${actor.userId}, ${now}
                )
              `
              if (targetDriftCheck !== null) {
                yield* sql`
                  INSERT INTO verification_checks (
                    id, verification_id, check_name, outcome, detail_json, checked_by, created_at
                  ) VALUES (
                    ${targetCheckId}, ${row.id}, ${targetDriftCheck.name}, ${targetDriftCheck.outcome},
                    ${JSON.stringify(targetDriftCheck.detail)}, ${actor.userId}, ${now}
                  )
                `
              }
              yield* sql`
                UPDATE verification_records SET status = ${nextStatus}, updated_at = ${now}
                WHERE id = ${row.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: row.matter_id,
                action: "verification.evidence_submitted",
                subjectKind: "VerificationRecord",
                subjectId: row.id,
                correlationId: input.assignment?.correlationId ?? null,
                assignmentId: input.assignment?.assignmentId ?? null,
                workerId: input.assignment?.workerId ?? null,
                detail: { evidenceId, sourceKind: input.sourceKind, sha256, status: nextStatus }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("VerificationService.submitEvidence.tx")(err)
            )
          )

        const children = yield* loadChildren(row.id)
        return {
          record: mapRecord({ ...row, status: nextStatus, updated_at: now }),
          ...children
        } satisfies VerificationDetail
      })

      const decide = Effect.fn("VerificationService.decide")(function*(
        actor: ActorContext,
        input: DecideVerificationInput
      ) {
        const row = yield* loadRow(input.verificationId)
        yield* requireMatterAuthority(sql, actor, row.matter_id, "verification.decide")
        yield* requireMatterAccess(sql, actor, row.matter_id, "verification.decide")

        if (!isDecisionTransitionAllowed(row.status, input.decision)) {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Cannot transition verification "${row.id}" from "${row.status}" to "${input.decision}"`
          })
        }

        const childrenBefore = yield* loadChildren(row.id)
        if (input.decision === "verified") {
          if (childrenBefore.evidence.length === 0) {
            return yield* new ValidationFailed({
              field: "evidence",
              reason: "At least one validated evidence item is required before marking verification as verified"
            })
          }

          if (row.target_sha256 && row.subject_kind.toLowerCase() === "document") {
            const targetHist = yield* docs.getDocumentHistory(actor, row.subject_id)
            const currentSha = targetHist.versions[0]?.sha256.toLowerCase() ?? ""
            if (currentSha !== row.target_sha256.toLowerCase()) {
              return yield* new ValidationFailed({
                field: "targetSha256",
                reason: `Target document "${row.subject_id}" drifted from pinned SHA-256 "${row.target_sha256}" to "${currentSha}"`
              })
            }
          }

          for (const ev of childrenBefore.evidence) {
            if (!ev.documentId) continue
            const hist = yield* docs.getDocumentHistory(actor, ev.documentId)
            const latest = hist.versions[0]
            const ver =
              ev.versionNo !== null
                ? hist.versions.find((v) => v.versionNo === ev.versionNo)
                : latest
            if (!ver || ver.sha256.toLowerCase() !== ev.sha256.toLowerCase()) {
              return yield* new FileConflict({
                documentId: ev.documentId,
                relativePath: hist.document.relativePath,
                expectedSha256: ev.sha256,
                actualSha256: ver?.sha256 ?? "missing"
              })
            }
            if (latest && ver.versionNo === latest.versionNo) {
              const snap = yield* docs.readDocumentBytes(actor, ev.documentId)
              const diskSha = sha256Hex(snap.bytes).toLowerCase()
              if (diskSha !== ev.sha256.toLowerCase()) {
                return yield* new FileConflict({
                  documentId: ev.documentId,
                  relativePath: hist.document.relativePath,
                  expectedSha256: ev.sha256,
                  actualSha256: diskSha
                })
              }
            }
            if (ev.anchorId) {
              const anchors = yield* docs.listAnchors(actor, ev.documentId)
              const anchor = anchors.find((a) => a.id === ev.anchorId)
              if (!anchor || anchor.status === "detached") {
                return yield* new ValidationFailed({
                  field: "anchorId",
                  reason: `Evidence anchor "${ev.anchorId}" is missing or detached on latest document state`
                })
              }
            }
          }
        }

        const now = new Date().toISOString()
        const rationale = input.rationale?.trim() || null
        const checkId = makeId("vck")
        const checkOutcome: VerificationCheckOutcome =
          input.decision === "verified" ? "passed" : input.decision === "rejected" ? "failed" : "pending"

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE verification_records
                SET status = ${input.decision},
                    decided_by = ${actor.userId},
                    decision_rationale = ${rationale},
                    decided_at = ${now},
                    updated_at = ${now}
                WHERE id = ${row.id}
              `
              yield* sql`
                INSERT INTO verification_checks (
                  id, verification_id, check_name, outcome, detail_json, checked_by, created_at
                ) VALUES (
                  ${checkId}, ${row.id}, 'human_owner_decision', ${checkOutcome},
                  ${JSON.stringify({ decision: input.decision, rationale })},
                  ${actor.userId}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: row.matter_id,
                action: "verification.decided",
                subjectKind: "VerificationRecord",
                subjectId: row.id,
                detail: { decision: input.decision, rationale, evidenceCount: childrenBefore.evidence.length }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("VerificationService.decide.tx")(err)
            )
          )

        const childrenAfter = yield* loadChildren(row.id)
        return {
          record: mapRecord({
            ...row,
            status: input.decision,
            decided_by: actor.userId,
            decision_rationale: rationale,
            decided_at: now,
            updated_at: now
          }),
          ...childrenAfter
        } satisfies VerificationDetail
      })

      const list = Effect.fn("VerificationService.list")(function*(
        actor: ActorContext,
        filter?: ListVerificationsFilter
      ) {
        let matterId: string | null = null
        if (filter?.matterId?.trim()) {
          const matter = yield* requireMatterAccess(sql, actor, filter.matterId.trim(), "verification.list")
          matterId = matter.id
        }
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const statusFilter = filter?.status ?? null
        const rows = yield* sql<VerificationRow>`
          SELECT id, matter_id, subject_kind, subject_id, title, claim, status,
                 target_sha256, target_version_no, assignment_id, worker_id,
                 requested_by, decided_by, decision_rationale, decided_at, created_at, updated_at
          FROM verification_records v
          WHERE (${matterId} IS NULL OR v.matter_id = ${matterId})
            AND (${statusFilter} IS NULL OR v.status = ${statusFilter})
            AND (${actorFilter} IS NULL OR v.matter_id IN (
              SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}
            ))
          ORDER BY v.updated_at DESC
        `.pipe(Effect.mapError(toStorageError("VerificationService.list")))
        return rows.map(mapRecord)
      })

      const get = Effect.fn("VerificationService.get")(function*(
        actor: ActorContext,
        verificationId: string
      ) {
        const row = yield* loadRow(verificationId)
        yield* requireMatterAccess(sql, actor, row.matter_id, "verification.get")
        const children = yield* loadChildren(row.id)
        return {
          record: mapRecord(row),
          ...children
        } satisfies VerificationDetail
      })

      return VerificationService.of({
        request,
        submitEvidence,
        decide,
        list,
        get
      })
    })
  )
}
