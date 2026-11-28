import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as NetAddress from "effect/net/NetAddress"
import * as Result from "effect/Result"
import { Schema } from "effect"
import * as HttpRouter from "effect/http/HttpRouter"
import * as HttpServer from "effect/http/HttpServer"
import * as HttpServerRequest from "effect/http/HttpServerRequest"
import * as HttpServerResponse from "effect/http/HttpServerResponse"
import { randomBytes, timingSafeEqual } from "node:crypto"
import * as fs from "node:fs"
import * as http from "node:http"
import * as os from "node:os"
import * as path from "node:path"
import type { DomainError } from "../domain/errors.ts"
import { ValidationFailed } from "../domain/errors.ts"
import { ContactKind, JobStatus, TaskStatus } from "../domain/models.ts"
import { ActorService } from "../services/ActorService.ts"
import { makeRuntimeAppLayer } from "../services/AppLayer.ts"
import { AuditService } from "../services/AuditService.ts"
import { requireOwner } from "../services/Authorization.ts"
import { ClientService } from "../services/ClientService.ts"
import { DocumentService } from "../services/DocumentService.ts"
import { EditorSessionService } from "../services/EditorSessionService.ts"
import { HearingService } from "../services/HearingService.ts"
import { JobService } from "../services/JobService.ts"
import { MatterContextService } from "../services/MatterContextService.ts"
import { MatterService } from "../services/MatterService.ts"
import { MaverickSupervisor } from "../services/MaverickSupervisor.ts"
import { NoteService } from "../services/NoteService.ts"
import { TaskService } from "../services/TaskService.ts"
import { WorkspaceService } from "../services/WorkspaceService.ts"

export interface RuntimeDiscoveryInfo {
  readonly pid: number
  readonly port: number
  readonly dbPath: string
  readonly token: string
  readonly startedAt: string
}

export interface ServiceDaemonOptions {
  readonly dbPath: string
  readonly port?: number
  readonly runtimeFile?: string
  readonly token?: string
  readonly maverickCliPath?: string
}

export const resolveRuntimeFilePath = (override?: string): string =>
  override?.trim() ||
  process.env.MVRYKS_RUNTIME_FILE?.trim() ||
  path.join(os.homedir(), ".mvryks", "runtime.json")

export const readRuntimeDiscovery = (runtimeFile?: string): RuntimeDiscoveryInfo | null => {
  const target = resolveRuntimeFilePath(runtimeFile)
  try {
    if (!fs.existsSync(target)) return null
    const raw = JSON.parse(fs.readFileSync(target, "utf8")) as Partial<RuntimeDiscoveryInfo>
    if (
      typeof raw.pid === "number" &&
      typeof raw.port === "number" &&
      typeof raw.dbPath === "string" &&
      typeof raw.token === "string" &&
      typeof raw.startedAt === "string"
    ) {
      return raw as RuntimeDiscoveryInfo
    }
    return null
  } catch {
    return null
  }
}

const CapabilityEnvelopeSchema = Schema.Struct({
  capability: Schema.NonEmptyString,
  actor: Schema.optional(Schema.String),
  payload: Schema.optional(Schema.Unknown)
})

const AgentStartPayloadSchema = Schema.Struct({
  actor: Schema.String,
  workspaceCwd: Schema.String,
  matterId: Schema.optional(Schema.String),
  dbPath: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  noExtensions: Schema.optional(Schema.Boolean),
  noSession: Schema.optional(Schema.Boolean)
})

const AgentPromptPayloadSchema = Schema.Struct({
  message: Schema.String
})

const AgentSessionListPayloadSchema = Schema.Struct({
  cwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  all: Schema.optional(Schema.Boolean)
})

const AgentSessionShowPayloadSchema = Schema.Struct({
  sessionId: Schema.String,
  cwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

const AgentSessionForkPayloadSchema = Schema.Struct({
  sessionId: Schema.String,
  cwd: Schema.optional(Schema.String),
  targetCwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

const InitWorkspacePayload = Schema.Struct({
  firmName: Schema.String,
  rootPath: Schema.String,
  ownerHandle: Schema.String,
  ownerDisplayName: Schema.String,
  ownerEmail: Schema.optional(Schema.String)
})

const CreateStaffPayload = Schema.Struct({
  handle: Schema.String,
  displayName: Schema.String,
  email: Schema.optional(Schema.String)
})

const SetUserActivePayload = Schema.Struct({
  userIdOrHandle: Schema.String,
  active: Schema.Boolean
})

const CreateClientPayload = Schema.Struct({
  name: Schema.String,
  kind: Schema.optional(ContactKind),
  email: Schema.optional(Schema.String),
  phone: Schema.optional(Schema.String),
  referenceCode: Schema.optional(Schema.String)
})

const ClientIdPayload = Schema.Struct({ clientId: Schema.String })

const OpenMatterPayload = Schema.Struct({
  title: Schema.String,
  clientId: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String)
})

const MatterIdPayload = Schema.Struct({ matterId: Schema.String })

const MatterAssignPayload = Schema.Struct({
  matterId: Schema.String,
  user: Schema.String
})

const MatterClosePayload = Schema.Struct({
  matterId: Schema.String,
  disposition: Schema.optional(Schema.String)
})

const AddNotePayload = Schema.Struct({
  matterId: Schema.String,
  title: Schema.String,
  body: Schema.String
})

const AssignTaskPayload = Schema.Struct({
  matterId: Schema.String,
  title: Schema.String,
  description: Schema.optional(Schema.String),
  assignee: Schema.optional(Schema.String),
  dueAt: Schema.optional(Schema.String)
})

const TaskStatusPayload = Schema.Struct({
  taskId: Schema.String,
  status: TaskStatus
})

const TaskReschedulePayload = Schema.Struct({
  taskId: Schema.String,
  dueAt: Schema.NullOr(Schema.String)
})

const UpsertHearingPayload = Schema.Struct({
  id: Schema.optional(Schema.String),
  matterId: Schema.String,
  forum: Schema.String,
  caseNumber: Schema.optional(Schema.String),
  scheduledAt: Schema.String,
  purpose: Schema.String,
  outcome: Schema.optional(Schema.String)
})

const HearingOutcomePayload = Schema.Struct({
  hearingId: Schema.String,
  outcome: Schema.String
})

const RegisterDocumentPayload = Schema.Struct({
  matterId: Schema.String,
  relativePath: Schema.String,
  title: Schema.String,
  docType: Schema.String,
  sourcePath: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  template: Schema.optional(Schema.Literals(["docx", "xlsx"]))
})

const DocumentIdPayload = Schema.Struct({ documentId: Schema.String })

const DocumentSaveBytesPayload = Schema.Struct({
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String,
  source: Schema.optional(Schema.String)
})

const DocumentExportPdfPayload = Schema.Struct({
  documentId: Schema.String,
  targetRelativePath: Schema.optional(Schema.String)
})

const AuditListPayload = Schema.Struct({
  limit: Schema.optional(Schema.Finite)
})

const JobSubmitPayload = Schema.Struct({
  kind: Schema.Literals(["document.exportPdf"]),
  documentId: Schema.String,
  targetRelativePath: Schema.optional(Schema.String)
})

const JobIdPayload = Schema.Struct({ jobId: Schema.String })

const JobListPayload = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  status: Schema.optional(JobStatus),
  limit: Schema.optional(Schema.Finite)
})

const EditorOpenPayload = Schema.Struct({
  documentId: Schema.String,
  readOnly: Schema.optional(Schema.Boolean)
})

const EditorSavePayload = Schema.Struct({
  token: Schema.String,
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String
})

const EditorTokenPayload = Schema.Struct({
  token: Schema.String
})

const decodeSchema = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
  raw: unknown
): Effect.Effect<S["Type"], ValidationFailed> =>
  Schema.decodeUnknownEffect(schema)(raw).pipe(
    Effect.mapError((err) => new ValidationFailed({ field: "payload", reason: String(err) }))
  )

const decodeJsonBody = <S extends Schema.Top & { readonly DecodingServices: never }>(
  req: HttpServerRequest.HttpServerRequest,
  schema: S
): Effect.Effect<S["Type"], ValidationFailed> =>
  req.json.pipe(
    Effect.mapError((err) => new ValidationFailed({ field: "body", reason: String(err) })),
    Effect.flatMap((json) => decodeSchema(schema, json))
  )

const verifyBearerToken = (req: HttpServerRequest.HttpServerRequest, expectedToken: string): boolean => {
  const header = req.headers.authorization
  if (!header || !header.startsWith("Bearer ")) return false
  const candidate = header.slice("Bearer ".length).trim()
  const expectedBuf = Buffer.from(expectedToken, "utf8")
  const candidateBuf = Buffer.from(candidate, "utf8")
  if (expectedBuf.byteLength !== candidateBuf.byteLength) return false
  return timingSafeEqual(expectedBuf, candidateBuf)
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

const dispatchCapability = (capability: string, actorInput: string | undefined, rawPayload: unknown) =>
  Effect.gen(function*() {
    const workspace = yield* WorkspaceService
    const actors = yield* ActorService
    const clients = yield* ClientService
    const matters = yield* MatterService
    const contextSvc = yield* MatterContextService
    const notes = yield* NoteService
    const tasks = yield* TaskService
    const hearings = yield* HearingService
    const docs = yield* DocumentService
    const audit = yield* AuditService
    const jobs = yield* JobService
    const editor = yield* EditorSessionService

    const requireActor = () => {
      if (!actorInput || actorInput.trim().length === 0) {
        return Effect.fail(
          new ValidationFailed({
            field: "actor",
            reason: `Capability "${capability}" requires an explicit actor handle or userId`
          })
        )
      }
      return actors.resolveActor(actorInput, "human")
    }

    const payload = rawPayload ?? {}

    switch (capability) {
      case "workspace.status":
        return yield* workspace.getWorkspace
      case "workspace.init": {
        const p = yield* decodeSchema(InitWorkspacePayload, payload)
        return yield* workspace.initWorkspace({
          firmName: p.firmName,
          rootPath: p.rootPath,
          ownerHandle: p.ownerHandle,
          ownerDisplayName: p.ownerDisplayName,
          ...(p.ownerEmail !== undefined ? { ownerEmail: p.ownerEmail } : {})
        })
      }
      case "actor.list": {
        const actor = yield* requireActor()
        return yield* actors.listUsers(actor)
      }
      case "actor.createStaff": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(CreateStaffPayload, payload)
        return yield* actors.createStaffUser(actor, {
          handle: p.handle,
          displayName: p.displayName,
          ...(p.email !== undefined ? { email: p.email } : {})
        })
      }
      case "actor.setUserActive": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(SetUserActivePayload, payload)
        return yield* actors.setUserActive(actor, p.userIdOrHandle, p.active)
      }
      case "client.list": {
        const actor = yield* requireActor()
        return yield* clients.listClients(actor)
      }
      case "client.get": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(ClientIdPayload, payload)
        return yield* clients.getClient(actor, p.clientId)
      }
      case "client.create": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(CreateClientPayload, payload)
        return yield* clients.createClient(actor, {
          name: p.name,
          ...(p.kind !== undefined ? { kind: p.kind } : {}),
          ...(p.email !== undefined ? { email: p.email } : {}),
          ...(p.phone !== undefined ? { phone: p.phone } : {}),
          ...(p.referenceCode !== undefined ? { referenceCode: p.referenceCode } : {})
        })
      }
      case "matter.list": {
        const actor = yield* requireActor()
        return yield* matters.listMatters(actor)
      }
      case "matter.get": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* matters.getMatter(actor, p.matterId)
      }
      case "matter.open": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(OpenMatterPayload, payload)
        return yield* matters.openMatter(actor, {
          title: p.title,
          ...(p.clientId !== undefined ? { clientId: p.clientId } : {}),
          ...(p.summary !== undefined ? { summary: p.summary } : {})
        })
      }
      case "matter.assign": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterAssignPayload, payload)
        return yield* matters.assignStaff(actor, p.matterId, p.user)
      }
      case "matter.unassign": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterAssignPayload, payload)
        return yield* matters.unassignStaff(actor, p.matterId, p.user)
      }
      case "matter.assignments": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* matters.listAssignments(actor, p.matterId)
      }
      case "matter.close": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterClosePayload, payload)
        return yield* matters.closeMatter(actor, p.matterId, p.disposition)
      }
      case "matter.archive": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* matters.archiveMatter(actor, p.matterId)
      }
      case "matter.folder": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* matters.resolveMatterFolder(actor, p.matterId)
      }
      case "matter.context": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* contextSvc.getMatterContext(actor, p.matterId)
      }
      case "matter.summarize": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* contextSvc.summarizeMatter(actor, p.matterId)
      }
      case "today.queue": {
        const actor = yield* requireActor()
        return yield* contextSvc.getTodayQueue(actor)
      }
      case "note.add": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(AddNotePayload, payload)
        return yield* notes.addNote(actor, p)
      }
      case "note.list": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* notes.listNotes(actor, p.matterId)
      }
      case "task.assign": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(AssignTaskPayload, payload)
        return yield* tasks.assignTask(actor, {
          matterId: p.matterId,
          title: p.title,
          ...(p.description !== undefined ? { description: p.description } : {}),
          ...(p.assignee !== undefined ? { assigneeIdOrHandle: p.assignee } : {}),
          ...(p.dueAt !== undefined ? { dueAt: p.dueAt } : {})
        })
      }
      case "task.status": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(TaskStatusPayload, payload)
        return yield* tasks.updateTaskStatus(actor, p.taskId, p.status)
      }
      case "task.reschedule": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(TaskReschedulePayload, payload)
        return yield* tasks.rescheduleTask(actor, p.taskId, p.dueAt)
      }
      case "task.list": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* tasks.listTasks(actor, p.matterId)
      }
      case "task.today": {
        const actor = yield* requireActor()
        return yield* tasks.getTodayQueue(actor)
      }
      case "hearing.upsert": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(UpsertHearingPayload, payload)
        return yield* hearings.upsertHearing(actor, {
          matterId: p.matterId,
          forum: p.forum,
          scheduledAt: p.scheduledAt,
          purpose: p.purpose,
          ...(p.id !== undefined ? { id: p.id } : {}),
          ...(p.caseNumber !== undefined ? { caseNumber: p.caseNumber } : {}),
          ...(p.outcome !== undefined ? { outcome: p.outcome } : {})
        })
      }
      case "hearing.recordOutcome": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(HearingOutcomePayload, payload)
        return yield* hearings.recordOutcome(actor, p.hearingId, p.outcome)
      }
      case "hearing.list": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* hearings.listHearings(actor, p.matterId)
      }
      case "calendar.upcoming": {
        const actor = yield* requireActor()
        return yield* hearings.getUpcomingCalendar(actor)
      }
      case "document.register": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(RegisterDocumentPayload, payload)
        return yield* docs.registerDocument(actor, {
          matterId: p.matterId,
          relativePath: p.relativePath,
          title: p.title,
          docType: p.docType,
          ...(p.sourcePath !== undefined ? { sourcePath: p.sourcePath } : {}),
          ...(p.content !== undefined ? { content: p.content } : {}),
          ...(p.template !== undefined ? { template: p.template } : {})
        })
      }
      case "document.list": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(MatterIdPayload, payload)
        return yield* docs.listDocuments(actor, p.matterId)
      }
      case "document.history": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(DocumentIdPayload, payload)
        return yield* docs.getDocumentHistory(actor, p.documentId)
      }
      case "document.sync": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(DocumentIdPayload, payload)
        return yield* docs.syncDocumentFromDisk(actor, p.documentId)
      }
      case "document.resolvePath": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(DocumentIdPayload, payload)
        return yield* docs.resolveDocumentAbsolutePath(actor, p.documentId)
      }
      case "document.saveBytes": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(DocumentSaveBytesPayload, payload)
        return yield* docs.commitNewVersion(actor, {
          documentId: p.documentId,
          expectedSha256: p.expectedSha256,
          newBytes: Uint8Array.from(Buffer.from(p.bytesBase64, "base64")),
          ...(p.source !== undefined ? { source: p.source } : {})
        })
      }
      case "document.exportPdf": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(DocumentExportPdfPayload, payload)
        return yield* docs.exportDocumentPdf(actor, {
          documentId: p.documentId,
          ...(p.targetRelativePath !== undefined ? { targetRelativePath: p.targetRelativePath } : {})
        })
      }
      case "audit.listRecent": {
        const actor = yield* requireActor()
        yield* requireOwner(actor, "audit.listRecent")
        const p = yield* decodeSchema(AuditListPayload, payload)
        return yield* audit.listRecent(p.limit)
      }
      case "jobs.submit": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(JobSubmitPayload, payload)
        return yield* jobs.submit(actor, {
          kind: p.kind,
          documentId: p.documentId,
          ...(p.targetRelativePath !== undefined ? { targetRelativePath: p.targetRelativePath } : {})
        })
      }
      case "jobs.get": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(JobIdPayload, payload)
        return yield* jobs.getJob(actor, p.jobId)
      }
      case "jobs.list": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(JobListPayload, payload)
        return yield* jobs.listJobs(actor, {
          ...(p.matterId !== undefined ? { matterId: p.matterId } : {}),
          ...(p.status !== undefined ? { status: p.status } : {}),
          ...(p.limit !== undefined ? { limit: p.limit } : {})
        })
      }
      case "jobs.result": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(JobIdPayload, payload)
        return yield* jobs.getJobResult(actor, p.jobId)
      }
      case "jobs.cancel": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(JobIdPayload, payload)
        return yield* jobs.cancelJob(actor, p.jobId)
      }
      case "editor.open": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(EditorOpenPayload, payload)
        return yield* editor.openSession(actor, {
          documentId: p.documentId,
          ...(p.readOnly !== undefined ? { readOnly: p.readOnly } : {})
        })
      }
      case "editor.saveBytes": {
        const actor = yield* requireActor()
        const p = yield* decodeSchema(EditorSavePayload, payload)
        return yield* editor.saveSessionBytes(actor, {
          token: p.token,
          documentId: p.documentId,
          expectedSha256: p.expectedSha256,
          bytes: Uint8Array.from(Buffer.from(p.bytesBase64, "base64"))
        })
      }
      case "editor.close": {
        const p = yield* decodeSchema(EditorTokenPayload, payload)
        yield* editor.closeSession(p.token)
        return { closed: true }
      }
      case "editor.getInfo": {
        const p = yield* decodeSchema(EditorTokenPayload, payload)
        return yield* editor.getSessionInfo(p.token)
      }
      default:
        return yield* new ValidationFailed({
          field: "capability",
          reason: `Unknown capability "${capability}"`
        })
    }
  })

const makeServiceRoutes = (params: {
  readonly token: string
  readonly dbPath: string
  readonly startedAt: string
  readonly triggerShutdown: () => Effect.Effect<void>
}) => {
  const { token, dbPath, startedAt, triggerShutdown } = params

  const withAuth = <E, R>(
    handler: (req: HttpServerRequest.HttpServerRequest) => Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>
  ) =>
    Effect.gen(function*() {
      const req = yield* HttpServerRequest.HttpServerRequest
      if (!verifyBearerToken(req, token)) {
        return unauthorizedResponse()
      }
      return yield* handler(req)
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
    HttpRouter.route(
      "GET",
      "/health",
      Effect.gen(function*() {
        const server = yield* HttpServer.HttpServer
        const workspace = yield* WorkspaceService
        const maverick = yield* MaverickSupervisor
        const wsRes = yield* Effect.result(workspace.getWorkspace)
        const mavStatus = yield* maverick.getSupervisorStatus
        const port = NetAddress.isInetAddress(server.address) ? server.address.port : 0

        return HttpServerResponse.jsonUnsafe({
          ok: true,
          pid: process.pid,
          port,
          dbPath,
          startedAt,
          workspace: Result.isSuccess(wsRes) ? wsRes.success : null,
          maverick: mavStatus
        })
      })
    ),

    HttpRouter.route(
      "POST",
      "/shutdown",
      withAuth(() =>
        Effect.gen(function*() {
          yield* Effect.forkDetach(Effect.sleep("15 millis").pipe(Effect.andThen(triggerShutdown())))
          return HttpServerResponse.jsonUnsafe({ ok: true, shuttingDown: true })
        })
      )
    ),

    HttpRouter.route(
      "POST",
      "/capability",
      withAuth((req) =>
        runDomain(
          Effect.gen(function*() {
            const env = yield* decodeJsonBody(req, CapabilityEnvelopeSchema)
            return yield* dispatchCapability(env.capability, env.actor, env.payload)
          })
        )
      )
    ),

    HttpRouter.route(
      "GET",
      "/agent/status",
      withAuth(() =>
        Effect.gen(function*() {
          const maverick = yield* MaverickSupervisor
          const status = yield* maverick.getSupervisorStatus
          return HttpServerResponse.jsonUnsafe({ ok: true, data: status })
        })
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/start",
      withAuth((req) =>
        runDomain(
          Effect.gen(function*() {
            const actors = yield* ActorService
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentStartPayloadSchema)
            const actor = yield* actors.resolveActor(p.actor, "human")
            const targetDb = p.dbPath?.trim() || dbPath
            return yield* maverick.startSession({
              actorHandle: actor.handle,
              dbPath: targetDb,
              workspaceCwd: p.workspaceCwd,
              ...(p.matterId !== undefined ? { matterId: p.matterId } : {}),
              ...(p.agentDir !== undefined ? { agentDir: p.agentDir } : {}),
              ...(p.noExtensions !== undefined ? { noExtensions: p.noExtensions } : {}),
              ...(p.noSession !== undefined ? { noSession: p.noSession } : {})
            })
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/stop",
      withAuth(() =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            yield* maverick.stop
            return { stopped: true }
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/prompt",
      withAuth((req) =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            const p = yield* decodeJsonBody(req, AgentPromptPayloadSchema)
            const disposition = yield* maverick.prompt(p.message)
            return { disposition }
          })
        )
      )
    ),

    HttpRouter.route(
      "POST",
      "/agent/abort",
      withAuth(() =>
        runDomain(
          Effect.gen(function*() {
            const maverick = yield* MaverickSupervisor
            yield* maverick.abort
            return { aborted: true }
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
            const p = yield* decodeJsonBody(req, AgentSessionListPayloadSchema)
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
            const p = yield* decodeJsonBody(req, AgentSessionShowPayloadSchema)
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
            const p = yield* decodeJsonBody(req, AgentSessionForkPayloadSchema)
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

    const routesLayer = makeServiceRoutes({
      token,
      dbPath: options.dbPath,
      startedAt,
      triggerShutdown: () => Deferred.succeed(shutdownDeferred, undefined).pipe(Effect.asVoid)
    })

    const serveLayer = HttpRouter.serve(routesLayer, {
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

    const fullLayer = Layer.mergeAll(serveLayer, discoveryLayer).pipe(
      Layer.provideMerge(Layer.mergeAll(runtimeLayer, httpServerLayer))
    )

    yield* Effect.scoped(
      Effect.gen(function*() {
        yield* Layer.build(fullLayer)
        yield* Deferred.await(shutdownDeferred)
      })
    )
  })
