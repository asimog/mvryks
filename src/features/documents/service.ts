import { createHash } from "node:crypto"
import * as nodePath from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import { isUniqueConstraintError, toStorageError } from "../../domain/storageErrors.ts"
import type { TrustedAssignmentContext } from "../../domain/assignment.ts"
import {
  ApprovalRequired,
  FileConflict,
  NotFound,
  StorageError,
  Unauthorized,
  ValidationFailed
} from "../../domain/errors.ts"
import { asApprovalId, asDocumentId, asDocumentVersionId, asMatterId, asUserId, makeId } from "../../domain/ids.ts"
import type {
  ActorContext,
  Document,
  DocumentLifecycleState,
  DocumentStatus,
  DocumentVersion
} from "../../domain/models.ts"
import { ApprovalService } from "../../services/ApprovalService.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"
import { ConverterService } from "../../services/ConverterService.ts"
import { type ExtractedTextPage, extractTextFromDocumentBytes } from "./DocumentExtraction.ts"
import { PolicyService } from "../../services/PolicyService.ts"
import { WorkspaceService } from "../../services/WorkspaceService.ts"

export type DocumentTemplateKind = "docx" | "xlsx"

export interface RegisterDocumentInput {
  readonly matterId: string
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly content?: string
  readonly bytes?: Uint8Array
  readonly template?: DocumentTemplateKind
  readonly lifecycleState?: DocumentLifecycleState
  readonly originKind?: string
  readonly assignment?: TrustedAssignmentContext
  readonly parentDocumentId?: string
  readonly parentVersionNo?: number
}

export interface ExportDocumentPdfInput {
  readonly documentId: string
  readonly targetRelativePath?: string
}

export interface CommitDocumentVersionInput {
  readonly documentId: string
  readonly expectedSha256: string
  readonly newContent?: string
  readonly newBytes?: Uint8Array
  readonly source?: string
  readonly assignment?: TrustedAssignmentContext
  readonly approvalId?: string
}

export interface ApproveDocumentInput {
  readonly documentId: string
  readonly expectedSha256: string
  readonly targetLifecycleState?: "lawyer_approved" | "approved_version"
  readonly approvalId?: string
}

export interface DocumentWithVersions {
  readonly document: Document
  readonly versions: ReadonlyArray<DocumentVersion>
}

export interface DocumentBytesSnapshot {
  readonly document: Document
  readonly latestVersion: DocumentVersion
  readonly absPath: string
  readonly bytes: Uint8Array
}

export interface DocumentExtractedTextSnapshot {
  readonly document: Document
  readonly latestVersion: DocumentVersion
  readonly absPath: string
  readonly sha256: string
  readonly text: string
  readonly format: string
  readonly pages?: ReadonlyArray<ExtractedTextPage>
}

interface DocumentRow {
  readonly id: string
  readonly matter_id: string
  readonly relative_path: string
  readonly title: string
  readonly doc_type: string
  readonly status: DocumentStatus
  readonly lifecycle_state: DocumentLifecycleState
  readonly origin_kind: string
  readonly owner_assignment_id: string | null
  readonly owner_worker_id: string | null
  readonly parent_document_id: string | null
  readonly parent_version_no: number | null
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

interface VersionRow {
  readonly id: string
  readonly document_id: string
  readonly version_no: number
  readonly sha256: string
  readonly byte_size: number
  readonly mtime_ms: number
  readonly source: string
  readonly lifecycle_state: DocumentLifecycleState
  readonly assignment_id: string | null
  readonly worker_id: string | null
  readonly approval_id: string | null
  readonly created_by: string
  readonly created_at: string
}

const mapDoc = (row: DocumentRow): Document => ({
  id: asDocumentId(row.id),
  matterId: asMatterId(row.matter_id),
  relativePath: row.relative_path,
  title: row.title,
  docType: row.doc_type,
  status: row.status,
  lifecycleState: row.lifecycle_state,
  originKind: row.origin_kind,
  ownerAssignmentId: row.owner_assignment_id,
  ownerWorkerId: row.owner_worker_id,
  parentDocumentId: row.parent_document_id === null ? null : asDocumentId(row.parent_document_id),
  parentVersionNo: row.parent_version_no,
  createdBy: asUserId(row.created_by),
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const mapVersion = (row: VersionRow): DocumentVersion => ({
  id: asDocumentVersionId(row.id),
  documentId: asDocumentId(row.document_id),
  versionNo: row.version_no,
  sha256: row.sha256,
  byteSize: row.byte_size,
  mtimeMs: row.mtime_ms,
  source: row.source,
  lifecycleState: row.lifecycle_state,
  assignmentId: row.assignment_id,
  workerId: row.worker_id,
  approvalId: row.approval_id === null ? null : asApprovalId(row.approval_id),
  createdBy: asUserId(row.created_by),
  createdAt: row.created_at
})

const sha256Hex = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex")

export class DocumentService extends Context.Service<
  DocumentService,
  {
    readonly registerDocument: (
      actor: ActorContext,
      input: RegisterDocumentInput
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly commitNewVersion: (
      actor: ActorContext,
      input: CommitDocumentVersionInput
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | FileConflict | StorageError>
    readonly approveDocument: (
      actor: ActorContext,
      input: ApproveDocumentInput
    ) => Effect.Effect<Document, NotFound | Unauthorized | ApprovalRequired | FileConflict | StorageError>
    readonly syncDocumentFromDisk: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | StorageError>
    readonly listDocuments: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<Document>, NotFound | Unauthorized | StorageError>
    readonly getDocumentHistory: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | StorageError>
    readonly resolveDocumentAbsolutePath: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<string, NotFound | Unauthorized | StorageError>
    readonly readDocumentBytes: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<DocumentBytesSnapshot, NotFound | Unauthorized | StorageError>
    readonly extractDocumentText: (
      actor: ActorContext,
      documentId: string,
      options?: { readonly verifyRecordedHash?: boolean }
    ) => Effect.Effect<DocumentExtractedTextSnapshot, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly exportDocumentPdf: (
      actor: ActorContext,
      input: ExportDocumentPdfInput
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | FileConflict | StorageError>
  }
>()("mvryks/DocumentService") {
  static readonly layer: Layer.Layer<
    DocumentService,
    never,
    | SqlClient.SqlClient
    | FileSystem.FileSystem
    | Path.Path
    | AuditService
    | WorkspaceService
    | ConverterService
    | PolicyService
    | ApprovalService
  > = Layer.effect(
    DocumentService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const audit = yield* AuditService
      const workspace = yield* WorkspaceService
      const conv = yield* ConverterService
      const policy = yield* PolicyService
      const approvals = yield* ApprovalService

      const resolveSafePath = (matterFolder: string, rawRelative: string) =>
        Effect.gen(function*() {
          const trimmed = rawRelative.trim().replaceAll("\\", "/")
          if (!trimmed || path.isAbsolute(trimmed) || trimmed.startsWith("/")) {
            return yield* new ValidationFailed({
              field: "relativePath",
              reason: "Document relativePath must be a non-empty path inside the Matter folder"
            })
          }
          const resolvedMatter = path.resolve(matterFolder)
          const resolvedFile = path.resolve(resolvedMatter, trimmed)
          if (!resolvedFile.startsWith(`${resolvedMatter}${path.sep}`)) {
            return yield* new ValidationFailed({
              field: "relativePath",
              reason: `Path "${rawRelative}" escapes the Matter folder`
            })
          }
          const portable = path.relative(resolvedMatter, resolvedFile).replaceAll("\\", "/")
          return { absPath: resolvedFile, relativePath: portable }
        })

      const statAndHash = (absPath: string) =>
        Effect.gen(function*() {
          const exists = yield* fs.exists(absPath).pipe(Effect.mapError(toStorageError("DocumentService.exists")))
          if (!exists) {
            return yield* new NotFound({ entity: "DocumentFile", id: absPath })
          }
          const bytes = yield* fs.readFile(absPath).pipe(Effect.mapError(toStorageError("DocumentService.readFile")))
          const info = yield* fs.stat(absPath).pipe(Effect.mapError(toStorageError("DocumentService.stat")))
          const mtimeMs = info.mtime._tag === "Some" ? Math.floor(info.mtime.value.getTime()) : Date.now()
          return {
            sha256: sha256Hex(bytes),
            byteSize: bytes.byteLength,
            mtimeMs
          }
        })

      const findDocAndLatest = (actor: ActorContext, documentId: string, action: string) =>
        Effect.gen(function*() {
          const docRows = yield* sql<DocumentRow>`
            SELECT id, matter_id, relative_path, title, doc_type, status,
                   lifecycle_state, origin_kind, owner_assignment_id, owner_worker_id,
                   parent_document_id, parent_version_no, created_by, created_at, updated_at
            FROM documents WHERE id = ${documentId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("DocumentService.findDoc")))
          const docRow = docRows[0]
          if (!docRow) {
            return yield* new NotFound({ entity: "Document", id: documentId })
          }
          const matter = yield* requireMatterAccess(sql, actor, docRow.matter_id, action)
          const versionRows = yield* sql<VersionRow>`
            SELECT id, document_id, version_no, sha256, byte_size, mtime_ms, source,
                   lifecycle_state, assignment_id, worker_id, approval_id, created_by, created_at
            FROM document_versions
            WHERE document_id = ${docRow.id}
            ORDER BY version_no DESC
          `.pipe(Effect.mapError(toStorageError("DocumentService.findVersions")))
          const ws = yield* workspace.getWorkspace
          const absPath = path.resolve(path.join(ws.rootPath, "Matters", matter.slug), docRow.relative_path)
          return { docRow, versionRows, absPath }
        })

      const registerDocument = Effect.fn("DocumentService.registerDocument")(function*(
        actor: ActorContext,
        input: RegisterDocumentInput
      ) {
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "document.register")
        const title = input.title.trim()
        const docType = input.docType.trim()
        const plannedLifecycleState: DocumentLifecycleState =
          input.lifecycleState ??
          (docType.toLowerCase() === "evidence" ? "original_evidence" : "agent_working")
        yield* policy.enforce({
          assignment: input.assignment,
          actor,
          capability: "document.register",
          action: "document.register",
          resource: {
            kind: "Document",
            matterId: matter.id,
            relativePath: input.relativePath,
            docState: plannedLifecycleState
          }
        })
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Document title is required" })
        }
        if (!docType) {
          return yield* new ValidationFailed({ field: "docType", reason: "Document type is required" })
        }

        const ws = yield* workspace.getWorkspace
        const matterFolder = path.join(ws.rootPath, "Matters", matter.slug)
        const { absPath, relativePath } = yield* resolveSafePath(matterFolder, input.relativePath)

        yield* fs
          .makeDirectory(path.dirname(absPath), { recursive: true })
          .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.mkdir")))

        const readInternalTemplateBytes = (template: DocumentTemplateKind) =>
          Effect.gen(function*() {
            const eoRoot = yield* conv.getEuroOfficeRoot
            const templateRoot = path.resolve(eoRoot, "converter", "empty", "en-US")
            const templateFile = path.resolve(templateRoot, `new.${template}`)
            if (!templateFile.startsWith(`${templateRoot}${path.sep}`)) {
              return yield* new ValidationFailed({
                field: "template",
                reason: `Invalid document template "${template}"`
              })
            }
            const exists = yield* fs
              .exists(templateFile)
              .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.templateExists")))
            if (!exists) {
              return yield* new NotFound({ entity: "DocumentTemplate", id: template })
            }
            return yield* fs
              .readFile(templateFile)
              .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.readTemplate")))
          })

        let usedTemplate = false
        if (input.bytes !== undefined) {
          yield* fs
            .writeFile(absPath, input.bytes)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.writeBytes")))
        } else if (input.content !== undefined) {
          yield* fs
            .writeFileString(absPath, input.content)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.writeContent")))
        } else if (input.template !== undefined) {
          const templateBytes = yield* readInternalTemplateBytes(input.template)
          yield* fs
            .writeFile(absPath, templateBytes)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.writeTemplate")))
          usedTemplate = true
        }

        const meta = yield* statAndHash(absPath)
        const docId = makeId("doc")
        const verId = makeId("dvr")
        const now = new Date().toISOString()
        const source = usedTemplate
          ? "template"
          : input.bytes !== undefined
            ? "import"
            : input.content !== undefined
              ? "created"
              : "registered"
        const lifecycleState: DocumentLifecycleState =
          input.lifecycleState ??
          (docType.toLowerCase() === "evidence" ? "original_evidence" : "agent_working")
        const initialStatus: DocumentStatus =
          lifecycleState === "lawyer_approved" || lifecycleState === "approved_version"
            ? "approved"
            : lifecycleState === "proposed_change"
              ? "in_review"
              : "draft"
        const originKind = input.originKind?.trim() || (input.assignment ? "agent" : actor.performerKind)
        const ownerAssignmentId = input.assignment?.assignmentId ?? null
        const ownerWorkerId = input.assignment?.workerId ?? null
        const parentDocumentId = input.parentDocumentId ?? null
        const parentVersionNo = input.parentVersionNo ?? null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO documents (
                  id, matter_id, relative_path, title, doc_type, status,
                  lifecycle_state, origin_kind, owner_assignment_id, owner_worker_id,
                  parent_document_id, parent_version_no, created_by, created_at, updated_at
                ) VALUES (
                  ${docId}, ${matter.id}, ${relativePath}, ${title}, ${docType}, ${initialStatus},
                  ${lifecycleState}, ${originKind}, ${ownerAssignmentId}, ${ownerWorkerId},
                  ${parentDocumentId}, ${parentVersionNo}, ${actor.userId}, ${now}, ${now}
                )
              `
              yield* sql`
                INSERT INTO document_versions (
                  id, document_id, version_no, sha256, byte_size, mtime_ms, source,
                  lifecycle_state, assignment_id, worker_id, approval_id, provenance_json, created_by, created_at
                ) VALUES (
                  ${verId}, ${docId}, 1, ${meta.sha256}, ${meta.byteSize}, ${meta.mtimeMs}, ${source},
                  ${lifecycleState}, ${ownerAssignmentId}, ${ownerWorkerId}, ${null}, ${JSON.stringify({ originKind })}, ${actor.userId}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "document.registered",
                subjectKind: "Document",
                subjectId: docId,
                correlationId: input.assignment?.correlationId ?? null,
                assignmentId: ownerAssignmentId,
                workerId: ownerWorkerId,
                detail: { relativePath, sha256: meta.sha256, versionNo: 1, lifecycleState }
              })
            })
          )
          .pipe(
            Effect.mapError((err) => {
              if (err instanceof StorageError) return err
              if (isUniqueConstraintError(err)) {
                return new ValidationFailed({
                  field: "relativePath",
                  reason: `Document "${relativePath}" is already registered on this Matter`
                })
              }
              return toStorageError("DocumentService.registerDocument.tx")(err)
            })
          )

        const doc: Document = {
          id: asDocumentId(docId),
          matterId: matter.id,
          relativePath,
          title,
          docType,
          status: initialStatus,
          lifecycleState,
          originKind,
          ownerAssignmentId,
          ownerWorkerId,
          parentDocumentId: parentDocumentId === null ? null : asDocumentId(parentDocumentId),
          parentVersionNo,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now
        }
        const version: DocumentVersion = {
          id: asDocumentVersionId(verId),
          documentId: doc.id,
          versionNo: 1,
          sha256: meta.sha256,
          byteSize: meta.byteSize,
          mtimeMs: meta.mtimeMs,
          source,
          lifecycleState,
          assignmentId: ownerAssignmentId,
          workerId: ownerWorkerId,
          approvalId: null,
          createdBy: actor.userId,
          createdAt: now
        }
        return { document: doc, versions: [version] }
      })

      const commitNewVersion = Effect.fn("DocumentService.commitNewVersion")(function*(
        actor: ActorContext,
        input: CommitDocumentVersionInput
      ) {
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(
          actor,
          input.documentId,
          "document.commitVersion"
        )
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }

        const diskBefore = yield* statAndHash(absPath)
        if (diskBefore.sha256 !== input.expectedSha256) {
          return yield* new FileConflict({
            documentId: docRow.id,
            relativePath: docRow.relative_path,
            expectedSha256: input.expectedSha256,
            actualSha256: diskBefore.sha256
          })
        }

        const proposedBytes =
          input.newBytes !== undefined
            ? input.newBytes
            : input.newContent !== undefined
              ? new TextEncoder().encode(input.newContent)
              : null
        const targetContentHash = proposedBytes ? sha256Hex(proposedBytes) : diskBefore.sha256

        yield* policy.enforce(
          {
            assignment: input.assignment,
            actor,
            capability: "document.commitVersion",
            action:
              docRow.lifecycle_state === "lawyer_approved" || docRow.lifecycle_state === "approved_version"
                ? "document.modify_approved"
                : "document.commitVersion",
            resource: {
              kind: "Document",
              id: docRow.id,
              matterId: docRow.matter_id,
              relativePath: docRow.relative_path,
              docState: docRow.lifecycle_state,
              docStatus: docRow.status
            },
            ownership: {
              createdBy: docRow.created_by,
              ownerAssignmentId: docRow.owner_assignment_id
            }
          },
          input.approvalId !== undefined
            ? {
                approvalId: input.approvalId,
                targetDocId: docRow.id,
                targetVersion: latest.version_no,
                contentHash: targetContentHash
              }
            : undefined
        )

        if (input.newBytes !== undefined) {
          yield* fs
            .writeFile(absPath, input.newBytes)
            .pipe(Effect.mapError(toStorageError("DocumentService.commitNewVersion.writeBytes")))
        } else if (input.newContent !== undefined) {
          yield* fs
            .writeFileString(absPath, input.newContent)
            .pipe(Effect.mapError(toStorageError("DocumentService.commitNewVersion.write")))
        }

        const hasWrite = input.newBytes !== undefined || input.newContent !== undefined
        const diskAfter = hasWrite ? yield* statAndHash(absPath) : diskBefore
        if (diskAfter.sha256 === latest.sha256) {
          return mapVersion(latest)
        }

        const nextNo = latest.version_no + 1
        const verId = makeId("dvr")
        const now = new Date().toISOString()
        const source = input.source?.trim() || "commit"
        const reopenedFromApproved = docRow.status === "approved"
        const nextStatus: DocumentStatus = input.approvalId ? "approved" : reopenedFromApproved ? "draft" : docRow.status
        const nextLifecycle: DocumentLifecycleState = input.approvalId
          ? "approved_version"
          : reopenedFromApproved
            ? "agent_working"
            : docRow.lifecycle_state
        const assignmentId = input.assignment?.assignmentId ?? null
        const workerId = input.assignment?.workerId ?? null
        const approvalId = input.approvalId ?? null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_versions (
                  id, document_id, version_no, sha256, byte_size, mtime_ms, source,
                  lifecycle_state, assignment_id, worker_id, approval_id, provenance_json, created_by, created_at
                )
                VALUES (
                  ${verId}, ${docRow.id}, ${nextNo}, ${diskAfter.sha256}, ${diskAfter.byteSize}, ${diskAfter.mtimeMs}, ${source},
                  ${nextLifecycle}, ${assignmentId}, ${workerId}, ${approvalId}, ${JSON.stringify({ previousVersionNo: latest.version_no })}, ${actor.userId}, ${now}
                )
              `
              yield* sql`
                UPDATE documents
                SET status = ${nextStatus}, lifecycle_state = ${nextLifecycle}, updated_at = ${now}
                WHERE id = ${docRow.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: reopenedFromApproved ? "document.reopened_from_approved" : "document.version_committed",
                subjectKind: "Document",
                subjectId: docRow.id,
                correlationId: input.assignment?.correlationId ?? null,
                assignmentId,
                workerId,
                detail: {
                  versionNo: nextNo,
                  sha256: diskAfter.sha256,
                  source,
                  previousStatus: docRow.status,
                  nextStatus,
                  previousLifecycleState: docRow.lifecycle_state,
                  nextLifecycleState: nextLifecycle,
                  approvalId
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.commitNewVersion.tx")(err)
            )
          )

        return {
          id: asDocumentVersionId(verId),
          documentId: asDocumentId(docRow.id),
          versionNo: nextNo,
          sha256: diskAfter.sha256,
          byteSize: diskAfter.byteSize,
          mtimeMs: diskAfter.mtimeMs,
          source,
          lifecycleState: nextLifecycle,
          assignmentId,
          workerId,
          approvalId: approvalId === null ? null : asApprovalId(approvalId),
          createdBy: actor.userId,
          createdAt: now
        }
      })

      const approveDocument = Effect.fn("DocumentService.approveDocument")(function*(
        actor: ActorContext,
        input: ApproveDocumentInput
      ) {
        if (actor.role !== "owner" || actor.performerKind === "agent") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.approve",
            reason: "Only a human workspace owner may approve documents"
          })
        }
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(
          actor,
          input.documentId,
          "document.approve"
        )
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }
        const disk = yield* statAndHash(absPath)
        if (disk.sha256 !== input.expectedSha256) {
          return yield* new FileConflict({
            documentId: docRow.id,
            relativePath: docRow.relative_path,
            expectedSha256: input.expectedSha256,
            actualSha256: disk.sha256
          })
        }
        if (input.approvalId) {
          yield* approvals.verifyAndConsume({
            approvalId: input.approvalId,
            actorId: actor.userId,
            matterId: docRow.matter_id,
            resource: "Document",
            operation: "document.approve",
            targetDocId: docRow.id,
            targetVersion: latest.version_no,
            contentHash: disk.sha256,
            policyVersion: "v1"
          })
        }
        const nextLifecycle: DocumentLifecycleState = input.targetLifecycleState ?? "lawyer_approved"
        const now = new Date().toISOString()
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE documents
                SET status = 'approved', lifecycle_state = ${nextLifecycle}, updated_at = ${now}
                WHERE id = ${docRow.id}
              `
              yield* sql`
                UPDATE document_versions
                SET lifecycle_state = ${nextLifecycle}, approval_id = ${input.approvalId ?? null}
                WHERE id = ${latest.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: "document.approved",
                subjectKind: "Document",
                subjectId: docRow.id,
                detail: {
                  versionNo: latest.version_no,
                  sha256: disk.sha256,
                  lifecycleState: nextLifecycle,
                  approvalId: input.approvalId ?? null
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.approveDocument.tx")(err)
            )
          )
        return mapDoc({
          ...docRow,
          status: "approved",
          lifecycle_state: nextLifecycle,
          updated_at: now
        })
      })

      const syncDocumentFromDisk = Effect.fn("DocumentService.syncDocumentFromDisk")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(actor, documentId, "document.sync")
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: documentId })
        }

        yield* policy.enforce({
          actor,
          capability: "document.sync",
          action: "document.sync",
          resource: {
            kind: "Document",
            id: docRow.id,
            matterId: docRow.matter_id,
            relativePath: docRow.relative_path,
            docState: docRow.lifecycle_state,
            docStatus: docRow.status
          }
        })

        const disk = yield* statAndHash(absPath)
        if (disk.sha256 === latest.sha256) {
          return mapVersion(latest)
        }

        const nextNo = latest.version_no + 1
        const verId = makeId("dvr")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_versions (id, document_id, version_no, sha256, byte_size, mtime_ms, source, created_by, created_at)
                VALUES (${verId}, ${docRow.id}, ${nextNo}, ${disk.sha256}, ${disk.byteSize}, ${disk.mtimeMs}, 'disk_sync', ${actor.userId}, ${now})
              `
              yield* sql`UPDATE documents SET updated_at = ${now} WHERE id = ${docRow.id}`
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: "document.synced_from_disk",
                subjectKind: "Document",
                subjectId: docRow.id,
                detail: { versionNo: nextNo, sha256: disk.sha256 }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.syncDocumentFromDisk.tx")(err)
            )
          )

        return {
          id: asDocumentVersionId(verId),
          documentId: asDocumentId(docRow.id),
          versionNo: nextNo,
          sha256: disk.sha256,
          byteSize: disk.byteSize,
          mtimeMs: disk.mtimeMs,
          source: "disk_sync",
          createdBy: actor.userId,
          createdAt: now
        }
      })

      const listDocuments = Effect.fn("DocumentService.listDocuments")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "document.list")
        const rows = yield* sql<DocumentRow>`
          SELECT id, matter_id, relative_path, title, doc_type, status,
                 lifecycle_state, origin_kind, owner_assignment_id, owner_worker_id,
                 parent_document_id, parent_version_no, created_by, created_at, updated_at
          FROM documents
          WHERE matter_id = ${matter.id}
          ORDER BY updated_at DESC
        `.pipe(Effect.mapError(toStorageError("DocumentService.listDocuments")))
        return rows.map(mapDoc)
      })

      const getDocumentHistory = Effect.fn("DocumentService.getDocumentHistory")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { docRow, versionRows } = yield* findDocAndLatest(actor, documentId, "document.history")
        return {
          document: mapDoc(docRow),
          versions: versionRows.map(mapVersion)
        }
      })

      const resolveDocumentAbsolutePath = Effect.fn("DocumentService.resolveDocumentAbsolutePath")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { absPath } = yield* findDocAndLatest(actor, documentId, "document.resolvePath")
        return absPath
      })

      const readDocumentBytes = Effect.fn("DocumentService.readDocumentBytes")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(
          actor,
          documentId,
          "document.readBytes"
        )
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: documentId })
        }
        const exists = yield* fs.exists(absPath).pipe(Effect.mapError(toStorageError("DocumentService.readBytes.exists")))
        if (!exists) {
          return yield* new NotFound({ entity: "DocumentFile", id: absPath })
        }
        const bytes = yield* fs.readFile(absPath).pipe(Effect.mapError(toStorageError("DocumentService.readBytes.read")))
        return {
          document: mapDoc(docRow),
          latestVersion: mapVersion(latest),
          absPath,
          bytes
        }
      })

      const extractDocumentText = Effect.fn("DocumentService.extractDocumentText")(function*(
        actor: ActorContext,
        documentId: string,
        options?: { readonly verifyRecordedHash?: boolean }
      ) {
        const snap = yield* readDocumentBytes(actor, documentId)
        if (options?.verifyRecordedHash || snap.document.lifecycleState === "original_evidence") {
          const actualSha = sha256Hex(snap.bytes)
          if (actualSha !== snap.latestVersion.sha256) {
            return yield* new StorageError({
              operation: "DocumentService.extractDocumentText.verifyHash",
              detail: `Document "${snap.document.relativePath}" SHA-256 mismatch (expected ${snap.latestVersion.sha256}, actual ${actualSha})`
            })
          }
        }
        const extracted = yield* extractTextFromDocumentBytes({
          relativePath: snap.document.relativePath,
          bytes: snap.bytes,
          convertLegacyToOoxml: (targetExt) => conv.convertToOoxmlBytes(snap.absPath, targetExt)
        })
        return {
          document: snap.document,
          latestVersion: snap.latestVersion,
          absPath: snap.absPath,
          sha256: snap.latestVersion.sha256,
          text: extracted.text,
          format: extracted.format,
          ...(extracted.pages !== undefined ? { pages: extracted.pages } : {})
        } satisfies DocumentExtractedTextSnapshot
      })

      const exportDocumentPdf = Effect.fn("DocumentService.exportDocumentPdf")(function*(
        actor: ActorContext,
        input: ExportDocumentPdfInput
      ) {
        const history = yield* getDocumentHistory(actor, input.documentId)
        const absPath = yield* resolveDocumentAbsolutePath(actor, input.documentId)
        const parsed = nodePath.posix.parse(history.document.relativePath)
        const rawTarget =
          input.targetRelativePath?.trim() ||
          nodePath.posix.join(parsed.dir, `${parsed.name}.pdf`)

        const ws = yield* workspace.getWorkspace
        const matter = yield* requireMatterAccess(sql, actor, history.document.matterId, "document.exportPdf")
        const matterFolder = path.join(ws.rootPath, "Matters", matter.slug)
        const { relativePath: pdfRelPath } = yield* resolveSafePath(matterFolder, rawTarget)

        const pdfBytes = yield* Effect.acquireUseRelease(
          fs
            .makeTempDirectory({ prefix: "mvryks-export-" })
            .pipe(Effect.mapError(toStorageError("DocumentService.exportDocumentPdf.mkdtemp"))),
          (tmpDir) =>
            Effect.gen(function*() {
              const tmpPdf = path.join(tmpDir, `${parsed.name || "export"}.pdf`)
              yield* conv.exportToPdf(absPath, tmpPdf)
              return yield* fs
                .readFile(tmpPdf)
                .pipe(Effect.mapError(toStorageError("DocumentService.exportDocumentPdf.readPdf")))
            }),
          (tmpDir) => Effect.ignore(fs.remove(tmpDir, { recursive: true }))
        )

        const existing = yield* listDocuments(actor, history.document.matterId)
        const match = existing.find((d) => d.relativePath === pdfRelPath)

        let result: DocumentWithVersions
        if (match) {
          const matchHistory = yield* getDocumentHistory(actor, match.id)
          const latest = matchHistory.versions[0]
          if (latest) {
            yield* commitNewVersion(actor, {
              documentId: match.id,
              expectedSha256: latest.sha256,
              newBytes: pdfBytes,
              source: "pdf_export"
            })
            result = yield* getDocumentHistory(actor, match.id)
          } else {
            result = yield* registerDocument(actor, {
              matterId: history.document.matterId,
              relativePath: pdfRelPath,
              title: `${history.document.title} (PDF)`,
              docType: "pdf_export",
              bytes: pdfBytes
            })
          }
        } else {
          result = yield* registerDocument(actor, {
            matterId: history.document.matterId,
            relativePath: pdfRelPath,
            title: `${history.document.title} (PDF)`,
            docType: "pdf_export",
            bytes: pdfBytes
          })
        }

        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: history.document.matterId,
          action: "document.exported_pdf",
          subjectKind: "Document",
          subjectId: result.document.id,
          detail: {
            sourceDocumentId: history.document.id,
            targetRelativePath: result.document.relativePath,
            versionNo: result.versions[0]?.versionNo ?? 1
          }
        })

        return result
      })

      return DocumentService.of({
        registerDocument,
        commitNewVersion,
        approveDocument,
        syncDocumentFromDisk,
        listDocuments,
        getDocumentHistory,
        resolveDocumentAbsolutePath,
        readDocumentBytes,
        extractDocumentText,
        exportDocumentPdf
      })
    })
  )
}
