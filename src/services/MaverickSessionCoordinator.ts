import * as nodePath from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as SqlClient from "effect/sql/SqlClient"
import { NotFound, StorageError } from "../domain/errors.ts"
import {
  requestRuntimeData,
  requestRuntimeDataOrNotFound,
  type RuntimeEndpointTarget
} from "../runtime/client.ts"
import {
  RuntimeAbortSessionResponseSchema,
  RuntimeCreateSessionRequestSchema,
  RuntimeCreateSessionResponseSchema,
  RuntimeDisposeSessionResponseSchema,
  RuntimeExpandToolsRequestSchema,
  RuntimeExpandToolsResponseSchema,
  RuntimeForkSessionRequestSchema,
  RuntimeForkSessionResponseSchema,
  RuntimeMessageRequestSchema,
  RuntimeNewSessionResponseSchema,
  RuntimeDispositionResponseSchema,
  RuntimeRunRecordSchema,
  RuntimeSessionDetailSchema,
  RuntimeSessionListResponseSchema,
  RuntimeSubmitRunRequestSchema,
  RuntimeUpdateContextRequestSchema,
  RuntimeUpdateContextResponseSchema,
  type RuntimeAssembledContext,
  type RuntimeRunRecord,
  type RuntimeRunStatusValue
} from "../runtime/contract.ts"
import type {
  MaverickStartOptions,
  ManagedWorkerSnapshot,
  SpawnedWorker,
  WorkerTarget
} from "./MaverickProcessManager.ts"
import { MaverickProcessManager } from "./MaverickProcessManager.ts"

export type AgentRunStatusValue = RuntimeRunStatusValue
export type AgentRunRecord = RuntimeRunRecord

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

export class MaverickSessionCoordinator extends Context.Service<
  MaverickSessionCoordinator,
  {
    readonly startWorker: (options: MaverickStartOptions) => Effect.Effect<ManagedWorkerSnapshot, StorageError>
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
      assembled: RuntimeAssembledContext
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
    readonly disposeSession: (
      sessionId: string
    ) => Effect.Effect<{ readonly disposed: boolean; readonly sessionId: string }, NotFound | StorageError>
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
    readonly getRunOwner: (runId: string) => Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
      readonly sessionId: string
    } | null>
    readonly getSessionOwner: (sessionId: string) => Effect.Effect<{
      readonly assignmentId: string
      readonly actorId: string
    } | null>
  }
>()("mvryks/MaverickSessionCoordinator") {
  static readonly layer: Layer.Layer<MaverickSessionCoordinator, never, SqlClient.SqlClient | MaverickProcessManager> =
    Layer.effect(
      MaverickSessionCoordinator,
      Effect.gen(function*() {
        const processManager = yield* MaverickProcessManager
        const sqlOpt = yield* Effect.serviceOption(SqlClient.SqlClient)

        const runsById = new Map<
          string,
          { readonly assignmentId: string; readonly actorId: string; readonly sessionId: string }
        >()
        const sessionOwners = new Map<string, { readonly assignmentId: string; readonly actorId: string }>()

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

        const getRunOwner = (runId: string) => Effect.sync(() => runsById.get(runId) ?? null)

        const requireTarget = (assignmentId?: string): Effect.Effect<WorkerTarget, StorageError> =>
          assignmentId !== undefined
            ? processManager.getWorkerTarget(assignmentId)
            : processManager.getPrimaryWorkerTarget

        const startSessionForProcess = Effect.fn("MaverickSessionCoordinator.startSessionForProcess")(function*(
          spawned: SpawnedWorker,
          options: MaverickStartOptions
        ) {
          const effectiveMcpUrl = options.mcpServerUrl ?? processManager.getDefaultMcpServerUrl()
          const createRes = yield* Effect.result(
            requestRuntimeData({
              target: spawned.target,
              operation: "MaverickSessionCoordinator.startSession",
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
                ...(spawned.mcpToken
                  ? {
                      mcpServerHeaders: {
                        Authorization: `Bearer ${spawned.mcpToken}`
                      }
                    }
                  : {}),
                ...(options.assembledContext !== undefined ? { assembledContext: options.assembledContext } : {}),
                allowedCapabilities: [
                  ...(options.assembledContext?.allowedCapabilities ?? options.context.capabilities)
                ],
                ...(options.assembledContext?.recommendedCapabilities !== undefined
                  ? { recommendedCapabilities: [...options.assembledContext.recommendedCapabilities] }
                  : {}),
                ...(options.sdkDocsDir !== undefined ? { sdkDocsDir: options.sdkDocsDir } : {}),
                replacePrimary: true
              }
            })
          )
          if (Result.isFailure(createRes)) {
            return yield* createRes.failure
          }
          if (createRes.success.state.sessionId) {
            yield* persistSessionOwner(
              createRes.success.state.sessionId,
              spawned.snapshot.assignmentId,
              spawned.snapshot.actorId,
              spawned.snapshot.workspaceCwd
            )
          }
          return createRes.success.state
        })

        const startWorker = Effect.fn("MaverickSessionCoordinator.startWorker")(function*(
          options: MaverickStartOptions
        ) {
          const spawned = yield* processManager.spawnWorker(options)
          const sessionRes = yield* Effect.result(startSessionForProcess(spawned, options))
          if (Result.isFailure(sessionRes)) {
            yield* Effect.ignore(processManager.stopWorker(spawned.snapshot.assignmentId))
            return yield* sessionRes.failure
          }
          return {
            ...spawned.snapshot,
            session: sessionRes.success
          } satisfies ManagedWorkerSnapshot
        })

        const submitRun = Effect.fn("MaverickSessionCoordinator.submitRun")(function*(options: {
          readonly assignmentId?: string
          readonly sessionId?: string
          readonly prompt: string
          readonly streamingBehavior?: "steer" | "followUp"
          readonly wait?: boolean
        }) {
          const targetRt = yield* requireTarget(options.assignmentId)
          const target = options.sessionId?.trim() || "current"
          const run = yield* requestRuntimeData({
            target: targetRt,
            operation: "MaverickSessionCoordinator.submitRun",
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
            processManager.setActiveRunId(targetRt.assignmentId, run.runId)
          }
          if (run.sessionId) {
            yield* persistSessionOwner(run.sessionId, targetRt.assignmentId, targetRt.actorId, targetRt.workspaceCwd)
          }
          return run
        })

        const prompt = Effect.fn("MaverickSessionCoordinator.prompt")(function*(message: string) {
          const run = yield* submitRun({ prompt: message, wait: true })
          return run.status
        })

        const updateWorkerContext = Effect.fn("MaverickSessionCoordinator.updateWorkerContext")(function*(
          assignmentId: string,
          assembled: RuntimeAssembledContext
        ) {
          const target = yield* Effect.result(processManager.getWorkerTarget(assignmentId))
          if (Result.isFailure(target)) {
            return yield* new NotFound({ entity: "WorkerAssignment", id: assignmentId })
          }
          const res = yield* requestRuntimeData({
            target: target.success,
            operation: "MaverickSessionCoordinator.updateWorkerContext",
            method: "POST",
            path: "/sessions/current/context",
            requestSchema: RuntimeUpdateContextRequestSchema,
            responseSchema: RuntimeUpdateContextResponseSchema,
            body: { assembledContext: assembled }
          })
          return { updated: res.updated }
        })

        const expandWorkerTools = Effect.fn("MaverickSessionCoordinator.expandWorkerTools")(function*(options: {
          readonly assignmentId: string
          readonly capabilities: ReadonlyArray<string>
          readonly reason?: string
        }) {
          const target = yield* Effect.result(processManager.getWorkerTarget(options.assignmentId))
          if (Result.isFailure(target)) {
            return yield* new NotFound({ entity: "WorkerAssignment", id: options.assignmentId })
          }
          return yield* requestRuntimeData({
            target: target.success,
            operation: "MaverickSessionCoordinator.expandWorkerTools",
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

        const getRunStatus = Effect.fn("MaverickSessionCoordinator.getRunStatus")(function*(runId: string) {
          const known = runsById.get(runId)
          const target = yield* requireTarget(known?.assignmentId)
          return yield* requestRuntimeDataOrNotFound({
            target,
            operation: "MaverickSessionCoordinator.getRunStatus",
            entity: "AgentRun",
            id: runId,
            method: "GET",
            path: `/runs/${encodeURIComponent(runId)}`,
            responseSchema: RuntimeRunRecordSchema
          })
        })

        const pauseActiveRunForAssignment = Effect.fn("MaverickSessionCoordinator.pauseActiveRunForAssignment")(
          function*(assignmentId: string) {
            const runId = processManager.getActiveRunId(assignmentId)
            if (!runId) return null
            const targetRes = yield* Effect.result(processManager.getWorkerTarget(assignmentId))
            if (Result.isFailure(targetRes)) return null
            const res = yield* Effect.result(
              requestRuntimeDataOrNotFound({
                target: targetRes.success,
                operation: "MaverickSessionCoordinator.pauseRun",
                entity: "AgentRun",
                id: runId,
                method: "POST",
                path: `/runs/${encodeURIComponent(runId)}/pause`,
                responseSchema: RuntimeRunRecordSchema
              })
            )
            return Result.isSuccess(res) ? res.success.runId : runId
          }
        )

        const resumeAssignmentRun = Effect.fn("MaverickSessionCoordinator.resumeAssignmentRun")(function*(
          assignmentId: string,
          continuationPrompt: string,
          sessionId?: string
        ) {
          const targetRes = yield* Effect.result(processManager.getWorkerTarget(assignmentId))
          if (Result.isFailure(targetRes)) {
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

        const abortRun = Effect.fn("MaverickSessionCoordinator.abortRun")(function*(runId: string) {
          const known = runsById.get(runId)
          const target = yield* requireTarget(known?.assignmentId)
          return yield* requestRuntimeDataOrNotFound({
            target,
            operation: "MaverickSessionCoordinator.abortRun",
            entity: "AgentRun",
            id: runId,
            method: "POST",
            path: `/runs/${encodeURIComponent(runId)}/abort`,
            responseSchema: RuntimeRunRecordSchema
          })
        })

        const steer = Effect.fn("MaverickSessionCoordinator.steer")(function*(message: string, sessionId?: string) {
          const target = sessionId?.trim() || "current"
          const owner = sessionId?.trim() ? yield* getSessionOwner(sessionId.trim()) : null
          const rt = yield* requireTarget(owner?.assignmentId)
          return yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSessionCoordinator.steer",
            method: "POST",
            path: `/sessions/${encodeURIComponent(target)}/steer`,
            requestSchema: RuntimeMessageRequestSchema,
            responseSchema: RuntimeDispositionResponseSchema,
            body: { message }
          })
        })

        const followUp = Effect.fn("MaverickSessionCoordinator.followUp")(function*(
          message: string,
          sessionId?: string
        ) {
          const target = sessionId?.trim() || "current"
          const owner = sessionId?.trim() ? yield* getSessionOwner(sessionId.trim()) : null
          const rt = yield* requireTarget(owner?.assignmentId)
          return yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSessionCoordinator.followUp",
            method: "POST",
            path: `/sessions/${encodeURIComponent(target)}/follow-up`,
            requestSchema: RuntimeMessageRequestSchema,
            responseSchema: RuntimeDispositionResponseSchema,
            body: { message }
          })
        })

        const abort = Effect.gen(function*() {
          const rt = yield* processManager.getPrimaryWorkerTarget
          yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSessionCoordinator.abort",
            method: "POST",
            path: "/sessions/current/abort",
            responseSchema: RuntimeAbortSessionResponseSchema
          })
        })

        const newSession = Effect.gen(function*() {
          const rt = yield* processManager.getPrimaryWorkerTarget
          const res = yield* requestRuntimeData({
            target: rt,
            operation: "MaverickSessionCoordinator.newSession",
            method: "POST",
            path: "/sessions/current/new-session",
            responseSchema: RuntimeNewSessionResponseSchema
          })
          return !res.cancelled
        })

        const disposeSession = Effect.fn("MaverickSessionCoordinator.disposeSession")(function*(sessionId: string) {
          const owner = yield* getSessionOwner(sessionId)
          const rt = yield* requireTarget(owner?.assignmentId)
          return yield* requestRuntimeDataOrNotFound({
            target: rt,
            operation: "MaverickSessionCoordinator.disposeSession",
            entity: "AgentSession",
            id: sessionId,
            method: "DELETE",
            path: `/sessions/${encodeURIComponent(sessionId)}`,
            responseSchema: RuntimeDisposeSessionResponseSchema
          })
        })

        const resolveSessionTarget = (
          agentDir?: string
        ): Effect.Effect<RuntimeEndpointTarget, StorageError> =>
          Effect.gen(function*() {
            const primary = yield* Effect.result(processManager.getPrimaryWorkerTarget)
            if (agentDir === undefined) {
              if (Result.isSuccess(primary)) return primary.success
              return yield* processManager.getUtilityTarget()
            }
            if (Result.isSuccess(primary) && primary.success.agentDir === nodePath.resolve(agentDir)) {
              return primary.success
            }
            return yield* processManager.getUtilityTarget({ agentDir })
          })

        const listSessions = Effect.fn("MaverickSessionCoordinator.listSessions")(function*(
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
            operation: "MaverickSessionCoordinator.listSessions",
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

        const getSession = Effect.fn("MaverickSessionCoordinator.getSession")(function*(options: {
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
            operation: "MaverickSessionCoordinator.getSession",
            entity: "AgentSession",
            id: options.sessionIdOrPath,
            method: "GET",
            path: `/sessions/${encodeURIComponent(options.sessionIdOrPath)}${qs ? `?${qs}` : ""}`,
            responseSchema: RuntimeSessionDetailSchema
          })
          const status = yield* processManager.getSupervisorStatus
          return {
            id: d.id,
            sessionFile: d.sessionFile ?? d.details?.file ?? d.state?.sessionFile ?? null,
            cwd: d.cwd ?? d.details?.cwd ?? status.workspaceCwd ?? process.cwd(),
            name: d.name ?? d.state?.sessionName ?? null,
            header: d.header ?? null,
            entries: d.entries
          } satisfies AgentSessionDetail
        })

        const forkSession = Effect.fn("MaverickSessionCoordinator.forkSession")(function*(options: {
          readonly sessionIdOrPath: string
          readonly cwd?: string
          readonly targetCwd?: string
          readonly agentDir?: string
        }) {
          const sourceOwner = yield* getSessionOwner(options.sessionIdOrPath)
          const target = yield* resolveSessionTarget(options.agentDir)
          const d = yield* requestRuntimeDataOrNotFound({
            target,
            operation: "MaverickSessionCoordinator.forkSession",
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

        return MaverickSessionCoordinator.of({
          startWorker,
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
          listSessions,
          getSession,
          forkSession,
          getRunOwner,
          getSessionOwner
        })
      })
    )
}
