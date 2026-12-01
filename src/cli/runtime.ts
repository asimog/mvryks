import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import { Flag, GlobalFlag } from "effect/cli"
import {
  executeCapability as executeCanonicalCapability,
  findCapabilityDefinition
} from "../capabilities/catalogue.ts"
import {
  type DomainError,
  ShareUnavailable,
  StorageError,
  ValidationFailed
} from "../domain/errors.ts"
import type { Role } from "../domain/models.ts"
import { runServiceDaemon } from "../service/Server.ts"
import { ActorService } from "../services/ActorService.ts"
import { type AppServices, makeCoreAppLayer } from "../services/AppLayer.ts"
import { MaverickSupervisor } from "../services/MaverickSupervisor.ts"
import { makeMvryksTransportClient, type MvryksTransportClient } from "../transport/Client.ts"
import {
  pathsMatch,
  readRuntimeDiscovery,
  resolveRuntimeFilePath
} from "../transport/Discovery.ts"
import { emitSuccess } from "./format.ts"

export const JsonFlag = GlobalFlag.Setting("json")({
  flag: Flag.Boolean("json").pipe(
    Flag.withDescription("Emit machine-readable JSON output envelope"),
    Flag.withDefault(false)
  )
})

export const InputFlag = GlobalFlag.Setting("input")({
  flag: Flag.String("input").pipe(
    Flag.withDescription("Read structured JSON input from file path or '-' for stdin"),
    Flag.optional
  )
})

export const DbFlag = GlobalFlag.Setting("db")({
  flag: Flag.String("db").pipe(
    Flag.withDescription("Path to local mvryks SQLite database"),
    Flag.optional
  )
})

export const ActorFlag = GlobalFlag.Setting("actor")({
  flag: Flag.String("actor").pipe(
    Flag.withDescription("Acting user handle or ID (falls back to MVRYKS_ACTOR env)"),
    Flag.optional
  )
})

export const ServiceUrlFlag = GlobalFlag.Setting("service-url")({
  flag: Flag.String("service-url").pipe(
    Flag.withDescription("Explicit mvryks service HTTP base URL"),
    Flag.optional
  )
})

export const RuntimeFileFlag = GlobalFlag.Setting("runtime-file")({
  flag: Flag.String("runtime-file").pipe(
    Flag.withDescription("Path to mvryks runtime discovery file"),
    Flag.optional
  )
})

export const allCliGlobalFlags = [
  JsonFlag,
  InputFlag,
  DbFlag,
  ActorFlag,
  ServiceUrlFlag,
  RuntimeFileFlag
] as const

export type CliGlobalFlagsContext =
  | GlobalFlag.Setting.Identifier<"json">
  | GlobalFlag.Setting.Identifier<"input">
  | GlobalFlag.Setting.Identifier<"db">
  | GlobalFlag.Setting.Identifier<"actor">
  | GlobalFlag.Setting.Identifier<"service-url">
  | GlobalFlag.Setting.Identifier<"runtime-file">

export const defaultDbPath = (): string =>
  process.env.MVRYKS_DB?.trim() || path.join(os.homedir(), ".mvryks", "mvryks.db")

export interface CliContext {
  readonly json: boolean
  readonly dbPath: string
  readonly dbExplicit: boolean
  readonly actorInput: string | undefined
  readonly serviceUrl: string | undefined
  readonly runtimeFile: string | undefined
  readonly inputData: Record<string, unknown>
  readonly userToken: string | undefined
}

export interface ServiceHealthSnapshot {
  readonly ok: boolean
  readonly pid: number
  readonly port: number
  readonly dbPath: string
  readonly startedAt: string
  readonly workspace: unknown
  readonly maverick: unknown
}

export interface ResolvedServiceClient {
  readonly baseUrl: string
  readonly token: string
  readonly health: ServiceHealthSnapshot
  readonly client: MvryksTransportClient
}

const isPlainRecord = (u: unknown): u is Record<string, unknown> =>
  typeof u === "object" && u !== null && !Array.isArray(u)

const resolveUserTokenFile = (dbPath: string): string | undefined => {
  const fromEnv = process.env.MVRYKS_USER_TOKEN?.trim()
  if (fromEnv) return fromEnv
  const tokenFile = path.join(path.dirname(dbPath), "user.token")
  try {
    return fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, "utf8").trim() || undefined : undefined
  } catch {
    return undefined
  }
}

let cachedStdinPromise: Promise<string> | null = null

const readStdinOnce = (): Promise<string> => {
  if (!cachedStdinPromise) {
    cachedStdinPromise = new Promise((resolve, reject) => {
      const chunks: Array<Buffer> = []
      process.stdin.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
      process.stdin.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
      process.stdin.on("error", reject)
      process.stdin.resume()
    })
  }
  return cachedStdinPromise
}

const readInputJson = (inputOpt: Option.Option<string>): Effect.Effect<Record<string, unknown>, ValidationFailed> => {
  if (Option.isNone(inputOpt)) {
    return Effect.succeed({})
  }
  const source = inputOpt.value.trim()
  if (!source) {
    return Effect.fail(new ValidationFailed({ field: "input", reason: "--input path cannot be empty" }))
  }
  return Effect.tryPromise({
    try: async () => {
      const raw =
        source === "-"
          ? await readStdinOnce()
          : (() => {
              if (!fs.existsSync(source)) {
                throw new Error(`Input file "${source}" does not exist`)
              }
              return fs.readFileSync(source, "utf8")
            })()
      const parsed: unknown = JSON.parse(raw)
      if (!isPlainRecord(parsed)) {
        throw new Error("--input JSON payload must be a JSON object")
      }
      return parsed
    },
    catch: (err) =>
      new ValidationFailed({
        field: "input",
        reason: err instanceof Error ? err.message : String(err)
      })
  })
}

export const readCliContext = Effect.gen(function*() {
  const json = yield* JsonFlag
  const inputOpt = yield* InputFlag
  const dbOpt = yield* DbFlag
  const actorOpt = yield* ActorFlag
  const serviceUrlOpt = yield* ServiceUrlFlag
  const runtimeFileOpt = yield* RuntimeFileFlag

  const dbExplicit = Option.isSome(dbOpt)
  const dbPath = path.resolve(Option.getOrElse(dbOpt, defaultDbPath))
  const actorFromFlag = Option.isSome(actorOpt) ? actorOpt.value.trim() : ""
  const actorFromEnv = process.env.MVRYKS_ACTOR?.trim() ?? ""
  const actorInput = actorFromFlag || actorFromEnv || undefined
  const serviceUrl = Option.isSome(serviceUrlOpt) ? serviceUrlOpt.value.trim().replace(/\/+$/, "") : undefined
  const runtimeFile = Option.isSome(runtimeFileOpt) ? runtimeFileOpt.value.trim() : undefined
  const inputData = yield* readInputJson(inputOpt)
  const userToken = resolveUserTokenFile(dbPath)

  return {
    json,
    dbPath,
    dbExplicit,
    actorInput,
    serviceUrl,
    runtimeFile,
    inputData,
    userToken
  } satisfies CliContext
})

export const requireActorInput = (ctx: CliContext): Effect.Effect<string, ValidationFailed> =>
  ctx.actorInput
    ? Effect.succeed(ctx.actorInput)
    : Effect.fail(
        new ValidationFailed({
          field: "actor",
          reason: "Missing acting user (--actor <handleOrId> or MVRYKS_ACTOR env)"
        })
      )

export const pickString = (
  flagVal: Option.Option<string>,
  input: Record<string, unknown>,
  key: string,
  argVal?: Option.Option<string>
): string | undefined => {
  if (Option.isSome(flagVal)) return flagVal.value
  if (argVal && Option.isSome(argVal)) return argVal.value
  const raw = input[key]
  return typeof raw === "string" ? raw : undefined
}

export const requireString = (
  flagVal: Option.Option<string>,
  input: Record<string, unknown>,
  key: string,
  label: string,
  argVal?: Option.Option<string>
): Effect.Effect<string, ValidationFailed> => {
  const val = pickString(flagVal, input, key, argVal)
  if (val !== undefined && val.trim().length > 0) {
    return Effect.succeed(val)
  }
  return Effect.fail(
    new ValidationFailed({
      field: key,
      reason: `Missing required ${label} (pass flag or "${key}" in --input JSON)`
    })
  )
}

export const pickBoolean = (
  flagVal: Option.Option<boolean>,
  input: Record<string, unknown>,
  key: string,
  defaultValue = false
): boolean => {
  if (Option.isSome(flagVal)) return flagVal.value
  const raw = input[key]
  return typeof raw === "boolean" ? raw : defaultValue
}

export const pickFinite = (
  flagVal: Option.Option<number>,
  input: Record<string, unknown>,
  key: string
): number | undefined => {
  if (Option.isSome(flagVal)) return flagVal.value
  const raw = input[key]
  return typeof raw === "number" && Number.isFinite(raw) ? raw : undefined
}

const fetchHealthEffect = (
  baseUrl: string,
  timeoutMs = 1500
): Effect.Effect<ServiceHealthSnapshot | null> =>
  makeMvryksTransportClient({ baseUrl })
    .health()
    .pipe(
      Effect.timeoutOption(timeoutMs),
      Effect.result,
      Effect.map((res) =>
        Result.isSuccess(res) && Option.isSome(res.success) ? res.success.value : null
      )
    )

export const resolveLiveService = (
  ctx: Pick<CliContext, "dbPath" | "dbExplicit" | "serviceUrl" | "runtimeFile" | "userToken">
): Effect.Effect<ResolvedServiceClient | null, ShareUnavailable> =>
  Effect.gen(function*() {
    const discovery = readRuntimeDiscovery(ctx.runtimeFile)

    if (ctx.serviceUrl) {
      const health = yield* fetchHealthEffect(ctx.serviceUrl)
      if (!health) {
        return yield* new ShareUnavailable({
          path: ctx.serviceUrl,
          reason: `mvryks service is unreachable at "${ctx.serviceUrl}"`
        })
      }
      if (ctx.dbExplicit && !pathsMatch(health.dbPath, ctx.dbPath)) {
        return null
      }
      const tokenFromDiscovery =
        discovery && discovery.port === health.port ? discovery.token : undefined
      const token =
        ctx.userToken || tokenFromDiscovery || process.env.MVRYKS_SERVICE_TOKEN?.trim() || ""
      return {
        baseUrl: ctx.serviceUrl,
        token,
        health,
        client: makeMvryksTransportClient({ baseUrl: ctx.serviceUrl, token })
      }
    }

    if (!discovery || !pathsMatch(discovery.dbPath, ctx.dbPath)) {
      return null
    }
    const baseUrl = `http://127.0.0.1:${discovery.port}`
    const health = yield* fetchHealthEffect(baseUrl)
    if (!health) {
      return null
    }
    const token = ctx.userToken || discovery.token
    return {
      baseUrl,
      token,
      health,
      client: makeMvryksTransportClient({ baseUrl, token })
    }
  })

export const requestServiceJson = (
  resolved: ResolvedServiceClient,
  method: "GET" | "POST" | "DELETE",
  endpoint: string,
  body?: unknown
): Effect.Effect<unknown, DomainError> => {
  const url = new URL(endpoint, "http://127.0.0.1")
  const pathname = url.pathname
  const sp = url.searchParams
  const client = resolved.client

  if (method === "GET" && pathname === "/health") {
    return client.health()
  }
  if (method === "POST" && pathname === "/shutdown") {
    return client.shutdown()
  }
  if (method === "GET" && pathname === "/capabilities") {
    const category = sp.get("category") ?? undefined
    const query = sp.get("query") ?? undefined
    const actor = sp.get("actor") ?? undefined
    return client.listCapabilities({
      ...(category !== undefined ? { category } : {}),
      ...(query !== undefined ? { query } : {}),
      ...(actor !== undefined ? { actor } : {})
    })
  }
  if (method === "GET" && pathname.startsWith("/capabilities/")) {
    const name = decodeURIComponent(pathname.slice("/capabilities/".length))
    const actor = sp.get("actor") ?? undefined
    return client.describeCapability(name, actor !== undefined ? { actor } : undefined)
  }
  if (method === "POST" && (pathname === "/capability" || pathname === "/capabilities/execute")) {
    const obj = isPlainRecord(body) ? body : {}
    const capability = typeof obj.capability === "string" ? obj.capability : ""
    const actor = typeof obj.actor === "string" ? obj.actor : undefined
    return client.executeCapability({
      capability,
      ...(actor !== undefined ? { actor } : {}),
      ...(obj.payload !== undefined ? { payload: obj.payload } : {})
    })
  }
  if (method === "GET" && pathname === "/agent/status") {
    return client.agentStatus()
  }
  if (method === "POST" && pathname === "/agent/start") {
    const p = isPlainRecord(body) ? body : {}
    return client.agentStart({
      actor: typeof p.actor === "string" ? p.actor : "",
      workspaceCwd: typeof p.workspaceCwd === "string" ? p.workspaceCwd : "",
      ...(typeof p.matterId === "string" ? { matterId: p.matterId } : {}),
      ...(typeof p.dbPath === "string" ? { dbPath: p.dbPath } : {}),
      ...(typeof p.agentDir === "string" ? { agentDir: p.agentDir } : {}),
      ...(typeof p.noExtensions === "boolean" ? { noExtensions: p.noExtensions } : {}),
      ...(typeof p.noSession === "boolean" ? { noSession: p.noSession } : {})
    })
  }
  if (method === "POST" && pathname === "/agent/stop") {
    return client.agentStop()
  }
  if (method === "POST" && (pathname === "/agent/newSession" || pathname === "/agent/new-session")) {
    return client.agentNewSession()
  }
  if (method === "POST" && pathname === "/agent/prompt") {
    const p = isPlainRecord(body) ? body : {}
    return client.agentPrompt(typeof p.message === "string" ? p.message : "")
  }
  if (method === "POST" && pathname === "/agent/abort") {
    return client.agentAbort()
  }
  if (method === "POST" && pathname === "/agent/runs") {
    const p = isPlainRecord(body) ? body : {}
    return client.submitAgentRun({
      prompt: typeof p.prompt === "string" ? p.prompt : "",
      ...(typeof p.assignmentId === "string" ? { assignmentId: p.assignmentId } : {}),
      ...(typeof p.sessionId === "string" ? { sessionId: p.sessionId } : {}),
      ...(p.streamingBehavior === "steer" || p.streamingBehavior === "followUp"
        ? { streamingBehavior: p.streamingBehavior }
        : {}),
      ...(typeof p.wait === "boolean" ? { wait: p.wait } : {}),
      ...(typeof p.matterId === "string" ? { matterId: p.matterId } : {}),
      ...(typeof p.workspaceCwd === "string" ? { workspaceCwd: p.workspaceCwd } : {}),
      ...(typeof p.agentDir === "string" ? { agentDir: p.agentDir } : {})
    })
  }
  if (method === "GET" && pathname.startsWith("/agent/runs/")) {
    const runId = decodeURIComponent(pathname.slice("/agent/runs/".length))
    return client.getAgentRunStatus(runId)
  }
  if (method === "POST" && pathname.startsWith("/agent/runs/") && pathname.endsWith("/abort")) {
    const runId = decodeURIComponent(pathname.slice("/agent/runs/".length, -"/abort".length))
    return client.abortAgentRun(runId)
  }
  if (method === "POST" && pathname === "/agent/steer") {
    const p = isPlainRecord(body) ? body : {}
    return client.steerAgent(
      typeof p.message === "string" ? p.message : "",
      typeof p.sessionId === "string" ? p.sessionId : undefined
    )
  }
  if (method === "POST" && pathname === "/agent/follow-up") {
    const p = isPlainRecord(body) ? body : {}
    return client.followUpAgent(
      typeof p.message === "string" ? p.message : "",
      typeof p.sessionId === "string" ? p.sessionId : undefined
    )
  }
  if (method === "DELETE" && pathname.startsWith("/agent/sessions/")) {
    const id = decodeURIComponent(pathname.slice("/agent/sessions/".length))
    return client.disposeAgentSession(id)
  }
  if (method === "POST" && pathname === "/agent/sessions/list") {
    const p = isPlainRecord(body) ? body : {}
    return client.listAgentSessions({
      ...(typeof p.cwd === "string" ? { cwd: p.cwd } : {}),
      ...(typeof p.agentDir === "string" ? { agentDir: p.agentDir } : {}),
      ...(typeof p.all === "boolean" ? { all: p.all } : {})
    })
  }
  if (method === "POST" && pathname === "/agent/sessions/show") {
    const p = isPlainRecord(body) ? body : {}
    const id = typeof p.sessionId === "string" ? p.sessionId : ""
    return client.getAgentSession(id, {
      ...(typeof p.cwd === "string" ? { cwd: p.cwd } : {}),
      ...(typeof p.agentDir === "string" ? { agentDir: p.agentDir } : {})
    })
  }
  if (method === "POST" && pathname === "/agent/sessions/fork") {
    const p = isPlainRecord(body) ? body : {}
    const id = typeof p.sessionId === "string" ? p.sessionId : ""
    return client.forkAgentSession(id, {
      ...(typeof p.cwd === "string" ? { cwd: p.cwd } : {}),
      ...(typeof p.targetCwd === "string" ? { targetCwd: p.targetCwd } : {}),
      ...(typeof p.agentDir === "string" ? { agentDir: p.agentDir } : {})
    })
  }

  return Effect.fail(
    new ValidationFailed({
      field: "endpoint",
      reason: `Unsupported transport endpoint "${method} ${endpoint}"`
    })
  )
}

export const runStandaloneApp = <A, E extends DomainError>(
  dbPath: string,
  effect: Effect.Effect<A, E, AppServices>
): Effect.Effect<A, E | StorageError> => {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const layer = makeCoreAppLayer(dbPath)
  return effect.pipe(
    Effect.provide(layer),
    Effect.mapError((err) => {
      if (isPlainRecord(err) && typeof err._tag === "string") {
        if (
          err._tag === "Unauthorized" ||
          err._tag === "NotFound" ||
          err._tag === "ValidationFailed" ||
          err._tag === "ShareUnavailable" ||
          err._tag === "FileConflict" ||
          err._tag === "ApprovalRequired" ||
          err._tag === "StorageError"
        ) {
          return err as E | StorageError
        }
      }
      return new StorageError({
        operation: "AppLayer",
        detail: err instanceof Error ? err.message : String(err)
      })
    })
  )
}

export const executeCapability = (options: {
  readonly capability: string
  readonly payload?: unknown
}): Effect.Effect<void, DomainError, CliGlobalFlagsContext> =>
  Effect.gen(function*() {
    const ctx = yield* readCliContext
    const def = findCapabilityDefinition(options.capability)
    const requiresActor = def?.permissions.actorRequired ?? true
    const actorInput = requiresActor ? yield* requireActorInput(ctx) : ctx.actorInput
    const live = yield* resolveLiveService(ctx)

    const result: unknown = live
      ? yield* live.client.executeCapability({
          capability: options.capability,
          ...(actorInput ? { actor: actorInput } : {}),
          ...(options.payload !== undefined ? { payload: options.payload } : {})
        })
      : yield* runStandaloneApp(
          ctx.dbPath,
          executeCanonicalCapability(options.capability, actorInput, options.payload)
        )

    yield* emitSuccess(result, ctx.json)
  })

export const resolveCliActor = (
  ctx: CliContext
): Effect.Effect<{ readonly userId: string; readonly role: Role } | undefined, DomainError> =>
  Effect.gen(function*() {
    if (!ctx.actorInput) return undefined
    const actor = yield* runStandaloneApp(
      ctx.dbPath,
      ActorService.use((s) => s.resolveActor(ctx.actorInput!, "human"))
    )
    return { userId: actor.userId, role: actor.role }
  })

export const callLiveAgentEndpoint = (options: {
  readonly method: "GET" | "POST" | "DELETE"
  readonly endpoint: string
  readonly body?: unknown
}): Effect.Effect<unknown, DomainError, CliGlobalFlagsContext> =>
  Effect.gen(function*() {
    const ctx = yield* readCliContext
    const live = yield* resolveLiveService(ctx)
    if (!live) {
      return yield* new ValidationFailed({
        field: "service",
        reason: "No running mvryks service found for this database. Run 'mvryks service start' first."
      })
    }
    return yield* requestServiceJson(live, options.method, options.endpoint, options.body)
  })

export const executeAgentSessionOp = <A>(options: {
  readonly endpoint: string
  readonly body: unknown
  readonly local: Effect.Effect<A, DomainError, MaverickSupervisor>
}): Effect.Effect<void, DomainError, CliGlobalFlagsContext> =>
  Effect.gen(function*() {
    const ctx = yield* readCliContext
    const live = yield* resolveLiveService(ctx)
    const result: unknown = live
      ? yield* requestServiceJson(live, "POST", options.endpoint, options.body)
      : yield* options.local.pipe(Effect.provide(MaverickSupervisor.layer()))
    yield* emitSuccess(result, ctx.json)
  })

export const getServiceStatusSnapshot = (ctx: CliContext): Effect.Effect<Record<string, unknown>> =>
  Effect.gen(function*() {
    const runtimeFile = resolveRuntimeFilePath(ctx.runtimeFile)
    const liveRes = yield* Effect.result(resolveLiveService(ctx))
    if (liveRes._tag === "Success" && liveRes.success !== null) {
      const live = liveRes.success
      return {
        running: true,
        baseUrl: live.baseUrl,
        runtimeFile,
        ...live.health
      }
    }
    return {
      running: false,
      dbPath: ctx.dbPath,
      runtimeFile,
      serviceUrl: ctx.serviceUrl ?? null
    }
  })

export const startServiceDaemonProcess = (options: {
  readonly ctx: CliContext
  readonly port: number
  readonly foreground: boolean
}): Effect.Effect<Record<string, unknown>, DomainError> =>
  Effect.gen(function*() {
    const { ctx, port, foreground } = options
    const runtimeFile = resolveRuntimeFilePath(ctx.runtimeFile)
    fs.mkdirSync(path.dirname(ctx.dbPath), { recursive: true })

    if (foreground) {
      yield* runServiceDaemon({
        dbPath: ctx.dbPath,
        port,
        runtimeFile,
        ...(process.env.MVRYKS_SERVICE_TOKEN?.trim()
          ? { token: process.env.MVRYKS_SERVICE_TOKEN.trim() }
          : {}),
        ...(process.env.MVRYKS_MAVERICK_CLI?.trim()
          ? { maverickCliPath: process.env.MVRYKS_MAVERICK_CLI.trim() }
          : {})
      }).pipe(
        Effect.mapError((err) =>
          new StorageError({
            operation: "service.start.foreground",
            detail: err instanceof Error ? err.message : String(err)
          })
        )
      )
      return { stopped: true, foreground: true }
    }

    const existing = yield* resolveLiveService(ctx)
    if (existing) {
      return {
        started: false,
        alreadyRunning: true,
        pid: existing.health.pid,
        port: existing.health.port,
        dbPath: existing.health.dbPath,
        runtimeFile,
        startedAt: existing.health.startedAt
      }
    }

    const serviceBinPath = fileURLToPath(new URL("../service/bin.ts", import.meta.url))
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      MVRYKS_DB: ctx.dbPath,
      MVRYKS_PORT: String(port),
      MVRYKS_RUNTIME_FILE: runtimeFile
    }

    const child = yield* Effect.try({
      try: () => {
        const proc = spawn(process.execPath, [serviceBinPath], {
          cwd: path.resolve("."),
          env: childEnv,
          detached: true,
          stdio: "ignore",
          windowsHide: true
        })
        proc.unref()
        return proc
      },
      catch: (err) =>
        new StorageError({
          operation: "service.start",
          detail: err instanceof Error ? err.message : String(err)
        })
    })

    const deadline = Date.now() + 15_000
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        return yield* new StorageError({
          operation: "service.start",
          detail: `mvryks service process exited prematurely with code ${child.exitCode}`
        })
      }
      const info = readRuntimeDiscovery(runtimeFile)
      if (info && pathsMatch(info.dbPath, ctx.dbPath)) {
        const health = yield* fetchHealthEffect(`http://127.0.0.1:${info.port}`, 1000)
        if (health) {
          return {
            started: true,
            alreadyRunning: false,
            pid: info.pid,
            port: info.port,
            dbPath: info.dbPath,
            runtimeFile,
            startedAt: info.startedAt
          }
        }
      }
      yield* Effect.sleep("50 millis")
    }

    return yield* new StorageError({
      operation: "service.start",
      detail: `Timed out waiting for mvryks service runtime file "${runtimeFile}"`
    })
  })

export const stopServiceDaemonProcess = (ctx: CliContext): Effect.Effect<Record<string, unknown>, DomainError> =>
  Effect.gen(function*() {
    const runtimeFile = resolveRuntimeFilePath(ctx.runtimeFile)
    const live = yield* resolveLiveService(ctx)
    if (!live) {
      return {
        stopped: false,
        running: false,
        dbPath: ctx.dbPath,
        runtimeFile
      }
    }

    yield* live.client.shutdown()

    const deadline = Date.now() + 5_000
    while (Date.now() < deadline) {
      const health = yield* fetchHealthEffect(live.baseUrl, 400)
      const discoveryStillExists = !ctx.serviceUrl && readRuntimeDiscovery(runtimeFile) !== null
      if (!health && !discoveryStillExists) {
        break
      }
      yield* Effect.sleep("50 millis")
    }

    return {
      stopped: true,
      pid: live.health.pid,
      port: live.health.port,
      dbPath: live.health.dbPath,
      runtimeFile
    }
  })
