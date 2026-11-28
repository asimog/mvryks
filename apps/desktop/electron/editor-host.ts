import { protocol, net } from "electron"
import { appendFile, mkdir, stat } from "node:fs/promises"
import * as path from "node:path"
import { pathToFileURL } from "node:url"
import * as Effect from "effect/Effect"
import type * as ManagedRuntime from "effect/ManagedRuntime"
import type { DomainError } from "../../../src/domain/errors.ts"
import type { Document, DocumentVersion } from "../../../src/domain/models.ts"
import { ActorService } from "../../../src/services/ActorService.ts"
import type { AppServices } from "../../../src/services/AppLayer.ts"
import { ConverterService, type FontListInfo, normaliseFontPath } from "../../../src/services/ConverterService.ts"
import { EditorSessionService } from "../../../src/services/EditorSessionService.ts"
import { type EditorDocKind, euroOfficePaths } from "../../../src/services/EuroOfficePlatform.ts"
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
    const session = await runtime.runPromise(
      Effect.gen(function*() {
        const actors = yield* ActorService
        const editorSessions = yield* EditorSessionService
        const actor = yield* actors.resolveActor(input.actor, "human")
        return yield* editorSessions.openSession(actor, {
          documentId: input.documentId,
          ...(input.readOnly !== undefined ? { readOnly: input.readOnly } : {})
        })
      })
    )

    await this.getFontList(runtime)
    return {
      ...session,
      url: `${EO_ORIGIN}/host/host.html?doc=${session.token}`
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
    return await runtime.runPromise(
      Effect.gen(function*() {
        const actors = yield* ActorService
        const editorSessions = yield* EditorSessionService
        const actor = yield* actors.resolveActor(input.actor, "human")
        return yield* editorSessions.saveSessionBytes(actor, {
          token: input.token,
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          bytes: input.bytes
        })
      })
    )
  }

  async closeSession(runtime: EditorRuntime, token: string): Promise<void> {
    await runtime.runPromise(
      EditorSessionService.use((editorSessions) => editorSessions.closeSession(token))
    )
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
      if (p === "/api/info") {
        const token = url.searchParams.get("doc") ?? ""
        const info = await runtime.runPromiseExit(
          EditorSessionService.use((svc) => svc.getSessionInfo(token))
        )
        if (info._tag === "Failure") return notFound()
        return Response.json({
          name: info.value.name,
          kind: info.value.kind,
          fileType: info.value.fileType,
          readOnly: info.value.readOnly,
          documentId: info.value.documentId,
          actorHandle: info.value.actorHandle,
          actorName: info.value.actorName
        })
      }
      if (p === "/api/bin") {
        const token = url.searchParams.get("doc") ?? ""
        const bin = await runtime.runPromiseExit(
          EditorSessionService.use((svc) => svc.getSessionBinary(token))
        )
        if (bin._tag === "Failure") return notFound()
        return new Response(Buffer.from(bin.value), {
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
