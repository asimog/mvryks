import { randomBytes } from "node:crypto"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import { SessionManager, type SessionEntry, type SessionHeader, type SessionInfo } from "maverick"
import type { RpcEventListener } from "maverick/rpc-client"
import type { RpcSessionState } from "maverick/rpc-types"
import type { TrustedAssignmentContext, WorkerWorkspaceLayout } from "../domain/assignment.ts"
import { resolveEnforceOsIsolation } from "../domain/assignmentPolicy.ts"
import { NotFound, StorageError } from "../domain/errors.ts"
import { AuthService } from "./AuthService.ts"
import type { AssembledContext } from "./ContextAssembler.ts"
import { resolveAppRoot, resolveMaverickPackageRoot, resolveMaverickRuntimeRoot } from "./RuntimePaths.ts"
import {
  deriveWorkerSid,
  type IsolatedWorkerHandle,
  makeWorkerIsolationProvider,
  WorkerIsolationProvider
} from "./WorkerIsolationProvider.ts"

export interface MaverickStartOptions {
  readonly actorHandle: string
  readonly actorRole?: "owner" | "staff"
  readonly dbPath: string
  readonly workspaceCwd: string
  readonly matterId?: string
  readonly agentDir?: string
  readonly sharedAgentDir?: string
  readonly sessionId?: string
  readonly noExtensions?: boolean
  readonly noSession?: boolean
  readonly mcpExposure?: "codemode" | "deferred" | "direct"
  readonly context?: TrustedAssignmentContext
  readonly layout?: WorkerWorkspaceLayout
  readonly allowedEgressHosts?: ReadonlyArray<string>
  readonly enforceOsIsolation?: boolean
  readonly mcpServerUrl?: string
  readonly mcpServerHeaders?: Record<string, string>
  readonly denyPaths?: ReadonlyArray<string>
  readonly assembledContext?: AssembledContext
  readonly sdkDocsDir?: string
}

export interface ManagedWorkerSnapshot {
  readonly assignmentId: string
  readonly workerId: string
  readonly profileId: string
  readonly actorId: string
  readonly actorHandle: string
  readonly matterIds: ReadonlyArray<string>
  readonly workspaceCwd: string
  readonly workerSid: string
  readonly pid: number | null
  readonly osIsolated: boolean
  readonly status: MaverickHealthStatus
  readonly lastError: string | null
  readonly session: RpcSessionState | null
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
  readonly assignmentId: string
  readonly workerId: string
  readonly profileId: string
  readonly actorId: string
  readonly actorHandle: string
  readonly matterIds: ReadonlyArray<string>
  readonly workspaceCwd: string
  readonly agentDir: string | null
  readonly handle: IsolatedWorkerHandle
  readonly baseUrl: string
  readonly token: string
  readonly mcpToken: string | null
  readonly sseAbort: AbortController
  status: MaverickHealthStatus
  lastError: string | null
  intentionallyStopping: boolean
}

const normalizeForCompare = (targetPath: string): string => {
  const resolved = path.resolve(targetPath)
  return process.platform === "win32" ? resolved.toLowerCase() : resolved
}

const canonicalizeExistingOrParent = (targetPath: string): string => {
  const resolved = path.resolve(targetPath)
  try {
    return fs.realpathSync.native(resolved)
  } catch {
    const parent = path.dirname(resolved)
    if (parent !== resolved) {
      return path.join(canonicalizeExistingOrParent(parent), path.basename(resolved))
    }
    return resolved
  }
}

const isPathInsideRoot = (candidatePath: string, rootPath: string): boolean => {
  const candidate = normalizeForCompare(canonicalizeExistingOrParent(candidatePath))
  const root = normalizeForCompare(canonicalizeExistingOrParent(rootPath))
  const rel = path.relative(root, candidate)
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))
}

const resolveDefaultAgentSessionsRoot = (): string => {
  const configured = process.env.MAVERICK_CODING_AGENT_DIR?.trim()
  const baseDir = configured ? path.resolve(configured) : path.join(os.homedir(), ".maverick", "agent")
  return path.join(baseDir, "sessions")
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

const makeSseAbort = () => new AbortController()

export class MaverickSupervisor extends Context.Service<
  MaverickSupervisor,
  {
    readonly startSession: (options: MaverickStartOptions) => Effect.Effect<RpcSessionState, StorageError>
    readonly startWorker: (options: MaverickStartOptions) => Effect.Effect<ManagedWorkerSnapshot, StorageError>
    readonly stopWorker: (assignmentId: string) => Effect.Effect<{ readonly stopped: boolean; readonly assignmentId: string }, NotFound | StorageError>
    readonly listWorkers: Effect.Effect<ReadonlyArray<ManagedWorkerSnapshot>>
    readonly getWorkerStatus: (assignmentId: string) => Effect.Effect<ManagedWorkerSnapshot, NotFound>
    readonly getWorkerOwner: (assignmentId: string) => Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
      readonly actorHandle: string
      readonly matterIds: ReadonlyArray<string>
    } | null>
    readonly getRunOwner: (runId: string) => Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
      readonly sessionId: string
    } | null>
    readonly getSessionOwner: (sessionId: string) => Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
    } | null>
    readonly getActiveWorkerOwner: Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
    } | null>
    readonly isAssignmentOwnedBySync: (assignmentId: string, actorId: string) => boolean
    readonly prompt: (message: string) => Effect.Effect<string, StorageError>
    readonly submitRun: (options: {
      readonly assignmentId?: string
      readonly sessionId?: string
      readonly prompt: string
      readonly streamingBehavior?: "steer" | "followUp"
      readonly wait?: boolean
    }) => Effect.Effect<AgentRunRecord, StorageError>
    readonly updateWorkerContext: (
      assignmentId: string,
      assembledContext: AssembledContext
    ) => Effect.Effect<{ readonly updated: boolean }, NotFound | StorageError>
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
        const isoOpt = yield* Effect.serviceOption(WorkerIsolationProvider)
        const isolation = Option.isSome(isoOpt) ? isoOpt.value : makeWorkerIsolationProvider()
        const authOpt = yield* Effect.serviceOption(AuthService)

        const workers = new Map<string, ActiveRuntimeProcess>()
        const runsById = new Map<
          string,
          { readonly assignmentId: string; readonly actorId: string; readonly sessionId: string }
        >()
        const sessionOwners = new Map<string, { readonly assignmentId: string; readonly actorId: string }>()
        const knownAssignmentOwners = new Map<string, string>()
        let primaryAssignmentId: string | null = null
        let activeRuntime: ActiveRuntimeProcess | null = null
        let status: MaverickHealthStatus = "stopped"
        let actorHandle: string | null = null
        let matterId: string | null = null
        let workspaceCwd: string | null = null
        let activeAgentDir: string | null = null
        let lastError: string | null = null
        const listeners = new Set<RpcEventListener>()

        const resolveRuntimeBinPath = () =>
          runtimeBinPath ?? path.join(resolveMaverickRuntimeRoot(), "dist", "bin.js")

        const emitEvent = (event: unknown) => {
          for (const listener of listeners) {
            listener(event as never)
          }
        }

        const markDegraded = (detail: string, target?: ActiveRuntimeProcess) => {
          const rt = target ?? activeRuntime
          const isPrimary = !target || target === activeRuntime
          if (rt) {
            rt.sseAbort.abort()
            rt.status = "degraded"
            rt.lastError = detail
            if (activeRuntime === rt) {
              activeRuntime = null
            }
          }
          if (isPrimary || workers.size === 0) {
            status = "degraded"
            lastError = detail
          }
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
                      const parsed = JSON.parse(raw) as unknown
                      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
                        emitEvent({ ...(parsed as Record<string, unknown>), assignmentId: rt.assignmentId })
                      } else {
                        emitEvent({ event: parsed, assignmentId: rt.assignmentId })
                      }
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

        const spawnRuntimeProcess = Effect.fn("MaverickSupervisor.spawnRuntimeProcess")(function*(
          options: MaverickStartOptions
        ) {
          const binPath = resolveRuntimeBinPath()
          const controlToken = randomBytes(24).toString("hex")
          const assignmentId = options.context?.assignmentId ?? (`asg_${randomBytes(8).toString("hex")}` as never)
          const workerId = options.context?.workerId ?? (`wrk_${randomBytes(8).toString("hex")}` as never)
          const profileId = options.context?.profileId ?? "maverick-legal"
          const workerSid = deriveWorkerSid(workerId)
          const matterIds = options.context?.matterIds ?? (options.matterId ? [options.matterId as never] : [])
          const enforceOsIsolation = resolveEnforceOsIsolation({
            requested: options.enforceOsIsolation ?? (options.layout !== undefined),
            allowUnsandboxed: process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS === "1"
          })

          const effectiveLayout = options.layout ?? {
            workspaceId: (options.context?.workspaceId ?? `wsp_${randomBytes(6).toString("hex")}`) as never,
            assignmentId,
            workerId,
            profileId,
            mode: "matter" as const,
            maverickDataRoot: path.resolve(options.workspaceCwd),
            workspaceRoot: path.resolve(options.workspaceCwd),
            evidenceDir: null,
            approvedContextDir: null,
            workingDraftsDir: null,
            proposedChangesDir: null,
            scratchDir: path.resolve(options.workspaceCwd),
            workerStateDir: options.agentDir ? path.resolve(options.agentDir) : path.resolve(options.workspaceCwd),
            sessionsDir: options.agentDir ? path.join(path.resolve(options.agentDir), "sessions") : path.resolve(options.workspaceCwd),
            logsDir: options.agentDir ? path.join(path.resolve(options.agentDir), "logs") : path.resolve(options.workspaceCwd),
            compactionDir: options.agentDir ? path.join(path.resolve(options.agentDir), "compaction") : path.resolve(options.workspaceCwd),
            agentDir: options.agentDir ? path.resolve(options.agentDir) : path.resolve(options.workspaceCwd)
          }

          const effectiveContext = options.context ?? {
            actorId: "usr_system" as never,
            actorHandle: options.actorHandle,
            actorRole: options.actorRole ?? "owner",
            assignmentId,
            workerId,
            profileId,
            workspaceId: effectiveLayout.workspaceId,
            matterIds,
            capabilities: [],
            policyVersion: "v1",
            correlationId: `cor_${randomBytes(8).toString("hex")}`,
            issuedAt: new Date().toISOString()
          }

          const issuedWorker = Option.isSome(authOpt)
            ? yield* authOpt.value
                .issueWorkerToken({
                  assignmentId,
                  workerId,
                  profileId,
                  actorHandle: options.actorHandle
                })
                .pipe(
                  Effect.mapError(
                    (err) =>
                      new StorageError({
                        operation: "MaverickSupervisor.issueWorkerToken",
                        detail:
                          err._tag === "StorageError"
                            ? err.detail
                            : err._tag === "ValidationFailed" || err._tag === "Unauthorized"
                              ? err.reason
                              : `NotFound: ${err.entity} ${err.id}`
                      })
                  )
                )
            : null
          const workerActorId = issuedWorker?.actor.userId ?? options.context?.actorId ?? options.actorHandle
          const workerMcpToken = issuedWorker?.token ?? null
          knownAssignmentOwners.set(assignmentId, workerActorId)

          const appRoot = resolveAppRoot()
          const maverickRuntimeRoot = resolveMaverickRuntimeRoot()
          const maverickPkgRoot = resolveMaverickPackageRoot()

          if (enforceOsIsolation && options.layout) {
            const denyPaths = [
              path.join(appRoot, "src"),
              options.dbPath,
              `${options.dbPath}-wal`,
              `${options.dbPath}-shm`,
              ...(options.denyPaths ?? [])
            ]
            const aclRes = yield* Effect.result(
              isolation
                .prepareWorkspaceAcls({
                  context: effectiveContext,
                  layout: options.layout,
                  workerSid,
                  ...(options.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {}),
                  runtimeReadPaths: [
                    path.join(maverickRuntimeRoot, "dist"),
                    path.join(maverickRuntimeRoot, "assets"),
                    path.join(maverickPkgRoot, "dist"),
                    path.join(maverickPkgRoot, "docs"),
                    path.join(maverickPkgRoot, "examples"),
                    path.join(maverickPkgRoot, "schemas"),
                    path.join(appRoot, "node_modules")
                  ],
                  denyPaths
                })
                .pipe(
                  Effect.mapError((err) =>
                    err._tag === "StorageError"
                      ? err
                      : new StorageError({ operation: "MaverickSupervisor.prepareWorkspaceAcls", detail: err.reason })
                  )
                )
            )
            if (Result.isFailure(aclRes)) {
              if (Option.isSome(authOpt)) {
                yield* Effect.ignore(authOpt.value.revokeWorkerTokensForAssignment(assignmentId))
              }
              return yield* aclRes.failure
            }
          }

          const envOverrides: Record<string, string> = {
            MAVERICK_CONTROL_PORT: "0",
            MAVERICK_CONTROL_TOKEN: controlToken,
            ...(options.agentDir ? { MAVERICK_CODING_AGENT_DIR: options.agentDir } : {}),
            ...(options.sharedAgentDir ? { MAVERICK_SHARED_AGENT_DIR: options.sharedAgentDir } : {}),
            ...(options.mcpServerUrl ? { MVRYKS_MCP_URL: options.mcpServerUrl } : {}),
            ...(options.mcpServerUrl
              ? { MVRYKS_ALLOWED_LOOPBACK_PORTS: new URL(options.mcpServerUrl).port || "80" }
              : process.env.MVRYKS_MCP_URL
                ? { MVRYKS_ALLOWED_LOOPBACK_PORTS: new URL(process.env.MVRYKS_MCP_URL).port || "80" }
                : {}),
            ...(workerMcpToken ? { MVRYKS_MCP_TOKEN: workerMcpToken } : {})
          }

          const spawnRes = yield* Effect.result(
            isolation
              .spawnIsolatedWorker({
                context: effectiveContext,
                layout: effectiveLayout,
                workerSid,
                executablePath: process.execPath,
                args: [binPath],
                cwd: path.resolve(options.workspaceCwd),
                env: envOverrides,
                ...(options.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {}),
                ...(options.allowedEgressHosts !== undefined ? { allowedEgressHosts: options.allowedEgressHosts } : {}),
                networkStrict: enforceOsIsolation,
                enforceOsIsolation
              })
              .pipe(
                Effect.mapError((err) =>
                  err._tag === "StorageError"
                    ? err
                    : new StorageError({ operation: "MaverickSupervisor.spawnIsolatedWorker", detail: err.reason })
                )
              )
          )
          if (Result.isFailure(spawnRes)) {
            if (Option.isSome(authOpt)) {
              yield* Effect.ignore(authOpt.value.revokeWorkerTokensForAssignment(assignmentId))
            }
            return yield* spawnRes.failure
          }
          const handle = spawnRes.success

          let stderrBuf = ""
          handle.stderr?.on("data", (chunk) => {
            stderrBuf += String(chunk)
            if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000)
          })

          const readyRes = yield* Effect.result(
            Effect.tryPromise({
              try: () =>
                new Promise<{ readonly baseUrl: string }>((resolveReady, rejectReady) => {
                  const timer = setTimeout(() => {
                    unsubLine()
                    unsubExit()
                    unsubError()
                    void handle.terminateTree()
                    rejectReady(new Error(`Timed out waiting for maverick-runtime startup. stderr: ${stderrBuf}`))
                  }, 15_000)

                  const unsubLine = handle.onLine((line) => {
                    const trimmed = line.trim()
                    if (!trimmed) return
                    try {
                      const msg = JSON.parse(trimmed) as { readonly type?: string; readonly baseUrl?: string }
                      if (msg.type === "maverick_control_ready" && typeof msg.baseUrl === "string") {
                        clearTimeout(timer)
                        unsubLine()
                        unsubExit()
                        unsubError()
                        resolveReady({ baseUrl: msg.baseUrl })
                      }
                    } catch {
                      // ignore non-json startup lines
                    }
                  })

                  const unsubError = handle.onError((err) => {
                    clearTimeout(timer)
                    unsubLine()
                    unsubExit()
                    unsubError()
                    rejectReady(err)
                  })

                  const unsubExit = handle.onExit((code, signal) => {
                    clearTimeout(timer)
                    unsubLine()
                    unsubExit()
                    unsubError()
                    rejectReady(
                      new Error(`maverick-runtime exited during startup (code=${code}, signal=${signal}): ${stderrBuf}`)
                    )
                  })
                }),
              catch: mapRuntimeError("MaverickSupervisor.spawn")
            })
          )
          if (Result.isFailure(readyRes)) {
            if (Option.isSome(authOpt)) {
              yield* Effect.ignore(authOpt.value.revokeWorkerTokensForAssignment(assignmentId))
            }
            return yield* readyRes.failure
          }
          const ready = readyRes.success

          const rt: ActiveRuntimeProcess = {
            assignmentId,
            workerId,
            profileId,
            actorId: workerActorId,
            actorHandle: options.actorHandle,
            matterIds,
            workspaceCwd: options.workspaceCwd,
            agentDir: options.agentDir ?? null,
            handle,
            baseUrl: ready.baseUrl,
            token: controlToken,
            mcpToken: workerMcpToken,
            sseAbort: makeSseAbort(),
            status: "running",
            lastError: null,
            intentionallyStopping: false
          }

          handle.onExit((code, signal) => {
            if (!rt.intentionallyStopping) {
              markDegraded(`maverick-runtime exited unexpectedly (code=${code}, signal=${signal})`, rt)
            }
          })
          handle.onError((err) => {
            if (!rt.intentionallyStopping) {
              markDegraded(`maverick-runtime process error: ${err.message}`, rt)
            }
          })

          startSsePump(rt)
          return rt
        })

        const stopSingleWorker = (rt: ActiveRuntimeProcess) =>
          Effect.gen(function*() {
            rt.intentionallyStopping = true
            rt.sseAbort.abort()
            rt.status = "stopped"
            workers.delete(rt.assignmentId)
            if (activeRuntime === rt) {
              activeRuntime = null
              primaryAssignmentId = null
            }
            if (Option.isSome(authOpt)) {
              yield* Effect.ignore(authOpt.value.revokeWorkerTokensForAssignment(rt.assignmentId))
            }
            yield* Effect.tryPromise({
              try: async () => {
                try {
                  await fetch(`${rt.baseUrl}/shutdown`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${rt.token}` },
                    signal: AbortSignal.timeout(1500)
                  })
                } catch {
                  // ignore
                }
                await rt.handle.terminateTree()
              },
              catch: mapRuntimeError("MaverickSupervisor.stopWorker")
            })
          })

        const stopRuntime = Effect.gen(function*() {
          const all = [...workers.values()]
          if (activeRuntime && !workers.has(activeRuntime.assignmentId)) {
            all.push(activeRuntime)
          }
          workers.clear()
          activeRuntime = null
          primaryAssignmentId = null
          status = "stopped"
          actorHandle = null
          matterId = null
          workspaceCwd = null
          lastError = null

          for (const rt of all) {
            yield* Effect.ignore(stopSingleWorker(rt))
          }
          if (Option.isSome(authOpt)) {
            yield* Effect.ignore(authOpt.value.revokeAllWorkerTokens)
          }
        })

        yield* Effect.addFinalizer(() => Effect.ignore(stopRuntime))

        const startSessionForProcess = Effect.fn("MaverickSupervisor.startSessionForProcess")(function*(
          rt: ActiveRuntimeProcess,
          options: MaverickStartOptions
        ) {
          const createRes = yield* Effect.result(
            Effect.tryPromise({
              try: () =>
                requestControl<{ readonly state: RpcSessionState }>(rt, "POST", "/sessions", {
                  actorHandle: options.actorHandle,
                  actorRole: options.actorRole ?? "owner",
                  dbPath: options.dbPath,
                  workspaceCwd: options.workspaceCwd,
                  ...(options.matterId !== undefined ? { matterId: options.matterId } : {}),
                  ...(options.context?.assignmentId !== undefined ? { assignmentId: options.context.assignmentId } : {}),
                  ...(options.context?.workerId !== undefined ? { workerId: options.context.workerId } : {}),
                  ...(options.context?.profileId !== undefined ? { profileId: options.context.profileId } : {}),
                  ...(options.agentDir !== undefined ? { agentDir: options.agentDir } : {}),
                  ...(options.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {}),
                  ...(options.sessionId !== undefined ? { sessionId: options.sessionId } : {}),
                  ...(options.noExtensions !== undefined ? { noExtensions: options.noExtensions } : {}),
                  ...(options.noSession !== undefined ? { noSession: options.noSession } : {}),
                  ...(options.mcpExposure !== undefined ? { mcpExposure: options.mcpExposure } : {}),
                  ...(options.mcpServerUrl !== undefined ? { mcpServerUrl: options.mcpServerUrl } : {}),
                  ...(rt.mcpToken
                    ? {
                        mcpServerHeaders: {
                          Authorization: `Bearer ${rt.mcpToken}`,
                          "x-mvryks-assignment": rt.assignmentId
                        }
                      }
                    : {}),
                  ...(options.assembledContext !== undefined ? { assembledContext: options.assembledContext } : {}),
                  ...(options.context?.capabilities !== undefined
                    ? { allowedCapabilities: options.context.capabilities }
                    : {}),
                  ...(options.sdkDocsDir !== undefined ? { sdkDocsDir: options.sdkDocsDir } : {}),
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
            markDegraded(createRes.failure.detail, rt)
            return yield* createRes.failure
          }
          if (createRes.success.sessionId) {
            sessionOwners.set(createRes.success.sessionId, {
              assignmentId: rt.assignmentId,
              actorId: rt.actorId
            })
          }
          return createRes.success
        })

        const startSession = Effect.fn("MaverickSupervisor.startSession")(function*(options: MaverickStartOptions) {
          yield* Effect.ignore(stopRuntime)

          actorHandle = options.actorHandle
          matterId = options.matterId ?? null
          workspaceCwd = options.workspaceCwd
          activeAgentDir = options.agentDir ?? null
          lastError = null

          const spawnRes = yield* Effect.result(spawnRuntimeProcess(options))
          if (Result.isFailure(spawnRes)) {
            status = "degraded"
            lastError = spawnRes.failure.detail
            return yield* spawnRes.failure
          }
          const rt = spawnRes.success
          workers.set(rt.assignmentId, rt)
          activeRuntime = rt
          primaryAssignmentId = rt.assignmentId

          const sessionState = yield* startSessionForProcess(rt, options)
          status = "running"
          return sessionState
        })

        const buildWorkerSnapshot = (rt: ActiveRuntimeProcess, session: RpcSessionState | null): ManagedWorkerSnapshot => ({
          assignmentId: rt.assignmentId,
          workerId: rt.workerId,
          profileId: rt.profileId,
          actorId: rt.actorId,
          actorHandle: rt.actorHandle,
          matterIds: rt.matterIds,
          workspaceCwd: rt.workspaceCwd,
          workerSid: rt.handle.workerSid,
          pid: rt.handle.pid ?? null,
          osIsolated: rt.handle.osIsolated,
          status: rt.status,
          lastError: rt.lastError,
          session
        })

        const startWorker = Effect.fn("MaverickSupervisor.startWorker")(function*(options: MaverickStartOptions) {
          const targetAssignmentId = options.context?.assignmentId
          if (targetAssignmentId) {
            const existing = workers.get(targetAssignmentId)
            if (existing) {
              yield* Effect.ignore(stopSingleWorker(existing))
            }
          }

          const rt = yield* spawnRuntimeProcess(options)
          workers.set(rt.assignmentId, rt)
          if (!activeRuntime) {
            activeRuntime = rt
            primaryAssignmentId = rt.assignmentId
            actorHandle = options.actorHandle
            matterId = options.matterId ?? options.context?.matterIds[0] ?? null
            workspaceCwd = options.workspaceCwd
            activeAgentDir = options.agentDir ?? null
            status = "running"
            lastError = null
          }

          const sessionState = yield* startSessionForProcess(rt, options)
          return buildWorkerSnapshot(rt, sessionState)
        })

        const stopWorker = Effect.fn("MaverickSupervisor.stopWorker")(function*(assignmentId: string) {
          const rt = workers.get(assignmentId)
          if (!rt) {
            return yield* new NotFound({ entity: "WorkerAssignment", id: assignmentId })
          }
          yield* stopSingleWorker(rt)
          if (workers.size === 0 && !activeRuntime) {
            status = "stopped"
            actorHandle = null
            matterId = null
            workspaceCwd = null
          }
          return { stopped: true, assignmentId }
        })

        const getWorkerState = (rt: ActiveRuntimeProcess) =>
          Effect.tryPromise({
            try: async () => {
              const res = await fetch(`${rt.baseUrl}/health`, {
                headers: { Authorization: `Bearer ${rt.token}` }
              })
              const json = (await res.json()) as { readonly ok: boolean; readonly session: RpcSessionState | null }
              return res.ok ? json.session : null
            },
            catch: mapRuntimeError("MaverickSupervisor.getWorkerState")
          })

        const listWorkers = Effect.gen(function*() {
          const snapshots: Array<ManagedWorkerSnapshot> = []
          for (const rt of workers.values()) {
            const sessRes = yield* Effect.result(getWorkerState(rt))
            snapshots.push(buildWorkerSnapshot(rt, Result.isSuccess(sessRes) ? sessRes.success : null))
          }
          return snapshots
        })

        const getWorkerStatus = Effect.fn("MaverickSupervisor.getWorkerStatus")(function*(assignmentId: string) {
          const rt = workers.get(assignmentId)
          if (!rt) {
            return yield* new NotFound({ entity: "WorkerAssignment", id: assignmentId })
          }
          const sessRes = yield* Effect.result(getWorkerState(rt))
          return buildWorkerSnapshot(rt, Result.isSuccess(sessRes) ? sessRes.success : null)
        })

        const requireRuntime = (assignmentId?: string) =>
          Effect.gen(function*() {
            const rt = assignmentId
              ? workers.get(assignmentId)
              : activeRuntime ?? (primaryAssignmentId ? workers.get(primaryAssignmentId) : undefined)
            if (!rt) {
              return yield* new StorageError({
                operation: "MaverickSupervisor",
                detail: lastError
                  ? `Maverick runtime is degraded: ${lastError}`
                  : "Maverick runtime is not started"
              })
            }
            return rt
          })

        const callRuntime = <T>(
          operation: string,
          method: string,
          pathname: string,
          body?: unknown,
          assignmentId?: string
        ): Effect.Effect<T, StorageError> =>
          Effect.gen(function*() {
            const rt = yield* requireRuntime(assignmentId)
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
                markDegraded(detail, rt)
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
          body?: unknown,
          assignmentId?: string
        ): Effect.Effect<T, NotFound | StorageError> =>
          Effect.gen(function*() {
            const rt = yield* requireRuntime(assignmentId)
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
          readonly assignmentId?: string
          readonly sessionId?: string
          readonly prompt: string
          readonly streamingBehavior?: "steer" | "followUp"
          readonly wait?: boolean
        }) {
          const targetRt = yield* requireRuntime(options.assignmentId)
          const target = options.sessionId?.trim() || "current"
          const run = yield* callRuntime<AgentRunRecord>(
            "MaverickSupervisor.submitRun",
            "POST",
            `/sessions/${encodeURIComponent(target)}/runs`,
            {
              prompt: options.prompt,
              ...(options.streamingBehavior !== undefined ? { streamingBehavior: options.streamingBehavior } : {}),
              ...(options.wait !== undefined ? { wait: options.wait } : {})
            },
            targetRt.assignmentId
          )
          runsById.set(run.runId, {
            assignmentId: targetRt.assignmentId,
            actorId: targetRt.actorId,
            sessionId: run.sessionId
          })
          if (run.sessionId) {
            sessionOwners.set(run.sessionId, {
              assignmentId: targetRt.assignmentId,
              actorId: targetRt.actorId
            })
          }
          return run
        })

        const prompt = Effect.fn("MaverickSupervisor.prompt")(function*(message: string) {
          const run = yield* submitRun({ prompt: message, wait: true })
          return run.status
        })

        const updateWorkerContext = Effect.fn("MaverickSupervisor.updateWorkerContext")(function*(
          assignmentId: string,
          assembledContext: AssembledContext
        ) {
          const rt = workers.get(assignmentId)
          if (!rt) return yield* new NotFound({ entity: "WorkerAssignment", id: assignmentId })
          const res = yield* Effect.tryPromise({
            try: () =>
              requestControl<{ readonly updated: boolean }>(rt, "POST", "/sessions/current/context", {
                assembledContext
              }),
            catch: mapRuntimeError("MaverickSupervisor.updateWorkerContext")
          })
          if (!res.json.ok) {
            return yield* new StorageError({
              operation: "MaverickSupervisor.updateWorkerContext",
              detail: res.json.error?.reason || `POST /sessions/current/context failed (${res.status})`
            })
          }
          return { updated: true as const }
        })

        const getRunStatus = Effect.fn("MaverickSupervisor.getRunStatus")(function*(runId: string) {
          const known = runsById.get(runId)
          return yield* callRuntimeOrNotFound<AgentRunRecord>(
            "MaverickSupervisor.getRunStatus",
            "AgentRun",
            runId,
            "GET",
            `/runs/${encodeURIComponent(runId)}`,
            undefined,
            known?.assignmentId
          )
        })

        const abortRun = Effect.fn("MaverickSupervisor.abortRun")(function*(runId: string) {
          const known = runsById.get(runId)
          return yield* callRuntimeOrNotFound<AgentRunRecord>(
            "MaverickSupervisor.abortRun",
            "AgentRun",
            runId,
            "POST",
            `/runs/${encodeURIComponent(runId)}/abort`,
            undefined,
            known?.assignmentId
          )
        })

        const steer = Effect.fn("MaverickSupervisor.steer")(function*(message: string, sessionId?: string) {
          const target = sessionId?.trim() || "current"
          const owner = sessionId?.trim() ? sessionOwners.get(sessionId.trim()) : undefined
          return yield* callRuntime<{ readonly disposition: string }>(
            "MaverickSupervisor.steer",
            "POST",
            `/sessions/${encodeURIComponent(target)}/steer`,
            { message },
            owner?.assignmentId
          )
        })

        const followUp = Effect.fn("MaverickSupervisor.followUp")(function*(message: string, sessionId?: string) {
          const target = sessionId?.trim() || "current"
          const owner = sessionId?.trim() ? sessionOwners.get(sessionId.trim()) : undefined
          return yield* callRuntime<{ readonly disposition: string }>(
            "MaverickSupervisor.followUp",
            "POST",
            `/sessions/${encodeURIComponent(target)}/follow-up`,
            { message },
            owner?.assignmentId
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
          const owner = sessionOwners.get(sessionId)
          return yield* callRuntimeOrNotFound<{ readonly disposed: boolean; readonly sessionId: string }>(
            "MaverickSupervisor.disposeSession",
            "AgentSession",
            sessionId,
            "DELETE",
            `/sessions/${encodeURIComponent(sessionId)}`,
            undefined,
            owner?.assignmentId
          )
        })

        const getState = Effect.gen(function*() {
          const rt = yield* requireRuntime()
          const health = yield* Effect.tryPromise({
            try: async () => {
              const res = await fetch(`${rt.baseUrl}/health`, {
                headers: { Authorization: `Bearer ${rt.token}` }
              })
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
            const effectiveAgentDir = options.agentDir ?? activeAgentDir ?? undefined
            const { cwd, sessionDir, sessionsRoot } = resolveSessionDirs(
              options.cwd ?? workspaceCwd ?? undefined,
              effectiveAgentDir
            )
            const allowedRoots = [
              ...(sessionsRoot ? [sessionsRoot] : []),
              ...(sessionDir ? [sessionDir] : []),
              ...Array.from(workers.values())
                .map((rt) => (rt.agentDir ? path.join(path.resolve(rt.agentDir), "sessions") : null))
                .filter((v): v is string => v !== null)
            ]
            if (allowedRoots.length === 0) {
              allowedRoots.push(resolveDefaultAgentSessionsRoot())
            }
            if (key && (key.endsWith(".jsonl") || key.includes("/") || key.includes("\\") || key.includes(".."))) {
              const candidatePath = path.resolve(cwd, key)
              const contained = allowedRoots.some((root) => isPathInsideRoot(candidatePath, root))
              if (!contained) {
                return yield* new StorageError({
                  operation: "MaverickSupervisor.resolveSessionFile",
                  detail: `Session path "${options.sessionIdOrPath}" escapes allowed agent sessions directory`
                })
              }
              if (!fs.existsSync(candidatePath) || !candidatePath.endsWith(".jsonl")) {
                return yield* new NotFound({ entity: "AgentSession", id: options.sessionIdOrPath })
              }
              return canonicalizeExistingOrParent(candidatePath)
            }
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

        const getWorkerOwner = (assignmentId: string) =>
          Effect.sync(() => {
            const rt = workers.get(assignmentId)
            if (!rt) return null
            return {
              assignmentId: rt.assignmentId,
              actorId: rt.actorId,
              actorHandle: rt.actorHandle,
              matterIds: rt.matterIds
            }
          })

        const getRunOwner = (runId: string) =>
          Effect.sync(() => runsById.get(runId) ?? null)

        const getSessionOwner = (sessionId: string) =>
          Effect.sync(() => sessionOwners.get(sessionId) ?? null)

        const getActiveWorkerOwner = Effect.sync(() => {
          const rt = activeRuntime ?? (primaryAssignmentId ? workers.get(primaryAssignmentId) : undefined)
          return rt ? { assignmentId: rt.assignmentId, actorId: rt.actorId } : null
        })

        const isAssignmentOwnedBySync = (assignmentId: string, actorId: string): boolean => {
          const rt = workers.get(assignmentId)
          if (rt) return rt.actorId === actorId
          return knownAssignmentOwners.get(assignmentId) === actorId
        }

        const subscribe = (listener: RpcEventListener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        }

        return MaverickSupervisor.of({
          startSession,
          startWorker,
          stopWorker,
          listWorkers,
          getWorkerStatus,
          getWorkerOwner,
          getRunOwner,
          getSessionOwner,
          getActiveWorkerOwner,
          isAssignmentOwnedBySync,
          prompt,
          submitRun,
          updateWorkerContext,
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
