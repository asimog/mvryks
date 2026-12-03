import { spawn, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import * as path from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as SqlClient from "effect/sql/SqlClient"
import type { TrustedAssignmentContext, WorkerWorkspaceLayout } from "../domain/assignment.ts"
import { resolveEnforceOsIsolation } from "../domain/assignmentPolicy.ts"
import { NotFound, StorageError } from "../domain/errors.ts"
import {
  fetchRuntimeHealth,
  parseRuntimeEventJson,
  requestRuntimeData,
  requestRuntimeDataOrNotFound,
  type RuntimeEndpointTarget
} from "../runtime/client.ts"
import {
  RuntimeAbortSessionResponseSchema,
  RuntimeCreateSessionRequestSchema,
  RuntimeCreateSessionResponseSchema,
  RuntimeCredentialsListResponseSchema,
  RuntimeDispositionResponseSchema,
  RuntimeDisposeSessionResponseSchema,
  RuntimeExpandToolsRequestSchema,
  RuntimeExpandToolsResponseSchema,
  RuntimeForkSessionRequestSchema,
  RuntimeForkSessionResponseSchema,
  RuntimeMessageRequestSchema,
  RuntimeNewSessionResponseSchema,
  RuntimeRemoveCredentialResponseSchema,
  RuntimeRunRecordSchema,
  RuntimeSessionDetailSchema,
  RuntimeSessionListResponseSchema,
  RuntimeSetCredentialRequestSchema,
  RuntimeSetCredentialResponseSchema,
  RuntimeSubmitRunRequestSchema,
  RuntimeUpdateContextRequestSchema,
  RuntimeUpdateContextResponseSchema,
  type RuntimeCredentialSummary,
  type RuntimeCredentialsListResponse,
  type RuntimeEvent,
  type RuntimeRunRecord,
  type RuntimeRunStatusValue,
  type RuntimeSessionState
} from "../runtime/contract.ts"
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
  readonly context: TrustedAssignmentContext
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

export type AgentRunStatusValue = RuntimeRunStatusValue
export type AgentRunRecord = RuntimeRunRecord
export type RuntimeEventListener = (event: RuntimeEvent) => void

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
  readonly header: unknown
  readonly entries: ReadonlyArray<unknown>
}

export interface AgentSessionForkResult {
  readonly sourceSessionId: string
  readonly id: string
  readonly sessionFile: string | null
  readonly cwd: string
}

export interface ProviderCredentialListResult {
  readonly sharedAgentDir: string
  readonly credentials: ReadonlyArray<RuntimeCredentialSummary>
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

const toRuntimeAssembledContext = (assembled: AssembledContext | undefined) =>
  assembled
    ? {
        profileId: assembled.profileId,
        instructions: assembled.instructions,
        skills: [...assembled.skills],
        promptSections: assembled.promptSections,
        clarifications: assembled.clarifications.map((c) => ({
          question: c.question,
          reason: c.reason
        })),
        allowedCapabilities: [...assembled.allowedCapabilities],
        recommendedCapabilities: [...assembled.recommendedCapabilities],
        activeCapabilities: [...assembled.activeCapabilities]
      }
    : undefined

export class MaverickSupervisor extends Context.Service<
  MaverickSupervisor,
  {
    readonly setDefaultMcpServerUrl: (url: string) => void
    readonly getDefaultMcpServerUrl: () => string | undefined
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
    readonly expandWorkerTools: (options: {
      readonly assignmentId: string
      readonly capabilities: ReadonlyArray<string>
      readonly reason?: string
    }) => Effect.Effect<
      {
        readonly expanded: ReadonlyArray<string>
        readonly activeCapabilities: ReadonlyArray<string>
        readonly allowedCapabilities: ReadonlyArray<string>
        readonly activeTools: ReadonlyArray<string>
      },
      NotFound | StorageError
    >
    readonly getRunStatus: (runId: string) => Effect.Effect<AgentRunRecord, NotFound | StorageError>
    readonly pauseActiveRunForAssignment: (assignmentId: string) => Effect.Effect<string | null>
    readonly resumeAssignmentRun: (
      assignmentId: string,
      continuationPrompt: string,
      sessionId?: string
    ) => Effect.Effect<{ readonly resumed: boolean; readonly runId: string | null }>
    readonly abortRun: (runId: string) => Effect.Effect<AgentRunRecord, NotFound | StorageError>
    readonly steer: (message: string, sessionId?: string) => Effect.Effect<{ readonly disposition: string }, StorageError>
    readonly followUp: (message: string, sessionId?: string) => Effect.Effect<{ readonly disposition: string }, StorageError>
    readonly abort: Effect.Effect<void, StorageError>
    readonly newSession: Effect.Effect<boolean, StorageError>
    readonly disposeSession: (sessionId: string) => Effect.Effect<{ readonly disposed: boolean; readonly sessionId: string }, NotFound | StorageError>
    readonly getState: Effect.Effect<RuntimeSessionState, StorageError>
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
    readonly listProviderCredentials: (options?: {
      readonly sharedAgentDir?: string
    }) => Effect.Effect<ProviderCredentialListResult, StorageError>
    readonly setProviderCredential: (options: {
      readonly providerId: string
      readonly apiKey: string
      readonly sharedAgentDir?: string
    }) => Effect.Effect<{ readonly sharedAgentDir: string; readonly providerId: string; readonly configured: boolean }, StorageError>
    readonly removeProviderCredential: (options: {
      readonly providerId: string
      readonly sharedAgentDir?: string
    }) => Effect.Effect<{ readonly sharedAgentDir: string; readonly providerId: string; readonly removed: boolean }, StorageError>
    readonly emitRuntimeEvent: (event: RuntimeEvent) => void
    readonly stop: Effect.Effect<void, StorageError>
    readonly subscribe: (listener: RuntimeEventListener) => () => void
  }
>()("mvryks/MaverickSupervisor") {
  static readonly layer = (runtimeBinPath?: string): Layer.Layer<MaverickSupervisor> =>
    Layer.effect(
      MaverickSupervisor,
      Effect.gen(function*() {
        const isoOpt = yield* Effect.serviceOption(WorkerIsolationProvider)
        const isolation = Option.isSome(isoOpt) ? isoOpt.value : makeWorkerIsolationProvider()
        const authOpt = yield* Effect.serviceOption(AuthService)
        const sqlOpt = yield* Effect.serviceOption(SqlClient.SqlClient)

        const workers = new Map<string, ActiveRuntimeProcess>()
        const runsById = new Map<
          string,
          { readonly assignmentId: string; readonly actorId: string; readonly sessionId: string }
        >()
        const activeRunIdByAssignment = new Map<string, string>()
        const sessionOwners = new Map<string, { readonly assignmentId: string; readonly actorId: string }>()
        const knownAssignmentOwners = new Map<string, string>()

        const persistSessionOwner = (
          sessionId: string,
          assignmentId: string,
          actorId: string,
          cwd: string
        ): Effect.Effect<void> => {
          sessionOwners.set(sessionId, { assignmentId, actorId })
          if (Option.isNone(sqlOpt)) return Effect.void
          const now = new Date().toISOString()
          return sqlOpt.value`
            INSERT INTO agent_sessions (session_id, assignment_id, actor_id, workspace_cwd, created_at, updated_at)
            VALUES (${sessionId}, ${assignmentId}, ${actorId}, ${cwd}, ${now}, ${now})
            ON CONFLICT(session_id) DO UPDATE SET
              assignment_id = excluded.assignment_id,
              actor_id = excluded.actor_id,
              workspace_cwd = excluded.workspace_cwd,
              updated_at = excluded.updated_at
          `.pipe(Effect.ignore)
        }
        let defaultMcpServerUrl: string | undefined
        let primaryAssignmentId: string | null = null
        let activeRuntime: ActiveRuntimeProcess | null = null
        let status: MaverickHealthStatus = "stopped"
        let actorHandle: string | null = null
        let matterId: string | null = null
        let workspaceCwd: string | null = null
        let activeAgentDir: string | null = null
        let lastError: string | null = null
        const listeners = new Set<RuntimeEventListener>()

        // Lazy persistent utility sidecar (daemon-owned, never an isolated worker)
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

        const ensureUtilityRuntime = (opts?: {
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
            catch: mapRuntimeError("MaverickSupervisor.ensureUtilityRuntime")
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

        const spawnRuntimeProcess = Effect.fn("MaverickSupervisor.spawnRuntimeProcess")(function*(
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
          yield* Effect.ignore(Effect.promise(() => stopUtilityRuntime()))
          if (Option.isSome(authOpt)) {
            yield* Effect.ignore(authOpt.value.revokeAllWorkerTokens)
          }
        })

        yield* Effect.addFinalizer(() => Effect.ignore(stopRuntime))

        const startSessionForProcess = Effect.fn("MaverickSupervisor.startSessionForProcess")(function*(
          rt: ActiveRuntimeProcess,
          options: MaverickStartOptions
        ) {
          const effectiveMcpUrl = options.mcpServerUrl ?? defaultMcpServerUrl
          const runtimeAssembled = toRuntimeAssembledContext(options.assembledContext)
          const createRes = yield* Effect.result(
            requestRuntimeData({
              target: rt,
              operation: "MaverickSupervisor.startSession",
              method: "POST",
              path: "/sessions",
              requestSchema: RuntimeCreateSessionRequestSchema,
              responseSchema: RuntimeCreateSessionResponseSchema,
              body: {
                actorHandle: options.actorHandle,
                actorRole: options.actorRole ?? "owner",
                workspaceCwd: options.workspaceCwd,
                ...(options.matterId !== undefined ? { matterId: options.matterId } : {}),
                assignmentId: options.context.assignmentId,
                workerId: options.context.workerId,
                profileId: options.context.profileId,
                ...(options.agentDir !== undefined ? { agentDir: options.agentDir } : {}),
                ...(options.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {}),
                ...(options.sessionId !== undefined ? { sessionId: options.sessionId } : {}),
                ...(options.noExtensions !== undefined ? { noExtensions: options.noExtensions } : {}),
                ...(options.noSession !== undefined ? { noSession: options.noSession } : {}),
                ...(options.mcpExposure !== undefined ? { mcpExposure: options.mcpExposure } : {}),
                ...(effectiveMcpUrl !== undefined ? { mcpServerUrl: effectiveMcpUrl } : {}),
                ...(rt.mcpToken
                  ? {
                      mcpServerHeaders: {
                        Authorization: `Bearer ${rt.mcpToken}`
                      }
                    }
                  : {}),
                ...(runtimeAssembled !== undefined ? { assembledContext: runtimeAssembled } : {}),
                allowedCapabilities: [...(options.assembledContext?.allowedCapabilities ?? options.context.capabilities)],
                ...(options.assembledContext?.recommendedCapabilities !== undefined
                  ? { recommendedCapabilities: [...options.assembledContext.recommendedCapabilities] }
                  : {}),
                ...(options.sdkDocsDir !== undefined ? { sdkDocsDir: options.sdkDocsDir } : {}),
                replacePrimary: true
              }
            })
          )
          if (Result.isFailure(createRes)) {
            markDegraded(createRes.failure.detail, rt)
            return yield* createRes.failure
          }
          if (createRes.success.state.sessionId) {
            yield* persistSessionOwner(
              createRes.success.state.sessionId,
              rt.assignmentId,
              rt.actorId,
              rt.workspaceCwd
            )
          }
          return createRes.success.state
        })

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

        const startWorker = Effect.fn("MaverickSupervisor.startWorker")(function*(options: MaverickStartOptions) {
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
          fetchRuntimeHealth(rt).pipe(Effect.map((h) => h.session))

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

        const submitRun = Effect.fn("MaverickSupervisor.submitRun")(function*(options: {
          readonly assignmentId?: string
          readonly sessionId?: string
          readonly prompt: string
          readonly streamingBehavior?: "steer" | "followUp"
          readonly wait?: boolean
        }) {
          const targetRt = yield* requireRuntime(options.assignmentId)
          const target = options.sessionId?.trim() || "current"
          const run = yield* requestRuntimeData({
            target: targetRt,
            operation: "MaverickSupervisor.submitRun",
            method: "POST",
            path: `/sessions/${encodeURIComponent(target)}/runs`,
            requestSchema: RuntimeSubmitRunRequestSchema,
            responseSchema: RuntimeRunRecordSchema,
            body: {
              prompt: options.prompt,
              ...(options.streamingBehavior !== undefined ? { streamingBehavior: options.streamingBehavior } : {}),
              ...(options.wait !== undefined ? { wait: options.wait } : {})
            }
          })
          runsById.set(run.runId, {
            assignmentId: targetRt.assignmentId,
            actorId: targetRt.actorId,
            sessionId: run.sessionId
          })
          if (run.status === "running" || run.status === "paused") {
            activeRunIdByAssignment.set(targetRt.assignmentId, run.runId)
          }
          if (run.sessionId) {
            yield* persistSessionOwner(run.sessionId, targetRt.assignmentId, targetRt.actorId, targetRt.workspaceCwd)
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
          const res = yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSupervisor.updateWorkerContext",
            method: "POST",
            path: "/sessions/current/context",
            requestSchema: RuntimeUpdateContextRequestSchema,
            responseSchema: RuntimeUpdateContextResponseSchema,
            body: {
              assembledContext: toRuntimeAssembledContext(assembledContext)
            }
          })
          return { updated: res.updated }
        })

        const expandWorkerTools = Effect.fn("MaverickSupervisor.expandWorkerTools")(function*(options: {
          readonly assignmentId: string
          readonly capabilities: ReadonlyArray<string>
          readonly reason?: string
        }) {
          const rt = workers.get(options.assignmentId)
          if (!rt) return yield* new NotFound({ entity: "WorkerAssignment", id: options.assignmentId })
          return yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSupervisor.expandWorkerTools",
            method: "POST",
            path: "/sessions/current/tools/expand",
            requestSchema: RuntimeExpandToolsRequestSchema,
            responseSchema: RuntimeExpandToolsResponseSchema,
            body: {
              capabilities: [...options.capabilities],
              ...(options.reason !== undefined ? { reason: options.reason } : {})
            }
          })
        })

        const getRunStatus = Effect.fn("MaverickSupervisor.getRunStatus")(function*(runId: string) {
          const known = runsById.get(runId)
          const rt = yield* requireRuntime(known?.assignmentId)
          return yield* requestRuntimeDataOrNotFound({
            target: rt,
            operation: "MaverickSupervisor.getRunStatus",
            entity: "AgentRun",
            id: runId,
            method: "GET",
            path: `/runs/${encodeURIComponent(runId)}`,
            responseSchema: RuntimeRunRecordSchema
          })
        })

        const pauseActiveRunForAssignment = Effect.fn("MaverickSupervisor.pauseActiveRunForAssignment")(function*(
          assignmentId: string
        ) {
          const runId = activeRunIdByAssignment.get(assignmentId)
          const rt = workers.get(assignmentId)
          if (!runId || !rt) return null
          const res = yield* Effect.result(
            requestRuntimeDataOrNotFound({
              target: rt,
              operation: "MaverickSupervisor.pauseRun",
              entity: "AgentRun",
              id: runId,
              method: "POST",
              path: `/runs/${encodeURIComponent(runId)}/pause`,
              responseSchema: RuntimeRunRecordSchema
            })
          )
          return Result.isSuccess(res) ? res.success.runId : runId
        })

        const resumeAssignmentRun = Effect.fn("MaverickSupervisor.resumeAssignmentRun")(function*(
          assignmentId: string,
          continuationPrompt: string,
          sessionId?: string
        ) {
          if (!workers.has(assignmentId)) {
            return { resumed: false, runId: null }
          }
          const res = yield* Effect.result(
            submitRun({
              assignmentId,
              prompt: continuationPrompt,
              ...(sessionId !== undefined ? { sessionId } : {}),
              streamingBehavior: "followUp",
              wait: false
            })
          )
          return Result.isSuccess(res)
            ? { resumed: true, runId: res.success.runId }
            : { resumed: false, runId: null }
        })

        const abortRun = Effect.fn("MaverickSupervisor.abortRun")(function*(runId: string) {
          const known = runsById.get(runId)
          const rt = yield* requireRuntime(known?.assignmentId)
          return yield* requestRuntimeDataOrNotFound({
            target: rt,
            operation: "MaverickSupervisor.abortRun",
            entity: "AgentRun",
            id: runId,
            method: "POST",
            path: `/runs/${encodeURIComponent(runId)}/abort`,
            responseSchema: RuntimeRunRecordSchema
          })
        })

        const steer = Effect.fn("MaverickSupervisor.steer")(function*(message: string, sessionId?: string) {
          const target = sessionId?.trim() || "current"
          const owner = sessionId?.trim() ? sessionOwners.get(sessionId.trim()) : undefined
          const rt = yield* requireRuntime(owner?.assignmentId)
          return yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSupervisor.steer",
            method: "POST",
            path: `/sessions/${encodeURIComponent(target)}/steer`,
            requestSchema: RuntimeMessageRequestSchema,
            responseSchema: RuntimeDispositionResponseSchema,
            body: { message }
          })
        })

        const followUp = Effect.fn("MaverickSupervisor.followUp")(function*(message: string, sessionId?: string) {
          const target = sessionId?.trim() || "current"
          const owner = sessionId?.trim() ? sessionOwners.get(sessionId.trim()) : undefined
          const rt = yield* requireRuntime(owner?.assignmentId)
          return yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSupervisor.followUp",
            method: "POST",
            path: `/sessions/${encodeURIComponent(target)}/follow-up`,
            requestSchema: RuntimeMessageRequestSchema,
            responseSchema: RuntimeDispositionResponseSchema,
            body: { message }
          })
        })

        const abort = Effect.gen(function*() {
          const rt = yield* requireRuntime()
          yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSupervisor.abort",
            method: "POST",
            path: "/sessions/current/abort",
            responseSchema: RuntimeAbortSessionResponseSchema
          })
        })

        const newSession = Effect.gen(function*() {
          const rt = yield* requireRuntime()
          const res = yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSupervisor.newSession",
            method: "POST",
            path: "/sessions/current/new-session",
            responseSchema: RuntimeNewSessionResponseSchema
          })
          return !res.cancelled
        })

        const disposeSession = Effect.fn("MaverickSupervisor.disposeSession")(function*(sessionId: string) {
          const owner = sessionOwners.get(sessionId)
          const rt = yield* requireRuntime(owner?.assignmentId)
          return yield* requestRuntimeDataOrNotFound({
            target: rt,
            operation: "MaverickSupervisor.disposeSession",
            entity: "AgentSession",
            id: sessionId,
            method: "DELETE",
            path: `/sessions/${encodeURIComponent(sessionId)}`,
            responseSchema: RuntimeDisposeSessionResponseSchema
          })
        })

        const getState = Effect.gen(function*() {
          const rt = yield* requireRuntime()
          const health = yield* fetchRuntimeHealth(rt)
          if (!health.session) {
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

        const resolveSessionTarget = (agentDir?: string): Effect.Effect<RuntimeEndpointTarget, StorageError> => {
          if (activeRuntime && (!agentDir || activeRuntime.agentDir === path.resolve(agentDir))) {
            return Effect.succeed(activeRuntime)
          }
          return ensureUtilityRuntime({ agentDir: agentDir ?? activeAgentDir ?? undefined })
        }

        const listSessions = Effect.fn("MaverickSupervisor.listSessions")(function*(
          options?: AgentSessionListOptions
        ) {
          const target = yield* resolveSessionTarget(options?.agentDir)
          const query = new URLSearchParams()
          if (options?.all || !options?.cwd) {
            query.set("all", "true")
          }
          if (options?.cwd) {
            query.set("cwd", options.cwd)
          }
          const qs = query.toString()
          const data = yield* requestRuntimeData({
            target,
            operation: "MaverickSupervisor.listSessions",
            method: "GET",
            path: `/sessions${qs ? `?${qs}` : ""}`,
            responseSchema: RuntimeSessionListResponseSchema
          })
          const persisted = data.persisted
          const seen = new Set(persisted.map((s) => s.id))
          const nowIso = new Date().toISOString()
          const activeExtra: Array<AgentSessionSummary> = data.active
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
          return [...activeExtra, ...persisted]
        })

        const getSession = Effect.fn("MaverickSupervisor.getSession")(function*(options: {
          readonly sessionIdOrPath: string
          readonly cwd?: string
          readonly agentDir?: string
        }) {
          const target = yield* resolveSessionTarget(options.agentDir)
          const query = new URLSearchParams()
          if (options.cwd) query.set("cwd", options.cwd)
          const qs = query.toString()
          const d = yield* requestRuntimeDataOrNotFound({
            target,
            operation: "MaverickSupervisor.getSession",
            entity: "AgentSession",
            id: options.sessionIdOrPath,
            method: "GET",
            path: `/sessions/${encodeURIComponent(options.sessionIdOrPath)}${qs ? `?${qs}` : ""}`,
            responseSchema: RuntimeSessionDetailSchema
          })
          return {
            id: d.id,
            sessionFile: d.sessionFile ?? d.details?.file ?? d.state?.sessionFile ?? null,
            cwd: d.cwd ?? d.details?.cwd ?? workspaceCwd ?? process.cwd(),
            name: d.name ?? d.state?.sessionName ?? null,
            header: d.header ?? null,
            entries: d.entries
          } satisfies AgentSessionDetail
        })

        const forkSession = Effect.fn("MaverickSupervisor.forkSession")(function*(options: {
          readonly sessionIdOrPath: string
          readonly cwd?: string
          readonly targetCwd?: string
          readonly agentDir?: string
        }) {
          const sourceOwner = yield* getSessionOwner(options.sessionIdOrPath)
          const target = yield* resolveSessionTarget(options.agentDir)
          const d = yield* requestRuntimeDataOrNotFound({
            target,
            operation: "MaverickSupervisor.forkSession",
            entity: "AgentSession",
            id: options.sessionIdOrPath,
            method: "POST",
            path: `/sessions/${encodeURIComponent(options.sessionIdOrPath)}/fork`,
            requestSchema: RuntimeForkSessionRequestSchema,
            responseSchema: RuntimeForkSessionResponseSchema,
            body: {
              ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
              ...(options.targetCwd !== undefined ? { targetCwd: options.targetCwd } : {})
            }
          })
          const effectiveOwner = sourceOwner ?? (yield* getSessionOwner(d.sourceSessionId))
          if (effectiveOwner) {
            yield* persistSessionOwner(d.id, effectiveOwner.assignmentId, effectiveOwner.actorId, d.cwd)
          }
          return {
            sourceSessionId: d.sourceSessionId,
            id: d.id,
            sessionFile: d.file ?? null,
            cwd: d.cwd
          } satisfies AgentSessionForkResult
        })

        const listProviderCredentials = Effect.fn("MaverickSupervisor.listProviderCredentials")(function*(options?: {
          readonly sharedAgentDir?: string
        }) {
          const target = yield* ensureUtilityRuntime({ sharedAgentDir: options?.sharedAgentDir })
          const qs = options?.sharedAgentDir
            ? `?sharedAgentDir=${encodeURIComponent(options.sharedAgentDir)}`
            : ""
          const data: RuntimeCredentialsListResponse = yield* requestRuntimeData({
            target,
            operation: "MaverickSupervisor.listProviderCredentials",
            method: "GET",
            path: `/credentials${qs}`,
            responseSchema: RuntimeCredentialsListResponseSchema
          })
          return data
        })

        const setProviderCredential = Effect.fn("MaverickSupervisor.setProviderCredential")(function*(options: {
          readonly providerId: string
          readonly apiKey: string
          readonly sharedAgentDir?: string
        }) {
          const target = yield* ensureUtilityRuntime({ sharedAgentDir: options.sharedAgentDir })
          return yield* requestRuntimeData({
            target,
            operation: "MaverickSupervisor.setProviderCredential",
            method: "PUT",
            path: `/credentials/${encodeURIComponent(options.providerId)}`,
            requestSchema: RuntimeSetCredentialRequestSchema,
            responseSchema: RuntimeSetCredentialResponseSchema,
            body: {
              apiKey: options.apiKey,
              ...(options.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {})
            }
          })
        })

        const removeProviderCredential = Effect.fn("MaverickSupervisor.removeProviderCredential")(function*(options: {
          readonly providerId: string
          readonly sharedAgentDir?: string
        }) {
          const target = yield* ensureUtilityRuntime({ sharedAgentDir: options.sharedAgentDir })
          const qs = options.sharedAgentDir
            ? `?sharedAgentDir=${encodeURIComponent(options.sharedAgentDir)}`
            : ""
          return yield* requestRuntimeData({
            target,
            operation: "MaverickSupervisor.removeProviderCredential",
            method: "DELETE",
            path: `/credentials/${encodeURIComponent(options.providerId)}${qs}`,
            responseSchema: RuntimeRemoveCredentialResponseSchema
          })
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
          Effect.gen(function*() {
            const cached = sessionOwners.get(sessionId)
            if (cached) return cached
            if (Option.isNone(sqlOpt)) return null
            const rows = yield* sqlOpt.value<{
              readonly assignment_id: string
              readonly actor_id: string
            }>`
              SELECT assignment_id, actor_id
              FROM agent_sessions
              WHERE session_id = ${sessionId}
              LIMIT 1
            `.pipe(Effect.orElseSucceed(() => []))
            const row = rows[0]
            if (!row) return null
            const owner = { assignmentId: row.assignment_id, actorId: row.actor_id }
            sessionOwners.set(sessionId, owner)
            return owner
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

        return MaverickSupervisor.of({
          setDefaultMcpServerUrl: (url: string) => {
            defaultMcpServerUrl = url
          },
          getDefaultMcpServerUrl: () => defaultMcpServerUrl,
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
          expandWorkerTools,
          getRunStatus,
          pauseActiveRunForAssignment,
          resumeAssignmentRun,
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
          listProviderCredentials,
          setProviderCredential,
          removeProviderCredential,
          emitRuntimeEvent,
          stop: stopRuntime,
          subscribe
        })
      })
    )
}
