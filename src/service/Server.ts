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
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto"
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
import { ALWAYS_DENIED_FOR_AGENTS } from "../domain/policyRules.ts"
import { makeMvryksMcpRegistrations, MVRYKS_MCP_PROTOCOLS } from "../mcp/server.ts"
import { runtimeEventToAguiEvents } from "../runtime/agui.ts"
import type { RuntimeEvent } from "../runtime/contract.ts"
import { ActorService } from "../services/ActorService.ts"
import { makeRuntimeAppLayer } from "../services/AppLayer.ts"
import { AssignmentProfileService } from "../services/AssignmentProfileService.ts"
import { AuditService } from "../services/AuditService.ts"
import { AuthService } from "../services/AuthService.ts"
import { CodeModeService } from "../services/CodeModeService.ts"
import { ConverterService } from "../services/ConverterService.ts"
import { DocumentService } from "../features/documents/public.ts"
import { EditorSessionService } from "../features/editor/public.ts"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import { ApprovalService } from "../services/ApprovalService.ts"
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
  if (auth.kind !== "user" || auth.actor.performerKind !== "human") {
    return yield* new Unauthorized({
      actorId: auth.kind === "worker_assignment" ? auth.actor.userId : "service",
      action: "auth.user",
      reason: "A per-user human bearer token is required for this operation"
    })
  }
  return auth.actor
})

const requireHumanOwner = (action: string): Effect.Effect<ActorContext, Unauthorized, CurrentAuth> =>
  Effect.gen(function*() {
    const actor = yield* requireUserActor
    if (actor.role !== "owner") {
      return yield* new Unauthorized({
        actorId: actor.userId,
        action,
        reason: `Action "${action}" requires human owner authority`
      })
    }
    return actor
  })

const requireWorkerAssignmentPrincipal = (
  headerAssignmentId: string | undefined,
  action: string
): Effect.Effect<Extract<AuthPrincipal, { readonly kind: "worker_assignment" }>, Unauthorized, CurrentAuth> =>
  Effect.gen(function*() {
    const auth = yield* CurrentAuth
    if (auth.kind !== "worker_assignment") {
      return yield* new Unauthorized({
        actorId: auth.kind === "user" ? auth.actor.userId : "service",
        action,
        reason: "A scoped per-worker assignment bearer token is required for /worker/* endpoints"
      })
    }
    const trimmedHeader = headerAssignmentId?.trim()
    if (trimmedHeader && auth.assignmentId !== trimmedHeader) {
      return yield* new Unauthorized({
        actorId: auth.actor.userId,
        action,
        reason: `Worker token is scoped to "${auth.assignmentId}", not "${trimmedHeader}"`
      })
    }
    return auth
  })

const makeSlidingWindowLimiter = (maxRequests: number, windowMs: number) => {
  const buckets = new Map<string, Array<number>>()
  return (key: string): boolean => {
    const now = Date.now()
    const cutoff = now - windowMs
    const existing = buckets.get(key)
    const fresh = existing ? existing.filter((ts) => ts > cutoff) : []
    if (fresh.length >= maxRequests) {
      buckets.set(key, fresh)
      return false
    }
    fresh.push(now)
    buckets.set(key, fresh)
    return true
  }
}

const resolveBearerPrincipal = (token: string, rawCredential: string) =>
  Effect.gen(function*() {
    const candidate = rawCredential.trim()
    if (!candidate) return null as AuthPrincipal | null
    const auth = yield* AuthService
    if (candidate.startsWith("mvrkw_")) {
      const worker = yield* auth.resolveWorkerToken(candidate)
      if (!worker) return null as AuthPrincipal | null
      return {
        kind: "worker_assignment",
        assignmentId: worker.assignmentId,
        workerId: worker.workerId,
        profileId: worker.profileId,
        actor: worker.actor,
        tokenId: worker.tokenId
      } satisfies AuthPrincipal
    }
    if (verifyTokenConstantTime(token, candidate)) {
      return { kind: "service" } satisfies AuthPrincipal
    }
    const principal = yield* auth.resolveToken(candidate)
    return principal === null
      ? null
      : ({ kind: "user", actor: principal.actor, tokenId: principal.tokenId } satisfies AuthPrincipal)
  })

const formatSseEvent = (eventName: string, payload: MvryksServerEvent): string =>
  `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`

interface PendingApprovalInterrupt {
  readonly interruptId: string
  readonly approvalId: string
  readonly assignmentId: string
  readonly actorHandle: string
  readonly capability: string
  readonly payload: unknown
  readonly channel: "direct" | "codemode"
  readonly runId: string | null
}

const deriveApprovalContentHash = (capability: string, payload: unknown): string => {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    const rec = payload as Record<string, unknown>
    if (typeof rec.bytesBase64 === "string" && rec.bytesBase64.length > 0) {
      return createHash("sha256").update(Buffer.from(rec.bytesBase64, "base64")).digest("hex")
    }
    if (typeof rec.newContent === "string") {
      return createHash("sha256").update(Buffer.from(rec.newContent, "utf8")).digest("hex")
    }
    if (typeof rec.content === "string") {
      return createHash("sha256").update(Buffer.from(rec.content, "utf8")).digest("hex")
    }
    if (typeof rec.expectedSha256 === "string" && rec.expectedSha256.length > 0) {
      return rec.expectedSha256
    }
    if (typeof rec.expectedTargetSha256 === "string" && rec.expectedTargetSha256.length > 0) {
      return rec.expectedTargetSha256
    }
  }
  return createHash("sha256").update(JSON.stringify({ capability, payload })).digest("hex")
}

const handleWorkerApprovalRequired = (
  pendingInterrupts: Map<string, PendingApprovalInterrupt>,
  params: {
    readonly assignment: TrustedAssignmentContext
    readonly capability: string
    readonly payload: unknown
    readonly channel: "direct" | "codemode"
    readonly action: string
    readonly subjectKind: string
    readonly subjectId: string
    readonly contentHash?: string | undefined
    readonly targetDocId?: string | undefined
    readonly targetVersion?: number | undefined
  }
) =>
  Effect.gen(function*() {
    const actors = yield* ActorService
    const approvals = yield* ApprovalService
    const docs = yield* DocumentService
    const maverick = yield* MaverickSupervisor

    const actorOpt = yield* Effect.option(actors.resolveAssignmentActor(params.assignment.actorHandle))
    let matterId: string | null = params.assignment.matterIds[0] ?? null
    let targetVersion: number | null = params.targetVersion ?? null
    const resolvedDocId =
      params.targetDocId ?? (params.subjectKind === "Document" && params.subjectId.trim().length > 0 ? params.subjectId : null)
    if (Option.isSome(actorOpt) && resolvedDocId !== null) {
      const histOpt = yield* Effect.option(docs.getDocumentHistory(actorOpt.value, resolvedDocId))
      if (Option.isSome(histOpt)) {
        matterId = histOpt.value.document.matterId
        targetVersion ??= histOpt.value.versions[0]?.versionNo ?? null
      }
    }

    const interruptId = `intr_${randomUUID().replaceAll("-", "").slice(0, 12)}`
    const pausedRunId = yield* maverick.pauseActiveRunForAssignment(params.assignment.assignmentId)
    const contentHash = params.contentHash ?? deriveApprovalContentHash(params.capability, params.payload)
    const payloadJson = (() => {
      try {
        return JSON.stringify(params.payload ?? {})
      } catch {
        return "{}"
      }
    })()

    const approvalOpt = Option.isSome(actorOpt)
      ? yield* Effect.option(
          approvals.requestApproval(actorOpt.value, {
            assignmentId: params.assignment.assignmentId,
            workerId: params.assignment.workerId,
            matterId,
            resource: params.subjectKind,
            operation: params.action,
            targetDocId: resolvedDocId,
            targetVersion,
            contentHash,
            policyVersion: params.assignment.policyVersion,
            correlationId: params.assignment.correlationId,
            interruptId,
            runId: pausedRunId,
            capability: params.capability,
            payloadJson,
            channel: params.channel
          })
        )
      : Option.none()

    const approvalId = Option.isSome(approvalOpt) ? approvalOpt.value.id : undefined

    if (approvalId !== undefined) {
      pendingInterrupts.set(approvalId, {
        interruptId,
        approvalId,
        assignmentId: params.assignment.assignmentId,
        actorHandle: params.assignment.actorHandle,
        capability: params.capability,
        payload: params.payload,
        channel: params.channel,
        runId: pausedRunId
      })
    }

    maverick.emitRuntimeEvent({
      type: "approval_required",
      interruptId,
      ...(approvalId !== undefined ? { approvalId } : {}),
      ...(pausedRunId !== null ? { runId: pausedRunId } : {}),
      capability: params.capability,
      action: params.action,
      subjectKind: params.subjectKind,
      subjectId: params.subjectId,
      reason: `Approval required for ${params.capability} (${params.action})`,
      assignmentId: params.assignment.assignmentId
    })
  })

const executeUserCapabilityWithHooks = (
  pendingInterrupts: Map<string, PendingApprovalInterrupt>,
  capability: string,
  actorHandle: string,
  payload: unknown
) =>
  Effect.gen(function*() {
    const result = yield* executeCapability(capability, actorHandle, payload)
    if (capability === "approval.decide" && typeof result === "object" && result !== null) {
      const rec = result as {
        readonly id?: unknown
        readonly decision?: unknown
        readonly assignmentId?: unknown
        readonly rationale?: unknown
      }
      if (typeof rec.id === "string" && typeof rec.decision === "string") {
        let pending = pendingInterrupts.get(rec.id)
        if (pending) {
          pendingInterrupts.delete(rec.id)
        } else {
          const approvals = yield* ApprovalService
          const policy = yield* PolicyService
          const persistedOpt = yield* Effect.option(approvals.getInterruptContext(rec.id))
          if (Option.isSome(persistedOpt) && persistedOpt.value !== null) {
            const persisted = persistedOpt.value
            const resolvedAsg = yield* Effect.option(policy.resolveTrustedAssignment(persisted.assignmentId))
            if (Option.isSome(resolvedAsg)) {
              pending = {
                interruptId: persisted.interruptId,
                approvalId: persisted.approvalId,
                assignmentId: persisted.assignmentId,
                actorHandle: resolvedAsg.value.actorHandle,
                capability: persisted.capability,
                payload: persisted.payload,
                channel: persisted.channel,
                runId: persisted.runId
              }
            }
          }
        }
        const assignmentId = typeof rec.assignmentId === "string" ? rec.assignmentId : pending?.assignmentId
        const maverick = yield* MaverickSupervisor

        let continuationSummary = `Approval ${rec.id} was ${rec.decision}.`
        if (rec.decision === "approved" && pending) {
          const policy = yield* PolicyService
          const assignmentOpt = yield* Effect.option(policy.resolveTrustedAssignment(pending.assignmentId))
          if (Option.isSome(assignmentOpt)) {
            const basePayload =
              typeof pending.payload === "object" && pending.payload !== null && !Array.isArray(pending.payload)
                ? (pending.payload as Record<string, unknown>)
                : {}
            const reinvokeRes = yield* Effect.result(
              executeCapability(
                pending.capability,
                pending.actorHandle,
                { ...basePayload, approvalId: rec.id },
                { assignment: assignmentOpt.value, channel: pending.channel }
              )
            )
            continuationSummary =
              reinvokeRes._tag === "Success"
                ? `Approval ${rec.id} approved; ${pending.capability} re-executed automatically.`
                : `Approval ${rec.id} approved, but ${pending.capability} failed on re-invocation: ${reinvokeRes.failure._tag}`
          }
        } else if (rec.decision === "rejected" && pending) {
          const reason = typeof rec.rationale === "string" && rec.rationale ? ` (${rec.rationale})` : ""
          continuationSummary = `Approval ${rec.id} for ${pending.capability} was rejected by the human owner${reason}. Do not retry.`
        }

        if (assignmentId) {
          if (pending?.runId) {
            const resumeOutcome = yield* Effect.orElseSucceed(
              maverick.resumeAssignmentRun(assignmentId, continuationSummary),
              () => ({ resumed: false, runId: null })
            )
            if (!resumeOutcome.resumed) {
              continuationSummary = `${continuationSummary} Prior worker run is offline after restart; no live run to resume.`
            }
          }
          maverick.emitRuntimeEvent({
            type: "run_resumed",
            ...(pending ? { interruptId: pending.interruptId } : {}),
            ...(pending?.runId ? { runId: pending.runId } : {}),
            approvalId: rec.id,
            decision: rec.decision,
            assignmentId
          })
        }
      }
    }
    return result
  })

const makeApiLayer = (params: {
  readonly token: string
  readonly dbPath: string
  readonly startedAt: string
  readonly pendingInterrupts: Map<string, PendingApprovalInterrupt>
  readonly triggerShutdown: () => Effect.Effect<void>
}) => {
  const { token, dbPath, startedAt, pendingInterrupts, triggerShutdown } = params
  const defaultFontsDir = path.join(path.dirname(dbPath), "euro-office-fonts")

  const BearerAuthLive = Layer.effect(
    BearerAuthMiddleware,
    Effect.gen(function*() {
      const auth = yield* AuthService
      return {
        bearer: (effect, { credential }) =>
          Effect.gen(function*() {
            const principal = yield* resolveBearerPrincipal(token, Redacted.value(credential)).pipe(
              Effect.provideService(AuthService, auth),
              Effect.catchTag("StorageError", () =>
                Effect.fail(new BearerUnauthorized({ reason: "Token lookup failed" }))
              )
            )
            if (!principal) {
              return yield* new BearerUnauthorized({ reason: "Missing or invalid bearer token" })
            }
            return yield* Effect.provideService(effect, CurrentAuth, principal)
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
          const auth = yield* CurrentAuth
          if (auth.kind === "worker_assignment") {
            return yield* new Unauthorized({
              actorId: auth.actor.userId,
              action: "system.shutdown",
              reason: "Worker assignments cannot shut down the daemon"
            })
          }
          if (auth.kind === "user" && (auth.actor.role !== "owner" || auth.actor.performerKind !== "human")) {
            return yield* new Unauthorized({
              actorId: auth.actor.userId,
              action: "system.shutdown",
              reason: "Only a human owner or local daemon service may shut down the server"
            })
          }
          yield* Effect.forkDetach(Effect.sleep("15 millis").pipe(Effect.andThen(triggerShutdown())))
          return { ok: true as const, shuttingDown: true }
        })
      )
  )

  const CapabilitiesGroupLive = HttpApiBuilder.group(MvryksApi, "capabilities", (handlers) =>
    handlers
      .handle("list", ({ query }) =>
        Effect.gen(function*() {
          const auth = yield* CurrentAuth
          if (auth.kind === "worker_assignment") {
            return yield* new Unauthorized({
              actorId: auth.actor.userId,
              action: "capabilities.list",
              reason: "Worker tokens cannot call human capability endpoints"
            })
          }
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
          const auth = yield* CurrentAuth
          if (auth.kind === "worker_assignment") {
            return yield* new Unauthorized({
              actorId: auth.actor.userId,
              action: "capabilities.describe",
              reason: "Worker tokens cannot call human capability endpoints"
            })
          }
          const rawName = safeDecodeParam(params.name)
          const actor = yield* resolveOptionalActor(query.actor)
          return yield* describeCapabilityEffect(rawName, actor)
        })
      )
      .handle("execute", ({ payload }) =>
        Effect.gen(function*() {
          const auth = yield* CurrentAuth
          if (auth.kind === "worker_assignment") {
            return yield* new Unauthorized({
              actorId: auth.actor.userId,
              action: "capability.execute",
              reason: "Worker tokens must use /worker/capabilities/execute instead of /capabilities/execute"
            })
          }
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
          return yield* executeUserCapabilityWithHooks(
            pendingInterrupts,
            payload.capability,
            auth.actor.handle,
            payload.payload
          )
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
            ...(payload.readOnly !== undefined ? { readOnly: payload.readOnly } : {}),
            ...(payload.mode !== undefined ? { mode: payload.mode } : {}),
            ...(payload.approvalId !== undefined ? { approvalId: payload.approvalId } : {})
          })
        })
      )
      .handle("info", ({ params }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const editorSessions = yield* EditorSessionService
          return yield* editorSessions.getSessionInfo(safeDecodeParam(params.token), actor)
        })
      )
      .handle("bin", ({ params }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const editorSessions = yield* EditorSessionService
          return yield* editorSessions.getSessionBinary(safeDecodeParam(params.token), actor)
        })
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
            bytes,
            ...(payload.approvalId !== undefined ? { approvalId: payload.approvalId } : {})
          })
        })
      )
      .handle("close", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const editorSessions = yield* EditorSessionService
          yield* editorSessions.closeSession(payload.token, actor)
          return { closed: true }
        })
      )
      .handle("ensureFonts", ({ payload }) =>
        Effect.gen(function*() {
          yield* requireUserActor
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
          yield* requireUserActor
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

  const requireAssignmentOwnership = (assignmentId: string, actor: ActorContext, action: string) =>
    Effect.gen(function*() {
      if (actor.role === "owner") return
      const maverick = yield* MaverickSupervisor
      const liveOwner = yield* maverick.getWorkerOwner(assignmentId)
      if (liveOwner) {
        if (liveOwner.actorId !== actor.userId) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action,
            reason: `Staff user "${actor.handle}" cannot access another user's worker assignment`
          })
        }
        return
      }
      const profiles = yield* AssignmentProfileService
      const record = yield* profiles.getAssignment(assignmentId)
      if (record.actorId !== actor.userId) {
        return yield* new Unauthorized({
          actorId: actor.userId,
          action,
          reason: `Staff user "${actor.handle}" cannot access another user's worker assignment`
        })
      }
    })

  const requireActiveWorkerOwnership = (actor: ActorContext, action: string) =>
    Effect.gen(function*() {
      if (actor.role === "owner") return
      const maverick = yield* MaverickSupervisor
      const activeOwner = yield* maverick.getActiveWorkerOwner
      if (!activeOwner || activeOwner.actorId !== actor.userId) {
        return yield* new Unauthorized({
          actorId: actor.userId,
          action,
          reason: `Staff user "${actor.handle}" has no active owned worker runtime`
        })
      }
    })

  const requireSessionOwnership = (sessionId: string, actor: ActorContext, action: string) =>
    Effect.gen(function*() {
      if (actor.role === "owner") return
      const maverick = yield* MaverickSupervisor
      const owner = yield* maverick.getSessionOwner(sessionId)
      if (!owner || owner.actorId !== actor.userId) {
        return yield* new Unauthorized({
          actorId: actor.userId,
          action,
          reason: `Staff user "${actor.handle}" cannot access another user's agent session`
        })
      }
    })

  const AgentGroupLive = HttpApiBuilder.group(MvryksApi, "agent", (handlers) =>
    handlers
      .handle("status", () =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const maverick = yield* MaverickSupervisor
          if (actor.role !== "owner") {
            const activeOwner = yield* maverick.getActiveWorkerOwner
            if (!activeOwner || activeOwner.actorId !== actor.userId) {
              return {
                status: "stopped" as const,
                actorHandle: null,
                matterId: null,
                workspaceCwd: null,
                lastError: null,
                session: null
              }
            }
          }
          return yield* maverick.getSupervisorStatus
        })
      )
      .handle("start", ({ payload }) =>
        Effect.gen(function*() {
          const profiles = yield* AssignmentProfileService
          const actor = yield* requireUserActor
          if (actor.role !== "owner" && payload.agentDir !== undefined) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "agent.start",
              reason: "Staff users cannot override agentDir on worker startup"
            })
          }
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
            ...(payload.threadId !== undefined ? { threadId: payload.threadId } : {}),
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
      .handle("stop", () =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const maverick = yield* MaverickSupervisor
          if (actor.role !== "owner") {
            const active = yield* maverick.listWorkers
            if (active.some((w) => w.actorId !== actor.userId)) {
              return yield* new Unauthorized({
                actorId: actor.userId,
                action: "agent.stop",
                reason: "Only human owner can stop other users' active agent workers"
              })
            }
          }
          yield* maverick.stop
          return { stopped: true }
        })
      )
      .handle("newSession", () =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          yield* requireActiveWorkerOwnership(actor, "agent.newSession")
          const started = yield* MaverickSupervisor.use((s) => s.newSession)
          return { started }
        })
      )
      .handle("prompt", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          yield* requireActiveWorkerOwnership(actor, "agent.prompt")
          const disposition = yield* MaverickSupervisor.use((s) => s.prompt(payload.message))
          return { disposition }
        })
      )
      .handle("abort", () =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          yield* requireActiveWorkerOwnership(actor, "agent.abort")
          yield* MaverickSupervisor.use((s) => s.abort)
          return { aborted: true }
        })
      )
      .handle("listSessions", ({ query }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          if (actor.role !== "owner" && (query.cwd !== undefined || query.agentDir !== undefined)) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "agent.sessions.list",
              reason: "Staff users cannot supply custom cwd or agentDir for session listing"
            })
          }
          const maverick = yield* MaverickSupervisor
          const sessions = yield* maverick.listSessions({
            ...(query.cwd !== undefined ? { cwd: query.cwd } : {}),
            ...(query.agentDir !== undefined ? { agentDir: query.agentDir } : {}),
            ...(query.all !== undefined ? { all: query.all } : {})
          })
          if (actor.role === "owner") return sessions
          const filtered: Array<(typeof sessions)[number]> = []
          for (const sess of sessions) {
            const owner = yield* maverick.getSessionOwner(sess.id)
            if (owner?.actorId === actor.userId) filtered.push(sess)
          }
          return filtered
        })
      )
      .handle("getSession", ({ params, query }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const sessionId = safeDecodeParam(params.id)
          if (actor.role !== "owner" && (query.cwd !== undefined || query.agentDir !== undefined)) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "agent.sessions.get",
              reason: "Staff users cannot supply custom cwd or agentDir for session lookup"
            })
          }
          yield* requireSessionOwnership(sessionId, actor, "agent.sessions.get")
          return yield* MaverickSupervisor.use((s) =>
            s.getSession({
              sessionIdOrPath: sessionId,
              ...(query.cwd !== undefined ? { cwd: query.cwd } : {}),
              ...(query.agentDir !== undefined ? { agentDir: query.agentDir } : {})
            })
          )
        })
      )
      .handle("forkSession", ({ params, payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const sessionId = safeDecodeParam(params.id)
          if (
            actor.role !== "owner" &&
            (payload.cwd !== undefined || payload.targetCwd !== undefined || payload.agentDir !== undefined)
          ) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "agent.sessions.fork",
              reason: "Staff users cannot supply custom cwd, targetCwd, or agentDir when forking"
            })
          }
          yield* requireSessionOwnership(sessionId, actor, "agent.sessions.fork")
          return yield* MaverickSupervisor.use((s) =>
            s.forkSession({
              sessionIdOrPath: sessionId,
              ...(payload.cwd !== undefined ? { cwd: payload.cwd } : {}),
              ...(payload.targetCwd !== undefined ? { targetCwd: payload.targetCwd } : {}),
              ...(payload.agentDir !== undefined ? { agentDir: payload.agentDir } : {})
            })
          )
        })
      )
      .handle("disposeSession", ({ params }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const sessionId = safeDecodeParam(params.id)
          yield* requireSessionOwnership(sessionId, actor, "agent.sessions.dispose")
          return yield* MaverickSupervisor.use((s) => s.disposeSession(sessionId))
        })
      )
      .handle("submitRun", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const maverick = yield* MaverickSupervisor
          if (payload.assignmentId !== undefined) {
            yield* requireAssignmentOwnership(payload.assignmentId, actor, "agent.runs.submit")
          } else {
            yield* requireActiveWorkerOwnership(actor, "agent.runs.submit")
          }
          if (payload.sessionId !== undefined && payload.sessionId !== "current") {
            yield* requireSessionOwnership(payload.sessionId, actor, "agent.runs.submit")
          }
          if (payload.assignmentId !== undefined) {
            const assignmentId = payload.assignmentId
            const profiles = yield* AssignmentProfileService
            const assembled = yield* profiles.assembleContextForAssignment(assignmentId)
            yield* maverick.updateWorkerContext(assignmentId, assembled)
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
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const runId = safeDecodeParam(params.runId)
          const maverick = yield* MaverickSupervisor
          if (actor.role !== "owner") {
            const owner = yield* maverick.getRunOwner(runId)
            if (!owner || owner.actorId !== actor.userId) {
              return yield* new Unauthorized({
                actorId: actor.userId,
                action: "agent.runs.status",
                reason: `Staff user "${actor.handle}" cannot inspect another user's run`
              })
            }
          }
          return yield* maverick.getRunStatus(runId)
        })
      )
      .handle("abortRun", ({ params }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const runId = safeDecodeParam(params.runId)
          const maverick = yield* MaverickSupervisor
          if (actor.role !== "owner") {
            const owner = yield* maverick.getRunOwner(runId)
            if (!owner || owner.actorId !== actor.userId) {
              return yield* new Unauthorized({
                actorId: actor.userId,
                action: "agent.runs.abort",
                reason: `Staff user "${actor.handle}" cannot abort another user's run`
              })
            }
          }
          return yield* maverick.abortRun(runId)
        })
      )
      .handle("steer", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          if (payload.sessionId && payload.sessionId !== "current") {
            yield* requireSessionOwnership(payload.sessionId, actor, "agent.steer")
          } else {
            yield* requireActiveWorkerOwnership(actor, "agent.steer")
          }
          return yield* MaverickSupervisor.use((s) => s.steer(payload.message, payload.sessionId))
        })
      )
      .handle("followUp", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          if (payload.sessionId && payload.sessionId !== "current") {
            yield* requireSessionOwnership(payload.sessionId, actor, "agent.followUp")
          } else {
            yield* requireActiveWorkerOwnership(actor, "agent.followUp")
          }
          return yield* MaverickSupervisor.use((s) => s.followUp(payload.message, payload.sessionId))
        })
      )
      .handle("listProfiles", () =>
        Effect.gen(function*() {
          yield* requireUserActor
          return yield* AssignmentProfileService.use((s) => s.listProfiles)
        })
      )
      .handle("assignWorker", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          if (actor.role !== "owner" && payload.sharedAgentDir !== undefined) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "agent.assign",
              reason: "Only human owner may override sharedAgentDir"
            })
          }
          const profiles = yield* AssignmentProfileService
          const server = yield* HttpServer.HttpServer
          const port = NetAddress.isInetAddress(server.address) ? server.address.port : 0
          return yield* profiles
            .assignWorker({
              actorHandle: actor.handle,
              profileId: payload.profileId,
              dbPath,
              mcpServerUrl: `http://127.0.0.1:${port}/mcp`,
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
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const records = yield* AssignmentProfileService.use((s) =>
            s.listAssignments({
              ...(query.profileId !== undefined ? { profileId: query.profileId } : {}),
              ...(query.status !== undefined ? { status: query.status } : {})
            })
          )
          return actor.role === "owner" ? records : records.filter((r) => r.actorId === actor.userId)
        })
      )
      .handle("listWorkers", () =>
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          const workers = yield* MaverickSupervisor.use((s) => s.listWorkers)
          return actor.role === "owner" ? workers : workers.filter((w) => w.actorId === actor.userId)
        })
      )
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
        Effect.gen(function*() {
          const actor = yield* requireUserActor
          if (query.sharedAgentDir !== undefined && actor.role !== "owner") {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "provider.credentials.list",
              reason: "Only human owner may query a custom sharedAgentDir"
            })
          }
          return yield* AssignmentProfileService.use((s) =>
            s.listProviderCredentials(
              query.sharedAgentDir !== undefined ? { sharedAgentDir: query.sharedAgentDir } : undefined
            )
          )
        })
      )
      .handle("setProviderCredential", ({ payload }) =>
        Effect.gen(function*() {
          const actor = yield* requireHumanOwner("provider.credentials.set")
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
          const actor = yield* requireHumanOwner("provider.credentials.remove")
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
          const workerAuth = yield* requireWorkerAssignmentPrincipal(
            headers["x-mvryks-assignment"],
            "worker.capability.execute"
          )
          const policy = yield* PolicyService
          const assignment = yield* policy.resolveTrustedAssignment(workerAuth.assignmentId)
          if (assignment.actorId !== workerAuth.actor.userId) {
            return yield* new Unauthorized({
              actorId: workerAuth.actor.userId,
              action: "worker.capability.execute",
              reason: "Worker token actor does not match assignment actor"
            })
          }
          return yield* executeCapability(payload.capability, assignment.actorHandle, payload.payload, {
            assignment,
            channel: "codemode"
          }).pipe(
            Effect.tapError((err) =>
              err._tag === "ApprovalRequired"
                ? handleWorkerApprovalRequired(pendingInterrupts, {
                    assignment,
                    capability: payload.capability,
                    payload: payload.payload,
                    channel: "codemode",
                    action: err.action,
                    subjectKind: err.subjectKind,
                    subjectId: err.subjectId,
                    ...(err.contentHash !== undefined ? { contentHash: err.contentHash } : {}),
                    ...(err.targetDocId !== undefined ? { targetDocId: err.targetDocId } : {}),
                    ...(err.targetVersion !== undefined ? { targetVersion: err.targetVersion } : {})
                  }).pipe(Effect.ignore)
                : Effect.void
            )
          )
        })
      )
      .handle("expandTools", ({ headers, payload }) =>
        Effect.gen(function*() {
          const workerAuth = yield* requireWorkerAssignmentPrincipal(
            headers["x-mvryks-assignment"],
            "worker.tools.expand"
          )
          const policy = yield* PolicyService
          const actors = yield* ActorService
          const audit = yield* AuditService
          const maverick = yield* MaverickSupervisor
          const assignment = yield* policy.resolveTrustedAssignment(workerAuth.assignmentId)
          if (assignment.actorId !== workerAuth.actor.userId) {
            return yield* new Unauthorized({
              actorId: workerAuth.actor.userId,
              action: "worker.tools.expand",
              reason: "Worker token actor does not match assignment actor"
            })
          }
          const actor = yield* actors.resolveAssignmentActor(assignment.actorHandle)
          const alwaysDenied = new Set<string>(ALWAYS_DENIED_FOR_AGENTS)
          const permitted = payload.capabilities
            .map((cap) => cap.trim())
            .filter((cap) => {
              if (!cap || alwaysDenied.has(cap)) return false
              const inAssignment =
                assignment.capabilities.length === 0 ||
                assignment.capabilities.includes("*") ||
                assignment.capabilities.some(
                  (pat) =>
                    pat === cap ||
                    (pat.endsWith("*") && cap.startsWith(pat.slice(0, -1))) ||
                    (pat.endsWith(".") && cap.startsWith(pat))
                )
              if (!inAssignment) return false
              const roleDecision = policy.evaluate({
                assignment,
                actor,
                capability: cap,
                action: cap
              })
              return roleDecision.decision !== "DENY"
            })
          const result = yield* maverick.expandWorkerTools({
            assignmentId: assignment.assignmentId,
            capabilities: permitted,
            ...(payload.reason !== undefined ? { reason: payload.reason } : {})
          })
          yield* audit.append({
            actorUserId: workerAuth.actor.userId,
            performerKind: workerAuth.actor.performerKind,
            action: "tool_loadout.expanded",
            subjectKind: "assignment",
            subjectId: assignment.assignmentId,
            assignmentId: assignment.assignmentId,
            workerId: assignment.workerId,
            correlationId: assignment.correlationId,
            detail: {
              requested: payload.capabilities,
              expanded: result.expanded,
              activeCapabilities: result.activeCapabilities,
              ...(payload.reason !== undefined ? { reason: payload.reason } : {})
            }
          })
          return result
        })
      )
      .handle("startCodemodeRun", ({ headers, payload }) =>
        Effect.gen(function*() {
          const workerAuth = yield* requireWorkerAssignmentPrincipal(
            headers["x-mvryks-assignment"],
            "codemode.run.start"
          )
          const policy = yield* PolicyService
          const actors = yield* ActorService
          const codeMode = yield* CodeModeService
          const assignment = yield* policy.resolveTrustedAssignment(workerAuth.assignmentId)
          if (assignment.actorId !== workerAuth.actor.userId) {
            return yield* new Unauthorized({
              actorId: workerAuth.actor.userId,
              action: "codemode.run.start",
              reason: "Worker token actor does not match assignment actor"
            })
          }
          const actor = yield* actors.resolveAssignmentActor(assignment.actorHandle)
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
          const workerAuth = yield* requireWorkerAssignmentPrincipal(
            headers["x-mvryks-assignment"],
            "codemode.run.finish"
          )
          const policy = yield* PolicyService
          const actors = yield* ActorService
          const codeMode = yield* CodeModeService
          const assignment = yield* policy.resolveTrustedAssignment(workerAuth.assignmentId)
          if (assignment.actorId !== workerAuth.actor.userId) {
            return yield* new Unauthorized({
              actorId: workerAuth.actor.userId,
              action: "codemode.run.finish",
              reason: "Worker token actor does not match assignment actor"
            })
          }
          const actor = yield* actors.resolveAssignmentActor(assignment.actorHandle)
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

const makeExtraRoutes = (params: {
  readonly token: string
  readonly pendingInterrupts: Map<string, PendingApprovalInterrupt>
}) => {
  const { token, pendingInterrupts } = params
  const sseSubscribersByUser = new Map<string, number>()
  const MAX_SSE_PER_USER = 16
  const MAX_SSE_TOTAL = 64
  let totalSseSubscribers = 0

  const resolveAuth = (req: HttpServerRequest.HttpServerRequest) =>
    Effect.gen(function*() {
      const candidate = extractBearerToken(req)
      if (!candidate) return null as AuthPrincipal | null
      return yield* resolveBearerPrincipal(token, candidate)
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

  const withUserAuth = <E, R>(
    action: string,
    handler: (
      req: HttpServerRequest.HttpServerRequest,
      actor: ActorContext
    ) => Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>
  ) =>
    withAuth((req, auth) =>
      auth.kind !== "user" || auth.actor.performerKind !== "human"
        ? Effect.succeed(
            domainErrorResponse(
              new Unauthorized({
                actorId: auth.kind === "worker_assignment" ? auth.actor.userId : "service",
                action,
                reason: "A per-user human bearer token is required for this endpoint"
              })
            )
          )
        : handler(req, auth.actor)
    )

  const runDomain = <A, R>(effect: Effect.Effect<A, DomainError, R>) =>
    Effect.result(effect).pipe(
      Effect.map((res) =>
        Result.isSuccess(res)
          ? HttpServerResponse.jsonUnsafe({ ok: true, data: res.success })
          : domainErrorResponse(res.failure)
      )
    )

  return HttpRouter.addAll([
    // SSE stream for canonical AG-UI events and JobService updates (human user principal only)
    HttpRouter.route(
      "GET",
      "/events",
      withUserAuth("events.subscribe", (_req, actor) =>
        Effect.gen(function*() {
          const userCount = sseSubscribersByUser.get(actor.userId) ?? 0
          if (totalSseSubscribers >= MAX_SSE_TOTAL || userCount >= MAX_SSE_PER_USER) {
            return HttpServerResponse.jsonUnsafe(
              {
                ok: false,
                error: {
                  tag: "ValidationFailed",
                  detail: { reason: "Too many active SSE subscriptions" }
                }
              },
              { status: 429 }
            )
          }
          const maverick = yield* MaverickSupervisor
          const jobs = yield* JobService

          const stream = Stream.callback<Uint8Array>((queue) =>
            Effect.gen(function*() {
              totalSseSubscribers += 1
              sseSubscribersByUser.set(actor.userId, (sseSubscribersByUser.get(actor.userId) ?? 0) + 1)

              const allowEventPush = makeSlidingWindowLimiter(250, 1000)
              const push = (chunk: string) => {
                Queue.offerUnsafe(queue, textEncoder.encode(chunk))
              }

              push(": connected\n\n")

              const unsubMaverick = maverick.subscribe((event: RuntimeEvent) => {
                if (!allowEventPush(actor.userId)) return
                const timestamp = new Date().toISOString()
                for (const aguiEvent of runtimeEventToAguiEvents(event)) {
                  if (actor.role !== "owner") {
                    const eventAssignmentId = aguiEvent.assignmentId ?? null
                    if (!eventAssignmentId || !maverick.isAssignmentOwnedBySync(eventAssignmentId, actor.userId)) {
                      continue
                    }
                  }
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
                if (actor.role !== "owner" && job.actorUserId !== actor.userId) {
                  return
                }
                if (!allowEventPush(actor.userId)) return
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
                  totalSseSubscribers = Math.max(0, totalSseSubscribers - 1)
                  const nextCount = (sseSubscribersByUser.get(actor.userId) ?? 1) - 1
                  if (nextCount <= 0) sseSubscribersByUser.delete(actor.userId)
                  else sseSubscribersByUser.set(actor.userId, nextCount)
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
      withUserAuth("capability.execute", (req, actor) =>
        runDomain(
          Effect.gen(function*() {
            const env = yield* decodeJsonBody(req, CapabilityEnvelopeSchema)
            return yield* executeUserCapabilityWithHooks(
              pendingInterrupts,
              env.capability,
              actor.handle,
              env.payload
            )
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/newSession",
      withUserAuth("agent.newSession", (_req, actor) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            if (actor.role !== "owner") {
              const activeOwner = yield* maverick.getActiveWorkerOwner
              if (!activeOwner || activeOwner.actorId !== actor.userId) {
                return yield* new Unauthorized({
                  actorId: actor.userId,
                  action: "agent.newSession",
                  reason: `Staff user "${actor.handle}" has no active owned worker runtime`
                })
              }
            }
            const started = yield* maverick.newSession
            return { started }
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/sessions/list",
      withUserAuth("agent.sessions.list", (req, actor) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentSessionListInputSchema)
            if (actor.role !== "owner" && (p.cwd !== undefined || p.agentDir !== undefined)) {
              return yield* new Unauthorized({
                actorId: actor.userId,
                action: "agent.sessions.list",
                reason: "Staff users cannot supply custom cwd or agentDir for session listing"
              })
            }
            const sessions = yield* maverick.listSessions({
              ...(p.cwd !== undefined ? { cwd: p.cwd } : {}),
              ...(p.agentDir !== undefined ? { agentDir: p.agentDir } : {}),
              ...(p.all !== undefined ? { all: p.all } : {})
            })
            if (actor.role === "owner") return sessions
            const filtered: Array<(typeof sessions)[number]> = []
            for (const sess of sessions) {
              const owner = yield* maverick.getSessionOwner(sess.id)
              if (owner?.actorId === actor.userId) filtered.push(sess)
            }
            return filtered
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/sessions/show",
      withUserAuth("agent.sessions.get", (req, actor) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentSessionShowInputSchema)
            if (actor.role !== "owner") {
              if (p.cwd !== undefined || p.agentDir !== undefined) {
                return yield* new Unauthorized({
                  actorId: actor.userId,
                  action: "agent.sessions.get",
                  reason: "Staff users cannot supply custom cwd or agentDir for session lookup"
                })
              }
              const owner = yield* maverick.getSessionOwner(p.sessionId)
              if (!owner || owner.actorId !== actor.userId) {
                return yield* new Unauthorized({
                  actorId: actor.userId,
                  action: "agent.sessions.get",
                  reason: `Staff user "${actor.handle}" cannot access another user's agent session`
                })
              }
            }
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
      withUserAuth("agent.sessions.fork", (req, actor) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentSessionForkInputSchema)
            if (actor.role !== "owner") {
              if (p.cwd !== undefined || p.targetCwd !== undefined || p.agentDir !== undefined) {
                return yield* new Unauthorized({
                  actorId: actor.userId,
                  action: "agent.sessions.fork",
                  reason: "Staff users cannot supply custom cwd, targetCwd, or agentDir when forking"
                })
              }
              const owner = yield* maverick.getSessionOwner(p.sessionId)
              if (!owner || owner.actorId !== actor.userId) {
                return yield* new Unauthorized({
                  actorId: actor.userId,
                  action: "agent.sessions.fork",
                  reason: `Staff user "${actor.handle}" cannot fork another user's agent session`
                })
              }
            }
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

    const pendingInterrupts = new Map<string, PendingApprovalInterrupt>()

    const apiRoutesLayer = makeApiLayer({
      token,
      dbPath: options.dbPath,
      startedAt,
      pendingInterrupts,
      triggerShutdown: () => Deferred.succeed(shutdownDeferred, undefined).pipe(Effect.asVoid)
    })

    const extraRoutesLayer = makeExtraRoutes({ token, pendingInterrupts })

    const allowMcpRequest = makeSlidingWindowLimiter(200, 10_000)

    const McpWorkerAuthMiddleware = HttpRouter.middleware(
      Effect.gen(function*() {
        const auth = yield* AuthService
        const policy = yield* PolicyService
        return (httpEffect) =>
          Effect.gen(function*() {
            const req = yield* HttpServerRequest.HttpServerRequest
            const bearer = extractBearerToken(req)
            if (!bearer) {
              return unauthorizedResponse()
            }
            const worker = yield* auth.resolveWorkerToken(bearer)
            if (!worker) {
              return domainErrorResponse(
                new Unauthorized({
                  actorId: "unknown",
                  action: "mcp.http",
                  reason: "Missing, invalid, or revoked worker bearer token for /mcp"
                })
              )
            }
            const rawHeader = req.headers["x-mvryks-assignment"]
            const headerAssignmentId = typeof rawHeader === "string" ? rawHeader.trim() : undefined
            if (headerAssignmentId !== undefined && headerAssignmentId.length > 0 && headerAssignmentId !== worker.assignmentId) {
              return domainErrorResponse(
                new Unauthorized({
                  actorId: worker.actor.userId,
                  action: "mcp.http",
                  reason: "Unauthorized: x-mvryks-assignment must match the authenticated worker assignment"
                })
              )
            }
            if (!allowMcpRequest(worker.assignmentId)) {
              return HttpServerResponse.jsonUnsafe(
                {
                  ok: false,
                  error: {
                    tag: "ValidationFailed",
                    detail: { reason: "MCP rate limit exceeded for assignment" }
                  }
                },
                { status: 429 }
              )
            }
            const assignmentRes = yield* Effect.result(policy.resolveTrustedAssignment(worker.assignmentId))
            if (Result.isFailure(assignmentRes) || assignmentRes.success.actorId !== worker.actor.userId) {
              return domainErrorResponse(
                new Unauthorized({
                  actorId: worker.actor.userId,
                  action: "mcp.http",
                  reason: "Unauthorized: assignment unavailable or actor mismatch for /mcp worker token"
                })
              )
            }
            return yield* httpEffect
          })
      })
    )

    const mcpHttpLayer = Layer.unwrap(
      Effect.gen(function*() {
        const maverick = yield* MaverickSupervisor
        return McpServer.layerHttp({
          name: "mvryks",
          version: "0.1.0",
          instructions:
            "mvryks scoped Streamable HTTP MCP server. Authenticate with a scoped per-worker Bearer credential.",
          path: "/mcp",
          protocols: MVRYKS_MCP_PROTOCOLS,
          registrations: makeMvryksMcpRegistrations("owner", undefined, {
            requireWorkerToken: true,
            restrictUnscopedByDefault: true,
            onApprovalRequired: (info) =>
              handleWorkerApprovalRequired(pendingInterrupts, {
                assignment: info.assignment,
                capability: info.capability,
                payload: info.payload,
                channel: "direct",
                action: info.action,
                subjectKind: info.subjectKind,
                subjectId: info.subjectId,
                ...(info.contentHash !== undefined ? { contentHash: info.contentHash } : {}),
                ...(info.targetDocId !== undefined ? { targetDocId: info.targetDocId } : {}),
                ...(info.targetVersion !== undefined ? { targetVersion: info.targetVersion } : {})
              }).pipe(Effect.provideService(MaverickSupervisor, maverick), Effect.ignore)
          })
        }).pipe(Layer.provide(McpWorkerAuthMiddleware.layer))
      })
    )

    const serveLayer = HttpRouter.serve(Layer.mergeAll(apiRoutesLayer, extraRoutesLayer, mcpHttpLayer), {
      disableLogger: true,
      disableListenLog: true
    })

    const discoveryLayer = Layer.effectDiscard(
      Effect.gen(function*() {
        const server = yield* HttpServer.HttpServer
        const maverick = yield* MaverickSupervisor
        const port = NetAddress.isInetAddress(server.address) ? server.address.port : (options.port ?? 0)
        maverick.setDefaultMcpServerUrl(`http://127.0.0.1:${port}/mcp`)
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
