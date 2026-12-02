import { protocol, net } from "electron"
import { appendFile, mkdir, stat } from "node:fs/promises"
import * as path from "node:path"
import { pathToFileURL } from "node:url"
import type { Document, DocumentVersion } from "../../../src/domain/models.ts"
import { type EditorDocKind, euroOfficePaths } from "../../../src/services/EuroOfficePlatform.ts"
import type { MvryksTransportClient } from "../../../src/transport/Client.ts"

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
  readonly adapterId?: string
  readonly supportedModes?: ReadonlyArray<string>
}

export interface EditorHostOptions {
  readonly eoRoot: string
  readonly hostDir: string
  readonly fontDataDir: string
  readonly logFile: string
}

interface FontCache {
  readonly allFontsJsContent: string
  readonly files: ReadonlySet<string>
}

const normaliseFontPath = (p: string, platform: string = process.platform): string => {
  let s = p.replace(/\\/g, "/").replace(/^\/\?\//, "")
  if (platform === "win32") s = s.toLowerCase()
  return s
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

export class EditorHost {
  private readonly paths: ReturnType<typeof euroOfficePaths>
  private readonly options: EditorHostOptions
  private fontListPromise: Promise<FontCache> | null = null

  constructor(options: EditorHostOptions) {
    this.options = options
    this.paths = euroOfficePaths(options.eoRoot)
  }

  register(clientOrGetter: MvryksTransportClient | (() => MvryksTransportClient)): void {
    const getClient = typeof clientOrGetter === "function" ? clientOrGetter : () => clientOrGetter
    protocol.handle(EO_SCHEME, (request) => this.handle(request, getClient()))
  }

  private getFontList(client: MvryksTransportClient): Promise<FontCache> {
    if (!this.fontListPromise) {
      this.fontListPromise = client.promise
        .ensureEditorFonts(this.options.fontDataDir)
        .then((res) => ({
          allFontsJsContent: res.allFontsJsContent,
          files: new Set(res.files)
        }))
        .catch((err) => {
          this.fontListPromise = null
          throw err
        })
    }
    return this.fontListPromise
  }

  async openDocument(
    client: MvryksTransportClient,
    input: {
      readonly actor: string
      readonly documentId: string
      readonly readOnly?: boolean
      readonly mode?: "view" | "edit"
      readonly approvalId?: string
    }
  ): Promise<OpenEditorSessionResult> {
    const session = await client.promise.openEditor(input)
    if (session.adapterId === "mvryks.editor.euro-office") {
      await this.getFontList(client)
      return {
        ...session,
        url: `${EO_ORIGIN}/host/host.html?doc=${session.token}`
      }
    }
    return {
      ...session,
      url: ""
    }
  }

  async getSessionBinary(client: MvryksTransportClient, token: string): Promise<Uint8Array> {
    return await client.promise.downloadEditorBinary(token)
  }

  async saveSessionBytes(
    client: MvryksTransportClient,
    input: {
      readonly token: string
      readonly actor: string
      readonly documentId: string
      readonly expectedSha256: string
      readonly bytes: Uint8Array
      readonly approvalId?: string
    }
  ): Promise<DocumentVersion> {
    return await client.promise.saveEditor(input)
  }

  async closeSession(client: MvryksTransportClient, token: string): Promise<void> {
    await client.promise.closeEditor(token)
  }

  private async serveFile(root: string, rel: string): Promise<Response> {
    const target = path.resolve(root, rel)
    if (!within(root, target) || !(await isFile(target))) return notFound()
    return net.fetch(pathToFileURL(target).toString())
  }

  private async handle(
    request: Request,
    client: MvryksTransportClient
  ): Promise<Response> {
    const url = new URL(request.url)
    if (url.host !== "app") return notFound()
    const p = decodeURIComponent(url.pathname)

    try {
      if (p === "/eo/sdkjs/common/AllFonts.js") {
        const list = await this.getFontList(client)
        return new Response(list.allFontsJsContent, {
          status: 200,
          headers: { "Content-Type": "application/javascript; charset=utf-8" }
        })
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
        const list = await this.getFontList(client)
        if (!list.files.has(normaliseFontPath(wanted))) return notFound()
        return net.fetch(pathToFileURL(wanted.replace(/^\/\?\//, "")).toString())
      }
      if (p === "/api/info") {
        const token = url.searchParams.get("doc") ?? ""
        try {
          const info = await client.promise.getEditorInfo(token)
          return Response.json({
            name: info.name,
            kind: info.kind,
            fileType: info.fileType,
            readOnly: info.readOnly,
            documentId: info.documentId,
            actorHandle: info.actorHandle,
            actorName: info.actorName
          })
        } catch {
          return notFound()
        }
      }
      if (p === "/api/bin") {
        const token = url.searchParams.get("doc") ?? ""
        try {
          const bin = await client.promise.downloadEditorBinary(token)
          return new Response(Buffer.from(bin), {
            status: 200,
            headers: { "Content-Type": "application/octet-stream" }
          })
        } catch {
          return notFound()
        }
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
