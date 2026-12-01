import { createHash } from "node:crypto"
import * as nodePath from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import type { TrustedAssignmentContext } from "../../domain/assignment.ts"
import {
  ApprovalRequired,
  FileConflict,
  NotFound,
  StorageError,
  Unauthorized,
  ValidationFailed
} from "../../domain/errors.ts"
import type {
  ActorContext,
  Approval,
  Document,
  DocumentVersion
} from "../../domain/models.ts"
import { ApprovalService } from "../../services/ApprovalService.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"
import { DocumentService, type DocumentWithVersions } from "./service.ts"
import type { ExtractedTextPage } from "./DocumentExtraction.ts"
import { PolicyService } from "../../services/PolicyService.ts"
import { resolveSafeSubpath } from "../../services/WorkerWorkspaceService.ts"
import { WorkspaceService } from "../../services/WorkspaceService.ts"

export interface BrokerContext {
  readonly actor: ActorContext
  readonly assignment?: TrustedAssignmentContext | undefined
}

export interface BrokerReadFileResult {
  readonly document: Document
  readonly version: DocumentVersion
  readonly content: string
  readonly sha256: string
}

export interface BrokerAssignedFileEntry {
  readonly documentId: string
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly status: string
  readonly lifecycleState: string
  readonly ownerAssignmentId: string | null
}

const sha256Text = (text: string): string =>
  createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex")

export class FileBrokerService extends Context.Service<
  FileBrokerService,
  {
    readonly listAssignedFiles: (
      ctx: BrokerContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<BrokerAssignedFileEntry>, NotFound | Unauthorized | ApprovalRequired | StorageError>
    readonly readEvidence: (
      ctx: BrokerContext,
      input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
    ) => Effect.Effect<BrokerReadFileResult, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly readDocument: (
      ctx: BrokerContext,
      input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
    ) => Effect.Effect<BrokerReadFileResult, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly extractText: (
      ctx: BrokerContext,
      input: { readonly matterId: string; readonly documentId: string }
    ) => Effect.Effect<
      {
        readonly documentId: string
        readonly sha256: string
        readonly extractedText: string
        readonly format?: string
        readonly pages?: ReadonlyArray<ExtractedTextPage>
      },
      NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError
    >
    readonly createDraft: (
      ctx: BrokerContext,
      input: {
        readonly matterId: string
        readonly relativePath: string
        readonly title: string
        readonly content: string
      }
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly editOwnDraft: (
      ctx: BrokerContext,
      input: {
        readonly documentId: string
        readonly expectedSha256: string
        readonly content: string
        readonly approvalId?: string
      }
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | FileConflict | StorageError>
    readonly proposeDocumentChange: (
      ctx: BrokerContext,
      input: {
        readonly targetDocumentId: string
        readonly proposedContent: string
        readonly summary: string
        readonly relativePath?: string
      }
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly submitForApproval: (
      ctx: BrokerContext,
      input: {
        readonly documentId: string
        readonly operation: string
        readonly proposedContent?: string
        readonly targetDocId?: string
        readonly expiresAt?: string
      }
    ) => Effect.Effect<Approval, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
  }
>()("mvryks/FileBrokerService") {
  static readonly layer: Layer.Layer<
    FileBrokerService,
    never,
    | SqlClient.SqlClient
    | AuditService
    | WorkspaceService
    | DocumentService
    | PolicyService
    | ApprovalService
  > = Layer.effect(
    FileBrokerService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const workspace = yield* WorkspaceService
      const documents = yield* DocumentService
      const policy = yield* PolicyService
      const approvals = yield* ApprovalService

      const resolveDocumentInMatter = (
        ctx: BrokerContext,
        matterId: string,
        documentId?: string,
        relativePath?: string
      ) =>
        Effect.gen(function*() {
          const matter = yield* requireMatterAccess(sql, ctx.actor, matterId, "file_broker.resolve")
          if (documentId?.trim()) {
            const hist = yield* documents.getDocumentHistory(ctx.actor, documentId.trim())
            if (hist.document.matterId !== matter.id) {
              return yield* new Unauthorized({
                actorId: ctx.actor.userId,
                action: "file_broker.resolve",
                reason: `Document "${documentId}" does not belong to Matter "${matter.id}"`
              })
            }
            return { matter, hist }
          }
          if (relativePath?.trim()) {
            const ws = yield* workspace.getWorkspace
            const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matter.slug)
            const absCandidate = yield* resolveSafeSubpath(matterFolder, relativePath)
            const relPortable = nodePath.relative(matterFolder, absCandidate).replaceAll("\\", "/")
            const docs = yield* documents.listDocuments(ctx.actor, matter.id)
            const found = docs.find((d) => d.relativePath === relPortable)
            if (!found) {
              return yield* new NotFound({ entity: "Document", id: relPortable })
            }
            const hist = yield* documents.getDocumentHistory(ctx.actor, found.id)
            return { matter, hist }
          }
          return yield* new ValidationFailed({
            field: "documentId",
            reason: "Either documentId or relativePath is required"
          })
        })

      const extractValidatedText = (
        ctx: BrokerContext,
        matterSlug: string,
        doc: Document,
        options?: { readonly verifyRecordedHash?: boolean }
      ) =>
        Effect.gen(function*() {
          const ws = yield* workspace.getWorkspace
          const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matterSlug)
          const safeAbs = yield* resolveSafeSubpath(matterFolder, doc.relativePath)
          const extracted = yield* documents.extractDocumentText(ctx.actor, doc.id, options)
          if (nodePath.resolve(extracted.absPath) !== safeAbs) {
            return yield* new Unauthorized({
              actorId: ctx.actor.userId,
              action: "file_broker.read",
              reason: "Canonical path mismatch"
            })
          }
          return extracted
        })

      const listAssignedFiles = Effect.fn("FileBrokerService.listAssignedFiles")(function*(
        ctx: BrokerContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, ctx.actor, matterId, "matter.list_assigned_files")
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.list_assigned_files",
          action: "matter.list_assigned_files",
          resource: { kind: "Matter", id: matter.id, matterId: matter.id }
        })

        const docs = yield* documents.listDocuments(ctx.actor, matter.id)
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.list_assigned_files",
            subjectKind: "Matter",
            subjectId: matter.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { count: docs.length }
          })
        )
        return docs.map((d) => ({
          documentId: d.id,
          relativePath: d.relativePath,
          title: d.title,
          docType: d.docType,
          status: d.status,
          lifecycleState: d.lifecycleState ?? "agent_working",
          ownerAssignmentId: d.ownerAssignmentId ?? null
        }))
      })

      const readEvidence = Effect.fn("FileBrokerService.readEvidence")(function*(
        ctx: BrokerContext,
        input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
      ) {
        const { matter, hist } = yield* resolveDocumentInMatter(
          ctx,
          input.matterId,
          input.documentId,
          input.relativePath
        )
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.read_evidence",
          action: "matter.read_evidence",
          resource: {
            kind: "Document",
            id: hist.document.id,
            matterId: matter.id,
            relativePath: hist.document.relativePath,
            docState: hist.document.lifecycleState ?? "original_evidence",
            docStatus: hist.document.status
          }
        })
        if (hist.document.lifecycleState !== "original_evidence" && hist.document.docType !== "evidence") {
          return yield* new ValidationFailed({
            field: "documentId",
            reason: `Document "${hist.document.id}" is not marked as original_evidence`
          })
        }
        const snap = yield* extractValidatedText(ctx, matter.slug, hist.document, {
          verifyRecordedHash: true
        })
        const content = snap.text
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.read_evidence",
            subjectKind: "Document",
            subjectId: hist.document.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { sha256: snap.latestVersion.sha256, format: snap.format }
          })
        )
        return {
          document: hist.document,
          version: snap.latestVersion,
          content,
          sha256: snap.latestVersion.sha256
        }
      })

      const readDocument = Effect.fn("FileBrokerService.readDocument")(function*(
        ctx: BrokerContext,
        input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
      ) {
        const { matter, hist } = yield* resolveDocumentInMatter(
          ctx,
          input.matterId,
          input.documentId,
          input.relativePath
        )
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.read_document",
          action: "matter.read_document",
          resource: {
            kind: "Document",
            id: hist.document.id,
            matterId: matter.id,
            relativePath: hist.document.relativePath,
            docState: hist.document.lifecycleState ?? "agent_working",
            docStatus: hist.document.status
          }
        })
        const snap = yield* extractValidatedText(ctx, matter.slug, hist.document)
        const content = snap.text
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.read_document",
            subjectKind: "Document",
            subjectId: hist.document.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { sha256: snap.latestVersion.sha256, format: snap.format }
          })
        )
        return {
          document: hist.document,
          version: snap.latestVersion,
          content,
          sha256: snap.latestVersion.sha256
        }
      })

      const extractText = Effect.fn("FileBrokerService.extractText")(function*(
        ctx: BrokerContext,
        input: { readonly matterId: string; readonly documentId: string }
      ) {
        const { matter, hist } = yield* resolveDocumentInMatter(ctx, input.matterId, input.documentId)
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.extract_text",
          action: "matter.extract_text",
          resource: {
            kind: "Document",
            id: hist.document.id,
            matterId: matter.id,
            relativePath: hist.document.relativePath,
            docState: hist.document.lifecycleState ?? "original_evidence",
            docStatus: hist.document.status
          }
        })
        const snap = yield* extractValidatedText(ctx, matter.slug, hist.document)
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.extract_text",
            subjectKind: "Document",
            subjectId: hist.document.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { sha256: snap.latestVersion.sha256, format: snap.format, charCount: snap.text.length }
          })
        )
        return {
          documentId: hist.document.id,
          sha256: snap.latestVersion.sha256,
          extractedText: snap.text,
          format: snap.format,
          ...(snap.pages !== undefined ? { pages: snap.pages } : {})
        }
      })

      const createDraft = Effect.fn("FileBrokerService.createDraft")(function*(
        ctx: BrokerContext,
        input: {
          readonly matterId: string
          readonly relativePath: string
          readonly title: string
          readonly content: string
        }
      ) {
        const matter = yield* requireMatterAccess(sql, ctx.actor, input.matterId, "matter.create_draft")
        const ws = yield* workspace.getWorkspace
        const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matter.slug)
        const safeTarget = yield* resolveSafeSubpath(matterFolder, input.relativePath)
        const relPortable = nodePath.relative(matterFolder, safeTarget).replaceAll("\\", "/")

        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.create_draft",
          action: "matter.create_draft",
          resource: {
            kind: "Document",
            matterId: matter.id,
            relativePath: relPortable,
            docState: "agent_working"
          }
        })

        return yield* documents.registerDocument(ctx.actor, {
          matterId: matter.id,
          relativePath: relPortable,
          title: input.title,
          docType: "draft",
          content: input.content,
          lifecycleState: "agent_working",
          originKind: ctx.assignment ? "agent" : ctx.actor.performerKind,
          ...(ctx.assignment !== undefined ? { assignment: ctx.assignment } : {})
        })
      })

      const editOwnDraft = Effect.fn("FileBrokerService.editOwnDraft")(function*(
        ctx: BrokerContext,
        input: {
          readonly documentId: string
          readonly expectedSha256: string
          readonly content: string
          readonly approvalId?: string
        }
      ) {
        const hist = yield* documents.getDocumentHistory(ctx.actor, input.documentId)
        const doc = hist.document
        const latest = hist.versions[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }

        const contentHash = sha256Text(input.content)
        yield* policy.enforce(
          {
            assignment: ctx.assignment,
            actor: ctx.actor,
            capability: "matter.edit_own_draft",
            action: "matter.edit_own_draft",
            resource: {
              kind: "Document",
              id: doc.id,
              matterId: doc.matterId,
              relativePath: doc.relativePath,
              docState: doc.lifecycleState ?? "agent_working",
              docStatus: doc.status
            },
            ownership: {
              createdBy: doc.createdBy,
              ownerAssignmentId: doc.ownerAssignmentId ?? null
            }
          },
          input.approvalId !== undefined
            ? {
                approvalId: input.approvalId,
                targetDocId: doc.id,
                targetVersion: latest.versionNo,
                contentHash,
                consume: false
              }
            : undefined
        )

        return yield* documents.commitNewVersion(ctx.actor, {
          documentId: doc.id,
          expectedSha256: input.expectedSha256,
          newContent: input.content,
          source: ctx.assignment ? "agent_working_edit" : "human_draft_edit",
          ...(ctx.assignment !== undefined ? { assignment: ctx.assignment } : {}),
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        })
      })

      const proposeDocumentChange = Effect.fn("FileBrokerService.proposeDocumentChange")(function*(
        ctx: BrokerContext,
        input: {
          readonly targetDocumentId: string
          readonly proposedContent: string
          readonly summary: string
          readonly relativePath?: string
        }
      ) {
        const targetHist = yield* documents.getDocumentHistory(ctx.actor, input.targetDocumentId)
        const targetDoc = targetHist.document
        const latest = targetHist.versions[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.targetDocumentId })
        }

        if (targetDoc.lifecycleState === "original_evidence") {
          return yield* new Unauthorized({
            actorId: ctx.actor.userId,
            action: "matter.propose_document_change",
            reason: "Original evidence documents are immutable and cannot be proposed for replacement"
          })
        }

        const matter = yield* requireMatterAccess(
          sql,
          ctx.actor,
          targetDoc.matterId,
          "matter.propose_document_change"
        )
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.propose_document_change",
          action: "matter.propose_document_change",
          resource: {
            kind: "Document",
            id: targetDoc.id,
            matterId: matter.id,
            relativePath: targetDoc.relativePath,
            docState: "proposed_change"
          }
        })

        const parsed = nodePath.posix.parse(targetDoc.relativePath)
        const defaultRel = `Drafts/${parsed.name}.proposal-${Date.now()}${parsed.ext || ".txt"}`
        const ws = yield* workspace.getWorkspace
        const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matter.slug)
        const safeTarget = yield* resolveSafeSubpath(matterFolder, input.relativePath?.trim() || defaultRel)
        const relPortable = nodePath.relative(matterFolder, safeTarget).replaceAll("\\", "/")

        return yield* documents.registerDocument(ctx.actor, {
          matterId: matter.id,
          relativePath: relPortable,
          title: `${targetDoc.title} — Proposed Change (${input.summary.trim() || "Revision"})`,
          docType: "proposed_change",
          content: input.proposedContent,
          lifecycleState: "proposed_change",
          originKind: ctx.assignment ? "agent_proposal" : "human_proposal",
          ...(ctx.assignment !== undefined ? { assignment: ctx.assignment } : {}),
          parentDocumentId: targetDoc.id,
          parentVersionNo: latest.versionNo
        })
      })

      const submitForApproval = Effect.fn("FileBrokerService.submitForApproval")(function*(
        ctx: BrokerContext,
        input: {
          readonly documentId: string
          readonly operation: string
          readonly proposedContent?: string
          readonly targetDocId?: string
          readonly expiresAt?: string
        }
      ) {
        const hist = yield* documents.getDocumentHistory(ctx.actor, input.documentId)
        const doc = hist.document
        const latest = hist.versions[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }

        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.submit_for_approval",
          action: "matter.submit_for_approval",
          resource: {
            kind: "Document",
            id: doc.id,
            matterId: doc.matterId,
            relativePath: doc.relativePath,
            docState: doc.lifecycleState ?? "agent_working",
            docStatus: doc.status
          }
        })

        const targetDocId = input.targetDocId?.trim() || doc.parentDocumentId || doc.id
        let targetVersion = latest.versionNo
        if (targetDocId !== doc.id) {
          const targetHist = yield* documents.getDocumentHistory(ctx.actor, targetDocId)
          targetVersion = targetHist.versions[0]?.versionNo ?? latest.versionNo
        }
        const contentHash =
          input.proposedContent !== undefined ? sha256Text(input.proposedContent) : latest.sha256

        return yield* approvals.requestApproval(ctx.actor, {
          assignmentId: ctx.assignment?.assignmentId ?? null,
          workerId: ctx.assignment?.workerId ?? null,
          matterId: doc.matterId,
          resource: "Document",
          operation: input.operation,
          targetDocId,
          targetVersion,
          contentHash,
          policyVersion: ctx.assignment?.policyVersion ?? "v1",
          expiresAt: input.expiresAt ?? null,
          correlationId: ctx.assignment?.correlationId ?? null
        })
      })

      return FileBrokerService.of({
        listAssignedFiles,
        readEvidence,
        readDocument,
        extractText,
        createDraft,
        editOwnDraft,
        proposeDocumentChange,
        submitForApproval
      })
    })
  )
}
