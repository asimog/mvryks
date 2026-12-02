import type * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Path from "effect/Path"
import { StorageError, ValidationFailed } from "../../domain/errors.ts"
import { ConverterService } from "../../services/ConverterService.ts"
import type { EditorDocKind } from "../../services/EuroOfficePlatform.ts"

export type EditorMode = "view" | "edit" | "annotate" | "compare"
export type EditorHostKind = "embedded" | "external-app" | "addin" | "headless"

export interface EditorAdapterDescriptor {
  readonly id: string
  readonly label: string
  readonly formats: ReadonlyArray<string>
  readonly modes: ReadonlyArray<EditorMode>
  readonly host: EditorHostKind
  readonly requiresConsent: boolean
  readonly permissions: ReadonlyArray<string>
}

export interface EditorAdapter extends EditorAdapterDescriptor {
  readonly open: (input: {
    readonly absPath: string
    readonly relativePath: string
    readonly bytes: Uint8Array
    readonly readOnly: boolean
  }) => Effect.Effect<Uint8Array, ValidationFailed | StorageError>
  readonly save?: (input: {
    readonly relativePath: string
    readonly bytes: Uint8Array
  }) => Effect.Effect<Uint8Array, ValidationFailed | StorageError>
}

export const contractForEditorKind = (kind: EditorDocKind): string => {
  switch (kind) {
    case "word":
      return "editor.engine.word"
    case "cell":
      return "editor.engine.cell"
    case "pdf":
      return "editor.engine.pdf"
    case "text":
      return "editor.engine.text"
  }
}

export const makeBuiltinEditorAdapters = (
  conv: Context.Service.Shape<typeof ConverterService>,
  path: Path.Path
): ReadonlyMap<string, EditorAdapter> => {
  const euroOffice: EditorAdapter = {
    id: "mvryks.editor.euro-office",
    label: "Euro-Office 9.3.8",
    formats: ["docx", "xlsx", "doc", "odt", "rtf", "xls", "ods", "csv"],
    modes: ["view", "edit", "annotate", "compare"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes", "document.saveBytes"],
    open: ({ absPath }) =>
      Effect.gen(function*() {
        const available = yield* conv.isAvailable
        if (!available) {
          return yield* new ValidationFailed({
            field: "euroOffice",
            reason: "Euro-Office 9.3.8 runtime is not staged. Run: node scripts/vendor-euro-office.ts"
          })
        }
        return yield* conv.fileToEditorBin(absPath)
      }),
    save: ({ relativePath, bytes }) =>
      Effect.gen(function*() {
        const ext = path.extname(relativePath).toLowerCase()
        const targetExt = ext === ".xlsx" || ext === ".xls" || ext === ".ods" || ext === ".csv" ? ".xlsx" : ".docx"
        return yield* conv.editorBinToBytes(bytes, targetExt)
      })
  }

  const pdfjs: EditorAdapter = {
    id: "mvryks.editor.pdfjs",
    label: "PDF.js Embedded Viewer",
    formats: ["pdf"],
    modes: ["view", "annotate"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes"],
    open: ({ bytes }) => Effect.succeed(bytes)
  }

  const plainText: EditorAdapter = {
    id: "mvryks.editor.plain-text",
    label: "Plain Text / Markdown Editor",
    formats: ["txt", "md", "json", "xml", "yaml", "yml", "log", "html", "htm"],
    modes: ["view", "edit", "annotate", "compare"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes", "document.saveBytes"],
    open: ({ bytes }) => Effect.succeed(bytes),
    save: ({ bytes }) => Effect.succeed(bytes)
  }

  return new Map<string, EditorAdapter>([
    [euroOffice.id, euroOffice],
    [pdfjs.id, pdfjs],
    [plainText.id, plainText]
  ])
}
