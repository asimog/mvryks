import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { Flag, GlobalFlag } from "effect/cli"
import {
  ApprovalRequired,
  type DomainError,
  FileConflict,
  NotFound,
  ShareUnavailable,
  StorageError,
  Unauthorized,
  ValidationFailed
} from "../domain/errors.ts"
import type { ActorContext } from "../domain/models.ts"
import { readRuntimeDiscovery, resolveRuntimeFilePath, runServiceDaemon } from "../service/Server.ts"
import { ActorService } from "../services/ActorService.ts"
import { type AppServices, makeCoreAppLayer } from "../services/AppLayer.ts"
import { MaverickSupervisor } from "../services/MaverickSupervisor.ts"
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

const pathsMatch = (a: string, b: string): boolean => {
  const ra = path.resolve(a)
  const rb = path.resolve(b)
  return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb
}

export interface CliContext {
  readonly json: boolean
  readonly dbPath: string
  readonly dbExplicit: boolean
  readonly actorInput: string | undefined
  readonly serviceUrl: string | undefined
  readonly runtimeFile: string | undefined
  readonly inputData: Record<string, unknown>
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
}

const isPlainRecord = (u: unknown): u is Record<string, unknown> =>
  typeof u === "object" && u !== null && !Array.isArray(u)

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

  return {
    json,
    dbPath,
    dbExplicit,
    actorInput,
    serviceUrl,
    runtimeFile,
    inputData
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

const fetchHealth = async (baseUrl: string, timeoutMs = 1500): Promise<ServiceHealthSnapshot | null> => {
  try {
    const res = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (!res.ok) return null
    const body = (await res.json()) as Partial<ServiceHealthSnapshot>
    if (body.ok === true && typeof body.port === "number" && typeof body.dbPath === "string") {
      return body as ServiceHealthSnapshot
    }
    return null
  } catch {
    return null
  }
}

export const resolveLiveService = (
  ctx: Pick<CliContext, "dbPath" | "dbExplicit" | "serviceUrl" | "runtimeFile">
): Effect.Effect<ResolvedServiceClient | null, ShareUnavailable> =>
  Effect.gen(function*() {
    const discovery = readRuntimeDiscovery(ctx.runtimeFile)

    if (ctx.serviceUrl) {
      const health = yield* Effect.promise(() => fetchHealth(ctx.serviceUrl!))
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
      const token = tokenFromDiscovery || process.env.MVRYKS_SERVICE_TOKEN?.trim() || ""
      return {
        baseUrl: ctx.serviceUrl,
        token,
        health
      }
    }

    if (!discovery || !pathsMatch(discovery.dbPath, ctx.dbPath)) {
      return null
    }
    const baseUrl = `http://127.0.0.1:${discovery.port}`
    const health = yield* Effect.promise(() => fetchHealth(baseUrl))
    if (!health) {
      return null
    }
    return {
      baseUrl,
      token: discovery.token,
      health
    }
  })

const strField = (obj: Record<string, unknown>, key: string, fallback = ""): string =>
  typeof obj[key] === "string" ? obj[key] : fallback

const reconstructDomainError = (raw: unknown, operation: string): DomainError => {
  if (!isPlainRecord(raw)) {
    return new StorageError({ operation, detail: String(raw) })
  }
  const tag = typeof raw.tag === "string" ? raw.tag : "StorageError"
  const detail = isPlainRecord(raw.detail) ? raw.detail : raw

  switch (tag) {
    case "ValidationFailed":
      return new ValidationFailed({
        field: strField(detail, "field", "payload"),
        reason: strField(detail, "reason", "Validation failed")
      })
    case "Unauthorized":
      return new Unauthorized({
        actorId: strField(detail, "actorId", "unknown"),
        action: strField(detail, "action", operation),
        reason: strField(detail, "reason", strField(raw, "reason", "Unauthorized"))
      })
    case "ApprovalRequired":
      return new ApprovalRequired({
        subjectKind: strField(detail, "subjectKind", "Unknown"),
        subjectId: strField(detail, "subjectId", "unknown"),
        action: strField(detail, "action", operation)
      })
    case "NotFound":
      return new NotFound({
        entity: strField(detail, "entity", "Entity"),
        id: strField(detail, "id", "unknown")
      })
    case "ShareUnavailable":
      return new ShareUnavailable({
        path: strField(detail, "path", operation),
        reason: strField(detail, "reason", "Unavailable")
      })
    case "FileConflict":
      return new FileConflict({
        documentId: strField(detail, "documentId", ""),
        relativePath: strField(detail, "relativePath", ""),
        expectedSha256: strField(detail, "expectedSha256", ""),
        actualSha256: strField(detail, "actualSha256", "")
      })
    default:
      return new StorageError({
        operation: strField(detail, "operation", operation),
        detail: strField(detail, "detail", JSON.stringify(detail))
      })
  }
}

const requestServiceJson = (
  client: ResolvedServiceClient,
  method: "GET" | "POST",
  endpoint: string,
  body?: unknown
): Effect.Effect<unknown, DomainError> =>
  Effect.tryPromise({
    try: async () => {
      const headers: Record<string, string> = {}
      if (client.token) {
        headers.Authorization = `Bearer ${client.token}`
      }
      if (body !== undefined) {
        headers["Content-Type"] = "application/json"
      }
      const res = await fetch(`${client.baseUrl}${endpoint}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      })
      const json = (await res.json()) as { readonly ok?: boolean; readonly data?: unknown; readonly error?: unknown }
      return { status: res.status, json }
    },
    catch: (err) =>
      new ShareUnavailable({
        path: `${client.baseUrl}${endpoint}`,
        reason: err instanceof Error ? err.message : String(err)
      })
  }).pipe(
    Effect.flatMap(({ status, json }) => {
      if (json.ok === true) {
        return Effect.succeed(json.data)
      }
      if (json.error !== undefined) {
        return Effect.fail(reconstructDomainError(json.error, endpoint))
      }
      return Effect.fail(
        new StorageError({
          operation: endpoint,
          detail: `HTTP ${status}`
        })
      )
    })
  )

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

export const executeCapability = <A>(options: {
  readonly capability: string
  readonly requireActor: boolean
  readonly payload?: unknown
  readonly local: (actor: ActorContext | undefined) => Effect.Effect<A, DomainError, AppServices>
}): Effect.Effect<void, DomainError, CliGlobalFlagsContext> =>
  Effect.gen(function*() {
    const ctx = yield* readCliContext
    const actorInput = options.requireActor ? yield* requireActorInput(ctx) : ctx.actorInput
    const live = yield* resolveLiveService(ctx)

    const result: unknown = live
      ? yield* requestServiceJson(live, "POST", "/capability", {
          capability: options.capability,
          ...(actorInput ? { actor: actorInput } : {}),
          ...(options.payload !== undefined ? { payload: options.payload } : {})
        })
      : yield* runStandaloneApp(
          ctx.dbPath,
          Effect.gen(function*() {
            let actor: ActorContext | undefined
            if (options.requireActor) {
              const actors = yield* ActorService
              actor = yield* actors.resolveActor(actorInput!, "human")
            }
            return yield* options.local(actor)
          })
        )

    yield* emitSuccess(result, ctx.json)
  })

export const callLiveAgentEndpoint = (options: {
  readonly method: "GET" | "POST"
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
        const health = yield* Effect.promise(() => fetchHealth(`http://127.0.0.1:${info.port}`, 1000))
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

    yield* requestServiceJson(live, "POST", "/shutdown")

    const deadline = Date.now() + 5_000
    while (Date.now() < deadline) {
      const health = yield* Effect.promise(() => fetchHealth(live.baseUrl, 400))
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
