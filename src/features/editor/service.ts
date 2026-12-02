import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import { ApprovalRequired, FileConflict, NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import type { ActorContext, Document, DocumentVersion } from "../../domain/models.ts"
import { ConverterService } from "../../services/ConverterService.ts"
import { detectEditorDocKind, type EditorDocKind } from "../../services/EuroOfficePlatform.ts"
import { ExtensionRegistryService } from "../../services/ExtensionRegistryService.ts"
import { DocumentService } from "../documents/public.ts"
import {
  contractForEditorKind,
  type EditorAdapter,
  type EditorAdapterDescriptor,
  type EditorMode,
  makeBuiltinEditorAdapters
} from "./adapters.ts"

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
  readonly adapterId: string
  readonly supportedModes: ReadonlyArray<EditorMode>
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
  readonly adapterId: string
  readonly supportedModes: ReadonlyArray<EditorMode>
}

export interface SaveEditorSessionBytesInput {
  readonly token: string
  readonly documentId: string
  readonly expectedSha256: string
  readonly bytes: Uint8Array
}

export interface ListedEditorAdapter extends EditorAdapterDescriptor {
  readonly selected: boolean
}

interface EditorSessionEntry {
  readonly actorUserId: string
  readonly adapter: EditorAdapter
  readonly info: EditorSessionInfo
  baseSha256: string
  payloadBytes: Uint8Array
}

const kindForFormat = (format: string | undefined): EditorDocKind | null => {
  if (!format) return null
  const clean = format.trim().replace(/^\./, "").toLowerCase()
  if (!clean) return null
  return detectEditorDocKind(`file.${clean}`)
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
    readonly listAdapters: (
      format?: string
    ) => Effect.Effect<ReadonlyArray<ListedEditorAdapter>, ValidationFailed | StorageError>
  }
>()("mvryks/EditorSessionService") {
  static readonly layer: Layer.Layer<
    EditorSessionService,
    never,
    DocumentService | ConverterService | ExtensionRegistryService | Path.Path
  > = Layer.effect(
    EditorSessionService,
    Effect.gen(function*() {
      const docs = yield* DocumentService
      const conv = yield* ConverterService
      const registry = yield* ExtensionRegistryService
      const path = yield* Path.Path
      const adapters = makeBuiltinEditorAdapters(conv, path)
      const sessions = new Map<string, EditorSessionEntry>()

      const selectAdapterForKind = (kind: EditorDocKind) =>
        Effect.gen(function*() {
          const contract = contractForEditorKind(kind)
          const providerId = yield* registry.selectProvider(contract)
          const adapter = adapters.get(providerId)
          if (adapter) return adapter
          // If an installed extension is routed for the contract without an in-process adapter,
          // surface a clear ValidationFailed rather than falling back silently.
          return yield* new ValidationFailed({
            field: "adapter",
            reason: `Editor provider "${providerId}" for "${contract}" has no registered runtime adapter`
          })
        })

      const openSession = Effect.fn("EditorSessionService.openSession")(function*(
        actor: ActorContext,
        input: OpenEditorSessionInput
      ) {
        const opened = yield* docs.openEditorSession(actor, {
          documentId: input.documentId,
          ...(input.readOnly !== undefined ? { readOnly: input.readOnly } : {})
        })
        const kind = detectEditorDocKind(opened.document.relativePath)
        if (!kind) {
          return yield* new ValidationFailed({
            field: "relativePath",
            reason: `File "${opened.document.relativePath}" is not supported by any registered editor adapter`
          })
        }

        const adapter = yield* selectAdapterForKind(kind)
        const effectiveReadOnly = opened.readOnly || !adapter.modes.includes("edit")
        const payloadBytes = yield* adapter.open({
          absPath: opened.absPath,
          relativePath: opened.document.relativePath,
          bytes: opened.bytes,
          readOnly: effectiveReadOnly
        })

        const fileType = path.extname(opened.document.relativePath).replace(/^\./, "").toLowerCase() || "docx"
        const name = path.basename(opened.document.relativePath)

        const info: EditorSessionInfo = {
          token: opened.token,
          documentId: opened.document.id,
          relativePath: opened.document.relativePath,
          name,
          kind,
          fileType,
          readOnly: effectiveReadOnly,
          actorHandle: actor.handle,
          actorName: actor.displayName,
          baseSha256: opened.baseSha256,
          adapterId: adapter.id,
          supportedModes: adapter.modes
        }

        sessions.set(opened.token, {
          actorUserId: actor.userId,
          adapter,
          info,
          baseSha256: opened.baseSha256,
          payloadBytes
        })

        return {
          token: opened.token,
          document: opened.document,
          latestVersion: opened.latestVersion,
          kind,
          fileType,
          readOnly: effectiveReadOnly,
          baseSha256: opened.baseSha256,
          adapterId: adapter.id,
          supportedModes: adapter.modes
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
        if (entry.info.readOnly || !entry.adapter.save) {
          return yield* new ValidationFailed({
            field: "readOnly",
            reason: "Document is open in read-only mode or adapter does not support saving"
          })
        }

        const history = yield* docs.getDocumentHistory(actor, input.documentId)
        if (history.document.status === "approved") {
          return yield* new ValidationFailed({
            field: "status",
            reason: "Approved documents are read-only and cannot be overwritten through an editor session"
          })
        }

        const fileBytes = yield* entry.adapter.save({
          relativePath: entry.info.relativePath,
          bytes: input.bytes
        })

        const version = yield* docs.saveEditorVersion(actor, {
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          bytes: fileBytes,
          source: entry.adapter.id === "mvryks.editor.euro-office" ? "euro_office_save" : `${entry.adapter.id}_save`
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

      const listAdapters = Effect.fn("EditorSessionService.listAdapters")(function*(format?: string) {
        const selectedIds = new Set<string>()
        const kind = kindForFormat(format)
        if (format && !kind) {
          return yield* new ValidationFailed({
            field: "format",
            reason: `Unsupported document format "${format}"`
          })
        }
        const kinds: ReadonlyArray<EditorDocKind> = kind ? [kind] : ["word", "cell", "pdf", "text"]
        for (const k of kinds) {
          const chosen = yield* registry.selectProvider(contractForEditorKind(k)).pipe(Effect.option)
          if (chosen._tag === "Some") selectedIds.add(chosen.value)
        }

        const cleanFormat = format?.trim().replace(/^\./, "").toLowerCase()
        const out: Array<ListedEditorAdapter> = []
        for (const adapter of adapters.values()) {
          if (cleanFormat && !adapter.formats.includes(cleanFormat)) continue
          out.push({
            id: adapter.id,
            label: adapter.label,
            formats: adapter.formats,
            modes: adapter.modes,
            host: adapter.host,
            requiresConsent: adapter.requiresConsent,
            permissions: adapter.permissions,
            selected: selectedIds.has(adapter.id)
          })
        }
        return out
      })

      return EditorSessionService.of({
        openSession,
        saveSessionBytes,
        closeSession,
        getSessionInfo,
        getSessionBinary,
        listAdapters
      })
    })
  )
}
