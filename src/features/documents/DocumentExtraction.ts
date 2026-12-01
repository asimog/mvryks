import * as path from "node:path"
import * as Effect from "effect/Effect"
import { StorageError, ValidationFailed } from "../../domain/errors.ts"

export interface ExtractedTextPage {
  readonly pageNumber: number
  readonly text: string
  readonly startOffset: number
  readonly endOffset: number
}

export interface ExtractedDocumentText {
  readonly text: string
  readonly format: string
  readonly pages?: ReadonlyArray<ExtractedTextPage>
}

export type LegacyOoxmlConverter = (
  targetExt: ".docx" | ".xlsx"
) => Effect.Effect<Uint8Array, ValidationFailed | StorageError>

const UTF8_TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".csv",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".log",
  ".html",
  ".htm"
])

const LEGACY_WORD_EXTENSIONS = new Set([".doc", ".rtf", ".odt"])
const LEGACY_CELL_EXTENSIONS = new Set([".xls", ".ods"])

const formatPdfPageItems = (items: ReadonlyArray<unknown>): string => {
  const parts: Array<string> = []
  for (const rawItem of items) {
    if (typeof rawItem !== "object" || rawItem === null) continue
    const item = rawItem as { readonly str?: unknown; readonly hasEOL?: unknown }
    if (typeof item.str !== "string") continue
    if (item.str.length > 0) {
      parts.push(item.str)
    }
    if (item.hasEOL === true) {
      parts.push("\n")
    } else if (item.str.length > 0) {
      parts.push(" ")
    }
  }
  return parts
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

const extractPdfBytes = async (bytes: Uint8Array): Promise<ExtractedDocumentText> => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    verbosity: 0
  })
  try {
    const pdfDoc = await loadingTask.promise
    try {
      const pages: Array<ExtractedTextPage> = []
      const chunks: Array<string> = []
      let offset = 0

      for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
        const page = await pdfDoc.getPage(pageNumber)
        const content = await page.getTextContent()
        const pageText = formatPdfPageItems(content.items)
        if (chunks.length > 0) {
          chunks.push("\n\n")
          offset += 2
        }
        const startOffset = offset
        chunks.push(pageText)
        offset += pageText.length
        pages.push({
          pageNumber,
          text: pageText,
          startOffset,
          endOffset: offset
        })
      }

      return {
        text: chunks.join(""),
        format: "pdf",
        pages
      }
    } finally {
      await pdfDoc.cleanup()
    }
  } finally {
    await loadingTask.destroy()
  }
}

const extractDocxBytes = async (bytes: Uint8Array): Promise<ExtractedDocumentText> => {
  const mammothMod = await import("mammoth")
  const mammoth = mammothMod.default ?? mammothMod
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) })
  return {
    text: result.value.replace(/\r\n/g, "\n").trim(),
    format: "docx"
  }
}

const formatCell = (value: unknown): string => {
  if (value === null || value === undefined) return ""
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value)
  }
  return JSON.stringify(value) ?? ""
}

const extractXlsxBytes = async (bytes: Uint8Array): Promise<ExtractedDocumentText> => {
  const { default: readXlsxFile } = await import("read-excel-file/node")
  const sheets = await readXlsxFile(Buffer.from(bytes))
  const rendered = sheets
    .map((sheet) => {
      const lines = sheet.data
        .map((row) => row.map(formatCell).join("\t").trimEnd())
        .filter((line) => line.length > 0)
      const body = lines.join("\n")
      return sheet.sheet ? `# ${sheet.sheet}\n${body}` : body
    })
    .filter((section) => section.length > 0)
    .join("\n\n")
  return {
    text: rendered.trim(),
    format: "xlsx"
  }
}

export const extractTextFromDocumentBytes = Effect.fn("DocumentExtraction.extractTextFromDocumentBytes")(function*(input: {
  readonly relativePath: string
  readonly bytes: Uint8Array
  readonly convertLegacyToOoxml?: LegacyOoxmlConverter | undefined
}): Effect.fn.Return<ExtractedDocumentText, ValidationFailed | StorageError> {
  const ext = path.extname(input.relativePath).toLowerCase()

  if (UTF8_TEXT_EXTENSIONS.has(ext) || ext === "") {
    return {
      text: new TextDecoder("utf-8", { fatal: false }).decode(input.bytes),
      format: ext ? ext.slice(1) : "txt"
    }
  }

  if (ext === ".pdf") {
    return yield* Effect.tryPromise({
      try: () => extractPdfBytes(input.bytes),
      catch: (err) =>
        new StorageError({
          operation: "DocumentExtraction.pdf",
          detail: err instanceof Error ? err.message : String(err)
        })
    })
  }

  if (ext === ".docx") {
    return yield* Effect.tryPromise({
      try: () => extractDocxBytes(input.bytes),
      catch: (err) =>
        new StorageError({
          operation: "DocumentExtraction.docx",
          detail: err instanceof Error ? err.message : String(err)
        })
    })
  }

  if (ext === ".xlsx") {
    return yield* Effect.tryPromise({
      try: () => extractXlsxBytes(input.bytes),
      catch: (err) =>
        new StorageError({
          operation: "DocumentExtraction.xlsx",
          detail: err instanceof Error ? err.message : String(err)
        })
    })
  }

  if (LEGACY_WORD_EXTENSIONS.has(ext)) {
    if (!input.convertLegacyToOoxml) {
      return yield* new ValidationFailed({
        field: "relativePath",
        reason: `Legacy document format "${ext}" requires ConverterService fallback`
      })
    }
    const docxBytes = yield* input.convertLegacyToOoxml(".docx")
    return yield* Effect.tryPromise({
      try: () => extractDocxBytes(docxBytes),
      catch: (err) =>
        new StorageError({
          operation: "DocumentExtraction.legacyWord",
          detail: err instanceof Error ? err.message : String(err)
        })
    })
  }

  if (LEGACY_CELL_EXTENSIONS.has(ext)) {
    if (!input.convertLegacyToOoxml) {
      return yield* new ValidationFailed({
        field: "relativePath",
        reason: `Legacy spreadsheet format "${ext}" requires ConverterService fallback`
      })
    }
    const xlsxBytes = yield* input.convertLegacyToOoxml(".xlsx")
    return yield* Effect.tryPromise({
      try: () => extractXlsxBytes(xlsxBytes),
      catch: (err) =>
        new StorageError({
          operation: "DocumentExtraction.legacyCell",
          detail: err instanceof Error ? err.message : String(err)
        })
    })
  }

  return yield* new ValidationFailed({
    field: "relativePath",
    reason: `Text extraction is not supported for binary file type "${ext}"`
  })
})
