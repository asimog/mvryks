import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as fsp from "node:fs/promises"
import * as path from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Semaphore from "effect/Semaphore"
import { StorageError, ValidationFailed } from "../domain/errors.ts"
import { euroOfficePaths, resolveEuroOfficeRoot } from "./EuroOfficePlatform.ts"

export const FORMAT_DOCX = 65
export const FORMAT_XLSX = 257
export const FORMAT_PDF = 513
export const FORMAT_BIN = 8192

export interface FontListInfo {
  readonly dir: string
  readonly allFontsJs: string
  readonly files: ReadonlySet<string>
}

export interface ConvertFileRequest {
  readonly from: string
  readonly to: string
  readonly format: number
  readonly tempDir: string
  readonly extra?: string
  readonly timeoutMs?: number
}

const xmlEscape = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const forwardSlashes = (value: string): string => value.replace(/\\/g, "/")

export const normaliseFontPath = (p: string, platform: string = process.platform): string => {
  let s = p.replace(/\\/g, "/").replace(/^\/\?\//, "")
  if (platform === "win32") s = s.toLowerCase()
  return s
}

const runX2tProcess = (
  x2tPath: string,
  args: ReadonlyArray<string>,
  timeoutMs: number
): Promise<{ readonly code: number; readonly output: string }> =>
  new Promise((resolve, reject) => {
    const child = spawn(x2tPath, [...args], {
      cwd: path.dirname(x2tPath),
      windowsHide: true
    })
    let output = ""
    child.stdout.on("data", (d) => {
      output += String(d)
    })
    child.stderr.on("data", (d) => {
      output += String(d)
    })
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.on("error", (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on("exit", (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? -1, output })
    })
  })

const parseAllFontsFiles = (allFontsContent: string): Set<string> => {
  const start = allFontsContent.indexOf('window["__fonts_files"]')
  const end = start >= 0 ? allFontsContent.indexOf("];", start) : -1
  const files = new Set<string>()
  if (start >= 0 && end > start) {
    for (const match of allFontsContent.slice(start, end).matchAll(/"([^"]+)"/g)) {
      const candidate = match[1]
      if (candidate && candidate !== "__fonts_files") {
        files.add(normaliseFontPath(candidate))
      }
    }
  }
  return files
}

export const formatForExtension = (ext: string): number | null => {
  switch (ext.toLowerCase()) {
    case ".docx":
      return FORMAT_DOCX
    case ".xlsx":
      return FORMAT_XLSX
    case ".pdf":
      return FORMAT_PDF
    default:
      return null
  }
}

export class ConverterService extends Context.Service<
  ConverterService,
  {
    readonly isAvailable: Effect.Effect<boolean>
    readonly getEuroOfficeRoot: Effect.Effect<string>
    readonly ensureFontList: (outDir: string) => Effect.Effect<FontListInfo, StorageError>
    readonly convertFile: (request: ConvertFileRequest) => Effect.Effect<void, StorageError>
    readonly fileToEditorBin: (inputPath: string) => Effect.Effect<Uint8Array, StorageError>
    readonly editorBinToBytes: (
      binBytes: Uint8Array,
      targetExt: string
    ) => Effect.Effect<Uint8Array, ValidationFailed | StorageError>
    readonly exportToPdf: (
      inputPath: string,
      outputPdfPath: string
    ) => Effect.Effect<void, StorageError>
    readonly convertToOoxmlBytes: (
      inputPath: string,
      targetExt: ".docx" | ".xlsx"
    ) => Effect.Effect<Uint8Array, ValidationFailed | StorageError>
  }
>()("mvryks/ConverterService") {
  static readonly layer = (overrideRoot?: string): Layer.Layer<ConverterService> =>
    Layer.effect(
      ConverterService,
      Effect.gen(function*() {
        const semaphore = yield* Semaphore.make(1)
        const eoRoot = resolveEuroOfficeRoot(overrideRoot)
        const eoPaths = euroOfficePaths(eoRoot)
        let cachedFonts: FontListInfo | null = null

        const runSerialized = (
          operation: string,
          args: ReadonlyArray<string>,
          timeoutMs = 120_000
        ): Effect.Effect<{ readonly code: number; readonly output: string }, StorageError> =>
          semaphore.withPermits(1)(
            Effect.gen(function*() {
              if (!fs.existsSync(eoPaths.x2t)) {
                return yield* new StorageError({
                  operation,
                  detail: `Euro-Office x2t binary not found at "${eoPaths.x2t}". Run: node scripts/vendor-euro-office.ts`
                })
              }
              return yield* Effect.tryPromise({
                try: () => runX2tProcess(eoPaths.x2t, args, timeoutMs),
                catch: (err) =>
                  new StorageError({
                    operation,
                    detail: err instanceof Error ? err.message : String(err)
                  })
              })
            })
          )

        const isAvailable = Effect.sync(
          () =>
            fs.existsSync(eoPaths.x2t) &&
            fs.existsSync(path.join(eoPaths.webApps, "apps", "api", "documents", "api.js"))
        )

        const getEuroOfficeRoot = Effect.succeed(eoRoot)

        const ensureFontList = Effect.fn("ConverterService.ensureFontList")(function*(outDir: string) {
          if (cachedFonts && cachedFonts.dir === outDir && fs.existsSync(cachedFonts.allFontsJs)) {
            return cachedFonts
          }
          const allFontsJs = path.join(outDir, "AllFonts.js")
          if (!fs.existsSync(allFontsJs)) {
            yield* Effect.tryPromise({
              try: () => fsp.mkdir(outDir, { recursive: true }),
              catch: (err) =>
                new StorageError({
                  operation: "ConverterService.ensureFontList.mkdir",
                  detail: err instanceof Error ? err.message : String(err)
                })
            })
            const res = yield* runSerialized("ConverterService.ensureFontList", [
              "-create-allfonts",
              outDir,
              forwardSlashes(eoPaths.fonts)
            ])
            if (res.code !== 0 || !fs.existsSync(allFontsJs)) {
              return yield* new StorageError({
                operation: "ConverterService.ensureFontList",
                detail: `x2t -create-allfonts failed (${res.code}): ${res.output.slice(0, 400)}`
              })
            }
          }
          const content = yield* Effect.tryPromise({
            try: () => fsp.readFile(allFontsJs, "utf8"),
            catch: (err) =>
              new StorageError({
                operation: "ConverterService.ensureFontList.read",
                detail: err instanceof Error ? err.message : String(err)
              })
          })
          const info: FontListInfo = {
            dir: outDir,
            allFontsJs,
            files: parseAllFontsFiles(content)
          }
          cachedFonts = info
          return info
        })

        const convertFile = Effect.fn("ConverterService.convertFile")(function*(request: ConvertFileRequest) {
          yield* Effect.tryPromise({
            try: () => fsp.mkdir(request.tempDir, { recursive: true }),
            catch: (err) =>
              new StorageError({
                operation: "ConverterService.convertFile.mkdir",
                detail: err instanceof Error ? err.message : String(err)
              })
          })

          const paramsPath = path.join(request.tempDir, `params-${Date.now()}.xml`)
          const paramsXml = [
            `<?xml version="1.0" encoding="utf-8"?>`,
            `<TaskQueueDataConvert xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">`,
            `<m_sFileFrom>${xmlEscape(forwardSlashes(request.from))}</m_sFileFrom>`,
            `<m_sFileTo>${xmlEscape(forwardSlashes(request.to))}</m_sFileTo>`,
            `<m_nFormatTo>${request.format}</m_nFormatTo>`,
            `<m_sTempDir>${xmlEscape(forwardSlashes(request.tempDir))}</m_sTempDir>`,
            `${request.extra ?? ""}</TaskQueueDataConvert>`
          ].join("\n")

          yield* Effect.tryPromise({
            try: () => fsp.writeFile(paramsPath, paramsXml, "utf8"),
            catch: (err) =>
              new StorageError({
                operation: "ConverterService.convertFile.writeParams",
                detail: err instanceof Error ? err.message : String(err)
              })
          })

          const res = yield* runSerialized(
            "ConverterService.convertFile",
            [paramsPath],
            request.timeoutMs ?? 120_000
          )
          if (res.code !== 0) {
            return yield* new StorageError({
              operation: "ConverterService.convertFile",
              detail: `x2t failed (${res.code}) converting to format ${request.format}: ${res.output.slice(0, 400)}`
            })
          }
        })

        const withTempDir = <A, E>(
          prefix: string,
          fn: (dir: string) => Effect.Effect<A, E>
        ): Effect.Effect<A, E | StorageError> =>
          Effect.acquireUseRelease(
            Effect.tryPromise({
              try: () => fsp.mkdtemp(path.join(path.dirname(eoPaths.x2t), `.${prefix}-`)),
              catch: (err) =>
                new StorageError({
                  operation: "ConverterService.mkdtemp",
                  detail: err instanceof Error ? err.message : String(err)
                })
            }),
            fn,
            (dir) => Effect.ignore(Effect.promise(() => fsp.rm(dir, { recursive: true, force: true })))
          )

        const fileToEditorBin = Effect.fn("ConverterService.fileToEditorBin")(function*(inputPath: string) {
          return yield* withTempDir("mvryks-bin", (dir) =>
            Effect.gen(function*() {
              const binPath = path.join(dir, "Editor.bin")
              yield* convertFile({
                from: inputPath,
                to: binPath,
                format: FORMAT_BIN,
                tempDir: path.join(dir, "x2t")
              })
              return yield* Effect.tryPromise({
                try: () => fsp.readFile(binPath),
                catch: (err) =>
                  new StorageError({
                    operation: "ConverterService.fileToEditorBin.read",
                    detail: err instanceof Error ? err.message : String(err)
                  })
              })
            })
          )
        })

        const editorBinToBytes = Effect.fn("ConverterService.editorBinToBytes")(function*(
          binBytes: Uint8Array,
          targetExt: string
        ) {
          const normExt = targetExt.toLowerCase().startsWith(".") ? targetExt.toLowerCase() : `.${targetExt.toLowerCase()}`
          const format = formatForExtension(normExt)
          if (format === null || format === FORMAT_PDF) {
            return yield* new ValidationFailed({
              field: "targetExt",
              reason: `Cannot convert Editor.bin to unsupported extension "${targetExt}"`
            })
          }

          return yield* withTempDir("mvryks-save", (dir) =>
            Effect.gen(function*() {
              const binPath = path.join(dir, "Editor.bin")
              const outPath = path.join(dir, `output${normExt}`)
              yield* Effect.tryPromise({
                try: () => fsp.writeFile(binPath, binBytes),
                catch: (err) =>
                  new StorageError({
                    operation: "ConverterService.editorBinToBytes.writeBin",
                    detail: err instanceof Error ? err.message : String(err)
                  })
              })
              yield* convertFile({
                from: binPath,
                to: outPath,
                format,
                tempDir: path.join(dir, "x2t")
              })
              return yield* Effect.tryPromise({
                try: () => fsp.readFile(outPath),
                catch: (err) =>
                  new StorageError({
                    operation: "ConverterService.editorBinToBytes.readOut",
                    detail: err instanceof Error ? err.message : String(err)
                  })
              })
            })
          )
        })

        const exportToPdf = Effect.fn("ConverterService.exportToPdf")(function*(
          inputPath: string,
          outputPdfPath: string
        ) {
          return yield* withTempDir("mvryks-pdf", (dir) =>
            Effect.gen(function*() {
              yield* Effect.tryPromise({
                try: () => fsp.mkdir(path.dirname(outputPdfPath), { recursive: true }),
                catch: (err) =>
                  new StorageError({
                    operation: "ConverterService.exportToPdf.mkdir",
                    detail: err instanceof Error ? err.message : String(err)
                  })
              })
              yield* convertFile({
                from: inputPath,
                to: outputPdfPath,
                format: FORMAT_PDF,
                tempDir: path.join(dir, "x2t")
              })
            })
          )
        })

        const convertToOoxmlBytes = Effect.fn("ConverterService.convertToOoxmlBytes")(function*(
          inputPath: string,
          targetExt: ".docx" | ".xlsx"
        ) {
          const format = formatForExtension(targetExt)
          if (format === null || format === FORMAT_PDF) {
            return yield* new ValidationFailed({
              field: "targetExt",
              reason: `Unsupported OOXML extraction target "${targetExt}"`
            })
          }
          return yield* withTempDir("mvryks-ooxml", (dir) =>
            Effect.gen(function*() {
              const outPath = path.join(dir, `converted${targetExt}`)
              yield* convertFile({
                from: inputPath,
                to: outPath,
                format,
                tempDir: path.join(dir, "x2t")
              })
              return yield* Effect.tryPromise({
                try: () => fsp.readFile(outPath),
                catch: (err) =>
                  new StorageError({
                    operation: "ConverterService.convertToOoxmlBytes.read",
                    detail: err instanceof Error ? err.message : String(err)
                  })
              })
            })
          )
        })

        return ConverterService.of({
          isAvailable,
          getEuroOfficeRoot,
          ensureFontList,
          convertFile,
          fileToEditorBin,
          editorBinToBytes,
          exportToPdf,
          convertToOoxmlBytes
        })
      })
    )
}
