import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { invokeDesktopChannel } from "../src/desktop/bridge.ts"
import { FileConflict } from "../src/domain/errors.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { ConverterService } from "../src/services/ConverterService.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { detectEditorDocKind, euroOfficePaths, resolveEuroOfficeRoot } from "../src/services/EuroOfficePlatform.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { MaverickSupervisor } from "../src/services/MaverickSupervisor.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s7-"))
  const dbPath = path.join(dir, "mvryks.db")
  const rootPath = path.join(dir, "workspace")
  const layer = Layer.mergeAll(makeAppLayer(dbPath), MaverickSupervisor.layer())
  return { dir, dbPath, rootPath, layer }
}

describe("Slice 7 — Euro-Office 9.3.8 Reduction & Embed", () => {
  it("stages reduced English-only Euro-Office 9.3.8 runtime without Presentation/Visio", () => {
    const eoRoot = resolveEuroOfficeRoot()
    const paths = euroOfficePaths(eoRoot)

    expect(fs.existsSync(paths.x2t)).toBe(true)
    expect(fs.existsSync(path.join(paths.webApps, "apps", "api", "documents", "api.js"))).toBe(true)
    expect(fs.existsSync(path.join(paths.sdkjs, "word", "sdk-all-min.js"))).toBe(true)
    expect(fs.existsSync(path.join(paths.sdkjs, "cell", "sdk-all-min.js"))).toBe(true)
    expect(fs.existsSync(path.join(paths.sdkjs, "pdf", "src", "engine", "drawingfile.wasm"))).toBe(true)
    expect(fs.existsSync(path.join(paths.dictionaries, "en_US"))).toBe(true)

    // Pruned modules must be absent
    expect(fs.existsSync(path.join(paths.webApps, "apps", "presentationeditor"))).toBe(false)
    expect(fs.existsSync(path.join(paths.webApps, "apps", "visioeditor"))).toBe(false)
    expect(fs.existsSync(path.join(paths.sdkjs, "slide"))).toBe(false)
    expect(fs.existsSync(path.join(paths.sdkjs, "visio"))).toBe(false)
    expect(fs.existsSync(path.join(paths.dictionaries, "de_DE"))).toBe(false)
    expect(fs.existsSync(path.join(eoRoot, "DesktopEditors.exe"))).toBe(false)

    expect(detectEditorDocKind("Pleadings/motion.docx")).toBe("word")
    expect(detectEditorDocKind("Drafts/damages.xlsx")).toBe("cell")
    expect(detectEditorDocKind("External/order.pdf")).toBe("pdf")
  })

  it.effect("generates AllFonts.js and round-trips DOCX <-> Editor.bin and exports PDF via x2t.exe", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      try {
        const result = yield* Effect.gen(function*() {
          const conv = yield* ConverterService
          const available = yield* conv.isAvailable
          expect(available).toBe(true)

          const fontOut = path.join(env.dir, "fonts-cache")
          const fontList = yield* conv.ensureFontList(fontOut)
          expect(fs.existsSync(fontList.allFontsJs)).toBe(true)
          expect(fontList.files.size).toBeGreaterThan(0)

          const eoRoot = yield* conv.getEuroOfficeRoot
          const sampleDocx = path.join(eoRoot, "converter", "empty", "en-US", "new.docx")
          const sampleXlsx = path.join(eoRoot, "converter", "empty", "en-US", "new.xlsx")

          const binBytes = yield* conv.fileToEditorBin(sampleDocx)
          expect(binBytes.byteLength).toBeGreaterThan(100)

          const docxBytes = yield* conv.editorBinToBytes(binBytes, ".docx")
          expect(docxBytes.byteLength).toBeGreaterThan(1024)
          // DOCX is a ZIP container starting with 'PK'
          expect(docxBytes[0]).toBe(0x50)
          expect(docxBytes[1]).toBe(0x4b)

          const cellBin = yield* conv.fileToEditorBin(sampleXlsx)
          const xlsxBytes = yield* conv.editorBinToBytes(cellBin, ".xlsx")
          expect(xlsxBytes.byteLength).toBeGreaterThan(1024)
          expect(xlsxBytes[0]).toBe(0x50)
          expect(xlsxBytes[1]).toBe(0x4b)

          const docxPath = path.join(env.dir, "petition.docx")
          fs.writeFileSync(docxPath, docxBytes)
          const pdfPath = path.join(env.dir, "petition.pdf")
          yield* conv.exportToPdf(docxPath, pdfPath)

          const pdfBytes = fs.readFileSync(pdfPath)
          expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-")
          return { docxSize: docxBytes.byteLength, xlsxSize: xlsxBytes.byteLength, pdfSize: pdfBytes.byteLength }
        }).pipe(Effect.provide(env.layer))

        expect(result.docxSize).toBeGreaterThan(1024)
        expect(result.pdfSize).toBeGreaterThan(500)
      } finally {
        fs.rmSync(env.dir, { recursive: true, force: true })
      }
    }),
    30_000
  )

  it.effect("saves binary document versions with FileConflict guard and exports PDF through DesktopBridge", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      try {
        const out = yield* Effect.gen(function*() {
          const ws = yield* WorkspaceService
          const actors = yield* ActorService
          const matters = yield* MatterService
          const docs = yield* DocumentService
          const conv = yield* ConverterService

          yield* ws.initWorkspace({
            firmName: "Khatri Chambers",
            rootPath: env.rootPath,
            ownerHandle: "owner",
            ownerDisplayName: "Rahul"
          })
          const owner = yield* actors.resolveActor("owner", "human")
          const matter = yield* matters.openMatter(owner, { title: "State v Rao" })

          const eoRoot = yield* conv.getEuroOfficeRoot
          const sampleDocxPath = path.join(eoRoot, "converter", "empty", "en-US", "new.docx")
          const docx1 = fs.readFileSync(sampleDocxPath)

          const reg = yield* docs.registerDocument(owner, {
            matterId: matter.id,
            relativePath: "Drafts/pleading.docx",
            title: "Main Pleading",
            docType: "pleading",
            bytes: docx1
          })
          const v1Sha = reg.versions[0]!.sha256

          // Stale expectedSha256 must fail with FileConflict
          const conflictExit = yield* invokeDesktopChannel("mvryks:document:saveBytes", {
            actor: "owner",
            documentId: reg.document.id,
            expectedSha256: "0".repeat(64),
            bytesBase64: Buffer.from(docx1).toString("base64")
          }).pipe(
            Effect.match({
              onFailure: (err) => err,
              onSuccess: () => null
            })
          )
          expect(conflictExit).toBeInstanceOf(FileConflict)

          // Round-trip through Editor.bin -> DOCX via x2t and save as v2
          const bin2 = yield* conv.fileToEditorBin(sampleDocxPath)
          const docx2 = yield* conv.editorBinToBytes(bin2, ".docx")

          const v2 = (yield* invokeDesktopChannel("mvryks:document:saveBytes", {
            actor: "owner",
            documentId: reg.document.id,
            expectedSha256: v1Sha,
            bytesBase64: Buffer.from(docx2).toString("base64"),
            source: "euro_office_save"
          })) as { readonly versionNo: number; readonly sha256: string }

          expect(v2.versionNo).toBe(2)
          expect(v2.sha256).not.toBe(v1Sha)

          // Export PDF through bridge
          const exported = (yield* invokeDesktopChannel("mvryks:document:exportPdf", {
            actor: "owner",
            documentId: reg.document.id
          })) as { readonly document: { readonly relativePath: string }; readonly versions: ReadonlyArray<{ readonly versionNo: number }> }

          expect(exported.document.relativePath).toBe("Drafts/pleading.pdf")
          expect(exported.versions[0]?.versionNo).toBe(1)

          const listed = yield* docs.listDocuments(owner, matter.id)
          expect(listed.map((d) => d.relativePath).sort()).toEqual([
            "Drafts/pleading.docx",
            "Drafts/pleading.pdf"
          ])

          return { v2 }
        }).pipe(Effect.provide(env.layer))

        expect(out.v2.versionNo).toBe(2)
      } finally {
        fs.rmSync(env.dir, { recursive: true, force: true })
      }
    }),
    30_000
  )
})
