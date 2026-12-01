import { randomUUID } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import { ApprovalRequired, FileConflict, NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import type { ActorContext, Document, DocumentVersion } from "../domain/models.ts"
import { ConverterService } from "./ConverterService.ts"
import { DocumentService } from "../features/documents/public.ts"
import { detectEditorDocKind, type EditorDocKind } from "./EuroOfficePlatform.ts"

export interface OpenEditorSessionInput {
  readonly documentId: string
  readonly readOnly?: boolean
}

export interface OpenEditorSessionResult {
  readonly token: string
  readonly document: Document
  readonly latestVersion: DocumentVersion
  readonly kind: EditorDocKind
  readonly fileType: string
  readonly readOnly: boolean
  readonly baseSha256: string
}

export interface EditorSessionInfo {
  readonly token: string
  readonly documentId: string
  readonly relativePath: string
  readonly name: string
  readonly kind: EditorDocKind
  readonly fileType: string
  readonly readOnly: boolean
  readonly actorHandle: string
  readonly actorName: string
  readonly baseSha256: string
}

export interface SaveEditorSessionBytesInput {
  readonly token: string
  readonly documentId: string
  readonly expectedSha256: string
  readonly bytes: Uint8Array
}

interface EditorSessionEntry {
  readonly actorUserId: string
  readonly info: EditorSessionInfo
  baseSha256: string
  payloadBytes: Uint8Array
}

export class EditorSessionService extends Context.Service<
  EditorSessionService,
  {
    readonly openSession: (
      actor: ActorContext,
      input: OpenEditorSessionInput
    ) => Effect.Effect<OpenEditorSessionResult, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly saveSessionBytes: (
      actor: ActorContext,
      input: SaveEditorSessionBytesInput
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | FileConflict | StorageError>
    readonly closeSession: (token: string, actor?: ActorContext) => Effect.Effect<void, Unauthorized>
    readonly getSessionInfo: (token: string, actor?: ActorContext) => Effect.Effect<EditorSessionInfo, NotFound | Unauthorized>
    readonly getSessionBinary: (token: string, actor?: ActorContext) => Effect.Effect<Uint8Array, NotFound | Unauthorized>
  }
>()("mvryks/EditorSessionService") {
  static readonly layer: Layer.Layer<
    EditorSessionService,
    never,
    DocumentService | ConverterService | Path.Path
  > = Layer.effect(
    EditorSessionService,
    Effect.gen(function*() {
      const docs = yield* DocumentService
      const conv = yield* ConverterService
      const path = yield* Path.Path
      const sessions = new Map<string, EditorSessionEntry>()

      const openSession = Effect.fn("EditorSessionService.openSession")(function*(
        actor: ActorContext,
        input: OpenEditorSessionInput
      ) {
        const available = yield* conv.isAvailable
        if (!available) {
          return yield* new ValidationFailed({
            field: "euroOffice",
            reason: "Euro-Office 9.3.8 runtime is not staged. Run: node scripts/vendor-euro-office.ts"
          })
        }

        const snap = yield* docs.readDocumentBytes(actor, input.documentId)
        const kind = detectEditorDocKind(snap.document.relativePath)
        if (!kind) {
          return yield* new ValidationFailed({
            field: "relativePath",
            reason: `File "${snap.document.relativePath}" is not supported by Euro-Office (.docx, .xlsx, .pdf, .txt)`
          })
        }

        const effectiveReadOnly = snap.document.status === "approved" ? true : (input.readOnly ?? false)
        const payloadBytes =
          kind === "pdf" ? snap.bytes : yield* conv.fileToEditorBin(snap.absPath)
        const fileType = path.extname(snap.document.relativePath).replace(/^\./, "").toLowerCase() || "docx"
        const token = randomUUID()
        const name = path.basename(snap.document.relativePath)

        const info: EditorSessionInfo = {
          token,
          documentId: snap.document.id,
          relativePath: snap.document.relativePath,
          name,
          kind,
          fileType,
          readOnly: effectiveReadOnly,
          actorHandle: actor.handle,
          actorName: actor.displayName,
          baseSha256: snap.latestVersion.sha256
        }

        sessions.set(token, {
          actorUserId: actor.userId,
          info,
          baseSha256: snap.latestVersion.sha256,
          payloadBytes
        })

        return {
          token,
          document: snap.document,
          latestVersion: snap.latestVersion,
          kind,
          fileType,
          readOnly: effectiveReadOnly,
          baseSha256: snap.latestVersion.sha256
        }
      })

      const requireSessionOwner = (entry: EditorSessionEntry, actor: ActorContext | undefined, action: string) =>
        actor && entry.actorUserId !== actor.userId
          ? Effect.fail(
              new Unauthorized({
                actorId: actor.userId,
                action,
                reason: `Editor session belongs to "${entry.info.actorHandle}" and cannot be accessed by "${actor.handle}"`
              })
            )
          : Effect.void

      const saveSessionBytes = Effect.fn("EditorSessionService.saveSessionBytes")(function*(
        actor: ActorContext,
        input: SaveEditorSessionBytesInput
      ) {
        const entry = sessions.get(input.token)
        if (!entry || entry.info.documentId !== input.documentId) {
          return yield* new NotFound({ entity: "EditorSession", id: input.token })
        }
        yield* requireSessionOwner(entry, actor, "editor.save")
        if (entry.info.readOnly) {
          return yield* new ValidationFailed({
            field: "readOnly",
            reason: "Document is open in read-only mode"
          })
        }

        const history = yield* docs.getDocumentHistory(actor, input.documentId)
        if (history.document.status === "approved") {
          return yield* new ValidationFailed({
            field: "status",
            reason: "Approved documents are read-only and cannot be overwritten through an editor session"
          })
        }

        const ext = path.extname(entry.info.relativePath).toLowerCase()
        const targetExt = ext === ".xlsx" ? ".xlsx" : ext === ".pdf" ? ".pdf" : ".docx"
        const fileBytes =
          entry.info.kind === "pdf"
            ? input.bytes
            : yield* conv.editorBinToBytes(input.bytes, targetExt)

        const version = yield* docs.commitNewVersion(actor, {
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          newBytes: fileBytes,
          source: "euro_office_save"
        })

        entry.baseSha256 = version.sha256
        entry.payloadBytes = input.bytes
        return version
      })

      const closeSession = (token: string, actor?: ActorContext): Effect.Effect<void, Unauthorized> =>
        Effect.gen(function*() {
          const entry = sessions.get(token)
          if (!entry) return
          yield* requireSessionOwner(entry, actor, "editor.close")
          sessions.delete(token)
        })

      const getSessionInfo = Effect.fn("EditorSessionService.getSessionInfo")(function*(
        token: string,
        actor?: ActorContext
      ) {
        const entry = sessions.get(token)
        if (!entry) {
          return yield* new NotFound({ entity: "EditorSession", id: token })
        }
        yield* requireSessionOwner(entry, actor, "editor.info")
        return { ...entry.info, baseSha256: entry.baseSha256 }
      })

      const getSessionBinary = Effect.fn("EditorSessionService.getSessionBinary")(function*(
        token: string,
        actor?: ActorContext
      ) {
        const entry = sessions.get(token)
        if (!entry) {
          return yield* new NotFound({ entity: "EditorSession", id: token })
        }
        yield* requireSessionOwner(entry, actor, "editor.bin")
        return entry.payloadBytes
      })

      return EditorSessionService.of({
        openSession,
        saveSessionBytes,
        closeSession,
        getSessionInfo,
        getSessionBinary
      })
    })
  )
}
