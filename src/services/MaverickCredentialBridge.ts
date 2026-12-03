import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { StorageError } from "../domain/errors.ts"
import { requestRuntimeData } from "../runtime/client.ts"
import {
  RuntimeCredentialsListResponseSchema,
  RuntimeRemoveCredentialResponseSchema,
  RuntimeSetCredentialRequestSchema,
  RuntimeSetCredentialResponseSchema,
  type RuntimeCredentialSummary,
  type RuntimeCredentialsListResponse
} from "../runtime/contract.ts"
import { MaverickProcessManager } from "./MaverickProcessManager.ts"

export interface ProviderCredentialListResult {
  readonly sharedAgentDir: string
  readonly credentials: ReadonlyArray<RuntimeCredentialSummary>
}

export class MaverickCredentialBridge extends Context.Service<
  MaverickCredentialBridge,
  {
    readonly listProviderCredentials: (options?: {
      readonly sharedAgentDir?: string
    }) => Effect.Effect<ProviderCredentialListResult, StorageError>
    readonly setProviderCredential: (options: {
      readonly providerId: string
      readonly apiKey: string
      readonly sharedAgentDir?: string
    }) => Effect.Effect<
      { readonly sharedAgentDir: string; readonly providerId: string; readonly configured: boolean },
      StorageError
    >
    readonly removeProviderCredential: (options: {
      readonly providerId: string
      readonly sharedAgentDir?: string
    }) => Effect.Effect<
      { readonly sharedAgentDir: string; readonly providerId: string; readonly removed: boolean },
      StorageError
    >
  }
>()("mvryks/MaverickCredentialBridge") {
  static readonly layer: Layer.Layer<MaverickCredentialBridge, never, MaverickProcessManager> = Layer.effect(
    MaverickCredentialBridge,
    Effect.gen(function*() {
      const processManager = yield* MaverickProcessManager

      const listProviderCredentials = Effect.fn("MaverickCredentialBridge.listProviderCredentials")(function*(
        options?: {
          readonly sharedAgentDir?: string
        }
      ) {
        const target = yield* processManager.getUtilityTarget(options?.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {})
        const qs = options?.sharedAgentDir
          ? `?sharedAgentDir=${encodeURIComponent(options.sharedAgentDir)}`
          : ""
        const data: RuntimeCredentialsListResponse = yield* requestRuntimeData({
          target,
          operation: "MaverickCredentialBridge.listProviderCredentials",
          method: "GET",
          path: `/credentials${qs}`,
          responseSchema: RuntimeCredentialsListResponseSchema
        })
        return data
      })

      const setProviderCredential = Effect.fn("MaverickCredentialBridge.setProviderCredential")(function*(options: {
        readonly providerId: string
        readonly apiKey: string
        readonly sharedAgentDir?: string
      }) {
        const target = yield* processManager.getUtilityTarget(options.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {})
        return yield* requestRuntimeData({
          target,
          operation: "MaverickCredentialBridge.setProviderCredential",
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

      const removeProviderCredential = Effect.fn("MaverickCredentialBridge.removeProviderCredential")(function*(
        options: {
          readonly providerId: string
          readonly sharedAgentDir?: string
        }
      ) {
        const target = yield* processManager.getUtilityTarget(options.sharedAgentDir !== undefined ? { sharedAgentDir: options.sharedAgentDir } : {})
        const qs = options.sharedAgentDir
          ? `?sharedAgentDir=${encodeURIComponent(options.sharedAgentDir)}`
          : ""
        return yield* requestRuntimeData({
          target,
          operation: "MaverickCredentialBridge.removeProviderCredential",
          method: "DELETE",
          path: `/credentials/${encodeURIComponent(options.providerId)}${qs}`,
          responseSchema: RuntimeRemoveCredentialResponseSchema
        })
      })

      return MaverickCredentialBridge.of({
        listProviderCredentials,
        setProviderCredential,
        removeProviderCredential
      })
    })
  )
}
