import * as Effect from "effect/Effect"
import { Schema } from "effect"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientError from "effect/http/HttpClientError"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import { HttpApiClient } from "effect/http-api"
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
import {
  BearerUnauthorized,
  MvryksApi,
  MvryksServerEventSchema,
  type MvryksServerEvent
} from "./ApiContract.ts"

export interface MvryksTransportClientOptions {
  readonly baseUrl: string
  readonly token?: string
}

export interface SubscribeEventsOptions {
  readonly onOpen?: () => void
  readonly onError?: (error: unknown) => void
}

export const isDomainError = (err: unknown): err is DomainError =>
  err instanceof ValidationFailed ||
  err instanceof Unauthorized ||
  err instanceof ApprovalRequired ||
  err instanceof NotFound ||
  err instanceof ShareUnavailable ||
  err instanceof FileConflict ||
  err instanceof StorageError

export const formatDomainError = (err: DomainError): string =>
  `${err._tag}: ${JSON.stringify(err)}`

export const mapTransportError = (
  baseUrl: string,
  operation: string,
  err: unknown
): DomainError => {
  if (isDomainError(err)) {
    return err
  }
  if (err instanceof BearerUnauthorized) {
    return new Unauthorized({
      actorId: "unknown",
      action: operation,
      reason: err.reason
    })
  }
  if (HttpClientError.isHttpClientError(err)) {
    if (err.reason._tag === "TransportError") {
      return new ShareUnavailable({
        path: `${baseUrl}${operation}`,
        reason: err.message
      })
    }
    return new StorageError({
      operation,
      detail: err.message
    })
  }
  if (Schema.isSchemaError(err)) {
    return new ValidationFailed({
      field: operation,
      reason: err.message
    })
  }
  return new StorageError({
    operation,
    detail: err instanceof Error ? err.message : String(err)
  })
}

const normalizeBaseUrl = (baseUrl: string): string => baseUrl.trim().replace(/\/+$/, "")

const makeAuthApiEffect = (options: MvryksTransportClientOptions) => {
  const baseUrl = normalizeBaseUrl(options.baseUrl)
  const token = options.token?.trim() ?? ""
  return HttpApiClient.make(MvryksApi, {
    baseUrl,
    ...(token
      ? {
          transformClient: (client) =>
            client.pipe(HttpClient.mapRequest(HttpClientRequest.bearerToken(token)))
        }
      : {})
  })
}

const decodeServerEvent = Schema.decodeUnknownSync(MvryksServerEventSchema)

const parseSseFrame = (rawFrame: string): MvryksServerEvent | null => {
  const lines = rawFrame.split(/\r?\n/)
  const dataLines: Array<string> = []
  for (const line of lines) {
    if (!line || line.startsWith(":")) continue
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).replace(/^ /, ""))
    }
  }
  if (dataLines.length === 0) return null
  const jsonText = dataLines.join("\n")
  const parsed: unknown = JSON.parse(jsonText)
  return decodeServerEvent(parsed)
}

export const makeMvryksTransportClient = (options: MvryksTransportClientOptions) => {
  const baseUrl = normalizeBaseUrl(options.baseUrl)
  const token = options.token?.trim() ?? ""

  const runApi = <A, E>(
    operation: string,
    fn: (api: HttpApiClient.ForApi<typeof MvryksApi>) => Effect.Effect<A, E>
  ): Effect.Effect<A, DomainError> =>
    makeAuthApiEffect({ baseUrl, token }).pipe(
      Effect.flatMap(fn),
      Effect.provide(FetchHttpClient.layer),
      Effect.mapError((err) => mapTransportError(baseUrl, operation, err))
    )

  const runPromiseWithDomainError = async <A>(effect: Effect.Effect<A, DomainError>): Promise<A> => {
    const exit = await Effect.runPromiseExit(effect)
    if (exit._tag === "Success") {
      return exit.value
    }
    const failReason = exit.cause.reasons.find((r) => r._tag === "Fail")
    if (failReason && failReason._tag === "Fail") {
      const err = failReason.error
      if (isDomainError(err)) {
        const error = new Error(formatDomainError(err))
        error.name = err._tag
        throw error
      }
      throw err
    }
    throw new Error(exit.cause.reasons.map((r) => String(r)).join("; "))
  }

  const health = () => runApi("/health", (api) => api.system.health())
  const shutdown = () => runApi("/shutdown", (api) => api.system.shutdown())

  const listCapabilities = (query?: {
    readonly category?: string
    readonly query?: string
    readonly actor?: string
  }) =>
    runApi("/capabilities", (api) =>
      api.capabilities.list({ query: query ?? {} })
    )

  const describeCapability = (name: string, query?: { readonly actor?: string }) =>
    runApi(`/capabilities/${name}`, (api) =>
      api.capabilities.describe({
        params: { name },
        query: query ?? {}
      })
    )

  const executeCapability = (input: {
    readonly capability: string
    readonly actor?: string
    readonly payload?: unknown
  }) =>
    runApi("/capabilities/execute", (api) =>
      api.capabilities.execute({
        payload: {
          capability: input.capability,
          ...(input.actor !== undefined ? { actor: input.actor } : {}),
          ...(input.payload !== undefined ? { payload: input.payload } : {})
        }
      })
    )

  const executeWorkerCapability = (input: {
    readonly assignmentId: string
    readonly capability: string
    readonly payload?: unknown
    readonly channel?: "direct" | "codemode"
  }) =>
    runApi("/worker/capabilities/execute", (api) =>
      api.worker.executeCapability({
        headers: { "x-mvryks-assignment": input.assignmentId },
        payload: {
          capability: input.capability,
          ...(input.channel !== undefined ? { channel: input.channel } : {}),
          ...(input.payload !== undefined ? { payload: input.payload } : {})
        }
      })
    )

  const startCodemodeRun = (input: {
    readonly assignmentId: string
    readonly runId: string
    readonly scriptSha256: string
    readonly startedAt?: string
  }) =>
    runApi("/worker/codemode/runs/start", (api) =>
      api.worker.startCodemodeRun({
        headers: { "x-mvryks-assignment": input.assignmentId },
        payload: {
          runId: input.runId,
          scriptSha256: input.scriptSha256,
          ...(input.startedAt !== undefined ? { startedAt: input.startedAt } : {})
        }
      })
    )

  const finishCodemodeRun = (input: {
    readonly assignmentId: string
    readonly runId: string
    readonly outcome: "ok" | "error" | "timeout" | "cancelled"
    readonly durationMs: number
    readonly callCount: number
    readonly outputBytes: number
    readonly errorTag?: string
  }) =>
    runApi("/worker/codemode/runs/finish", (api) =>
      api.worker.finishCodemodeRun({
        headers: { "x-mvryks-assignment": input.assignmentId },
        payload: {
          runId: input.runId,
          outcome: input.outcome,
          durationMs: input.durationMs,
          callCount: input.callCount,
          outputBytes: input.outputBytes,
          ...(input.errorTag !== undefined ? { errorTag: input.errorTag } : {})
        }
      })
    )

  const openEditor = (input: {
    readonly actor: string
    readonly documentId: string
    readonly readOnly?: boolean
    readonly mode?: "view" | "edit"
    readonly approvalId?: string
  }) =>
    runApi("/editor/open", (api) =>
      api.editor.open({
        payload: {
          actor: input.actor,
          documentId: input.documentId,
          ...(input.readOnly !== undefined ? { readOnly: input.readOnly } : {}),
          ...(input.mode !== undefined ? { mode: input.mode } : {}),
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        }
      })
    )

  const getEditorInfo = (sessionToken: string) =>
    runApi(`/editor/${sessionToken}/info`, (api) =>
      api.editor.info({ params: { token: sessionToken } })
    )

  const downloadEditorBinary = (sessionToken: string) =>
    runApi(`/editor/${sessionToken}/bin`, (api) =>
      api.editor.bin({ params: { token: sessionToken } })
    )

  const saveEditor = (input: {
    readonly actor: string
    readonly token: string
    readonly documentId: string
    readonly expectedSha256: string
    readonly bytes: Uint8Array
    readonly approvalId?: string
  }) =>
    runApi("/editor/save", (api) =>
      api.editor.save({
        payload: {
          actor: input.actor,
          token: input.token,
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          bytesBase64: Buffer.from(input.bytes).toString("base64"),
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        }
      })
    )

  const closeEditor = (sessionToken: string) =>
    runApi("/editor/close", (api) =>
      api.editor.close({ payload: { token: sessionToken } })
    )

  const ensureEditorFonts = (outDir?: string) =>
    runApi("/editor/fonts/ensure", (api) =>
      api.editor.ensureFonts({
        payload: outDir !== undefined ? { outDir } : {}
      })
    )

  const getAllFontsJs = (outDir?: string) =>
    runApi("/editor/fonts/all-fonts.js", (api) =>
      api.editor.allFontsJs({ query: outDir !== undefined ? { outDir } : {} })
    )

  const agentStatus = () => runApi("/agent/status", (api) => api.agent.status())

  const agentStart = (input: {
    readonly actor: string
    readonly workspaceCwd: string
    readonly matterId?: string
    readonly matterIds?: ReadonlyArray<string>
    readonly profileId?: string
    readonly purpose?: "general" | "research" | "drafting" | "review" | "planning" | "other"
    readonly threadId?: string
    readonly sessionId?: string
    readonly enforceOsIsolation?: boolean
    readonly dbPath?: string
    readonly agentDir?: string
    readonly noExtensions?: boolean
    readonly noSession?: boolean
  }) => runApi("/agent/start", (api) => api.agent.start({ payload: input }))

  const agentStop = () => runApi("/agent/stop", (api) => api.agent.stop())
  const agentNewSession = () => runApi("/agent/new-session", (api) => api.agent.newSession())
  const agentPrompt = (message: string) =>
    runApi("/agent/prompt", (api) => api.agent.prompt({ payload: { message } }))
  const agentAbort = () => runApi("/agent/abort", (api) => api.agent.abort())
  const submitAgentRun = (payload: {
    readonly prompt: string
    readonly assignmentId?: string
    readonly sessionId?: string
    readonly threadId?: string
    readonly streamingBehavior?: "steer" | "followUp"
    readonly wait?: boolean
    readonly matterId?: string
    readonly workspaceCwd?: string
    readonly agentDir?: string
  }) => runApi("/agent/runs", (api) => api.agent.submitRun({ payload }))
  const getAgentRunStatus = (runId: string) =>
    runApi(`/agent/runs/${runId}`, (api) => api.agent.getRunStatus({ params: { runId } }))
  const abortAgentRun = (runId: string) =>
    runApi(`/agent/runs/${runId}/abort`, (api) => api.agent.abortRun({ params: { runId } }))
  const steerAgent = (message: string, sessionId?: string) =>
    runApi("/agent/steer", (api) =>
      api.agent.steer({
        payload: { message, ...(sessionId !== undefined ? { sessionId } : {}) }
      })
    )
  const followUpAgent = (message: string, sessionId?: string) =>
    runApi("/agent/follow-up", (api) =>
      api.agent.followUp({
        payload: { message, ...(sessionId !== undefined ? { sessionId } : {}) }
      })
    )
  const disposeAgentSession = (id: string) =>
    runApi(`/agent/sessions/${id}`, (api) => api.agent.disposeSession({ params: { id } }))

  const listAgentSessions = (query?: {
    readonly cwd?: string
    readonly agentDir?: string
    readonly all?: boolean
  }) =>
    runApi("/agent/sessions", (api) =>
      api.agent.listSessions({ query: query ?? {} })
    )

  const getAgentSession = (
    id: string,
    query?: { readonly cwd?: string; readonly agentDir?: string }
  ) =>
    runApi(`/agent/sessions/${id}`, (api) =>
      api.agent.getSession({
        params: { id },
        query: query ?? {}
      })
    )

  const forkAgentSession = (
    id: string,
    payload?: { readonly cwd?: string; readonly targetCwd?: string; readonly agentDir?: string }
  ) =>
    runApi(`/agent/sessions/${id}/fork`, (api) =>
      api.agent.forkSession({
        params: { id },
        payload: payload ?? {}
      })
    )

  const listAgentProfiles = () =>
    runApi("/agent/profiles", (api) => api.agent.listProfiles())

  const assignAgentWorker = (payload: {
    readonly actor: string
    readonly profileId: string
    readonly matterIds?: ReadonlyArray<string>
    readonly capabilities?: ReadonlyArray<string>
    readonly sharedAgentDir?: string
    readonly startWorker?: boolean
    readonly enforceOsIsolation?: boolean
    readonly noExtensions?: boolean
  }) => runApi("/agent/assignments", (api) => api.agent.assignWorker({ payload }))

  const listAgentAssignments = (query?: {
    readonly profileId?: string
    readonly status?: "pending" | "running" | "stopped" | "failed" | "terminated"
  }) => runApi("/agent/assignments", (api) => api.agent.listAssignments({ query: query ?? {} }))

  const listAgentWorkers = () =>
    runApi("/agent/workers", (api) => api.agent.listWorkers())

  const stopAgentWorker = (assignmentId: string, actor: string) =>
    runApi(`/agent/workers/${assignmentId}/stop`, (api) =>
      api.agent.stopWorker({ params: { assignmentId }, payload: { actor } })
    )

  const listProviderCredentials = (query?: { readonly sharedAgentDir?: string }) =>
    runApi("/provider/credentials", (api) => api.agent.listProviderCredentials({ query: query ?? {} }))

  const setProviderCredential = (payload: {
    readonly actor: string
    readonly providerId: string
    readonly apiKey: string
    readonly env?: string
    readonly sharedAgentDir?: string
  }) => runApi("/provider/credentials", (api) => api.agent.setProviderCredential({ payload }))

  const removeProviderCredential = (
    providerId: string,
    payload: { readonly actor: string; readonly sharedAgentDir?: string }
  ) =>
    runApi(`/provider/credentials/${providerId}/remove`, (api) =>
      api.agent.removeProviderCredential({ params: { providerId }, payload })
    )

  const subscribeEvents = (
    onEvent: (event: MvryksServerEvent) => void,
    subOpts?: SubscribeEventsOptions
  ): (() => void) => {
    const controller = new AbortController()
    let closed = false

    const pump = async () => {
      try {
        const headers: Record<string, string> = {
          Accept: "text/event-stream"
        }
        if (token) {
          headers.Authorization = `Bearer ${token}`
        }
        const res = await fetch(`${baseUrl}/events`, {
          method: "GET",
          headers,
          signal: controller.signal
        })
        if (!res.ok || !res.body) {
          throw new Error(`SSE /events failed with HTTP ${res.status}`)
        }
        subOpts?.onOpen?.()
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ""

        while (!closed) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const parts = buffer.split(/\r?\n\r?\n/)
          buffer = parts.pop() ?? ""
          for (const frame of parts) {
            if (!frame.trim()) continue
            const event = parseSseFrame(frame)
            if (event) {
              onEvent(event)
            }
          }
        }
      } catch (err) {
        if (!closed && !controller.signal.aborted) {
          subOpts?.onError?.(err)
        }
      }
    }

    void pump()

    return () => {
      closed = true
      controller.abort()
    }
  }

  return {
    baseUrl,
    token,
    makeApiClient: () => makeAuthApiEffect({ baseUrl, token }),
    health,
    shutdown,
    listCapabilities,
    describeCapability,
    executeCapability,
    executeWorkerCapability,
    startCodemodeRun,
    finishCodemodeRun,
    openEditor,
    getEditorInfo,
    downloadEditorBinary,
    saveEditor,
    closeEditor,
    ensureEditorFonts,
    getAllFontsJs,
    agentStatus,
    agentStart,
    agentStop,
    agentNewSession,
    agentPrompt,
    agentAbort,
    submitAgentRun,
    getAgentRunStatus,
    abortAgentRun,
    steerAgent,
    followUpAgent,
    disposeAgentSession,
    listAgentSessions,
    getAgentSession,
    forkAgentSession,
    listAgentProfiles,
    assignAgentWorker,
    listAgentAssignments,
    listAgentWorkers,
    stopAgentWorker,
    listProviderCredentials,
    setProviderCredential,
    removeProviderCredential,
    subscribeEvents,
    promise: {
      health: () => runPromiseWithDomainError(health()),
      shutdown: () => runPromiseWithDomainError(shutdown()),
      listCapabilities: (q?: { readonly category?: string; readonly query?: string; readonly actor?: string }) =>
        runPromiseWithDomainError(listCapabilities(q)),
      describeCapability: (name: string, q?: { readonly actor?: string }) =>
        runPromiseWithDomainError(describeCapability(name, q)),
      executeCapability: (input: { readonly capability: string; readonly actor?: string; readonly payload?: unknown }) =>
        runPromiseWithDomainError(executeCapability(input)),
      executeWorkerCapability: (input: {
        readonly assignmentId: string
        readonly capability: string
        readonly payload?: unknown
        readonly channel?: "direct" | "codemode"
      }) => runPromiseWithDomainError(executeWorkerCapability(input)),
      startCodemodeRun: (input: {
        readonly assignmentId: string
        readonly runId: string
        readonly scriptSha256: string
        readonly startedAt?: string
      }) => runPromiseWithDomainError(startCodemodeRun(input)),
      finishCodemodeRun: (input: {
        readonly assignmentId: string
        readonly runId: string
        readonly outcome: "ok" | "error" | "timeout" | "cancelled"
        readonly durationMs: number
        readonly callCount: number
        readonly outputBytes: number
        readonly errorTag?: string
      }) => runPromiseWithDomainError(finishCodemodeRun(input)),
      openEditor: (input: {
        readonly actor: string
        readonly documentId: string
        readonly readOnly?: boolean
        readonly mode?: "view" | "edit"
        readonly approvalId?: string
      }) => runPromiseWithDomainError(openEditor(input)),
      getEditorInfo: (sessionToken: string) =>
        runPromiseWithDomainError(getEditorInfo(sessionToken)),
      downloadEditorBinary: (sessionToken: string) =>
        runPromiseWithDomainError(downloadEditorBinary(sessionToken)),
      saveEditor: (input: {
        readonly actor: string
        readonly token: string
        readonly documentId: string
        readonly expectedSha256: string
        readonly bytes: Uint8Array
        readonly approvalId?: string
      }) => runPromiseWithDomainError(saveEditor(input)),
      closeEditor: (sessionToken: string) =>
        runPromiseWithDomainError(closeEditor(sessionToken)),
      ensureEditorFonts: (outDir?: string) =>
        runPromiseWithDomainError(ensureEditorFonts(outDir)),
      getAllFontsJs: (outDir?: string) =>
        runPromiseWithDomainError(getAllFontsJs(outDir)),
      agentStatus: () => runPromiseWithDomainError(agentStatus()),
      agentStart: (input: {
        readonly actor: string
        readonly workspaceCwd: string
        readonly matterId?: string
        readonly matterIds?: ReadonlyArray<string>
        readonly profileId?: string
        readonly purpose?: "general" | "research" | "drafting" | "review" | "planning" | "other"
        readonly threadId?: string
        readonly sessionId?: string
        readonly enforceOsIsolation?: boolean
        readonly dbPath?: string
        readonly agentDir?: string
        readonly noExtensions?: boolean
        readonly noSession?: boolean
      }) => runPromiseWithDomainError(agentStart(input)),
      agentStop: () => runPromiseWithDomainError(agentStop()),
      agentNewSession: () => runPromiseWithDomainError(agentNewSession()),
      agentPrompt: (message: string) => runPromiseWithDomainError(agentPrompt(message)),
      agentAbort: () => runPromiseWithDomainError(agentAbort()),
      submitAgentRun: (payload: {
        readonly prompt: string
        readonly assignmentId?: string
        readonly sessionId?: string
        readonly threadId?: string
        readonly streamingBehavior?: "steer" | "followUp"
        readonly wait?: boolean
        readonly matterId?: string
        readonly workspaceCwd?: string
        readonly agentDir?: string
      }) => runPromiseWithDomainError(submitAgentRun(payload)),
      getAgentRunStatus: (runId: string) => runPromiseWithDomainError(getAgentRunStatus(runId)),
      abortAgentRun: (runId: string) => runPromiseWithDomainError(abortAgentRun(runId)),
      steerAgent: (message: string, sessionId?: string) =>
        runPromiseWithDomainError(steerAgent(message, sessionId)),
      followUpAgent: (message: string, sessionId?: string) =>
        runPromiseWithDomainError(followUpAgent(message, sessionId)),
      disposeAgentSession: (id: string) => runPromiseWithDomainError(disposeAgentSession(id)),
      listAgentSessions: (q?: { readonly cwd?: string; readonly agentDir?: string; readonly all?: boolean }) =>
        runPromiseWithDomainError(listAgentSessions(q)),
      getAgentSession: (id: string, q?: { readonly cwd?: string; readonly agentDir?: string }) =>
        runPromiseWithDomainError(getAgentSession(id, q)),
      forkAgentSession: (
        id: string,
        payload?: { readonly cwd?: string; readonly targetCwd?: string; readonly agentDir?: string }
      ) => runPromiseWithDomainError(forkAgentSession(id, payload)),
      listAgentProfiles: () => runPromiseWithDomainError(listAgentProfiles()),
      assignAgentWorker: (payload: {
        readonly actor: string
        readonly profileId: string
        readonly matterIds?: ReadonlyArray<string>
        readonly capabilities?: ReadonlyArray<string>
        readonly sharedAgentDir?: string
        readonly startWorker?: boolean
        readonly enforceOsIsolation?: boolean
        readonly noExtensions?: boolean
      }) => runPromiseWithDomainError(assignAgentWorker(payload)),
      listAgentAssignments: (query?: {
        readonly profileId?: string
        readonly status?: "pending" | "running" | "stopped" | "failed" | "terminated"
      }) => runPromiseWithDomainError(listAgentAssignments(query)),
      listAgentWorkers: () => runPromiseWithDomainError(listAgentWorkers()),
      stopAgentWorker: (assignmentId: string, actor: string) =>
        runPromiseWithDomainError(stopAgentWorker(assignmentId, actor)),
      listProviderCredentials: (query?: { readonly sharedAgentDir?: string }) =>
        runPromiseWithDomainError(listProviderCredentials(query)),
      setProviderCredential: (payload: {
        readonly actor: string
        readonly providerId: string
        readonly apiKey: string
        readonly env?: string
        readonly sharedAgentDir?: string
      }) => runPromiseWithDomainError(setProviderCredential(payload)),
      removeProviderCredential: (
        providerId: string,
        payload: { readonly actor: string; readonly sharedAgentDir?: string }
      ) => runPromiseWithDomainError(removeProviderCredential(providerId, payload))
    }
  }
}

export type MvryksTransportClient = ReturnType<typeof makeMvryksTransportClient>
