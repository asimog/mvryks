import { createHash } from "node:crypto"
import * as nodePath from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import { isUniqueConstraintError, toStorageError } from "../db/errors.ts"
import { FileConflict, NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { asDocumentId, asDocumentVersionId, asMatterId, asUserId, makeId } from "../domain/ids.ts"
import type { ActorContext, Document, DocumentStatus, DocumentVersion } from "../domain/models.ts"
import { AuditService } from "./AuditService.ts"
import { requireMatterAccess } from "./Authorization.ts"
import { ConverterService } from "./ConverterService.ts"
import { WorkspaceService } from "./WorkspaceService.ts"

export type DocumentTemplateKind = "docx" | "xlsx"

export interface RegisterDocumentInput {
  readonly matterId: string
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly sourcePath?: string
  readonly content?: string
  readonly bytes?: Uint8Array
  readonly template?: DocumentTemplateKind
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

interface DocumentRow {
  readonly id: string
  readonly matter_id: string
  readonly relative_path: string
  readonly title: string
  readonly doc_type: string
  readonly status: DocumentStatus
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
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly commitNewVersion: (
      actor: ActorContext,
      input: CommitDocumentVersionInput
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | FileConflict | StorageError>
    readonly syncDocumentFromDisk: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | StorageError>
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
    readonly exportDocumentPdf: (
      actor: ActorContext,
      input: ExportDocumentPdfInput
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ValidationFailed | FileConflict | StorageError>
  }
>()("mvryks/DocumentService") {
  static readonly layer: Layer.Layer<
    DocumentService,
    never,
    SqlClient.SqlClient | FileSystem.FileSystem | Path.Path | AuditService | WorkspaceService | ConverterService
  > = Layer.effect(
    DocumentService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const audit = yield* AuditService
      const workspace = yield* WorkspaceService
      const conv = yield* ConverterService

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
            SELECT id, matter_id, relative_path, title, doc_type, status, created_by, created_at, updated_at
            FROM documents WHERE id = ${documentId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("DocumentService.findDoc")))
          const docRow = docRows[0]
          if (!docRow) {
            return yield* new NotFound({ entity: "Document", id: documentId })
          }
          const matter = yield* requireMatterAccess(sql, actor, docRow.matter_id, action)
          const versionRows = yield* sql<VersionRow>`
            SELECT id, document_id, version_no, sha256, byte_size, mtime_ms, source, created_by, created_at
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

        let effectiveSourcePath = input.sourcePath
        let usedTemplate = false
        if (
          effectiveSourcePath === undefined &&
          input.content === undefined &&
          input.bytes === undefined &&
          input.template !== undefined
        ) {
          const eoRoot = yield* conv.getEuroOfficeRoot
          effectiveSourcePath = path.join(eoRoot, "converter", "empty", "en-US", `new.${input.template}`)
          usedTemplate = true
        }

        if (input.bytes !== undefined) {
          yield* fs
            .writeFile(absPath, input.bytes)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.writeBytes")))
        } else if (input.content !== undefined) {
          yield* fs
            .writeFileString(absPath, input.content)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.writeContent")))
        } else if (effectiveSourcePath !== undefined) {
          const srcExists = yield* fs
            .exists(effectiveSourcePath)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.srcExists")))
          if (!srcExists) {
            return yield* new NotFound({ entity: "SourceFile", id: effectiveSourcePath })
          }
          const bytes = yield* fs
            .readFile(effectiveSourcePath)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.readSrc")))
          yield* fs
            .writeFile(absPath, bytes)
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.copy")))
        }

        const meta = yield* statAndHash(absPath)
        const docId = makeId("doc")
        const verId = makeId("dvr")
        const now = new Date().toISOString()
        const source = usedTemplate
          ? "template"
          : input.sourcePath
            ? "import"
            : input.bytes !== undefined || input.content !== undefined
              ? "created"
              : "registered"

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO documents (id, matter_id, relative_path, title, doc_type, status, created_by, created_at, updated_at)
                VALUES (${docId}, ${matter.id}, ${relativePath}, ${title}, ${docType}, 'draft', ${actor.userId}, ${now}, ${now})
              `
              yield* sql`
                INSERT INTO document_versions (id, document_id, version_no, sha256, byte_size, mtime_ms, source, created_by, created_at)
                VALUES (${verId}, ${docId}, 1, ${meta.sha256}, ${meta.byteSize}, ${meta.mtimeMs}, ${source}, ${actor.userId}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "document.registered",
                subjectKind: "Document",
                subjectId: docId,
                detail: { relativePath, sha256: meta.sha256, versionNo: 1 }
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
          status: "draft",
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
        const nextStatus: DocumentStatus = reopenedFromApproved ? "draft" : docRow.status

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_versions (id, document_id, version_no, sha256, byte_size, mtime_ms, source, created_by, created_at)
                VALUES (${verId}, ${docRow.id}, ${nextNo}, ${diskAfter.sha256}, ${diskAfter.byteSize}, ${diskAfter.mtimeMs}, ${source}, ${actor.userId}, ${now})
              `
              yield* sql`
                UPDATE documents
                SET status = ${nextStatus}, updated_at = ${now}
                WHERE id = ${docRow.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: reopenedFromApproved ? "document.reopened_from_approved" : "document.version_committed",
                subjectKind: "Document",
                subjectId: docRow.id,
                detail: {
                  versionNo: nextNo,
                  sha256: diskAfter.sha256,
                  source,
                  previousStatus: docRow.status,
                  nextStatus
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
          createdBy: actor.userId,
          createdAt: now
        }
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
          SELECT id, matter_id, relative_path, title, doc_type, status, created_by, created_at, updated_at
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
        syncDocumentFromDisk,
        listDocuments,
        getDocumentHistory,
        resolveDocumentAbsolutePath,
        readDocumentBytes,
        exportDocumentPdf
      })
    })
  )
}
