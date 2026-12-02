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

export const viewerContractForKind = (kind: EditorDocKind): string => {
  switch (kind) {
    case "word":
      return "viewer.engine.word"
    case "cell":
      return "viewer.engine.cell"
    case "pdf":
      return "viewer.engine.pdf"
    case "text":
      return "viewer.engine.text"
  }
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
  const viewerPdfjs: EditorAdapter = {
    id: "mvryks.viewer.pdfjs",
    label: "PDF.js Embedded Reader",
    formats: ["pdf"],
    modes: ["view", "annotate"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes"],
    open: ({ bytes }) => Effect.succeed(bytes)
  }

  const viewerMammoth: EditorAdapter = {
    id: "mvryks.viewer.mammoth",
    label: "Mammoth DOCX Reader",
    formats: ["docx", "doc", "odt", "rtf"],
    modes: ["view", "annotate", "compare"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes"],
    open: ({ bytes }) => Effect.succeed(bytes)
  }

  const viewerSheetGrid: EditorAdapter = {
    id: "mvryks.viewer.sheet-grid",
    label: "Spreadsheet Grid Viewer",
    formats: ["xlsx", "xls", "ods", "csv"],
    modes: ["view"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes"],
    open: ({ bytes }) => Effect.succeed(bytes)
  }

  const viewerPlainText: EditorAdapter = {
    id: "mvryks.viewer.plain-text",
    label: "Plain Text / Markdown Reader",
    formats: ["txt", "md", "json", "xml", "yaml", "yml", "log", "html", "htm"],
    modes: ["view", "annotate", "compare"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes"],
    open: ({ bytes }) => Effect.succeed(bytes)
  }

  const euroOffice: EditorAdapter = {
    id: "mvryks.editor.euro-office",
    label: "Euro-Office 9.3.8",
    formats: ["docx", "xlsx", "pdf", "doc", "odt", "rtf", "xls", "ods", "csv"],
    modes: ["edit"],
    host: "embedded",
    requiresConsent: false,
    permissions: ["document.readBytes", "document.saveBytes"],
    open: ({ absPath, relativePath, bytes }) =>
      Effect.gen(function*() {
        const available = yield* conv.isAvailable
        if (!available) {
          return yield* new ValidationFailed({
            field: "euroOffice",
            reason: "Euro-Office 9.3.8 runtime is not staged. Run: node scripts/vendor-euro-office.ts"
          })
        }
        if (path.extname(relativePath).toLowerCase() === ".pdf") {
          return bytes
        }
        return yield* conv.fileToEditorBin(absPath)
      }),
    save: ({ relativePath, bytes }) =>
      Effect.gen(function*() {
        const ext = path.extname(relativePath).toLowerCase()
        if (
          ext === ".pdf" &&
          bytes.byteLength >= 4 &&
          bytes[0] === 0x25 &&
          bytes[1] === 0x50 &&
          bytes[2] === 0x44 &&
          bytes[3] === 0x46
        ) {
          return bytes
        }
        const targetExt =
          ext === ".pdf"
            ? ".pdf"
            : ext === ".xlsx" || ext === ".xls" || ext === ".ods" || ext === ".csv"
              ? ".xlsx"
              : ".docx"
        return yield* conv.editorBinToBytes(bytes, targetExt)
      })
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
    [viewerPdfjs.id, viewerPdfjs],
    [viewerMammoth.id, viewerMammoth],
    [viewerSheetGrid.id, viewerSheetGrid],
    [viewerPlainText.id, viewerPlainText],
    [euroOffice.id, euroOffice],
    [plainText.id, plainText]
  ])
}
