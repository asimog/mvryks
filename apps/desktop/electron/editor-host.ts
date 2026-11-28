import { protocol, net } from "electron"
import { randomUUID } from "node:crypto"
import { appendFile, mkdir, stat } from "node:fs/promises"
import * as path from "node:path"
import { pathToFileURL } from "node:url"
import * as Effect from "effect/Effect"
import type * as ManagedRuntime from "effect/ManagedRuntime"
import type { DomainError } from "../../../src/domain/errors.ts"
import { ValidationFailed } from "../../../src/domain/errors.ts"
import type { ActorContext, Document, DocumentVersion } from "../../../src/domain/models.ts"
import { ActorService } from "../../../src/services/ActorService.ts"
import type { AppServices } from "../../../src/services/AppLayer.ts"
import { ConverterService, type FontListInfo, normaliseFontPath } from "../../../src/services/ConverterService.ts"
import { DocumentService } from "../../../src/services/DocumentService.ts"
import { detectEditorDocKind, type EditorDocKind, euroOfficePaths } from "../../../src/services/EuroOfficePlatform.ts"
import type { MaverickSupervisor } from "../../../src/services/MaverickSupervisor.ts"

export const EO_SCHEME = "mvryks-eo"
export const EO_ORIGIN = `${EO_SCHEME}://app`

export const registerEditorScheme = (): void => {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: EO_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true
      }
    }
  ])
}

export interface OpenEditorSessionResult {
  readonly token: string
  readonly url: string
  readonly document: Document
  readonly latestVersion: DocumentVersion
  readonly kind: EditorDocKind
  readonly fileType: string
  readonly readOnly: boolean
  readonly baseSha256: string
}

interface OpenSessionEntry {
  readonly token: string
  readonly documentId: string
  readonly relativePath: string
  readonly name: string
  readonly kind: EditorDocKind
  readonly fileType: string
  readonly readOnly: boolean
  readonly actorHandle: string
  readonly actorName: string
  readonly payloadBytes: Uint8Array
}

export interface EditorHostOptions {
  readonly eoRoot: string
  readonly hostDir: string
  readonly fontDataDir: string
  readonly logFile: string
}

const within = (root: string, target: string): boolean => {
  const rel = path.relative(root, target)
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel)
}

const isFile = async (p: string): Promise<boolean> => {
  try {
    return (await stat(p)).isFile()
  } catch {
    return false
  }
}

const notFound = (): Response => new Response("not found", { status: 404 })

export type EditorRuntime = ManagedRuntime.ManagedRuntime<AppServices | MaverickSupervisor, any>

export class EditorHost {
  private readonly paths: ReturnType<typeof euroOfficePaths>
  private readonly options: EditorHostOptions
  private readonly sessions = new Map<string, OpenSessionEntry>()
  private fontListPromise: Promise<FontListInfo> | null = null

  constructor(options: EditorHostOptions) {
    this.options = options
    this.paths = euroOfficePaths(options.eoRoot)
  }

  register(runtime: EditorRuntime): void {
    protocol.handle(EO_SCHEME, (request) => this.handle(request, runtime))
  }

  private getFontList(runtime: EditorRuntime): Promise<FontListInfo> {
    if (!this.fontListPromise) {
      this.fontListPromise = runtime
        .runPromise(
          ConverterService.use((conv) => conv.ensureFontList(this.options.fontDataDir))
        )
        .catch((err) => {
          this.fontListPromise = null
          throw err
        })
    }
    return this.fontListPromise
  }

  async openDocument(
    runtime: EditorRuntime,
    input: { readonly actor: string; readonly documentId: string; readonly readOnly?: boolean }
  ): Promise<OpenEditorSessionResult> {
    const data = await runtime.runPromise(
      Effect.gen(function*() {
        const actors = yield* ActorService
        const docs = yield* DocumentService
        const conv = yield* ConverterService
        const available = yield* conv.isAvailable
        if (!available) {
          return yield* new ValidationFailed({
            field: "euroOffice",
            reason: "Euro-Office 9.3.8 runtime is not staged. Run: node scripts/vendor-euro-office.ts"
          })
        }
        const actor: ActorContext = yield* actors.resolveActor(input.actor, "human")
        const snap = yield* docs.readDocumentBytes(actor, input.documentId)
        const kind = detectEditorDocKind(snap.document.relativePath)
        if (!kind) {
          return yield* new ValidationFailed({
            field: "relativePath",
            reason: `File "${snap.document.relativePath}" is not supported by Euro-Office (.docx, .xlsx, .pdf, .txt)`
          })
        }
        const effectiveReadOnly =
          input.readOnly !== undefined ? input.readOnly : snap.document.status === "approved"
        const payloadBytes =
          kind === "pdf" ? snap.bytes : yield* conv.fileToEditorBin(snap.absPath)
        const ext = path.extname(snap.document.relativePath).replace(/^\./, "").toLowerCase() || "docx"
        return {
          actor,
          snap,
          kind,
          fileType: ext,
          effectiveReadOnly,
          payloadBytes
        }
      })
    )

    await this.getFontList(runtime)
    const token = randomUUID()
    const name = path.basename(data.snap.document.relativePath)
    this.sessions.set(token, {
      token,
      documentId: data.snap.document.id,
      relativePath: data.snap.document.relativePath,
      name,
      kind: data.kind,
      fileType: data.fileType,
      readOnly: data.effectiveReadOnly,
      actorHandle: data.actor.handle,
      actorName: data.actor.displayName,
      payloadBytes: data.payloadBytes
    })

    return {
      token,
      url: `${EO_ORIGIN}/host/host.html?doc=${token}`,
      document: data.snap.document,
      latestVersion: data.snap.latestVersion,
      kind: data.kind,
      fileType: data.fileType,
      readOnly: data.effectiveReadOnly,
      baseSha256: data.snap.latestVersion.sha256
    }
  }

  async saveSessionBytes(
    runtime: EditorRuntime,
    input: {
      readonly token: string
      readonly actor: string
      readonly documentId: string
      readonly expectedSha256: string
      readonly bytes: Uint8Array
    }
  ): Promise<DocumentVersion> {
    const session = this.sessions.get(input.token)
    if (!session || session.documentId !== input.documentId) {
      throw new Error("Editor session is closed or invalid")
    }
    if (session.readOnly) {
      throw new Error("Document is open in read-only mode")
    }
    const ext = path.extname(session.relativePath).toLowerCase()
    const targetExt = ext === ".xlsx" ? ".xlsx" : ext === ".pdf" ? ".pdf" : ".docx"

    return await runtime.runPromise(
      Effect.gen(function*() {
        const actors = yield* ActorService
        const docs = yield* DocumentService
        const conv = yield* ConverterService
        const actor = yield* actors.resolveActor(input.actor, "human")
        const fileBytes =
          session.kind === "pdf"
            ? input.bytes
            : yield* conv.editorBinToBytes(input.bytes, targetExt)

        return yield* docs.commitNewVersion(actor, {
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          newBytes: fileBytes,
          source: "euro_office_save"
        })
      })
    )
  }

  closeSession(token: string): void {
    this.sessions.delete(token)
  }

  private async serveFile(root: string, rel: string): Promise<Response> {
    const target = path.resolve(root, rel)
    if (!within(root, target) || !(await isFile(target))) return notFound()
    return net.fetch(pathToFileURL(target).toString())
  }

  private async handle(
    request: Request,
    runtime: EditorRuntime
  ): Promise<Response> {
    const url = new URL(request.url)
    if (url.host !== "app") return notFound()
    const p = decodeURIComponent(url.pathname)

    try {
      if (p === "/eo/sdkjs/common/AllFonts.js") {
        const list = await this.getFontList(runtime)
        return net.fetch(pathToFileURL(list.allFontsJs).toString())
      }
      if (p.startsWith("/eo/")) {
        return this.serveFile(this.paths.editors, p.slice(4))
      }
      if (p.startsWith("/host/")) {
        return this.serveFile(this.options.hostDir, p.slice(6))
      }
      if (p.startsWith("/fonts/")) {
        return this.serveFile(this.paths.fonts, path.basename(p.slice(7)))
      }
      if (p === "/font") {
        const wanted = url.searchParams.get("path") ?? ""
        const list = await this.getFontList(runtime)
        if (!list.files.has(normaliseFontPath(wanted))) return notFound()
        return net.fetch(pathToFileURL(wanted.replace(/^\/\?\//, "")).toString())
      }
      if (p === "/api/info" || p === "/api/bin") {
        const token = url.searchParams.get("doc") ?? ""
        const entry = this.sessions.get(token)
        if (!entry) return notFound()
        if (p === "/api/info") {
          return Response.json({
            name: entry.name,
            kind: entry.kind,
            fileType: entry.fileType,
            readOnly: entry.readOnly,
            documentId: entry.documentId,
            actorHandle: entry.actorHandle,
            actorName: entry.actorName
          })
        }
        return new Response(Buffer.from(entry.payloadBytes), {
          status: 200,
          headers: { "Content-Type": "application/octet-stream" }
        })
      }
      if (p === "/api/log" && request.method === "POST") {
        const line = (await request.text()).slice(0, 2000)
        await mkdir(path.dirname(this.options.logFile), { recursive: true })
        await appendFile(this.options.logFile, `${new Date().toISOString()} ${line}\n`)
        return new Response("ok", { status: 200 })
      }
      return notFound()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      return new Response(msg, { status: 500 })
    }
  }
}

export const formatBridgeError = (err: DomainError): string => `${err._tag}: ${JSON.stringify(err)}`
