import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { RpcClient, type RpcEventListener } from "maverick/rpc-client"
import type { RpcSessionState } from "maverick/rpc-types"
import * as path from "node:path"
import { StorageError } from "../domain/errors.ts"

export interface MaverickStartOptions {
  readonly actorHandle: string
  readonly dbPath: string
  readonly workspaceCwd: string
  readonly matterId?: string
  readonly agentDir?: string
  readonly noExtensions?: boolean
  readonly noSession?: boolean
}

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
        const listeners = new Set<RpcEventListener>()

        const resolveCliPath = () => cliPath ?? path.resolve("packages/maverick/dist/cli.js")

        const stopClient = Effect.gen(function*() {
          if (activeUnsub) {
            activeUnsub()
            activeUnsub = null
          }
          if (activeClient) {
            const c = activeClient
            activeClient = null
            yield* Effect.tryPromise({
              try: () => c.stop(),
              catch: mapRpcError("MaverickSupervisor.stop")
            })
          }
        })

        yield* Effect.addFinalizer(() => Effect.ignore(stopClient))

        const startSession = Effect.fn("MaverickSupervisor.startSession")(function*(options: MaverickStartOptions) {
          yield* stopClient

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

          yield* Effect.tryPromise({
            try: () => client.start(),
            catch: mapRpcError("MaverickSupervisor.start")
          })

          activeUnsub = client.onEvent((event) => {
            for (const listener of listeners) {
              listener(event)
            }
          })
          activeClient = client

          return yield* Effect.tryPromise({
            try: () => client.getState(),
            catch: mapRpcError("MaverickSupervisor.getState")
          })
        })

        const requireClient = Effect.gen(function*() {
          if (!activeClient) {
            return yield* new StorageError({
              operation: "MaverickSupervisor",
              detail: "Maverick RPC session is not started"
            })
          }
          return activeClient
        })

        const prompt = Effect.fn("MaverickSupervisor.prompt")(function*(message: string) {
          const client = yield* requireClient
          return yield* Effect.tryPromise({
            try: () => client.prompt(message),
            catch: mapRpcError("MaverickSupervisor.prompt")
          })
        })

        const abort = Effect.gen(function*() {
          const client = yield* requireClient
          yield* Effect.tryPromise({
            try: () => client.abort(),
            catch: mapRpcError("MaverickSupervisor.abort")
          })
        })

        const newSession = Effect.gen(function*() {
          const client = yield* requireClient
          const res = yield* Effect.tryPromise({
            try: () => client.newSession(),
            catch: mapRpcError("MaverickSupervisor.newSession")
          })
          return !res.cancelled
        })

        const getState = Effect.gen(function*() {
          const client = yield* requireClient
          return yield* Effect.tryPromise({
            try: () => client.getState(),
            catch: mapRpcError("MaverickSupervisor.getState")
          })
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
          stop: stopClient,
          subscribe
        })
      })
    )
}
