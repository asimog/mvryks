import { type ChildProcess, spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import * as fs from "node:fs"
import * as path from "node:path"
import * as readline from "node:readline"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"
import { SessionManager, type SessionEntry, type SessionHeader, type SessionInfo } from "maverick"
import type { RpcEventListener } from "maverick/rpc-client"
import type { RpcSessionState } from "maverick/rpc-types"
import { NotFound, StorageError } from "../domain/errors.ts"

export interface MaverickStartOptions {
  readonly actorHandle: string
  readonly actorRole?: "owner" | "staff"
  readonly dbPath: string
  readonly workspaceCwd: string
  readonly matterId?: string
  readonly agentDir?: string
  readonly sessionId?: string
  readonly noExtensions?: boolean
  readonly noSession?: boolean
  readonly mcpExposure?: "codemode" | "deferred" | "direct"
}

export type MaverickHealthStatus = "stopped" | "running" | "degraded"

export interface MaverickSupervisorStatus {
  readonly status: MaverickHealthStatus
  readonly actorHandle: string | null
  readonly matterId: string | null
  readonly workspaceCwd: string | null
  readonly lastError: string | null
  readonly session: RpcSessionState | null
}

export type AgentRunStatusValue = "running" | "completed" | "aborted" | "failed"

export interface AgentRunRecord {
  readonly runId: string
  readonly sessionId: string
  readonly status: AgentRunStatusValue
  readonly prompt: string
  readonly error: string | null
  readonly startedAt: string
  readonly finishedAt: string | null
}

export interface AgentSessionListOptions {
  readonly cwd?: string
  readonly agentDir?: string
  readonly all?: boolean
}

export interface AgentSessionSummary {
  readonly id: string
  readonly path: string
  readonly cwd: string
  readonly name: string | null
  readonly parentSessionPath: string | null
  readonly createdAt: string
  readonly modifiedAt: string
  readonly messageCount: number
  readonly firstMessage: string
}

export interface AgentSessionDetail {
  readonly id: string
  readonly sessionFile: string | null
  readonly cwd: string
  readonly name: string | null
  readonly header: SessionHeader | null
  readonly entries: ReadonlyArray<SessionEntry>
}

export interface AgentSessionForkResult {
  readonly sourceSessionId: string
  readonly id: string
  readonly sessionFile: string | null
  readonly cwd: string
}

interface ActiveRuntimeProcess {
  readonly child: ChildProcess
  readonly baseUrl: string
  readonly token: string
  readonly sseAbort: AbortController
  intentionallyStopping: boolean
}

const encodeCwdDir = (cwd: string): string =>
  `--${path.resolve(cwd).replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`

const resolveSessionDirs = (cwd: string | undefined, agentDir: string | undefined) => {
  const effectiveCwd = path.resolve(cwd?.trim() || process.cwd())
  if (!agentDir || !agentDir.trim()) {
    return {
      cwd: effectiveCwd,
      sessionDir: undefined as string | undefined,
      sessionsRoot: undefined as string | undefined
    }
  }
  const resolvedAgentDir = path.resolve(agentDir.trim())
  return {
    cwd: effectiveCwd,
    sessionDir: path.join(resolvedAgentDir, "sessions", encodeCwdDir(effectiveCwd)),
    sessionsRoot: path.join(resolvedAgentDir, "sessions")
  }
}

const mapSessionInfo = (info: SessionInfo): AgentSessionSummary => ({
  id: info.id,
  path: info.path,
  cwd: info.cwd,
  name: info.name ?? null,
  parentSessionPath: info.parentSessionPath ?? null,
  createdAt: info.created.toISOString(),
  modifiedAt: info.modified.toISOString(),
  messageCount: info.messageCount,
  firstMessage: info.firstMessage
})

const mapRuntimeError =
  (operation: string) =>
  (cause: unknown): StorageError =>
    new StorageError({
      operation,
      detail: cause instanceof Error ? cause.message : String(cause)
    })

export class MaverickSupervisor extends Context.Service<
  MaverickSupervisor,
  {
    readonly startSession: (options: MaverickStartOptions) => Effect.Effect<RpcSessionState, StorageError>
    readonly prompt: (message: string) => Effect.Effect<string, StorageError>
    readonly submitRun: (options: {
      readonly sessionId?: string
      readonly prompt: string
      readonly streamingBehavior?: "steer" | "followUp"
      readonly wait?: boolean
    }) => Effect.Effect<AgentRunRecord, StorageError>
    readonly getRunStatus: (runId: string) => Effect.Effect<AgentRunRecord, NotFound | StorageError>
    readonly abortRun: (runId: string) => Effect.Effect<AgentRunRecord, NotFound | StorageError>
    readonly steer: (message: string, sessionId?: string) => Effect.Effect<{ readonly disposition: string }, StorageError>
    readonly followUp: (message: string, sessionId?: string) => Effect.Effect<{ readonly disposition: string }, StorageError>
    readonly abort: Effect.Effect<void, StorageError>
    readonly newSession: Effect.Effect<boolean, StorageError>
    readonly disposeSession: (sessionId: string) => Effect.Effect<{ readonly disposed: boolean; readonly sessionId: string }, NotFound | StorageError>
    readonly getState: Effect.Effect<RpcSessionState, StorageError>
    readonly getSupervisorStatus: Effect.Effect<MaverickSupervisorStatus>
    readonly listSessions: (options?: AgentSessionListOptions) => Effect.Effect<ReadonlyArray<AgentSessionSummary>, StorageError>
    readonly getSession: (options: {
      readonly sessionIdOrPath: string
      readonly cwd?: string
      readonly agentDir?: string
    }) => Effect.Effect<AgentSessionDetail, NotFound | StorageError>
    readonly forkSession: (options: {
      readonly sessionIdOrPath: string
      readonly cwd?: string
      readonly targetCwd?: string
      readonly agentDir?: string
    }) => Effect.Effect<AgentSessionForkResult, NotFound | StorageError>
    readonly stop: Effect.Effect<void, StorageError>
    readonly subscribe: (listener: RpcEventListener) => () => void
  }
>()("mvryks/MaverickSupervisor") {
  static readonly layer = (runtimeBinPath?: string): Layer.Layer<MaverickSupervisor> =>
    Layer.effect(
      MaverickSupervisor,
      Effect.gen(function*() {
        let activeRuntime: ActiveRuntimeProcess | null = null
        let status: MaverickHealthStatus = "stopped"
        let actorHandle: string | null = null
        let matterId: string | null = null
        let workspaceCwd: string | null = null
        let activeAgentDir: string | null = null
        let lastError: string | null = null
        const listeners = new Set<RpcEventListener>()

        const resolveRuntimeBinPath = () =>
          runtimeBinPath ?? path.resolve("packages/maverick-runtime/dist/bin.js")

        const emitEvent = (event: unknown) => {
          for (const listener of listeners) {
            listener(event as never)
          }
        }

        const markDegraded = (detail: string) => {
          if (activeRuntime) {
            activeRuntime.sseAbort.abort()
            activeRuntime = null
          }
          status = "degraded"
          lastError = detail
        }

        const requestControl = async <T>(
          rt: ActiveRuntimeProcess,
          method: string,
          pathname: string,
          body?: unknown
        ): Promise<{ readonly status: number; readonly json: { readonly ok: boolean; readonly data?: T; readonly error?: { readonly tag?: string; readonly reason?: string } } }> => {
          const headers: Record<string, string> = {
            Authorization: `Bearer ${rt.token}`
          }
          let payload: string | undefined
          if (body !== undefined) {
            headers["Content-Type"] = "application/json"
            payload = JSON.stringify(body)
          }
          const res = await fetch(`${rt.baseUrl}${pathname}`, {
            method,
            headers,
            ...(payload !== undefined ? { body: payload } : {})
          })
          const json = (await res.json()) as {
            readonly ok: boolean
            readonly data?: T
            readonly error?: { readonly tag?: string; readonly reason?: string }
          }
          return { status: res.status, json }
        }

        const startSsePump = (rt: ActiveRuntimeProcess) => {
          const pump = async () => {
            try {
              const res = await fetch(`${rt.baseUrl}/events`, {
                method: "GET",
                headers: {
                  Accept: "text/event-stream",
                  Authorization: `Bearer ${rt.token}`
                },
                signal: rt.sseAbort.signal
              })
              if (!res.ok || !res.body) return
              const reader = res.body.getReader()
              const decoder = new TextDecoder()
              let buffer = ""
              while (!rt.sseAbort.signal.aborted) {
                const { value, done } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                const frames = buffer.split(/\r?\n\r?\n/)
                buffer = frames.pop() ?? ""
                for (const frame of frames) {
                  for (const line of frame.split(/\r?\n/)) {
                    if (!line.startsWith("data:")) continue
                    const raw = line.slice(5).trim()
                    if (!raw) continue
                    try {
                      emitEvent(JSON.parse(raw))
                    } catch {
                      // ignore malformed frame
                    }
                  }
                }
              }
            } catch {
              // ignored on abort/shutdown
            }
          }
          void pump()
        }

        const spawnRuntimeProcess = async (agentDir?: string): Promise<ActiveRuntimeProcess> => {
          const binPath = resolveRuntimeBinPath()
          const controlToken = randomBytes(24).toString("hex")
          const env: Record<string, string> = {
            ...process.env as Record<string, string>,
            MAVERICK_CONTROL_PORT: "0",
            MAVERICK_CONTROL_TOKEN: controlToken
          }
          if (agentDir) {
            env.MAVERICK_CODING_AGENT_DIR = agentDir
          }

          const child = spawn(process.execPath, [binPath], {
            stdio: ["ignore", "pipe", "pipe"],
            env,
            windowsHide: true
          })

          let stderrBuf = ""
          child.stderr?.on("data", (chunk) => {
            stderrBuf += String(chunk)
            if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000)
          })

          const ready = await new Promise<{ readonly baseUrl: string }>((resolveReady, rejectReady) => {
            const timer = setTimeout(() => {
              child.kill("SIGKILL")
              rejectReady(new Error(`Timed out waiting for maverick-runtime startup. stderr: ${stderrBuf}`))
            }, 15_000)

            const rl = readline.createInterface({ input: child.stdout! })
            rl.on("line", (line) => {
              const trimmed = line.trim()
              if (!trimmed) return
              try {
                const msg = JSON.parse(trimmed) as { readonly type?: string; readonly baseUrl?: string }
                if (msg.type === "maverick_control_ready" && typeof msg.baseUrl === "string") {
                  clearTimeout(timer)
                  rl.close()
                  resolveReady({ baseUrl: msg.baseUrl })
                }
              } catch {
                // ignore non-json startup lines
              }
            })

            child.once("error", (err) => {
              clearTimeout(timer)
              rl.close()
              rejectReady(err)
            })

            child.once("exit", (code, signal) => {
              clearTimeout(timer)
              rl.close()
              rejectReady(
                new Error(`maverick-runtime exited during startup (code=${code}, signal=${signal}): ${stderrBuf}`)
              )
            })
          })

          const rt: ActiveRuntimeProcess = {
            child,
            baseUrl: ready.baseUrl,
            token: controlToken,
            sseAbort: new AbortController(),
            intentionallyStopping: false
          }

          child.on("exit", (code, signal) => {
            if (!rt.intentionallyStopping && activeRuntime === rt) {
              markDegraded(`maverick-runtime exited unexpectedly (code=${code}, signal=${signal})`)
            }
          })
          child.on("error", (err) => {
            if (!rt.intentionallyStopping && activeRuntime === rt) {
              markDegraded(`maverick-runtime process error: ${err.message}`)
            }
          })

          startSsePump(rt)
          return rt
        }

        const stopRuntime = Effect.gen(function*() {
          const rt = activeRuntime
          activeRuntime = null
          status = "stopped"
          actorHandle = null
          matterId = null
          workspaceCwd = null
          lastError = null

          if (rt) {
            rt.intentionallyStopping = true
            rt.sseAbort.abort()
            yield* Effect.tryPromise({
              try: async () => {
                try {
                  await fetch(`${rt.baseUrl}/shutdown`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${rt.token}` },
                    signal: AbortSignal.timeout(2000)
                  })
                } catch {
                  // ignore
                }
                if (rt.child.exitCode === null && rt.child.signalCode === null) {
                  await new Promise<void>((resolveExit) => {
                    const timer = setTimeout(() => {
                      rt.child.kill("SIGKILL")
                      resolveExit()
                    }, 1500)
                    rt.child.once("exit", () => {
                      clearTimeout(timer)
                      resolveExit()
                    })
                  })
                }
              },
              catch: mapRuntimeError("MaverickSupervisor.stop")
            })
          }
        })

        yield* Effect.addFinalizer(() => Effect.ignore(stopRuntime))

        const startSession = Effect.fn("MaverickSupervisor.startSession")(function*(options: MaverickStartOptions) {
          yield* Effect.ignore(stopRuntime)

          actorHandle = options.actorHandle
          matterId = options.matterId ?? null
          workspaceCwd = options.workspaceCwd
          activeAgentDir = options.agentDir ?? null
          lastError = null

          const spawnRes = yield* Effect.result(
            Effect.tryPromise({
              try: () => spawnRuntimeProcess(options.agentDir),
              catch: mapRuntimeError("MaverickSupervisor.spawn")
            })
          )
          if (Result.isFailure(spawnRes)) {
            status = "degraded"
            lastError = spawnRes.failure.detail
            return yield* spawnRes.failure
          }
          const rt = spawnRes.success
          activeRuntime = rt

          const createRes = yield* Effect.result(
            Effect.tryPromise({
              try: () =>
                requestControl<{ readonly state: RpcSessionState }>(rt, "POST", "/sessions", {
                  actorHandle: options.actorHandle,
                  actorRole: options.actorRole ?? "owner",
                  dbPath: options.dbPath,
                  workspaceCwd: options.workspaceCwd,
                  ...(options.matterId !== undefined ? { matterId: options.matterId } : {}),
                  ...(options.agentDir !== undefined ? { agentDir: options.agentDir } : {}),
                  ...(options.sessionId !== undefined ? { sessionId: options.sessionId } : {}),
                  ...(options.noExtensions !== undefined ? { noExtensions: options.noExtensions } : {}),
                  ...(options.noSession !== undefined ? { noSession: options.noSession } : {}),
                  ...(options.mcpExposure !== undefined ? { mcpExposure: options.mcpExposure } : {}),
                  replacePrimary: true
                }),
              catch: mapRuntimeError("MaverickSupervisor.startSession")
            }).pipe(
              Effect.flatMap((res) =>
                res.json.ok && res.json.data
                  ? Effect.succeed(res.json.data.state)
                  : Effect.fail(
                      new StorageError({
                        operation: "MaverickSupervisor.startSession",
                        detail: res.json.error?.reason || `POST /sessions failed (${res.status})`
                      })
                    )
              )
            )
          )
          if (Result.isFailure(createRes)) {
            markDegraded(createRes.failure.detail)
            return yield* createRes.failure
          }

          status = "running"
          return createRes.success
        })

        const requireRuntime = Effect.gen(function*() {
          if (!activeRuntime) {
            return yield* new StorageError({
              operation: "MaverickSupervisor",
              detail: lastError
                ? `Maverick runtime is degraded: ${lastError}`
                : "Maverick runtime is not started"
            })
          }
          return activeRuntime
        })

        const callRuntime = <T>(
          operation: string,
          method: string,
          pathname: string,
          body?: unknown
        ): Effect.Effect<T, StorageError> =>
          Effect.gen(function*() {
            const rt = yield* requireRuntime
            const res = yield* Effect.result(
              Effect.tryPromise({
                try: () => requestControl<T>(rt, method, pathname, body),
                catch: mapRuntimeError(operation)
              }).pipe(
                Effect.flatMap((out) =>
                  out.json.ok && out.json.data !== undefined
                    ? Effect.succeed(out.json.data)
                    : Effect.fail(
                        new StorageError({
                          operation,
                          detail: out.json.error?.reason || `${method} ${pathname} failed (${out.status})`
                        })
                      )
                )
              )
            )
            if (Result.isFailure(res)) {
              const detail = res.failure.detail
              if (detail.includes("fetch failed") || detail.includes("ECONNREFUSED")) {
                markDegraded(detail)
              }
              return yield* res.failure
            }
            return res.success
          })

        const callRuntimeOrNotFound = <T>(
          operation: string,
          entity: string,
          id: string,
          method: string,
          pathname: string,
          body?: unknown
        ): Effect.Effect<T, NotFound | StorageError> =>
          Effect.gen(function*() {
            const rt = yield* requireRuntime
            const out = yield* Effect.tryPromise({
              try: () => requestControl<T>(rt, method, pathname, body),
              catch: mapRuntimeError(operation)
            })
            if (out.status === 404) {
              return yield* new NotFound({ entity, id })
            }
            if (!out.json.ok || out.json.data === undefined) {
              return yield* new StorageError({
                operation,
                detail: out.json.error?.reason || `${method} ${pathname} failed (${out.status})`
              })
            }
            return out.json.data
          })

        const submitRun = Effect.fn("MaverickSupervisor.submitRun")(function*(options: {
          readonly sessionId?: string
          readonly prompt: string
          readonly streamingBehavior?: "steer" | "followUp"
          readonly wait?: boolean
        }) {
          const target = options.sessionId?.trim() || "current"
          return yield* callRuntime<AgentRunRecord>(
            "MaverickSupervisor.submitRun",
            "POST",
            `/sessions/${encodeURIComponent(target)}/runs`,
            {
              prompt: options.prompt,
              ...(options.streamingBehavior !== undefined ? { streamingBehavior: options.streamingBehavior } : {}),
              ...(options.wait !== undefined ? { wait: options.wait } : {})
            }
          )
        })

        const prompt = Effect.fn("MaverickSupervisor.prompt")(function*(message: string) {
          const run = yield* submitRun({ prompt: message, wait: true })
          return run.status
        })

        const getRunStatus = Effect.fn("MaverickSupervisor.getRunStatus")(function*(runId: string) {
          return yield* callRuntimeOrNotFound<AgentRunRecord>(
            "MaverickSupervisor.getRunStatus",
            "AgentRun",
            runId,
            "GET",
            `/runs/${encodeURIComponent(runId)}`
          )
        })

        const abortRun = Effect.fn("MaverickSupervisor.abortRun")(function*(runId: string) {
          return yield* callRuntimeOrNotFound<AgentRunRecord>(
            "MaverickSupervisor.abortRun",
            "AgentRun",
            runId,
            "POST",
            `/runs/${encodeURIComponent(runId)}/abort`
          )
        })

        const steer = Effect.fn("MaverickSupervisor.steer")(function*(message: string, sessionId?: string) {
          const target = sessionId?.trim() || "current"
          return yield* callRuntime<{ readonly disposition: string }>(
            "MaverickSupervisor.steer",
            "POST",
            `/sessions/${encodeURIComponent(target)}/steer`,
            { message }
          )
        })

        const followUp = Effect.fn("MaverickSupervisor.followUp")(function*(message: string, sessionId?: string) {
          const target = sessionId?.trim() || "current"
          return yield* callRuntime<{ readonly disposition: string }>(
            "MaverickSupervisor.followUp",
            "POST",
            `/sessions/${encodeURIComponent(target)}/follow-up`,
            { message }
          )
        })

        const abort = callRuntime<{ readonly aborted: boolean }>(
          "MaverickSupervisor.abort",
          "POST",
          "/sessions/current/abort"
        ).pipe(Effect.asVoid)

        const newSession = callRuntime<{ readonly cancelled: boolean }>(
          "MaverickSupervisor.newSession",
          "POST",
          "/sessions/current/new-session"
        ).pipe(Effect.map((res) => !res.cancelled))

        const disposeSession = Effect.fn("MaverickSupervisor.disposeSession")(function*(sessionId: string) {
          return yield* callRuntimeOrNotFound<{ readonly disposed: boolean; readonly sessionId: string }>(
            "MaverickSupervisor.disposeSession",
            "AgentSession",
            sessionId,
            "DELETE",
            `/sessions/${encodeURIComponent(sessionId)}`
          )
        })

        const getState = Effect.gen(function*() {
          const rt = yield* requireRuntime
          const health = yield* Effect.tryPromise({
            try: async () => {
              const res = await fetch(`${rt.baseUrl}/health`)
              const json = (await res.json()) as { readonly ok: boolean; readonly session: RpcSessionState | null }
              return { ok: res.ok, session: json.session }
            },
            catch: mapRuntimeError("MaverickSupervisor.getState")
          })
          if (!health.ok || !health.session) {
            return yield* new StorageError({
              operation: "MaverickSupervisor.getState",
              detail: "No active session in Maverick runtime"
            })
          }
          return health.session
        })

        const getSupervisorStatus = Effect.gen(function*() {
          if (!activeRuntime) {
            return {
              status,
              actorHandle,
              matterId,
              workspaceCwd,
              lastError,
              session: null
            } satisfies MaverickSupervisorStatus
          }
          const stateRes = yield* Effect.result(getState)
          if (Result.isFailure(stateRes)) {
            return {
              status,
              actorHandle,
              matterId,
              workspaceCwd,
              lastError: stateRes.failure.detail,
              session: null
            } satisfies MaverickSupervisorStatus
          }
          return {
            status: "running",
            actorHandle,
            matterId,
            workspaceCwd,
            lastError: null,
            session: stateRes.success
          } satisfies MaverickSupervisorStatus
        })

        const listSessions = Effect.fn("MaverickSupervisor.listSessions")(function*(
          options?: AgentSessionListOptions
        ) {
          if (activeRuntime && !options?.agentDir && !options?.cwd) {
            const rt = activeRuntime
            const res = yield* Effect.result(
              Effect.tryPromise({
                try: () =>
                  requestControl<{
                    readonly active?: ReadonlyArray<{
                      readonly id: string
                      readonly workspaceCwd: string
                      readonly state: RpcSessionState
                    }>
                    readonly persisted: ReadonlyArray<AgentSessionSummary>
                  }>(rt, "GET", "/sessions?all=true"),
                catch: mapRuntimeError("MaverickSupervisor.listSessions")
              }).pipe(
                Effect.flatMap((out) => {
                  if (!out.json.ok || !out.json.data) {
                    return Effect.fail(
                      new StorageError({
                        operation: "MaverickSupervisor.listSessions",
                        detail: out.json.error?.reason || "GET /sessions failed"
                      })
                    )
                  }
                  const persisted = out.json.data.persisted
                  const seen = new Set(persisted.map((s) => s.id))
                  const nowIso = new Date().toISOString()
                  const activeExtra: Array<AgentSessionSummary> = (out.json.data.active ?? [])
                    .filter((a) => !seen.has(a.id))
                    .map((a) => ({
                      id: a.id,
                      path: a.state.sessionFile ?? "",
                      cwd: a.workspaceCwd,
                      name: a.state.sessionName ?? null,
                      parentSessionPath: null,
                      createdAt: nowIso,
                      modifiedAt: nowIso,
                      messageCount: a.state.messageCount,
                      firstMessage: ""
                    }))
                  return Effect.succeed([...activeExtra, ...persisted])
                })
              )
            )
            if (Result.isSuccess(res)) {
              return res.success
            }
          }

          const effectiveAgentDir = options?.agentDir ?? activeAgentDir ?? undefined
          const { cwd, sessionDir, sessionsRoot } = resolveSessionDirs(
            options?.cwd ?? workspaceCwd ?? undefined,
            effectiveAgentDir
          )
          const infos = yield* Effect.tryPromise({
            try: () => {
              if (options?.all) {
                return sessionsRoot ? SessionManager.listAll(sessionsRoot) : SessionManager.listAll()
              }
              if (sessionsRoot && !fs.existsSync(sessionDir ?? "")) {
                return SessionManager.listAll(sessionsRoot)
              }
              return SessionManager.list(cwd, sessionDir)
            },
            catch: mapRuntimeError("MaverickSupervisor.listSessions")
          })
          return infos.map(mapSessionInfo)
        })

        const resolveSessionFile = (options: {
          readonly sessionIdOrPath: string
          readonly cwd?: string
          readonly agentDir?: string
        }) =>
          Effect.gen(function*() {
            const key = options.sessionIdOrPath.trim()
            if (key && fs.existsSync(key) && key.endsWith(".jsonl")) {
              return path.resolve(key)
            }
            const effectiveAgentDir = options.agentDir ?? activeAgentDir ?? undefined
            const { cwd, sessionDir } = resolveSessionDirs(
              options.cwd ?? workspaceCwd ?? undefined,
              effectiveAgentDir
            )
            const direct = SessionManager.findById(cwd, key, sessionDir)
            if (direct) return direct

            const all = yield* listSessions({
              cwd,
              ...(effectiveAgentDir ? { agentDir: effectiveAgentDir } : {}),
              all: true
            })
            const found = all.find((s) => s.id === key || (key.length >= 6 && s.id.startsWith(key)))
            if (!found) {
              return yield* new NotFound({ entity: "AgentSession", id: options.sessionIdOrPath })
            }
            return found.path
          })

        const getSession = Effect.fn("MaverickSupervisor.getSession")(function*(options: {
          readonly sessionIdOrPath: string
          readonly cwd?: string
          readonly agentDir?: string
        }) {
          if (activeRuntime) {
            const rt = activeRuntime
            const rtRes = yield* Effect.result(
              Effect.tryPromise({
                try: () =>
                  requestControl<{
                    readonly id: string
                    readonly active?: boolean
                    readonly sessionFile?: string | null
                    readonly cwd?: string
                    readonly name?: string | null
                    readonly header?: AgentSessionDetail["header"]
                    readonly details?: {
                      readonly cwd?: string
                      readonly sessionFile?: string | null
                    }
                    readonly state?: RpcSessionState
                    readonly entries: AgentSessionDetail["entries"]
                  }>(rt, "GET", `/sessions/${encodeURIComponent(options.sessionIdOrPath)}`),
                catch: mapRuntimeError("MaverickSupervisor.getSession")
              })
            )
            if (Result.isSuccess(rtRes) && rtRes.success.json.ok && rtRes.success.json.data) {
              const d = rtRes.success.json.data
              return {
                id: d.id,
                sessionFile: d.sessionFile ?? d.details?.sessionFile ?? d.state?.sessionFile ?? null,
                cwd: d.cwd ?? d.details?.cwd ?? workspaceCwd ?? process.cwd(),
                name: d.name ?? d.state?.sessionName ?? null,
                header: d.header ?? null,
                entries: d.entries
              } satisfies AgentSessionDetail
            }
          }

          const sessionPath = yield* resolveSessionFile(options)
          const effectiveAgentDir = options.agentDir ?? activeAgentDir ?? undefined
          const { sessionDir } = resolveSessionDirs(
            options.cwd ?? workspaceCwd ?? undefined,
            effectiveAgentDir
          )
          const sm = yield* Effect.try({
            try: () => SessionManager.open(sessionPath, sessionDir),
            catch: mapRuntimeError("MaverickSupervisor.getSession")
          })
          return {
            id: sm.getSessionId(),
            sessionFile: sm.getSessionFile() ?? null,
            cwd: sm.getCwd(),
            name: sm.getSessionName() ?? null,
            header: sm.getHeader(),
            entries: sm.getEntries()
          } satisfies AgentSessionDetail
        })

        const forkSession = Effect.fn("MaverickSupervisor.forkSession")(function*(options: {
          readonly sessionIdOrPath: string
          readonly cwd?: string
          readonly targetCwd?: string
          readonly agentDir?: string
        }) {
          if (activeRuntime) {
            const rt = activeRuntime
            const rtRes = yield* Effect.result(
              Effect.tryPromise({
                try: () =>
                  requestControl<{
                    readonly sourceSessionId: string
                    readonly id: string
                    readonly file?: string | null
                    readonly cwd: string
                  }>(rt, "POST", `/sessions/${encodeURIComponent(options.sessionIdOrPath)}/fork`, {}),
                catch: mapRuntimeError("MaverickSupervisor.forkSession")
              })
            )
            if (Result.isSuccess(rtRes) && rtRes.success.json.ok && rtRes.success.json.data) {
              const d = rtRes.success.json.data
              return {
                sourceSessionId: d.sourceSessionId,
                id: d.id,
                sessionFile: d.file ?? null,
                cwd: d.cwd
              } satisfies AgentSessionForkResult
            }
          }

          const sourcePath = yield* resolveSessionFile(options)
          const effectiveAgentDir = options.agentDir ?? activeAgentDir ?? undefined
          const { cwd: targetCwd, sessionDir } = resolveSessionDirs(
            options.targetCwd ?? options.cwd ?? workspaceCwd ?? undefined,
            effectiveAgentDir
          )
          const forked = yield* Effect.try({
            try: () => SessionManager.forkFrom(sourcePath, targetCwd, sessionDir),
            catch: mapRuntimeError("MaverickSupervisor.forkSession")
          })
          return {
            sourceSessionId: options.sessionIdOrPath,
            id: forked.getSessionId(),
            sessionFile: forked.getSessionFile() ?? null,
            cwd: forked.getCwd()
          } satisfies AgentSessionForkResult
        })

        const subscribe = (listener: RpcEventListener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        }

        return MaverickSupervisor.of({
          startSession,
          prompt,
          submitRun,
          getRunStatus,
          abortRun,
          steer,
          followUp,
          abort,
          newSession,
          disposeSession,
          getState,
          getSupervisorStatus,
          listSessions,
          getSession,
          forkSession,
          stop: stopRuntime,
          subscribe
        })
      })
    )
}
