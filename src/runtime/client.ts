/**
 * Typed HTTP + SSE client for the `@mvryks/maverick-runtime` control server,
 * validated with Effect `Schema` codecs from `./contract.ts`.
 */
import { Schema } from "effect"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { NotFound, StorageError } from "../domain/errors.ts"
import {
  RuntimeControlErrorBodySchema,
  RuntimeEventSchema,
  RuntimeHealthSchema,
  type RuntimeEvent,
  type RuntimeHealthResponse
} from "./contract.ts"

const decodeRuntimeEvent = Schema.decodeUnknownOption(RuntimeEventSchema)
const decodeHealth = Schema.decodeUnknownEffect(RuntimeHealthSchema)
const decodeErrorBodyOption = Schema.decodeUnknownOption(RuntimeControlErrorBodySchema)

export const parseRuntimeEventJson = (raw: string): RuntimeEvent | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    const direct = decodeRuntimeEvent(parsed)
    if (Option.isSome(direct)) return direct.value

    // Normalize raw Pi agent_session_event envelopes (e.g. test doubles) into typed RuntimeEvent
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null
    const root = parsed as Record<string, unknown>
    if (root.type !== "agent_session_event") return null
    const data =
      typeof root.data === "object" && root.data !== null && !Array.isArray(root.data)
        ? (root.data as Record<string, unknown>)
        : null
    if (!data || typeof data.type !== "string") return null
    const meta = {
      ...(typeof root.sessionId === "string" ? { sessionId: root.sessionId } : {}),
      ...(typeof root.runId === "string" ? { runId: root.runId } : {}),
      ...(typeof root.assignmentId === "string" ? { assignmentId: root.assignmentId } : {}),
      ...(typeof root.timestamp === "string" ? { timestamp: root.timestamp } : {})
    }
    if (data.type === "agent_start") return { type: "run_started", ...meta }
    if (data.type === "agent_end") {
      return {
        type: "run_finished",
        reason: typeof data.reason === "string" ? data.reason : "stop",
        ...meta
      }
    }
    if (data.type === "message_update") {
      const ame =
        typeof data.assistantMessageEvent === "object" &&
        data.assistantMessageEvent !== null &&
        !Array.isArray(data.assistantMessageEvent)
          ? (data.assistantMessageEvent as Record<string, unknown>)
          : null
      if (ame && ame.type === "text_delta" && typeof ame.delta === "string" && ame.delta.length > 0) {
        return {
          type: "text_delta",
          delta: ame.delta,
          ...(typeof data.messageId === "string" ? { messageId: data.messageId } : {}),
          ...meta
        }
      }
      return null
    }
    if (
      data.type === "tool_execution_start" &&
      typeof data.toolCallId === "string" &&
      typeof data.toolName === "string"
    ) {
      return { type: "tool_call_start", toolCallId: data.toolCallId, toolName: data.toolName, ...meta }
    }
    if (
      data.type === "tool_execution_end" &&
      typeof data.toolCallId === "string" &&
      typeof data.toolName === "string"
    ) {
      return {
        type: "tool_call_result",
        toolCallId: data.toolCallId,
        toolName: data.toolName,
        isError: data.isError === true,
        ...meta
      }
    }
    if (data.type === "error") {
      return {
        type: "run_error",
        message: typeof data.message === "string" ? data.message : "Agent error",
        ...meta
      }
    }
    return null
  } catch {
    return null
  }
}

export interface RuntimeEndpointTarget {
  readonly baseUrl: string
  readonly token: string
}

export const fetchRuntimeHealth = (
  target: RuntimeEndpointTarget
): Effect.Effect<RuntimeHealthResponse, StorageError> =>
  Effect.gen(function*() {
    const res = yield* Effect.tryPromise({
      try: async () => {
        const response = await fetch(`${target.baseUrl}/health`, {
          headers: { Authorization: `Bearer ${target.token}` }
        })
        const json: unknown = await response.json()
        return { ok: response.ok, status: response.status, json }
      },
      catch: (cause) =>
        new StorageError({
          operation: "RuntimeControlClient.health",
          detail: cause instanceof Error ? cause.message : String(cause)
        })
    })
    if (!res.ok) {
      return yield* new StorageError({
        operation: "RuntimeControlClient.health",
        detail: `GET /health failed (${res.status})`
      })
    }
    return yield* decodeHealth(res.json).pipe(
      Effect.mapError(
        (cause) =>
          new StorageError({
            operation: "RuntimeControlClient.health.decode",
            detail: cause instanceof Error ? cause.message : String(cause)
          })
      )
    )
  })

const encodeOptionalBody = <ReqSchema extends (Schema.Top & { readonly EncodingServices: never }) | undefined>(
  operation: string,
  requestSchema: ReqSchema,
  body: ReqSchema extends Schema.Top ? ReqSchema["Type"] : undefined
): Effect.Effect<string | undefined, StorageError> => {
  if (requestSchema === undefined || body === undefined) return Effect.undefined
  return Schema.encodeEffect(requestSchema)(body).pipe(
    Effect.map((encoded) => JSON.stringify(encoded)),
    Effect.mapError(
      (cause) =>
        new StorageError({
          operation,
          detail: cause instanceof Error ? cause.message : String(cause)
        })
    )
  )
}

const extractControlErrorReason = (rawJson: unknown, fallback: string): string => {
  const errOpt = decodeErrorBodyOption(rawJson)
  if (Option.isSome(errOpt) && errOpt.value.error.reason) {
    return errOpt.value.error.reason
  }
  return fallback
}

export const requestRuntimeData = <
  ResSchema extends Schema.Top & { readonly DecodingServices: never },
  ReqSchema extends (Schema.Top & { readonly EncodingServices: never }) | undefined = undefined
>(options: {
  readonly target: RuntimeEndpointTarget
  readonly operation: string
  readonly method: "GET" | "POST" | "PUT" | "DELETE"
  readonly path: string
  readonly responseSchema: ResSchema
  readonly requestSchema?: ReqSchema
  readonly body?: ReqSchema extends Schema.Top ? ReqSchema["Type"] : undefined
}): Effect.Effect<ResSchema["Type"], StorageError> =>
  Effect.gen(function*() {
    const encodedBody = yield* encodeOptionalBody(options.operation, options.requestSchema, options.body)
    const raw = yield* Effect.tryPromise({
      try: async () => {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${options.target.token}`
        }
        if (encodedBody !== undefined) {
          headers["Content-Type"] = "application/json"
        }
        const response = await fetch(`${options.target.baseUrl}${options.path}`, {
          method: options.method,
          headers,
          ...(encodedBody !== undefined ? { body: encodedBody } : {})
        })
        const json: unknown = await response.json()
        return { status: response.status, json }
      },
      catch: (cause) =>
        new StorageError({
          operation: options.operation,
          detail: cause instanceof Error ? cause.message : String(cause)
        })
    })

    if (
      typeof raw.json === "object" &&
      raw.json !== null &&
      !Array.isArray(raw.json) &&
      (raw.json as { readonly ok?: unknown }).ok === true &&
      "data" in raw.json
    ) {
      const decodedOk = yield* Effect.result(
        Schema.decodeUnknownEffect(options.responseSchema)((raw.json as { readonly data: unknown }).data)
      )
      if (decodedOk._tag === "Success") {
        return decodedOk.success
      }
      return yield* new StorageError({
        operation: options.operation,
        detail: `Invalid response payload for ${options.method} ${options.path}: ${String(decodedOk.failure)}`
      })
    }

    return yield* new StorageError({
      operation: options.operation,
      detail: extractControlErrorReason(raw.json, `${options.method} ${options.path} failed (${raw.status})`)
    })
  })

export const requestRuntimeDataOrNotFound = <
  ResSchema extends Schema.Top & { readonly DecodingServices: never },
  ReqSchema extends (Schema.Top & { readonly EncodingServices: never }) | undefined = undefined
>(options: {
  readonly target: RuntimeEndpointTarget
  readonly operation: string
  readonly entity: string
  readonly id: string
  readonly method: "GET" | "POST" | "PUT" | "DELETE"
  readonly path: string
  readonly responseSchema: ResSchema
  readonly requestSchema?: ReqSchema
  readonly body?: ReqSchema extends Schema.Top ? ReqSchema["Type"] : undefined
}): Effect.Effect<ResSchema["Type"], NotFound | StorageError> =>
  Effect.gen(function*() {
    const encodedBody = yield* encodeOptionalBody(options.operation, options.requestSchema, options.body)
    const raw = yield* Effect.tryPromise({
      try: async () => {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${options.target.token}`
        }
        if (encodedBody !== undefined) {
          headers["Content-Type"] = "application/json"
        }
        const response = await fetch(`${options.target.baseUrl}${options.path}`, {
          method: options.method,
          headers,
          ...(encodedBody !== undefined ? { body: encodedBody } : {})
        })
        const json: unknown = await response.json()
        return { status: response.status, json }
      },
      catch: (cause) =>
        new StorageError({
          operation: options.operation,
          detail: cause instanceof Error ? cause.message : String(cause)
        })
    })

    if (raw.status === 404) {
      return yield* new NotFound({ entity: options.entity, id: options.id })
    }

    if (
      typeof raw.json === "object" &&
      raw.json !== null &&
      !Array.isArray(raw.json) &&
      (raw.json as { readonly ok?: unknown }).ok === true &&
      "data" in raw.json
    ) {
      const decodedOk = yield* Effect.result(
        Schema.decodeUnknownEffect(options.responseSchema)((raw.json as { readonly data: unknown }).data)
      )
      if (decodedOk._tag === "Success") {
        return decodedOk.success
      }
      return yield* new StorageError({
        operation: options.operation,
        detail: `Invalid response payload for ${options.method} ${options.path}: ${String(decodedOk.failure)}`
      })
    }

    return yield* new StorageError({
      operation: options.operation,
      detail: extractControlErrorReason(raw.json, `${options.method} ${options.path} failed (${raw.status})`)
    })
  })
