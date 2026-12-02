import { type ChildProcess, execFile, spawn } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import * as fs from "node:fs"
import * as http from "node:http"
import * as net from "node:net"
import * as os from "node:os"
import * as path from "node:path"
import { pathToFileURL } from "node:url"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type { TrustedAssignmentContext, WorkerWorkspaceLayout } from "../domain/assignment.ts"
import { StorageError, ValidationFailed } from "../domain/errors.ts"
import { resolveMaverickRuntimeRoot } from "./RuntimePaths.ts"

export const DEFAULT_MODEL_API_HOSTS = [
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "openrouter.ai",
  "api.x.ai",
  "api.mistral.ai",
  "api.groq.com"
] as const

const SENSITIVE_ENV_PREFIXES = [
  "MVRYKS_SERVICE_TOKEN",
  "MVRYKS_USER_TOKEN",
  "MVRYKS_MCP_TOKEN",
  "MVRYKS_TOKEN",
  "MVRYKS_GUARD",
  "MAVERICK_CONTROL_TOKEN",
  "MAVERICK_MASTER_TOKEN",
  "MAVERICK_ALLOW_CREDENTIAL_WRITE",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "OPENROUTER_API_KEY",
  "XAI_API_KEY",
  "MISTRAL_API_KEY",
  "GROQ_API_KEY",
  "AZURE_OPENAI_",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "NODE_OPTIONS"
] as const

export interface PrepareWorkspaceAclsInput {
  readonly context: TrustedAssignmentContext
  readonly layout: WorkerWorkspaceLayout
  readonly workerSid: string
  readonly sharedAgentDir?: string
  readonly runtimeReadPaths?: ReadonlyArray<string>
  readonly denyPaths?: ReadonlyArray<string>
}

export interface NetworkEgressFilterHandle {
  readonly proxyUrl: string
  readonly port: number
  readonly allowedHosts: ReadonlyArray<string>
  readonly close: () => Promise<void>
}

export interface IsolatedWorkerSpawnSpec {
  readonly context: TrustedAssignmentContext
  readonly layout: WorkerWorkspaceLayout
  readonly workerSid: string
  readonly executablePath: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string
  readonly env?: Record<string, string>
  readonly sharedAgentDir?: string
  readonly allowedEgressHosts?: ReadonlyArray<string>
  readonly networkStrict?: boolean
  readonly maxProcesses?: number
  readonly enforceOsIsolation?: boolean
  readonly onDeniedEgress?: (host: string) => void
}

export interface IsolatedWorkerHandle {
  readonly workerId: string
  readonly assignmentId: string
  readonly workerSid: string
  readonly pid: number | undefined
  readonly osIsolated: boolean
  readonly stdout: NodeJS.ReadableStream | null
  readonly stderr: NodeJS.ReadableStream | null
  readonly egressFilter: NetworkEgressFilterHandle | null
  readonly exitCode: () => number | null
  readonly signalCode: () => NodeJS.Signals | null
  readonly onLine: (listener: (line: string) => void) => () => void
  readonly onExit: (listener: (code: number | null, signal: NodeJS.Signals | null) => void) => () => void
  readonly onError: (listener: (err: Error) => void) => () => void
  readonly terminateTree: () => Promise<void>
}

export const deriveWorkerSid = (workerId: string): string => {
  const digest = createHash("sha256").update(workerId).digest()
  const subAuth = digest.readUInt32BE(0) >>> 0
  return `S-1-5-21-38945172-1-2-${subAuth || 1001}`
}

const resolveIsolateExePath = (): string =>
  path.join(resolveMaverickRuntimeRoot(), "bin", "mvryks-win-isolate.exe")

const resolveNetGuardPath = (): string | null => {
  const distPath = path.join(resolveMaverickRuntimeRoot(), "dist", "net-guard.js")
  if (fs.existsSync(distPath)) return distPath
  return null
}

const isHostAllowed = (host: string, allowlist: ReadonlySet<string>): boolean => {
  const normalized = host.trim().toLowerCase()
  if (!normalized) return false
  if (allowlist.has(normalized)) return true
  for (const entry of allowlist) {
    if (entry.startsWith(".") && normalized.endsWith(entry)) return true
  }
  return false
}

const extractHostname = (hostPort: string): string => {
  const trimmed = hostPort.trim()
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]")
    return end >= 0 ? trimmed.slice(1, end) : trimmed
  }
  const colon = trimmed.indexOf(":")
  return colon >= 0 ? trimmed.slice(0, colon) : trimmed
}

const startLoopbackEgressFilter = async (options: {
  readonly allowedHosts: ReadonlyArray<string>
  readonly onDenied?: (host: string) => void
}): Promise<NetworkEgressFilterHandle> => {
  const allowSet = new Set(options.allowedHosts.map((h) => h.trim().toLowerCase()).filter(Boolean))

  const server = http.createServer((req, res) => {
    try {
      const targetUrl = new URL(req.url || "/", "http://127.0.0.1")
      const host = targetUrl.hostname.toLowerCase()
      if (!isHostAllowed(host, allowSet)) {
        options.onDenied?.(host)
        res.writeHead(403, { "Content-Type": "text/plain" })
        res.end(`Blocked by mvryks worker egress policy: ${host}`)
        return
      }
      const upstream = http.request(
        {
          hostname: targetUrl.hostname,
          port: targetUrl.port || 80,
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method: req.method,
          headers: req.headers
        },
        (upRes) => {
          res.writeHead(upRes.statusCode ?? 502, upRes.headers)
          upRes.pipe(res)
        }
      )
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(502)
        res.end()
      })
      req.pipe(upstream)
    } catch {
      if (!res.headersSent) res.writeHead(400)
      res.end()
    }
  })

  server.on("connect", (req, clientSocket, head) => {
    const rawTarget = req.url || ""
    const host = extractHostname(rawTarget)
    const portPart = rawTarget.split(":").pop()
    const port = Number(portPart) || 443

    if (!isHostAllowed(host, allowSet)) {
      options.onDenied?.(host)
      clientSocket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
      clientSocket.destroy()
      return
    }

    const serverSocket = net.connect(port, host, () => {
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n")
      if (head.length > 0) serverSocket.write(head)
      serverSocket.pipe(clientSocket)
      clientSocket.pipe(serverSocket)
    })
    serverSocket.on("error", () => {
      clientSocket.destroy()
    })
    clientSocket.on("error", () => {
      serverSocket.destroy()
    })
  })

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen)
    server.listen(0, "127.0.0.1", () => {
      server.off("error", rejectListen)
      resolveListen()
    })
  })

  const addr = server.address()
  const port = typeof addr === "object" && addr !== null ? addr.port : 0

  return {
    proxyUrl: `http://127.0.0.1:${port}`,
    port,
    allowedHosts: [...allowSet],
    close: () =>
      new Promise<void>((resolveClose) => {
        server.close(() => resolveClose())
      })
  }
}

const buildSanitizedEnv = (options: {
  readonly baseEnv: NodeJS.ProcessEnv
  readonly overrides: Record<string, string>
}): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(options.baseEnv)) {
    if (value === undefined) continue
    const upper = key.toUpperCase()
    const blocked = SENSITIVE_ENV_PREFIXES.some((prefix) =>
      prefix.endsWith("_") ? upper.startsWith(prefix) : upper === prefix
    )
    if (blocked) continue
    out[key] = value
  }
  for (const [key, value] of Object.entries(options.overrides)) {
    out[key] = value
  }
  return out
}

const execFileAsync = (file: string, args: ReadonlyArray<string>): Promise<void> =>
  new Promise((resolveExec, rejectExec) => {
    execFile(file, [...args], { windowsHide: true }, (err, _stdout, stderr) => {
      if (err) {
        rejectExec(new Error(`${err.message}${stderr ? `: ${stderr.trim()}` : ""}`))
        return
      }
      resolveExec()
    })
  })

export const makeWorkerIsolationProvider = () => {
  const prepareWorkspaceAcls = Effect.fn("WorkerIsolationProvider.prepareWorkspaceAcls")(function*(
    input: PrepareWorkspaceAclsInput
  ) {
        if (process.platform !== "win32") {
          return
        }
        const isolateExe = resolveIsolateExePath()
        if (!fs.existsSync(isolateExe)) {
          return yield* new StorageError({
            operation: "WorkerIsolationProvider.prepareWorkspaceAcls",
            detail: `Missing Windows isolation helper at "${isolateExe}"`
          })
        }

        const lines: Array<string> = []
        const { layout } = input
        if (layout.mode === "matter") {
          lines.push(`rx-single|${layout.workspaceRoot}`)
        }
        if (layout.evidenceDir) lines.push(`rx|${layout.evidenceDir}`)
        if (layout.approvedContextDir) lines.push(`rx|${layout.approvedContextDir}`)
        if (layout.workingDraftsDir) lines.push(`rw|${layout.workingDraftsDir}`)
        if (layout.proposedChangesDir) lines.push(`rw|${layout.proposedChangesDir}`)
        lines.push(`rw|${layout.scratchDir}`)
        lines.push(`rw|${layout.workerStateDir}`)

        if (layout.mode !== "matter") {
          lines.push(`rw|${layout.workspaceRoot}`)
        }

        if (input.sharedAgentDir && fs.existsSync(input.sharedAgentDir)) {
          lines.push(`rx-single|${input.sharedAgentDir}`)
          const authFile = path.join(input.sharedAgentDir, "auth.json")
          const modelsFile = path.join(input.sharedAgentDir, "models.json")
          if (fs.existsSync(authFile)) lines.push(`ro-single|${authFile}`)
          if (fs.existsSync(modelsFile)) lines.push(`ro-single|${modelsFile}`)
        }

        for (const rtPath of input.runtimeReadPaths ?? []) {
          if (fs.existsSync(rtPath)) {
            lines.push(`rx|${rtPath}`)
          }
        }

        for (const denyPath of input.denyPaths ?? []) {
          if (fs.existsSync(denyPath)) {
            lines.push(`deny|${denyPath}`)
          }
        }

        const tmpSpec = path.join(os.tmpdir(), `mvryks-acl-${randomUUID()}.txt`)
        yield* Effect.tryPromise({
          try: async () => {
            fs.writeFileSync(tmpSpec, lines.join("\n"), "utf8")
            try {
              await execFileAsync(isolateExe, ["acl", input.workerSid, tmpSpec])
            } finally {
              fs.rmSync(tmpSpec, { force: true })
            }
          },
          catch: (err) =>
            new StorageError({
              operation: "WorkerIsolationProvider.prepareWorkspaceAcls",
              detail: err instanceof Error ? err.message : String(err)
            })
        })
      })

      const spawnIsolatedWorker = Effect.fn("WorkerIsolationProvider.spawnIsolatedWorker")(function*(
        spec: IsolatedWorkerSpawnSpec
      ) {
        const useWindowsIsolation =
          process.platform === "win32" && spec.enforceOsIsolation !== false

        const isolateExe = resolveIsolateExePath()
        if (useWindowsIsolation && !fs.existsSync(isolateExe)) {
          return yield* new StorageError({
            operation: "WorkerIsolationProvider.spawnIsolatedWorker",
            detail: `Missing Windows isolation helper at "${isolateExe}"`
          })
        }

        const allowedHosts = spec.allowedEgressHosts ?? [...DEFAULT_MODEL_API_HOSTS]
        const egressFilter =
          spec.networkStrict !== false
            ? yield* Effect.tryPromise({
                try: () =>
                  startLoopbackEgressFilter({
                    allowedHosts,
                    ...(spec.onDeniedEgress !== undefined ? { onDenied: spec.onDeniedEgress } : {})
                  }),
                catch: (err) =>
                  new StorageError({
                    operation: "WorkerIsolationProvider.egressFilter",
                    detail: err instanceof Error ? err.message : String(err)
                  })
              })
            : null

        const netGuardPath = resolveNetGuardPath()
        const envOverrides: Record<string, string> = {
          MAVERICK_ASSIGNMENT_ID: spec.context.assignmentId,
          MAVERICK_WORKER_ID: spec.context.workerId,
          MAVERICK_PROFILE_ID: spec.context.profileId,
          MAVERICK_CODING_AGENT_DIR: spec.layout.agentDir,
          ...(spec.sharedAgentDir ? { MAVERICK_SHARED_AGENT_DIR: spec.sharedAgentDir } : {}),
          ...(egressFilter
            ? {
                HTTP_PROXY: egressFilter.proxyUrl,
                HTTPS_PROXY: egressFilter.proxyUrl,
                NO_PROXY: "127.0.0.1,localhost",
                NODE_USE_ENV_PROXY: "1",
                MVRYKS_NETWORK_STRICT: "1",
                MVRYKS_ALLOWED_EGRESS_HOSTS: allowedHosts.join(",")
              }
            : {}),
          ...(netGuardPath && spec.networkStrict !== false
            ? { NODE_OPTIONS: `--import ${pathToFileURL(netGuardPath).href}` }
            : {}),
          ...spec.env
        }

        const sanitizedEnv = buildSanitizedEnv({
          baseEnv: process.env,
          overrides: envOverrides
        })

        let child: ChildProcess
        if (useWindowsIsolation) {
          const specFile = path.join(os.tmpdir(), `mvryks-spawn-${randomUUID()}.txt`)
          const specLines = [
            `EXE=${spec.executablePath}`,
            `CWD=${spec.cwd}`,
            `SID=${spec.workerSid}`,
            `MAX_PROCESSES=${spec.maxProcesses ?? 16}`,
            ...spec.args.map((a) => `ARG_B64=${Buffer.from(a, "utf8").toString("base64")}`),
            ...Object.entries(sanitizedEnv).map(([k, v]) =>
              `ENV_B64=${Buffer.from(`${k}=${v}`, "utf8").toString("base64")}`
            )
          ]
          fs.writeFileSync(specFile, specLines.join("\n"), "utf8")
          child = yield* Effect.try({
            try: () =>
              spawn(isolateExe, ["spawn", specFile], {
                cwd: spec.cwd,
                stdio: ["ignore", "pipe", "pipe"],
                windowsHide: true
              }),
            catch: (err) => {
              fs.rmSync(specFile, { force: true })
              return new StorageError({
                operation: "WorkerIsolationProvider.spawnIsolatedWorker",
                detail: err instanceof Error ? err.message : String(err)
              })
            }
          })
        } else {
          child = yield* Effect.try({
            try: () =>
              spawn(spec.executablePath, [...spec.args], {
                cwd: spec.cwd,
                env: sanitizedEnv,
                stdio: ["ignore", "pipe", "pipe"],
                windowsHide: true
              }),
            catch: (err) =>
              new StorageError({
                operation: "WorkerIsolationProvider.spawnIsolatedWorker",
                detail: err instanceof Error ? err.message : String(err)
              })
          })
        }

        const lineListeners = new Set<(line: string) => void>()
        let stdoutBuf = ""
        child.stdout?.on("data", (chunk) => {
          stdoutBuf += String(chunk)
          const parts = stdoutBuf.split(/\r?\n/)
          stdoutBuf = parts.pop() ?? ""
          for (const line of parts) {
            for (const listener of lineListeners) {
              listener(line)
            }
          }
        })

        const closeEgress = async () => {
          if (egressFilter) {
            await egressFilter.close()
          }
        }
        child.once("exit", () => {
          void closeEgress()
        })

        const handle: IsolatedWorkerHandle = {
          workerId: spec.context.workerId,
          assignmentId: spec.context.assignmentId,
          workerSid: spec.workerSid,
          pid: child.pid,
          osIsolated: useWindowsIsolation,
          stdout: child.stdout,
          stderr: child.stderr,
          egressFilter,
          exitCode: () => child.exitCode,
          signalCode: () => child.signalCode,
          onLine: (listener) => {
            lineListeners.add(listener)
            return () => {
              lineListeners.delete(listener)
            }
          },
          onExit: (listener) => {
            child.on("exit", listener)
            return () => {
              child.off("exit", listener)
            }
          },
          onError: (listener) => {
            child.on("error", listener)
            return () => {
              child.off("error", listener)
            }
          },
          terminateTree: async () => {
            if (child.exitCode === null && child.signalCode === null) {
              await new Promise<void>((resolveExit) => {
                const timer = setTimeout(() => {
                  try {
                    child.kill("SIGKILL")
                  } catch {
                    // ignore
                  }
                  resolveExit()
                }, 1000)
                child.once("exit", () => {
                  clearTimeout(timer)
                  resolveExit()
                })
                try {
                  child.kill("SIGKILL")
                } catch {
                  clearTimeout(timer)
                  resolveExit()
                }
              })
            }
            await closeEgress()
          }
        }

        return handle
      })

      const terminateWorker = Effect.fn("WorkerIsolationProvider.terminateWorker")(function*(
        handle: IsolatedWorkerHandle
      ) {
        yield* Effect.tryPromise({
          try: () => handle.terminateTree(),
          catch: (err) =>
            new StorageError({
              operation: "WorkerIsolationProvider.terminateWorker",
              detail: err instanceof Error ? err.message : String(err)
            })
        })
      })

  return {
    prepareWorkspaceAcls,
    spawnIsolatedWorker,
    terminateWorker
  }
}

export class WorkerIsolationProvider extends Context.Service<
  WorkerIsolationProvider,
  {
    readonly prepareWorkspaceAcls: (
      input: PrepareWorkspaceAclsInput
    ) => Effect.Effect<void, ValidationFailed | StorageError>
    readonly spawnIsolatedWorker: (
      spec: IsolatedWorkerSpawnSpec
    ) => Effect.Effect<IsolatedWorkerHandle, ValidationFailed | StorageError>
    readonly terminateWorker: (
      handle: IsolatedWorkerHandle
    ) => Effect.Effect<void, StorageError>
  }
>()("mvryks/WorkerIsolationProvider") {
  static readonly layer: Layer.Layer<WorkerIsolationProvider> = Layer.sync(
    WorkerIsolationProvider,
    makeWorkerIsolationProvider
  )
}
