import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as NetAddress from "effect/net/NetAddress"
import * as Option from "effect/Option"
import * as Queue from "effect/Queue"
import * as Redacted from "effect/Redacted"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"
import * as HttpRouter from "effect/http/HttpRouter"
import * as HttpServer from "effect/http/HttpServer"
import * as HttpServerRequest from "effect/http/HttpServerRequest"
import * as HttpServerResponse from "effect/http/HttpServerResponse"
import * as McpServer from "effect/ai/McpServer"
import { HttpApiBuilder } from "effect/http-api"
import { toAguiEvents } from "@mvryks/maverick-runtime"
import { randomBytes, timingSafeEqual } from "node:crypto"
import * as fs from "node:fs"
import * as fsp from "node:fs/promises"
import * as http from "node:http"
import * as path from "node:path"
import {
  type CapabilitySchema,
  decodeCapabilityInput,
  describeCapabilityEffect,
  executeCapability,
  listCapabilities,
  searchCapabilities
} from "../capabilities/catalogue.ts"
import {
  AgentSessionForkInputSchema,
  AgentSessionListInputSchema,
  AgentSessionShowInputSchema,
  CapabilityEnvelopeSchema
} from "../capabilities/schemas.ts"
import type { DomainError } from "../domain/errors.ts"
import { StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { CurrentAuth, type AuthPrincipal } from "../domain/auth.ts"
import type { ActorContext } from "../domain/models.ts"
import { makeMvryksMcpRegistrations, MVRYKS_MCP_PROTOCOLS } from "../mcp/server.ts"
import { ActorService } from "../services/ActorService.ts"
import { makeRuntimeAppLayer } from "../services/AppLayer.ts"
import { AssignmentProfileService } from "../services/AssignmentProfileService.ts"
import { AuthService } from "../services/AuthService.ts"
import { CodeModeService } from "../services/CodeModeService.ts"
import { ConverterService } from "../services/ConverterService.ts"
import { EditorSessionService } from "../services/EditorSessionService.ts"
import { JobService } from "../services/JobService.ts"
import { MaverickSupervisor } from "../services/MaverickSupervisor.ts"
import { PolicyService } from "../services/PolicyService.ts"
import { WorkspaceService } from "../services/WorkspaceService.ts"
import {
  BearerAuthMiddleware,
  BearerUnauthorized,
  MvryksApi,
  type MvryksServerEvent
} from "../transport/ApiContract.ts"
import {
  readRuntimeDiscovery,
  resolveRuntimeFilePath,
  type RuntimeDiscoveryInfo
} from "../transport/Discovery.ts"

export { readRuntimeDiscovery, resolveRuntimeFilePath, type RuntimeDiscoveryInfo }

export interface ServiceDaemonOptions {
  readonly dbPath: string
  readonly port?: number
  readonly runtimeFile?: string
  readonly token?: string
  readonly maverickCliPath?: string
}

const textEncoder = new TextEncoder()

const decodeJsonBody = <S extends CapabilitySchema>(
  req: HttpServerRequest.HttpServerRequest,
  schema: S
): Effect.Effect<S["Type"], ValidationFailed> =>
  req.json.pipe(
    Effect.mapError((err) => new ValidationFailed({ field: "body", reason: String(err) })),
    Effect.flatMap((json) => decodeCapabilityInput(schema, json))
  )

const verifyTokenConstantTime = (expectedToken: string, candidateToken: string): boolean => {
  const expectedBuf = Buffer.from(expectedToken, "utf8")
  const candidateBuf = Buffer.from(candidateToken, "utf8")
  if (expectedBuf.byteLength !== candidateBuf.byteLength) return false
  return timingSafeEqual(expectedBuf, candidateBuf)
}

const writeUserTokenFile = (dbPath: string, token: string): void => {
  const tokenFile = path.join(path.dirname(dbPath), "user.token")
  fs.mkdirSync(path.dirname(tokenFile), { recursive: true })
  fs.writeFileSync(tokenFile, token, { encoding: "utf8", mode: 0o600 })
  try {
    fs.chmodSync(tokenFile, 0o600)
  } catch {
    // Best-effort on Windows
  }
}

const extractBearerToken = (req: HttpServerRequest.HttpServerRequest): string | undefined => {
  const header = req.headers.authorization
  if (!header || !header.startsWith("Bearer ")) return undefined
  const token = header.slice("Bearer ".length).trim()
  return token.length > 0 ? token : undefined
}

const unauthorizedResponse = () =>
  HttpServerResponse.jsonUnsafe(
    {
      ok: false,
      error: {
        tag: "Unauthorized",
        reason: "Missing or invalid bearer token"
      }
    },
    { status: 401 }
  )

const domainErrorToStatus = (err: DomainError): number => {
  switch (err._tag) {
    case "ValidationFailed":
      return 400
    case "Unauthorized":
    case "ApprovalRequired":
      return 403
    case "NotFound":
    case "ShareUnavailable":
      return 404
    case "FileConflict":
      return 409
    case "StorageError":
      return 500
  }
}

const domainErrorResponse = (err: DomainError) =>
  HttpServerResponse.jsonUnsafe(
    {
      ok: false,
      error: {
        tag: err._tag,
        detail: err
      }
    },
    { status: domainErrorToStatus(err) }
  )

const safeDecodeParam = (raw: string): string => {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

const resolveOptionalActor = (_actorInput: string | undefined) =>
  Effect.gen(function*() {
    const auth = yield* CurrentAuth
    return auth.kind === "user" ? auth.actor : (undefined as ActorContext | undefined)
  })

const requireUserActor: Effect.Effect<ActorContext, Unauthorized, CurrentAuth> = Effect.gen(function*() {
  const auth = yield* CurrentAuth
  if (auth.kind !== "user") {
    return yield* new Unauthorized({
      actorId: "service",
      action: "auth.user",
      reason: "A per-user bearer token is required for this operation"
    })
  }
  return auth.actor
})

const formatSseEvent = (eventName: string, payload: MvryksServerEvent): string =>
  `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`

const makeApiLayer = (params: {
  readonly token: string
  readonly dbPath: string
  readonly startedAt: string
  readonly triggerShutdown: () => Effect.Effect<void>
}) => {
  const { token, dbPath, startedAt, triggerShutdown } = params
  const defaultFontsDir = path.join(path.dirname(dbPath), "euro-office-fonts")

  const BearerAuthLive = Layer.effect(
    BearerAuthMiddleware,
    Effect.gen(function*() {
      const auth = yield* AuthService
      return {
        bearer: (effect, { credential }) =>
          Effect.gen(function*() {
            const candidate = Redacted.value(credential).trim()
            if (verifyTokenConstantTime(token, candidate)) {
              return yield* Effect.provideService(effect, CurrentAuth, { kind: "service" })
            }
            const principal = yield* auth.resolveToken(candidate).pipe(
              Effect.catchTag("StorageError", () =>
                Effect.fail(new BearerUnauthorized({ reason: "Token lookup failed" }))
              )
            )
            if (!principal) {
              return yield* new BearerUnauthorized({ reason: "Missing or invalid bearer token" })
            }
            return yield* Effect.provideService(effect, CurrentAuth, {
              kind: "user",
              actor: principal.actor,
              tokenId: principal.tokenId
            })
          })
      }
    })
  )

  const SystemGroupLive = HttpApiBuilder.group(MvryksApi, "system", (handlers) =>
    handlers
      .handle("health", () =>
        Effect.gen(function*() {
          const server = yield* HttpServer.HttpServer
          const workspace = yield* WorkspaceService
          const maverick = yield* MaverickSupervisor
          const wsRes = yield* Effect.result(workspace.getWorkspace)
          const mavStatus = yield* maverick.getSupervisorStatus
          const port = NetAddress.isInetAddress(server.address) ? server.address.port : 0

          return {
            ok: true as const,
            pid: process.pid,
            port,
            dbPath,
            startedAt,
            workspace: Result.isSuccess(wsRes) ? wsRes.success : null,
            maverick: mavStatus
          }
        })
      )
      .handle("shutdown", () =>
        Effect.gen(function*() {
          yield* Effect.forkDetach(Effect.sleep("15 millis").pipe(Effect.andThen(triggerShutdown())))
          return { ok: true as const, shuttingDown: true }
        })
      )
  )

  const CapabilitiesGroupLive = HttpApiBuilder.group(MvryksApi, "capabilities", (handlers) =>
    handlers
      .handle("list", ({ query }) =>
        Effect.gen(function*() {
          const category = query.category?.trim() || undefined
          const searchQuery = query.query?.trim() || undefined
          const actor = yield* resolveOptionalActor(query.actor)
          const opts = {
            ...(category !== undefined ? { category } : {}),
            ...(actor ? { actorRole: actor.role } : {})
          }
          return searchQuery ? searchCapabilities(searchQuery, opts) : listCapabilities(opts)
        })
      )
      .handle("describe", ({ params, query }) =>
        Effect.gen(function*() {
          const rawName = safeDecodeParam(params.name)
          const actor = yield* resolveOptionalActor(query.actor)
          return yield* describeCapabilityEffect(rawName, actor)
        })
      )
      .handle("execute", ({ payload }) =>
        Effect.gen(function*() {
          const auth = yield* CurrentAuth
          if (auth.kind !== "user") {
            const bootstrapCapabilities = new Set(["workspace.init", "workspace.status", "system.status"])
            if (!bootstrapCapabilities.has(payload.capability)) {
              return yield* new Unauthorized({
                actorId: "service",
                action: "capability.execute",
                reason: "A per-user bearer token is required for direct capability execution"
              })
            }
            const result = yield* executeCapability(payload.capability, undefined, payload.payload)
            if (payload.capability === "workspace.init") {
              const authSvc = yield* AuthService
              const issued = yield* Effect.option(authSvc.ensureOwnerBootstrapToken)
              if (Option.isSome(issued) && issued.value !== null) {
                writeUserTokenFile(dbPath, issued.value.token)
              }
            }
            return result
          }
          return yield* executeCapability(payload.capability, auth.actor.handle, payload.payload)
        })
      )
  )

  const EditorGroupLive = HttpApiBuilder.group(MvryksApi, "editor", (handlers) =>
    handlers
      .handle("open", ({ payload }) =>
        Effect.gen(function*() {
          const editorSessions = yield* EditorSessionService
          const actor = yield* requireUserActor
          return yield* editorSessions.openSession(actor, {
            documentId: payload.documentId,
            ...(payload.readOnly !== undefined ? { readOnly: payload.readOnly } : {})
          })
        })
      )
      .handle("info", ({ params }) =>
        EditorSessionService.use((svc) => svc.getSessionInfo(safeDecodeParam(params.token)))
      )
      .handle("bin", ({ params }) =>
        EditorSessionService.use((svc) => svc.getSessionBinary(safeDecodeParam(params.token)))
      )
      .handle("save", ({ payload }) =>
        Effect.gen(function*() {
          const editorSessions = yield* EditorSessionService
          const actor = yield* requireUserActor
          const bytes = new Uint8Array(Buffer.from(payload.bytesBase64, "base64"))
          return yield* editorSessions.saveSessionBytes(actor, {
            token: payload.token,
            documentId: payload.documentId,
            expectedSha256: payload.expectedSha256,
            bytes
          })
        })
      )
      .handle("close", ({ payload }) =>
        EditorSessionService.use((svc) => svc.closeSession(payload.token)).pipe(
          Effect.as({ closed: true })
        )
      )
      .handle("ensureFonts", ({ payload }) =>
        Effect.gen(function*() {
          const conv = yield* ConverterService
          const outDir = payload.outDir?.trim() || defaultFontsDir
          const info = yield* conv.ensureFontList(outDir)
          const rawContent = yield* Effect.tryPromise({
            try: () => fsp.readFile(info.allFontsJs, "utf8"),
            catch: (err) =>
              new StorageError({
                operation: "editor.fonts.ensure.read",
                detail: err instanceof Error ? err.message : String(err)
              })
          })
          return {
            dir: info.dir,
            allFontsJsPath: info.allFontsJs,
            allFontsJsContent: rawContent.replace(/^\uFEFF/, ""),
            files: Array.from(info.files)
          }
        })
      )
      .handle("allFontsJs", ({ query }) =>
        Effect.gen(function*() {
          const conv = yield* ConverterService
          const outDir = query.outDir?.trim() || defaultFontsDir
          const info = yield* conv.ensureFontList(outDir)
          const rawContent = yield* Effect.tryPromise({
            try: () => fsp.readFile(info.allFontsJs, "utf8"),
            catch: (err) =>
              new StorageError({
                operation: "editor.fonts.allFontsJs.read",
                detail: err instanceof Error ? err.message : String(err)
              })
          })
          return rawContent.replace(/^\uFEFF/, "")
        })
      )
  )

  const AgentGroupLive = HttpApiBuilder.group(MvryksApi, "agent", (handlers) =>
    handlers
      .handle("status", () => MaverickSupervisor.use((s) => s.getSupervisorStatus))
      .handle("start", ({ payload }) =>
        Effect.gen(function*() {
          const profiles = yield* AssignmentProfileService
          const actor = yield* requireUserActor
          const matterIds = payload.matterIds ?? (payload.matterId ? [payload.matterId] : [])
          const server = yield* HttpServer.HttpServer
          const port = NetAddress.isInetAddress(server.address) ? server.address.port : 0
          const result = yield* profiles.assignWorker({
            actorHandle: actor.handle,
            profileId: payload.profileId ?? "maverick-legal",
            matterIds,
            purpose: payload.purpose ?? "general",
            dbPath: payload.dbPath?.trim() || dbPath,
            startWorker: true,
            ...(payload.enforceOsIsolation !== undefined
              ? { enforceOsIsolation: payload.enforceOsIsolation }
              : {}),
            mcpServerUrl: `http://127.0.0.1:${port}/mcp`,
            mcpServerHeaders: { Authorization: `Bearer ${token}` },
            ...(payload.threadId !== undefined ? { threadId: payload.threadId } : {}),
            ...(payload.agentDir !== undefined ? { agentDir: payload.agentDir } : {}),
            ...(payload.noExtensions !== undefined ? { noExtensions: payload.noExtensions } : {})
          })
          return {
            assignment: result.context,
            worker: result.worker,
            state: result.worker?.session ?? null,
            sessionId: result.worker?.session?.sessionId ?? null
          }
        })
      )
      .handle("stop", () => MaverickSupervisor.use((s) => s.stop).pipe(Effect.as({ stopped: true })))
      .handle("newSession", () =>
        MaverickSupervisor.use((s) => s.newSession).pipe(Effect.map((started) => ({ started })))
      )
      .handle("prompt", ({ payload }) =>
        MaverickSupervisor.use((s) => s.prompt(payload.message)).pipe(
          Effect.map((disposition) => ({ disposition }))
        )
      )
      .handle("abort", () => MaverickSupervisor.use((s) => s.abort).pipe(Effect.as({ aborted: true })))
      .handle("listSessions", ({ query }) =>
        MaverickSupervisor.use((s) =>
          s.listSessions({
            ...(query.cwd !== undefined ? { cwd: query.cwd } : {}),
            ...(query.agentDir !== undefined ? { agentDir: query.agentDir } : {}),
            ...(query.all !== undefined ? { all: query.all } : {})
          })
        )
      )
      .handle("getSession", ({ params, query }) =>
        MaverickSupervisor.use((s) =>
          s.getSession({
            sessionIdOrPath: safeDecodeParam(params.id),
            ...(query.cwd !== undefined ? { cwd: query.cwd } : {}),
            ...(query.agentDir !== undefined ? { agentDir: query.agentDir } : {})
          })
        )
      )
      .handle("forkSession", ({ params, payload }) =>
        MaverickSupervisor.use((s) =>
          s.forkSession({
            sessionIdOrPath: safeDecodeParam(params.id),
            ...(payload.cwd !== undefined ? { cwd: payload.cwd } : {}),
            ...(payload.targetCwd !== undefined ? { targetCwd: payload.targetCwd } : {}),
            ...(payload.agentDir !== undefined ? { agentDir: payload.agentDir } : {})
          })
        )
      )
      .handle("disposeSession", ({ params }) =>
        MaverickSupervisor.use((s) => s.disposeSession(safeDecodeParam(params.id)))
      )
      .handle("submitRun", ({ payload }) =>
        Effect.gen(function*() {
          const maverick = yield* MaverickSupervisor
          if (payload.assignmentId !== undefined) {
            const assignmentId = payload.assignmentId
            yield* Effect.gen(function*() {
              const profiles = yield* AssignmentProfileService
              const assembled = yield* profiles.assembleContextForAssignment(assignmentId)
              yield* maverick.updateWorkerContext(assignmentId, assembled)
            }).pipe(Effect.ignore)
          }
          return yield* maverick.submitRun({
            prompt: payload.prompt,
            ...(payload.assignmentId !== undefined ? { assignmentId: payload.assignmentId } : {}),
            ...(payload.sessionId !== undefined ? { sessionId: payload.sessionId } : {}),
            ...(payload.streamingBehavior !== undefined ? { streamingBehavior: payload.streamingBehavior } : {}),
            ...(payload.wait !== undefined ? { wait: payload.wait } : {})
          })
        })
      )
      .handle("getRunStatus", ({ params }) =>
        MaverickSupervisor.use((s) => s.getRunStatus(safeDecodeParam(params.runId)))
      )
      .handle("abortRun", ({ params }) =>
        MaverickSupervisor.use((s) => s.abortRun(safeDecodeParam(params.runId)))
      )
      .handle("steer", ({ payload }) =>
        MaverickSupervisor.use((s) => s.steer(payload.message, payload.sessionId))
      )
      .handle("followUp", ({ payload }) =>
        MaverickSupervisor.use((s) => s.followUp(payload.message, payload.sessionId))
      )
      .handle("listProfiles", () => AssignmentProfileService.use((s) => s.listProfiles))
      .handle("assignWorker", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const profiles = yield* AssignmentProfileService
          return yield* profiles
            .assignWorker({
              actorHandle: actor.handle,
              profileId: payload.profileId,
              dbPath,
              ...(payload.matterIds !== undefined ? { matterIds: payload.matterIds } : {}),
              ...(payload.capabilities !== undefined ? { capabilities: payload.capabilities } : {}),
              ...(payload.sharedAgentDir !== undefined ? { sharedAgentDir: payload.sharedAgentDir } : {}),
              ...(payload.startWorker !== undefined ? { startWorker: payload.startWorker } : {}),
              ...(payload.enforceOsIsolation !== undefined ? { enforceOsIsolation: payload.enforceOsIsolation } : {}),
              ...(payload.noExtensions !== undefined ? { noExtensions: payload.noExtensions } : {})
            })
            .pipe(Effect.map((r) => ({ ...r })))
        })
      )
      .handle("listAssignments", ({ query }) =>
        AssignmentProfileService.use((s) =>
          s.listAssignments({
            ...(query.profileId !== undefined ? { profileId: query.profileId } : {}),
            ...(query.status !== undefined ? { status: query.status } : {})
          })
        )
      )
      .handle("listWorkers", () => MaverickSupervisor.use((s) => s.listWorkers))
      .handle("stopWorker", ({ params }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const profiles = yield* AssignmentProfileService
          return yield* profiles.stopAssignment({
            actorHandle: actor.handle,
            assignmentId: safeDecodeParam(params.assignmentId)
          })
        })
      )
      .handle("listProviderCredentials", ({ query }) =>
        AssignmentProfileService.use((s) =>
          s.listProviderCredentials(
            query.sharedAgentDir !== undefined ? { sharedAgentDir: query.sharedAgentDir } : undefined
          )
        )
      )
      .handle("setProviderCredential", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const profiles = yield* AssignmentProfileService
          return yield* profiles.setProviderCredential({
            actorHandle: actor.handle,
            providerId: payload.providerId,
            apiKey: payload.apiKey,
            ...(payload.env !== undefined ? { env: payload.env } : {}),
            ...(payload.sharedAgentDir !== undefined ? { sharedAgentDir: payload.sharedAgentDir } : {})
          })
        })
      )
      .handle("removeProviderCredential", ({ params, payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const profiles = yield* AssignmentProfileService
          return yield* profiles.removeProviderCredential({
            actorHandle: actor.handle,
            providerId: safeDecodeParam(params.providerId),
            ...(payload.sharedAgentDir !== undefined ? { sharedAgentDir: payload.sharedAgentDir } : {})
          })
        })
      )
  )

  const WorkerGroupLive = HttpApiBuilder.group(MvryksApi, "worker", (handlers) =>
    handlers
      .handle("executeCapability", ({ headers, payload }) =>
        Effect.gen(function*() {
          const policy = yield* PolicyService
          const assignment = yield* policy.resolveTrustedAssignment(headers["x-mvryks-assignment"])
          return yield* executeCapability(payload.capability, assignment.actorHandle, payload.payload, {
            assignment,
            channel: "codemode"
          })
        })
      )
      .handle("startCodemodeRun", ({ headers, payload }) =>
        Effect.gen(function*() {
          const policy = yield* PolicyService
          const actors = yield* ActorService
          const codeMode = yield* CodeModeService
          const assignment = yield* policy.resolveTrustedAssignment(headers["x-mvryks-assignment"])
          const actor = yield* actors.resolveActor(assignment.actorHandle, "agent")
          yield* policy.enforce({
            assignment,
            actor,
            capability: "codemode.run.start",
            action: "codemode.run.start",
            channel: "codemode"
          })
          return yield* codeMode.startRun({
            actor,
            assignment,
            runId: payload.runId,
            scriptSha256: payload.scriptSha256,
            ...(payload.startedAt !== undefined ? { startedAt: payload.startedAt } : {})
          })
        })
      )
      .handle("finishCodemodeRun", ({ headers, payload }) =>
        Effect.gen(function*() {
          const policy = yield* PolicyService
          const actors = yield* ActorService
          const codeMode = yield* CodeModeService
          const assignment = yield* policy.resolveTrustedAssignment(headers["x-mvryks-assignment"])
          const actor = yield* actors.resolveActor(assignment.actorHandle, "agent")
          yield* policy.enforce({
            assignment,
            actor,
            capability: "codemode.run.finish",
            action: "codemode.run.finish",
            channel: "codemode"
          })
          return yield* codeMode.finishRun({
            actor,
            assignment,
            runId: payload.runId,
            outcome: payload.outcome,
            durationMs: payload.durationMs,
            callCount: payload.callCount,
            outputBytes: payload.outputBytes,
            ...(payload.errorTag !== undefined ? { errorTag: payload.errorTag } : {})
          })
        })
      )
  )

  return HttpApiBuilder.layer(MvryksApi).pipe(
    Layer.provide(
      Layer.mergeAll(SystemGroupLive, CapabilitiesGroupLive, EditorGroupLive, AgentGroupLive, WorkerGroupLive)
    ),
    Layer.provide(BearerAuthLive)
  )
}

const makeExtraRoutes = (params: { readonly token: string }) => {
  const { token } = params

  const resolveAuth = (req: HttpServerRequest.HttpServerRequest) =>
    Effect.gen(function*() {
      const candidate = extractBearerToken(req)
      if (!candidate) return null as AuthPrincipal | null
      if (verifyTokenConstantTime(token, candidate)) return { kind: "service" } as AuthPrincipal
      const auth = yield* AuthService
      const principal = yield* auth.resolveToken(candidate)
      return principal === null
        ? null
        : ({ kind: "user", actor: principal.actor, tokenId: principal.tokenId } as AuthPrincipal)
    })

  const withAuth = <E, R>(
    handler: (
      req: HttpServerRequest.HttpServerRequest,
      auth: AuthPrincipal
    ) => Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>
  ) =>
    Effect.gen(function*() {
      const req = yield* HttpServerRequest.HttpServerRequest
      const auth = yield* resolveAuth(req)
      if (!auth) return unauthorizedResponse()
      return yield* handler(req, auth)
    })

  const runDomain = <A, R>(effect: Effect.Effect<A, DomainError, R>) =>
    Effect.result(effect).pipe(
      Effect.map((res) =>
        Result.isSuccess(res)
          ? HttpServerResponse.jsonUnsafe({ ok: true, data: res.success })
          : domainErrorResponse(res.failure)
      )
    )

  return HttpRouter.addAll([
    // SSE stream for Maverick RPC events and JobService updates
    HttpRouter.route(
      "GET",
      "/events",
      withAuth(() =>
        Effect.gen(function*() {
          const maverick = yield* MaverickSupervisor
          const jobs = yield* JobService

          const stream = Stream.callback<Uint8Array>((queue) =>
            Effect.gen(function*() {
              const push = (chunk: string) => {
                Queue.offerUnsafe(queue, textEncoder.encode(chunk))
              }

              push(": connected\n\n")

              const unsubMaverick = maverick.subscribe((event) => {
                const timestamp = new Date().toISOString()
                push(
                  formatSseEvent("maverick", {
                    channel: "maverick",
                    event,
                    timestamp
                  })
                )
                for (const aguiEvent of toAguiEvents(event)) {
                  push(
                    formatSseEvent("agui", {
                      channel: "agui",
                      event: aguiEvent,
                      timestamp
                    })
                  )
                }
              })

              const unsubJobs = jobs.subscribe((job) => {
                push(
                  formatSseEvent("job", {
                    channel: "job",
                    job,
                    timestamp: new Date().toISOString()
                  })
                )
              })

              const keepAlive = setInterval(() => {
                push(": keepalive\n\n")
              }, 15_000)
              keepAlive.unref()

              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  clearInterval(keepAlive)
                  unsubMaverick()
                  unsubJobs()
                })
              )
            })
          )

          return HttpServerResponse.stream(stream, {
            contentType: "text/event-stream",
            headers: {
              "cache-control": "no-cache",
              connection: "keep-alive"
            }
          })
        })
      )
    ),

    // Backwards-compatible Stage 1-3 aliases
    HttpRouter.route(
      "POST",
      "/capability",
      withAuth((req, auth) =>
        runDomain(
          Effect.gen(function*() {
            if (auth.kind !== "user") {
              return yield* new Unauthorized({
                actorId: "service",
                action: "capability.execute",
                reason: "A per-user bearer token is required for direct capability execution"
              })
            }
            const env = yield* decodeJsonBody(req, CapabilityEnvelopeSchema)
            return yield* executeCapability(env.capability, auth.actor.handle, env.payload)
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/newSession",
      withAuth(() =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const started = yield* maverick.newSession
            return { started }
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/sessions/list",
      withAuth((req) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentSessionListInputSchema)
            return yield* maverick.listSessions({
              ...(p.cwd !== undefined ? { cwd: p.cwd } : {}),
              ...(p.agentDir !== undefined ? { agentDir: p.agentDir } : {}),
              ...(p.all !== undefined ? { all: p.all } : {})
            })
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/sessions/show",
      withAuth((req) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentSessionShowInputSchema)
            return yield* maverick.getSession({
              sessionIdOrPath: p.sessionId,
              ...(p.cwd !== undefined ? { cwd: p.cwd } : {}),
              ...(p.agentDir !== undefined ? { agentDir: p.agentDir } : {})
            })
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/sessions/fork",
      withAuth((req) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentSessionForkInputSchema)
            return yield* maverick.forkSession({
              sessionIdOrPath: p.sessionId,
              ...(p.cwd !== undefined ? { cwd: p.cwd } : {}),
              ...(p.targetCwd !== undefined ? { targetCwd: p.targetCwd } : {}),
              ...(p.agentDir !== undefined ? { agentDir: p.agentDir } : {})
            })
          })
        )
      )
    )
  ])
}

export const runServiceDaemon = (options: ServiceDaemonOptions) =>
  Effect.gen(function*() {
    fs.mkdirSync(path.dirname(options.dbPath), { recursive: true })
    const runtimeFile = resolveRuntimeFilePath(options.runtimeFile)
    const token = options.token?.trim() || randomBytes(32).toString("hex")
    const startedAt = new Date().toISOString()
    const shutdownDeferred = yield* Deferred.make<void>()

    const runtimeLayer = makeRuntimeAppLayer(
      options.dbPath,
      options.maverickCliPath !== undefined ? { maverickCliPath: options.maverickCliPath } : undefined
    )
    const httpServerLayer = NodeHttpServer.layer(() => http.createServer(), {
      host: "127.0.0.1",
      port: options.port ?? 0
    })

    const apiRoutesLayer = makeApiLayer({
      token,
      dbPath: options.dbPath,
      startedAt,
      triggerShutdown: () => Deferred.succeed(shutdownDeferred, undefined).pipe(Effect.asVoid)
    })

    const extraRoutesLayer = makeExtraRoutes({ token })

    const mcpHttpLayer = McpServer.layerHttp({
      name: "mvryks",
      version: "0.1.0",
      instructions:
        "mvryks scoped Streamable HTTP MCP server. Pass Bearer auth and x-mvryks-assignment header for scoped assignment tools.",
      path: "/mcp",
      protocols: MVRYKS_MCP_PROTOCOLS,
      registrations: makeMvryksMcpRegistrations("owner", undefined, {
        expectedBearerToken: token,
        restrictUnscopedByDefault: true
      })
    })

    const serveLayer = HttpRouter.serve(Layer.mergeAll(apiRoutesLayer, extraRoutesLayer, mcpHttpLayer), {
      disableLogger: true,
      disableListenLog: true
    })

    const discoveryLayer = Layer.effectDiscard(
      Effect.gen(function*() {
        const server = yield* HttpServer.HttpServer
        const port = NetAddress.isInetAddress(server.address) ? server.address.port : (options.port ?? 0)
        const info: RuntimeDiscoveryInfo = {
          pid: process.pid,
          port,
          dbPath: options.dbPath,
          token,
          startedAt
        }

        yield* Effect.acquireRelease(
          Effect.sync(() => {
            fs.mkdirSync(path.dirname(runtimeFile), { recursive: true })
            fs.writeFileSync(runtimeFile, JSON.stringify(info, null, 2), {
              encoding: "utf8",
              mode: 0o600
            })
            try {
              fs.chmodSync(runtimeFile, 0o600)
            } catch {
              // Best-effort on Windows
            }
          }),
          () =>
            Effect.sync(() => {
              try {
                if (fs.existsSync(runtimeFile)) {
                  const existing = JSON.parse(fs.readFileSync(runtimeFile, "utf8")) as Partial<RuntimeDiscoveryInfo>
                  if (existing.token === token && existing.pid === process.pid) {
                    fs.rmSync(runtimeFile, { force: true })
                  }
                }
              } catch {
                // Ignore cleanup failure on shutdown
              }
            })
        )
      })
    )

    const bootstrapAuthLayer = Layer.effectDiscard(
      Effect.gen(function*() {
        const auth = yield* AuthService
        const issued = yield* Effect.option(auth.ensureOwnerBootstrapToken)
        if (Option.isNone(issued) || issued.value === null) return
        writeUserTokenFile(options.dbPath, issued.value.token)
      })
    )

    const fullLayer = Layer.mergeAll(serveLayer, discoveryLayer, bootstrapAuthLayer).pipe(
      Layer.provideMerge(Layer.mergeAll(runtimeLayer, httpServerLayer))
    )

    yield* Effect.scoped(
      Effect.gen(function*() {
        yield* Layer.build(fullLayer)
        yield* Deferred.await(shutdownDeferred)
      })
    )
  })
