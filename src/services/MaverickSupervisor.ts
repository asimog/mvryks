import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"
import { SessionManager, type SessionEntry, type SessionHeader, type SessionInfo } from "maverick"
import { RpcClient, type RpcEventListener } from "maverick/rpc-client"
import type { RpcSessionState } from "maverick/rpc-types"
import * as fs from "node:fs"
import * as path from "node:path"
import { NotFound, StorageError } from "../domain/errors.ts"

export interface MaverickStartOptions {
  readonly actorHandle: string
  readonly dbPath: string
  readonly workspaceCwd: string
  readonly matterId?: string
  readonly agentDir?: string
  readonly noExtensions?: boolean
  readonly noSession?: boolean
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

const mapRpcError =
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
    readonly abort: Effect.Effect<void, StorageError>
    readonly newSession: Effect.Effect<boolean, StorageError>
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
  static readonly layer = (cliPath?: string): Layer.Layer<MaverickSupervisor> =>
    Layer.effect(
      MaverickSupervisor,
      Effect.gen(function*() {
        let activeClient: RpcClient | null = null
        let activeUnsub: (() => void) | null = null
        let status: MaverickHealthStatus = "stopped"
        let actorHandle: string | null = null
        let matterId: string | null = null
        let workspaceCwd: string | null = null
        let activeAgentDir: string | null = null
        let lastError: string | null = null
        const listeners = new Set<RpcEventListener>()

        const resolveCliPath = () => cliPath ?? path.resolve("packages/maverick/dist/cli.js")

        const detachClient = () => {
          if (activeUnsub) {
            activeUnsub()
            activeUnsub = null
          }
          const c = activeClient
          activeClient = null
          return c
        }

        const markDegraded = (detail: string) => {
          detachClient()
          status = "degraded"
          lastError = detail
        }

        const stopClient = Effect.gen(function*() {
          const c = detachClient()
          status = "stopped"
          actorHandle = null
          matterId = null
          workspaceCwd = null
          lastError = null
          if (c) {
            yield* Effect.tryPromise({
              try: () => c.stop(),
              catch: mapRpcError("MaverickSupervisor.stop")
            })
          }
        })

        yield* Effect.addFinalizer(() => Effect.ignore(stopClient))

        const startSession = Effect.fn("MaverickSupervisor.startSession")(function*(options: MaverickStartOptions) {
          yield* Effect.ignore(stopClient)

          actorHandle = options.actorHandle
          matterId = options.matterId ?? null
          workspaceCwd = options.workspaceCwd
          activeAgentDir = options.agentDir ?? null
          lastError = null

          const args = ["--no-builtin-tools"]
          if (options.noExtensions) args.push("--no-extensions")
          if (options.noSession) args.push("--no-session")

          const env: Record<string, string> = {
            MVRYKS_ACTOR: options.actorHandle,
            MVRYKS_DB: options.dbPath
          }
          if (options.matterId) env.MVRYKS_MATTER_ID = options.matterId
          if (options.agentDir) env.MAVERICK_CODING_AGENT_DIR = options.agentDir

          const client = new RpcClient({
            cliPath: resolveCliPath(),
            cwd: options.workspaceCwd,
            args,
            env
          })

          const startRes = yield* Effect.result(
            Effect.tryPromise({
              try: () => client.start(),
              catch: mapRpcError("MaverickSupervisor.start")
            })
          )
          if (Result.isFailure(startRes)) {
            status = "degraded"
            lastError = startRes.failure.detail
            return yield* startRes.failure
          }

          activeUnsub = client.onEvent((event) => {
            for (const listener of listeners) {
              listener(event)
            }
          })
          activeClient = client

          const stateRes = yield* Effect.result(
            Effect.tryPromise({
              try: () => client.getState(),
              catch: mapRpcError("MaverickSupervisor.getState")
            })
          )
          if (Result.isFailure(stateRes)) {
            markDegraded(stateRes.failure.detail)
            return yield* stateRes.failure
          }

          status = "running"
          return stateRes.success
        })

        const requireClient = Effect.gen(function*() {
          if (!activeClient) {
            return yield* new StorageError({
              operation: "MaverickSupervisor",
              detail: lastError
                ? `Maverick RPC session is degraded: ${lastError}`
                : "Maverick RPC session is not started"
            })
          }
          return activeClient
        })

        const runClientCall = <A>(operation: string, fn: (client: RpcClient) => Promise<A>) =>
          Effect.gen(function*() {
            const client = yield* requireClient
            const res = yield* Effect.result(
              Effect.tryPromise({
                try: () => fn(client),
                catch: mapRpcError(operation)
              })
            )
            if (Result.isFailure(res)) {
              const detail = res.failure.detail
              if (
                detail.includes("Agent process exited") ||
                detail.includes("Agent process error") ||
                detail.includes("stdin is not writable") ||
                detail.includes("Client not started")
              ) {
                markDegraded(detail)
              }
              return yield* res.failure
            }
            return res.success
          })

        const prompt = Effect.fn("MaverickSupervisor.prompt")(function*(message: string) {
          return yield* runClientCall("MaverickSupervisor.prompt", (client) => client.prompt(message))
        })

        const abort = runClientCall("MaverickSupervisor.abort", (client) => client.abort())

        const newSession = runClientCall("MaverickSupervisor.newSession", (client) => client.newSession()).pipe(
          Effect.map((res) => !res.cancelled)
        )

        const getState = runClientCall("MaverickSupervisor.getState", (client) => client.getState())

        const getSupervisorStatus = Effect.gen(function*() {
          if (!activeClient) {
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
              return SessionManager.list(cwd, sessionDir)
            },
            catch: mapRpcError("MaverickSupervisor.listSessions")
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
          const sessionPath = yield* resolveSessionFile(options)
          const effectiveAgentDir = options.agentDir ?? activeAgentDir ?? undefined
          const { sessionDir } = resolveSessionDirs(
            options.cwd ?? workspaceCwd ?? undefined,
            effectiveAgentDir
          )
          const sm = yield* Effect.try({
            try: () => SessionManager.open(sessionPath, sessionDir),
            catch: mapRpcError("MaverickSupervisor.getSession")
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
          const sourcePath = yield* resolveSessionFile(options)
          const effectiveAgentDir = options.agentDir ?? activeAgentDir ?? undefined
          const { cwd: targetCwd, sessionDir } = resolveSessionDirs(
            options.targetCwd ?? options.cwd ?? workspaceCwd ?? undefined,
            effectiveAgentDir
          )
          const forked = yield* Effect.try({
            try: () => SessionManager.forkFrom(sourcePath, targetCwd, sessionDir),
            catch: mapRpcError("MaverickSupervisor.forkSession")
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
          abort,
          newSession,
          getState,
          getSupervisorStatus,
          listSessions,
          getSession,
          forkSession,
          stop: stopClient,
          subscribe
        })
      })
    )
}
