import { spawn, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import * as path from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import type { TrustedAssignmentContext, WorkerWorkspaceLayout } from "../domain/assignment.ts"
import { resolveEnforceOsIsolation } from "../domain/assignmentPolicy.ts"
import { NotFound, StorageError } from "../domain/errors.ts"
import { fetchRuntimeHealth, parseRuntimeEventJson, type RuntimeEndpointTarget } from "../runtime/client.ts"
import type { RuntimeEvent, RuntimeSessionState } from "../runtime/contract.ts"
import type { RuntimeAssembledContext } from "../runtime/contract.ts"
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
  readonly context: TrustedAssignmentContext
  readonly layout?: WorkerWorkspaceLayout
  readonly allowedEgressHosts?: ReadonlyArray<string>
  readonly enforceOsIsolation?: boolean
  readonly mcpServerUrl?: string
  readonly mcpServerHeaders?: Record<string, string>
  readonly denyPaths?: ReadonlyArray<string>
  readonly assembledContext?: RuntimeAssembledContext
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
  readonly session: RuntimeSessionState | null
}

export type MaverickHealthStatus = "stopped" | "running" | "degraded"

export interface MaverickSupervisorStatus {
  readonly status: MaverickHealthStatus
  readonly actorHandle: string | null
  readonly matterId: string | null
  readonly workspaceCwd: string | null
  readonly lastError: string | null
  readonly session: RuntimeSessionState | null
}

export type RuntimeEventListener = (event: RuntimeEvent) => void

export interface WorkerTarget extends RuntimeEndpointTarget {
  readonly assignmentId: string
  readonly actorId: string
  readonly actorHandle: string
  readonly matterIds: ReadonlyArray<string>
  readonly workspaceCwd: string
  readonly agentDir: string | null
}

export interface SpawnedWorker {
  readonly snapshot: ManagedWorkerSnapshot
  readonly target: WorkerTarget
  readonly mcpToken: string | null
}

export interface WorkerTokenPort {
  readonly issueWorkerToken: (input: {
    readonly assignmentId: string
    readonly workerId: string
    readonly profileId: string
    readonly actorHandle: string
  }) => Effect.Effect<{ readonly token: string; readonly actor: { readonly userId: string } }, StorageError>
  readonly revokeWorkerTokensForAssignment: (assignmentId: string) => Effect.Effect<void, StorageError>
  readonly revokeAllWorkerTokens: Effect.Effect<void, StorageError>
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

interface UtilityRuntimeProcess {
  readonly proc: ChildProcess
  readonly baseUrl: string
  readonly token: string
  readonly agentDir: string | null
  readonly sharedAgentDir: string | null
  exited: boolean
}

const mapRuntimeError =
  (operation: string) =>
  (cause: unknown): StorageError =>
    new StorageError({
      operation,
      detail: cause instanceof Error ? cause.message : String(cause)
    })

const makeSseAbort = () => new AbortController()

const buildWorkerSnapshot = (rt: ActiveRuntimeProcess, session: RuntimeSessionState | null): ManagedWorkerSnapshot => ({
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

const toWorkerTarget = (rt: ActiveRuntimeProcess): WorkerTarget => ({
  assignmentId: rt.assignmentId,
  actorId: rt.actorId,
  actorHandle: rt.actorHandle,
  matterIds: rt.matterIds,
  workspaceCwd: rt.workspaceCwd,
  agentDir: rt.agentDir,
  baseUrl: rt.baseUrl,
  token: rt.token
})

export class MaverickProcessManager extends Context.Service<
  MaverickProcessManager,
  {
    readonly setDefaultMcpServerUrl: (url: string) => void
    readonly getDefaultMcpServerUrl: () => string | undefined
    readonly spawnWorker: (options: MaverickStartOptions) => Effect.Effect<SpawnedWorker, StorageError>
    readonly stopWorker: (
      assignmentId: string
    ) => Effect.Effect<{ readonly stopped: boolean; readonly assignmentId: string }, NotFound | StorageError>
    readonly listWorkers: Effect.Effect<ReadonlyArray<ManagedWorkerSnapshot>>
    readonly getWorkerStatus: (assignmentId: string) => Effect.Effect<ManagedWorkerSnapshot, NotFound>
    readonly getWorkerTarget: (assignmentId: string) => Effect.Effect<WorkerTarget, StorageError>
    readonly getPrimaryWorkerTarget: Effect.Effect<WorkerTarget, StorageError>
    readonly getUtilityTarget: (options?: {
      readonly agentDir?: string
      readonly sharedAgentDir?: string
    }) => Effect.Effect<RuntimeEndpointTarget, StorageError>
    readonly getWorkerOwner: (assignmentId: string) => Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
      readonly actorHandle: string
      readonly matterIds: ReadonlyArray<string>
    } | null>
    readonly getActiveWorkerOwner: Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
    } | null>
    readonly isAssignmentOwnedBySync: (assignmentId: string, actorId: string) => boolean
    readonly getActiveRunId: (assignmentId: string) => string | null
    readonly setActiveRunId: (assignmentId: string, runId: string) => void
    readonly getState: Effect.Effect<RuntimeSessionState, StorageError>
    readonly getSupervisorStatus: Effect.Effect<MaverickSupervisorStatus>
    readonly emitRuntimeEvent: (event: RuntimeEvent) => void
    readonly subscribe: (listener: RuntimeEventListener) => () => void
    readonly stop: Effect.Effect<void, StorageError>
  }
>()("mvryks/MaverickProcessManager") {
  static readonly layer = (
    runtimeBinPath?: string,
    workerTokenPort?: WorkerTokenPort
  ): Layer.Layer<MaverickProcessManager> =>
    Layer.effect(
      MaverickProcessManager,
      Effect.gen(function*() {
        const isoOpt = yield* Effect.serviceOption(WorkerIsolationProvider)
        const isolation = Option.isSome(isoOpt) ? isoOpt.value : makeWorkerIsolationProvider()

        const workers = new Map<string, ActiveRuntimeProcess>()
        const activeRunIdByAssignment = new Map<string, string>()
        const knownAssignmentOwners = new Map<string, string>()

        let defaultMcpServerUrl: string | undefined
        let primaryAssignmentId: string | null = null
        let activeRuntime: ActiveRuntimeProcess | null = null
        let status: MaverickHealthStatus = "stopped"
        let actorHandle: string | null = null
        let matterId: string | null = null
        let workspaceCwd: string | null = null
        let lastError: string | null = null
        const listeners = new Set<RuntimeEventListener>()

        let utilityRuntime: UtilityRuntimeProcess | null = null
        let utilityStarting: Promise<UtilityRuntimeProcess> | null = null

        const resolveRuntimeBinPath = () =>
          runtimeBinPath ?? path.join(resolveMaverickRuntimeRoot(), "dist", "bin.js")

        const emitRuntimeEvent = (event: RuntimeEvent) => {
          if (event.type === "run_status" && event.assignmentId) {
            if (event.data.status === "running" || event.data.status === "paused") {
              activeRunIdByAssignment.set(event.assignmentId, event.runId)
            } else if (activeRunIdByAssignment.get(event.assignmentId) === event.runId) {
              activeRunIdByAssignment.delete(event.assignmentId)
            }
          }
          for (const listener of listeners) {
            listener(event)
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

        const stopUtilityRuntime = async (): Promise<void> => {
          const current = utilityRuntime
          utilityRuntime = null
          if (!current) return
          current.exited = true
          try {
            await fetch(`${current.baseUrl}/shutdown`, {
              method: "POST",
              headers: { Authorization: `Bearer ${current.token}` },
              signal: AbortSignal.timeout(1500)
            })
          } catch {
            // ignore shutdown error
          }
          if (!current.proc.killed) {
            current.proc.kill()
          }
        }

        const startUtilityProcess = (opts?: {
          readonly agentDir?: string | undefined
          readonly sharedAgentDir?: string | undefined
        }): Promise<UtilityRuntimeProcess> =>
          new Promise((resolveStart, rejectStart) => {
            const binPath = resolveRuntimeBinPath()
            const controlToken = randomBytes(24).toString("hex")
            const normalizedAgentDir = opts?.agentDir ? path.resolve(opts.agentDir) : null
            const normalizedSharedDir = opts?.sharedAgentDir ? path.resolve(opts.sharedAgentDir) : null
            const env: NodeJS.ProcessEnv = {
              ...process.env,
              MAVERICK_CONTROL_PORT: "0",
              MAVERICK_CONTROL_TOKEN: controlToken,
              MAVERICK_ALLOW_CREDENTIAL_WRITE: "1",
              ...(normalizedAgentDir ? { MAVERICK_CODING_AGENT_DIR: normalizedAgentDir } : {}),
              ...(normalizedSharedDir ? { MAVERICK_SHARED_AGENT_DIR: normalizedSharedDir } : {})
            }
            const proc = spawn(process.execPath, [binPath], {
              env,
              stdio: ["ignore", "pipe", "pipe"]
            })

            let stdoutBuf = ""
            let stderrBuf = ""
            let settled = false
            const timer = setTimeout(() => {
              if (settled) return
              settled = true
              proc.kill()
              rejectStart(new Error(`Timed out starting utility maverick-runtime. stderr: ${stderrBuf}`))
            }, 15_000)

            proc.stderr?.on("data", (chunk) => {
              stderrBuf += String(chunk)
              if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000)
            })

            proc.stdout?.on("data", (chunk) => {
              stdoutBuf += String(chunk)
              const lines = stdoutBuf.split(/\r?\n/)
              stdoutBuf = lines.pop() ?? ""
              for (const line of lines) {
                const trimmed = line.trim()
                if (!trimmed) continue
                try {
                  const msg = JSON.parse(trimmed) as { readonly type?: string; readonly baseUrl?: string }
                  if (msg.type === "maverick_control_ready" && typeof msg.baseUrl === "string") {
                    if (settled) return
                    settled = true
                    clearTimeout(timer)
                    const instance: UtilityRuntimeProcess = {
                      proc,
                      baseUrl: msg.baseUrl,
                      token: controlToken,
                      agentDir: normalizedAgentDir,
                      sharedAgentDir: normalizedSharedDir,
                      exited: false
                    }
                    proc.once("exit", () => {
                      instance.exited = true
                      if (utilityRuntime === instance) {
                        utilityRuntime = null
                      }
                    })
                    resolveStart(instance)
                  }
                } catch {
                  // ignore non-json lines
                }
              }
            })

            proc.once("error", (err) => {
              if (settled) return
              settled = true
              clearTimeout(timer)
              rejectStart(err)
            })

            proc.once("exit", (code, signal) => {
              if (settled) return
              settled = true
              clearTimeout(timer)
              rejectStart(
                new Error(`Utility maverick-runtime exited during startup (code=${code}, signal=${signal}): ${stderrBuf}`)
              )
            })
          })

        const getUtilityTarget = (opts?: {
          readonly agentDir?: string | undefined
          readonly sharedAgentDir?: string | undefined
        }): Effect.Effect<RuntimeEndpointTarget, StorageError> =>
          Effect.tryPromise({
            try: async () => {
              if (utilityStarting) {
                await utilityStarting.catch(() => undefined)
              }
              const wantAgent = opts?.agentDir ? path.resolve(opts.agentDir) : null
              const wantShared = opts?.sharedAgentDir ? path.resolve(opts.sharedAgentDir) : null
              if (
                utilityRuntime &&
                !utilityRuntime.exited &&
                (wantAgent === null || utilityRuntime.agentDir === wantAgent) &&
                (wantShared === null || utilityRuntime.sharedAgentDir === wantShared)
              ) {
                return { baseUrl: utilityRuntime.baseUrl, token: utilityRuntime.token }
              }
              if (utilityRuntime) {
                await stopUtilityRuntime()
              }
              utilityStarting = startUtilityProcess(opts)
              try {
                utilityRuntime = await utilityStarting
                return { baseUrl: utilityRuntime.baseUrl, token: utilityRuntime.token }
              } finally {
                utilityStarting = null
              }
            },
            catch: mapRuntimeError("MaverickProcessManager.ensureUtilityRuntime")
          })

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
                    const decoded = parseRuntimeEventJson(raw)
                    if (decoded) {
                      emitRuntimeEvent({
                        ...decoded,
                        assignmentId: decoded.assignmentId ?? rt.assignmentId
                      })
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

        const spawnRuntimeProcess = Effect.fn("MaverickProcessManager.spawnRuntimeProcess")(function*(
          options: MaverickStartOptions
        ) {
          const binPath = resolveRuntimeBinPath()
          const controlToken = randomBytes(24).toString("hex")
          const assignmentId = options.context.assignmentId
          const workerId = options.context.workerId
          const profileId = options.context.profileId
          const workerSid = deriveWorkerSid(workerId)
          const matterIds = options.context.matterIds
          const effectiveMcpUrl = options.mcpServerUrl ?? defaultMcpServerUrl
          const enforceOsIsolation = resolveEnforceOsIsolation({
            requested: options.enforceOsIsolation ?? (options.layout !== undefined),
            allowUnsandboxed: process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS === "1"
          })

          const effectiveLayout = options.layout ?? {
            workspaceId: options.context.workspaceId,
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

          const issuedWorker = workerTokenPort
            ? yield* workerTokenPort.issueWorkerToken({
                assignmentId,
                workerId,
                profileId,
                actorHandle: options.actorHandle
              })
            : null
          const workerActorId = issuedWorker?.actor.userId ?? options.context.actorId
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
                  context: options.context,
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
                      : new StorageError({ operation: "MaverickProcessManager.prepareWorkspaceAcls", detail: err.reason })
                  )
                )
            )
            if (Result.isFailure(aclRes)) {
              if (workerTokenPort !== undefined) {
                yield* Effect.ignore(workerTokenPort.revokeWorkerTokensForAssignment(assignmentId))
              }
              return yield* aclRes.failure
            }
          }

          const envOverrides: Record<string, string> = {
            MAVERICK_CONTROL_PORT: "0",
            MAVERICK_CONTROL_TOKEN: controlToken,
            MAVERICK_ALLOW_CREDENTIAL_WRITE: "0",
            ...(options.agentDir ? { MAVERICK_CODING_AGENT_DIR: options.agentDir } : {}),
            ...(options.sharedAgentDir ? { MAVERICK_SHARED_AGENT_DIR: options.sharedAgentDir } : {}),
            ...(effectiveMcpUrl ? { MVRYKS_MCP_URL: effectiveMcpUrl } : {}),
            ...(effectiveMcpUrl
              ? { MVRYKS_ALLOWED_LOOPBACK_PORTS: new URL(effectiveMcpUrl).port || "80" }
              : process.env.MVRYKS_MCP_URL
                ? { MVRYKS_ALLOWED_LOOPBACK_PORTS: new URL(process.env.MVRYKS_MCP_URL).port || "80" }
                : {}),
            ...(workerMcpToken ? { MVRYKS_MCP_TOKEN: workerMcpToken } : {})
          }

          const spawnRes = yield* Effect.result(
            isolation
              .spawnIsolatedWorker({
                context: options.context,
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
                    : new StorageError({ operation: "MaverickProcessManager.spawnIsolatedWorker", detail: err.reason })
                )
              )
          )
          if (Result.isFailure(spawnRes)) {
            if (workerTokenPort !== undefined) {
              yield* Effect.ignore(workerTokenPort.revokeWorkerTokensForAssignment(assignmentId))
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
              catch: mapRuntimeError("MaverickProcessManager.spawn")
            })
          )
          if (Result.isFailure(readyRes)) {
            if (workerTokenPort !== undefined) {
              yield* Effect.ignore(workerTokenPort.revokeWorkerTokensForAssignment(assignmentId))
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
            if (workerTokenPort !== undefined) {
              yield* Effect.ignore(workerTokenPort.revokeWorkerTokensForAssignment(rt.assignmentId))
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
              catch: mapRuntimeError("MaverickProcessManager.stopWorker")
            })
          })

        const stopProcesses = Effect.gen(function*() {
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
          yield* Effect.ignore(Effect.promise(() => stopUtilityRuntime()))
          if (workerTokenPort !== undefined) {
            yield* Effect.ignore(workerTokenPort.revokeAllWorkerTokens)
          }
        })

        yield* Effect.addFinalizer(() => Effect.ignore(stopProcesses))

        const spawnWorker = Effect.fn("MaverickProcessManager.spawnWorker")(function*(options: MaverickStartOptions) {
          const existing = workers.get(options.context.assignmentId)
          if (existing) {
            yield* Effect.ignore(stopSingleWorker(existing))
          }

          const rt = yield* spawnRuntimeProcess(options)
          workers.set(rt.assignmentId, rt)
          if (!activeRuntime) {
            activeRuntime = rt
            primaryAssignmentId = rt.assignmentId
            actorHandle = options.actorHandle
            matterId = options.matterId ?? options.context.matterIds[0] ?? null
            workspaceCwd = options.workspaceCwd
            status = "running"
            lastError = null
          }
          return {
            snapshot: buildWorkerSnapshot(rt, null),
            target: toWorkerTarget(rt),
            mcpToken: rt.mcpToken
          } satisfies SpawnedWorker
        })

        const stopWorker = Effect.fn("MaverickProcessManager.stopWorker")(function*(assignmentId: string) {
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
          fetchRuntimeHealth(rt).pipe(Effect.map((h) => h.session))

        const listWorkers = Effect.gen(function*() {
          const snapshots: Array<ManagedWorkerSnapshot> = []
          for (const rt of workers.values()) {
            const sessRes = yield* Effect.result(getWorkerState(rt))
            snapshots.push(buildWorkerSnapshot(rt, Result.isSuccess(sessRes) ? sessRes.success : null))
          }
          return snapshots
        })

        const getWorkerStatus = Effect.fn("MaverickProcessManager.getWorkerStatus")(function*(assignmentId: string) {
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
                operation: "MaverickProcessManager",
                detail: lastError
                  ? `Maverick runtime is degraded: ${lastError}`
                  : "Maverick runtime is not started"
              })
            }
            return rt
          })

        const getWorkerTarget = Effect.fn("MaverickProcessManager.getWorkerTarget")(function*(assignmentId: string) {
          const rt = yield* requireRuntime(assignmentId)
          return toWorkerTarget(rt)
        })

        const getPrimaryWorkerTarget = Effect.gen(function*() {
          const rt = yield* requireRuntime()
          return toWorkerTarget(rt)
        })

        const getState = Effect.gen(function*() {
          const rt = yield* requireRuntime()
          const health = yield* fetchRuntimeHealth(rt)
          if (!health.session) {
            return yield* new StorageError({
              operation: "MaverickProcessManager.getState",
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

        const getActiveWorkerOwner = Effect.sync(() => {
          const rt = activeRuntime ?? (primaryAssignmentId ? workers.get(primaryAssignmentId) : undefined)
          return rt ? { assignmentId: rt.assignmentId, actorId: rt.actorId } : null
        })

        const isAssignmentOwnedBySync = (assignmentId: string, actorId: string): boolean => {
          const rt = workers.get(assignmentId)
          if (rt) return rt.actorId === actorId
          return knownAssignmentOwners.get(assignmentId) === actorId
        }

        const subscribe = (listener: RuntimeEventListener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        }

        return MaverickProcessManager.of({
          setDefaultMcpServerUrl: (url: string) => {
            defaultMcpServerUrl = url
          },
          getDefaultMcpServerUrl: () => defaultMcpServerUrl,
          spawnWorker,
          stopWorker,
          listWorkers,
          getWorkerStatus,
          getWorkerTarget,
          getPrimaryWorkerTarget,
          getUtilityTarget,
          getWorkerOwner,
          getActiveWorkerOwner,
          isAssignmentOwnedBySync,
          getActiveRunId: (assignmentId: string) => activeRunIdByAssignment.get(assignmentId) ?? null,
          setActiveRunId: (assignmentId: string, runId: string) => {
            activeRunIdByAssignment.set(assignmentId, runId)
          },
          getState,
          getSupervisorStatus,
          emitRuntimeEvent,
          subscribe,
          stop: stopProcesses
        })
      })
    )
}

