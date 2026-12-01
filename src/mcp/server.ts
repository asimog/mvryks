import { timingSafeEqual } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import { Schema } from "effect"
import * as McpProtocol from "effect/ai/McpProtocol"
import * as McpSchema from "effect/ai/McpSchema"
import * as McpServer from "effect/ai/McpServer"
import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import { executeCapability, findCapabilityDefinition } from "../capabilities/catalogue.ts"
import type { AppServices } from "../services/AppLayer.ts"
import {
  AddNoteInputSchema,
  ApprovalDecideInputSchema,
  ApprovalListInputSchema,
  ApprovalRequestInputSchema,
  AssignTaskInputSchema,
  BrokerAssignedFileEntrySchema,
  BrokerExtractTextOutputSchema,
  BrokerReadFileOutputSchema,
  CalendarListOutputSchema,
  ClientListOutputSchema,
  CreateClientInputSchema,
  DocumentExportPdfInputSchema,
  DocumentIdInputSchema,
  DocumentListOutputSchema,
  DocumentSaveBytesInputSchema,
  DocumentWithVersionsOutputSchema,
  EmptyInputSchema,
  GenericRecordOutputSchema,
  HearingListOutputSchema,
  MatterBrokerCreateDraftInputSchema,
  MatterBrokerEditDraftInputSchema,
  MatterBrokerExtractTextInputSchema,
  MatterBrokerProposeChangeInputSchema,
  MatterBrokerReadInputSchema,
  MatterBrokerSubmitApprovalInputSchema,
  MatterIdInputSchema,
  MatterListOutputSchema,
  MatterResolveContextInputSchema,
  MatterSummaryOutputSchema,
  NoteListOutputSchema,
  OpenMatterInputSchema,
  RegisterDocumentInputSchema,
  TaskListOutputSchema,
  TaskRescheduleInputSchema,
  TaskStatusInputSchema,
  UpsertHearingInputSchema
} from "../capabilities/schemas.ts"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import { type DomainError, ValidationFailed } from "../domain/errors.ts"
import {
  type ActorContext,
  Approval,
  Client,
  DocumentVersion,
  Hearing,
  JobRecord,
  Matter,
  Note,
  Task,
  Workspace
} from "../domain/models.ts"
import { ActorService } from "../services/ActorService.ts"
import { ApprovalService } from "../services/ApprovalService.ts"
import { AuthService } from "../services/AuthService.ts"
import { ClientService } from "../services/ClientService.ts"
import { DocumentService } from "../services/DocumentService.ts"
import { FileBrokerService } from "../services/FileBrokerService.ts"
import { HearingService } from "../services/HearingService.ts"
import { JobService } from "../services/JobService.ts"
import { LegalContextResolver } from "../services/LegalContextResolver.ts"
import { MatterContextService } from "../services/MatterContextService.ts"
import { MatterService } from "../services/MatterService.ts"
import { NoteService } from "../services/NoteService.ts"
import { PolicyService } from "../services/PolicyService.ts"
import { ScheduleService } from "../services/ScheduleService.ts"
import { TaskService } from "../services/TaskService.ts"
import { WorkspaceService } from "../services/WorkspaceService.ts"

const formatDomainError = (err: DomainError): string => {
  switch (err._tag) {
    case "Unauthorized":
      return `[Unauthorized] ${err.reason}`
    case "NotFound":
      return `[NotFound] ${err.entity} "${err.id}" was not found`
    case "ValidationFailed":
      return `[ValidationFailed] ${err.field}: ${err.reason}`
    case "ShareUnavailable":
      return `[ShareUnavailable] ${err.path}: ${err.reason}`
    case "FileConflict":
      return `[FileConflict] ${err.relativePath}: expected ${err.expectedSha256}, actual ${err.actualSha256}`
    case "ApprovalRequired":
      return `[ApprovalRequired] ${err.action} on ${err.subjectKind} ${err.subjectId}`
    case "StorageError":
      return `[StorageError] ${err.operation}: ${err.detail}`
  }
}

interface ResolvedMcpCaller {
  readonly actor: ActorContext
  readonly assignment?: TrustedAssignmentContext | undefined
}

class CurrentMcpCaller extends Context.Service<CurrentMcpCaller, ResolvedMcpCaller>()(
  "mvryks/McpRequestCaller"
) {}

export const workspace_status = Tool.make("workspace_status", {
  description: "Return workspace metadata for the current mvryks installation",
  parameters: EmptyInputSchema,
  success: Workspace,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const client_list = Tool.make("client_list", {
  description: "List instructing clients visible in the workspace",
  parameters: EmptyInputSchema,
  success: ClientListOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const client_create = Tool.make("client_create", {
  description: "Create a deduplicated contact and client record",
  parameters: CreateClientInputSchema,
  success: Client,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_list = Tool.make("matter_list", {
  description: "List Matters accessible to the current acting user",
  parameters: EmptyInputSchema,
  success: MatterListOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_open = Tool.make("matter_open", {
  description: "Open a new Matter (client-linked or notes-first)",
  parameters: OpenMatterInputSchema,
  success: Matter,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_get_context = Tool.make("matter_get_context", {
  description: "Retrieve structured context for an authorized Matter by ID or slug",
  parameters: MatterIdInputSchema,
  success: Schema.Struct({
    matter: Matter,
    folderPath: Schema.String,
    client: Schema.NullOr(Client),
    assignmentCount: Schema.Finite
  }),
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_summarize = Tool.make("matter_summarize", {
  description: "Produce a structured summary of an authorized Matter",
  parameters: MatterIdInputSchema,
  success: MatterSummaryOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const note_add = Tool.make("note_add", {
  description: "Add a working note to an authorized Matter",
  parameters: AddNoteInputSchema,
  success: Note,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const note_list = Tool.make("note_list", {
  description: "List working notes for an authorized Matter",
  parameters: MatterIdInputSchema,
  success: NoteListOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const task_assign = Tool.make("task_assign", {
  description: "Assign a task on an authorized Matter",
  parameters: AssignTaskInputSchema,
  success: Task,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const task_update_status = Tool.make("task_update_status", {
  description: "Update a task status (open, in_progress, done, cancelled)",
  parameters: TaskStatusInputSchema,
  success: Task,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const task_reschedule = Tool.make("task_reschedule", {
  description: "Change a task due date (assignor or owner only)",
  parameters: TaskRescheduleInputSchema,
  success: Task,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const task_list = Tool.make("task_list", {
  description: "List tasks on an authorized Matter",
  parameters: MatterIdInputSchema,
  success: TaskListOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const hearing_upsert = Tool.make("hearing_upsert", {
  description: "Schedule or update a court hearing on an authorized Matter",
  parameters: UpsertHearingInputSchema,
  success: Hearing,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const hearing_list = Tool.make("hearing_list", {
  description: "List hearings for an authorized Matter",
  parameters: MatterIdInputSchema,
  success: HearingListOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const calendar_upcoming = Tool.make("calendar_upcoming", {
  description: "Get upcoming derived calendar entries (hearings and task due dates) visible to the actor",
  parameters: EmptyInputSchema,
  success: CalendarListOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const document_register = Tool.make("document_register", {
  description: "Register or create a local file inside an authorized Matter folder with SHA-256 versioning",
  parameters: RegisterDocumentInputSchema,
  success: DocumentWithVersionsOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const document_list = Tool.make("document_list", {
  description: "List tracked documents on an authorized Matter",
  parameters: MatterIdInputSchema,
  success: DocumentListOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const document_history = Tool.make("document_history", {
  description: "Inspect version history and SHA-256 hashes of a tracked document",
  parameters: DocumentIdInputSchema,
  success: DocumentWithVersionsOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const document_sync = Tool.make("document_sync", {
  description: "Check disk SHA-256 and append a new DocumentVersion if edited externally",
  parameters: DocumentIdInputSchema,
  success: DocumentVersion,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const document_save_bytes = Tool.make("document_save_bytes", {
  description: "Commit a new version of a document (requires approval for approved documents)",
  parameters: DocumentSaveBytesInputSchema,
  success: DocumentVersion,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_list_assigned_files = Tool.make("matter_list_assigned_files", {
  description: "List assigned files on an authorized Matter through the file broker",
  parameters: MatterIdInputSchema,
  success: Schema.Array(BrokerAssignedFileEntrySchema),
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_read_evidence = Tool.make("matter_read_evidence", {
  description: "Read immutable original evidence in an assigned Matter",
  parameters: MatterBrokerReadInputSchema,
  success: BrokerReadFileOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_read_document = Tool.make("matter_read_document", {
  description: "Read a tracked Matter document via the policy-enforced file broker",
  parameters: MatterBrokerReadInputSchema,
  success: BrokerReadFileOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_extract_text = Tool.make("matter_extract_text", {
  description: "Extract text from an assigned Matter document without mutating source files",
  parameters: MatterBrokerExtractTextInputSchema,
  success: BrokerExtractTextOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_create_draft = Tool.make("matter_create_draft", {
  description: "Create a new agent_working draft in an assigned Matter",
  parameters: MatterBrokerCreateDraftInputSchema,
  success: DocumentWithVersionsOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_edit_own_draft = Tool.make("matter_edit_own_draft", {
  description: "Edit an agent_working draft owned by this assignment",
  parameters: MatterBrokerEditDraftInputSchema,
  success: DocumentVersion,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_propose_document_change = Tool.make("matter_propose_document_change", {
  description: "Propose a document change linked to a target document without altering it",
  parameters: MatterBrokerProposeChangeInputSchema,
  success: DocumentWithVersionsOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_submit_for_approval = Tool.make("matter_submit_for_approval", {
  description: "Submit a document or proposed change for hash-bound owner approval",
  parameters: MatterBrokerSubmitApprovalInputSchema,
  success: Approval,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const approval_request = Tool.make("approval_request", {
  description: "Request a hash-bound human approval",
  parameters: ApprovalRequestInputSchema,
  success: Approval,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const approval_list = Tool.make("approval_list", {
  description: "List approval requests visible to the actor",
  parameters: ApprovalListInputSchema,
  success: Schema.Array(Approval),
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const approval_decide = Tool.make("approval_decide", {
  description: "Approve or reject a pending approval (human owner only; denied for agents)",
  parameters: ApprovalDecideInputSchema,
  success: Approval,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const capability_execute = Tool.make("capability_execute", {
  description:
    "Execute any catalogued mvryks capability. Policy, assignment scope, approval gates, and actor authority are enforced by the canonical capability layer.",
  parameters: Schema.Struct({
    capability: Schema.String,
    payload: Schema.optional(Schema.Unknown),
    approvalId: Schema.optional(Schema.String)
  }),
  success: Schema.Unknown,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const matter_resolve_context = Tool.make("matter_resolve_context", {
  description:
    "Resolve matter jurisdiction, governing law, practice area, and missing-context clarification prompts using 6-tier precedence",
  parameters: MatterResolveContextInputSchema,
  success: GenericRecordOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const document_export_pdf_job = Tool.make("document_export_pdf_job", {
  description: "Submit an asynchronous PDF export job for a tracked document, returning its JobId reference",
  parameters: DocumentExportPdfInputSchema,
  success: JobRecord,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const MvryksToolkit = Toolkit.make(
  workspace_status,
  client_list,
  client_create,
  matter_list,
  matter_open,
  matter_get_context,
  matter_resolve_context,
  matter_summarize,
  note_add,
  note_list,
  task_assign,
  task_update_status,
  task_reschedule,
  task_list,
  hearing_upsert,
  hearing_list,
  calendar_upcoming,
  document_register,
  document_list,
  document_history,
  document_sync,
  document_save_bytes,
  document_export_pdf_job,
  matter_list_assigned_files,
  matter_read_evidence,
  matter_read_document,
  matter_extract_text,
  matter_create_draft,
  matter_edit_own_draft,
  matter_propose_document_change,
  matter_submit_for_approval,
  approval_request,
  approval_list,
  approval_decide,
  capability_execute
)

export interface MvryksMcpRegistrationOptions {
  readonly envAssignmentId?: string | undefined
  readonly expectedBearerToken?: string | undefined
  readonly requireWorkerToken?: boolean | undefined
  readonly restrictUnscopedByDefault?: boolean | undefined
}

const constantTimeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.byteLength !== bufB.byteLength) return false
  return timingSafeEqual(bufA, bufB)
}

const MCP_TOOL_META: Readonly<Record<string, { readonly capability: string; readonly ownerOnly?: boolean; readonly unscopedSafe?: boolean }>> = {
  workspace_status: { capability: "workspace.status", unscopedSafe: true },
  client_list: { capability: "client.list" },
  client_create: { capability: "client.create", ownerOnly: true },
  matter_list: { capability: "matter.list", unscopedSafe: true },
  matter_open: { capability: "matter.open" },
  matter_get_context: { capability: "matter.context" },
  matter_resolve_context: { capability: "matter.resolveContext", unscopedSafe: true },
  matter_summarize: { capability: "matter.summarize" },
  note_add: { capability: "note.add" },
  note_list: { capability: "note.list" },
  task_assign: { capability: "task.assign" },
  task_update_status: { capability: "task.status" },
  task_reschedule: { capability: "task.reschedule" },
  task_list: { capability: "task.list" },
  hearing_upsert: { capability: "hearing.upsert" },
  hearing_list: { capability: "hearing.list" },
  calendar_upcoming: { capability: "calendar.upcoming" },
  document_register: { capability: "document.register" },
  document_list: { capability: "document.list" },
  document_history: { capability: "document.history" },
  document_sync: { capability: "document.sync" },
  document_save_bytes: { capability: "document.saveBytes" },
  document_export_pdf_job: { capability: "document.exportPdf" },
  matter_list_assigned_files: { capability: "matter.list_assigned_files" },
  matter_read_evidence: { capability: "matter.read_evidence" },
  matter_read_document: { capability: "matter.read_document" },
  matter_extract_text: { capability: "matter.extract_text" },
  matter_create_draft: { capability: "matter.create_draft" },
  matter_edit_own_draft: { capability: "matter.edit_own_draft" },
  matter_propose_document_change: { capability: "matter.propose_document_change" },
  matter_submit_for_approval: { capability: "matter.submit_for_approval" },
  approval_request: { capability: "approval.request" },
  approval_list: { capability: "approval.list" },
  approval_decide: { capability: "approval.decide", ownerOnly: true },
  capability_execute: { capability: "capabilities.list" }
}

const getHeader = (headers: Readonly<Record<string, string | undefined>>, key: string): string | undefined => {
  const direct = headers[key]
  if (typeof direct === "string" && direct.trim()) return direct.trim()
  const lower = key.toLowerCase()
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower && typeof v === "string" && v.trim()) {
      return v.trim()
    }
  }
  return undefined
}

export const makeMvryksMcpRegistrations = (
  actorHandle: string,
  assignment?: TrustedAssignmentContext,
  options?: MvryksMcpRegistrationOptions
) => {
  const callerMiddleware = McpServer.middleware<{ provides: CurrentMcpCaller }>()(
    Effect.gen(function*() {
      const actors = yield* ActorService
      const policy = yield* PolicyService
      const authOpt = yield* Effect.serviceOption(AuthService)

      return (effect, { headers }) =>
        Effect.gen(function*() {
          const authHeader = getHeader(headers as Record<string, string | undefined>, "authorization")
          const rawBearer =
            authHeader && /^Bearer\s+/i.test(authHeader)
              ? authHeader.replace(/^Bearer\s+/i, "").trim()
              : undefined

          const headerAssignmentId = getHeader(headers as Record<string, string | undefined>, "x-mvryks-assignment")
          const headerActor = getHeader(headers as Record<string, string | undefined>, "x-mvryks-actor")
          if (headerActor !== undefined) {
            return yield* new McpSchema.InvalidRequest({
              message: "x-mvryks-actor is not accepted; the assignment actor is authoritative"
            })
          }

          if (options?.requireWorkerToken) {
            if (!rawBearer) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: missing Bearer worker token for /mcp"
              })
            }
            if (Option.isNone(authOpt)) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: AuthService unavailable to validate worker token for /mcp"
              })
            }
            const workerToken = yield* authOpt.value.resolveWorkerToken(rawBearer)
            if (!workerToken) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: invalid, expired, or revoked worker bearer token for /mcp"
              })
            }
            if (!headerAssignmentId || headerAssignmentId !== workerToken.assignmentId) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: x-mvryks-assignment must match the authenticated worker assignment"
              })
            }
            const resolvedAssignment = yield* policy.resolveTrustedAssignment(workerToken.assignmentId).pipe(
              Effect.mapError((err) => new McpSchema.InvalidRequest({ message: formatDomainError(err) }))
            )
            if (resolvedAssignment.actorId !== workerToken.actor.userId) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: assignment actor mismatch for /mcp worker token"
              })
            }
            return yield* Effect.provideService(effect, CurrentMcpCaller, {
              actor: workerToken.actor,
              assignment: resolvedAssignment
            })
          }

          if (options?.expectedBearerToken) {
            if (!rawBearer || !constantTimeEqual(options.expectedBearerToken, rawBearer)) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: missing or invalid Bearer token for /mcp"
              })
            }
          }

          const targetAssignmentId = headerAssignmentId ?? options?.envAssignmentId

          const resolvedAssignment = targetAssignmentId
            ? yield* policy.resolveTrustedAssignment(targetAssignmentId).pipe(
                Effect.mapError((err) => new McpSchema.InvalidRequest({ message: formatDomainError(err) }))
              )
            : assignment

          if (options?.expectedBearerToken && !resolvedAssignment) {
            return yield* new McpSchema.InvalidRequest({
              message: "HTTP MCP requires x-mvryks-assignment; unscoped owner authority is not accepted"
            })
          }

          const effectiveActorHandle = resolvedAssignment?.actorHandle ?? actorHandle

          const resolvedActor = yield* actors.resolveActor(effectiveActorHandle, "agent").pipe(
            Effect.mapError((err) => new McpSchema.InvalidRequest({ message: formatDomainError(err) }))
          )

          return yield* Effect.provideService(effect, CurrentMcpCaller, {
            actor: resolvedActor,
            assignment: resolvedAssignment
          })
        })
    })
  )

  const visibilityMiddleware = McpServer.visibility(
    Effect.gen(function*() {
      const policy = yield* PolicyService
      return (req) =>
        Effect.gen(function*() {
          // Only filter discovery ("tools/list") via visibility; tool invocations route through withPolicy so
          // restricted calls fail with explicit [Unauthorized] / [ApprovalRequired] diagnostics.
          if (req.method !== "tools/list") {
            return true
          }

          const meta = MCP_TOOL_META[req.target]
          if (!meta) return false

          const caller = yield* CurrentMcpCaller
          if (caller.assignment) {
            const evalRes = policy.evaluate({
              assignment: caller.assignment,
              actor: caller.actor,
              capability: meta.capability,
              action: meta.capability,
              resource: {
                kind: meta.capability.split(".")[0] ?? "Capability",
                ...(caller.assignment.matterIds[0] !== undefined
                  ? { matterId: caller.assignment.matterIds[0] }
                  : {})
              }
            })
            return evalRes.decision !== "DENY"
          }

          const definition = findCapabilityDefinition(meta.capability)
          if (definition && !definition.mcpExposedByDefault) return false

          if (options?.restrictUnscopedByDefault && !meta.unscopedSafe) {
            return false
          }

          if (caller.actor.role === "staff" && meta.ownerOnly) {
            return false
          }
          return true
        })
    })
  )

  const handlersLayer = MvryksToolkit.toLayer(
    Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const clients = yield* ClientService
      const matters = yield* MatterService
      const contextSvc = yield* MatterContextService
      const notes = yield* NoteService
      const tasks = yield* TaskService
      const hearings = yield* HearingService
      const schedule = yield* ScheduleService
      const documents = yield* DocumentService
      const fileBroker = yield* FileBrokerService
      const approvals = yield* ApprovalService
      const jobs = yield* JobService
      const contextResolver = yield* LegalContextResolver
      const policy = yield* PolicyService
      const appContext = yield* Effect.context<AppServices>()

      const withPolicy = <A, E extends DomainError>(
        capability: string,
        matterId: string | undefined,
        fn: (actor: ActorContext, activeAssignment?: TrustedAssignmentContext) => Effect.Effect<A, E>
      ): Effect.Effect<A, string, CurrentMcpCaller> =>
        CurrentMcpCaller.use((caller) => {
          const definition = findCapabilityDefinition(capability)
          if (!caller.assignment && definition && !definition.mcpExposedByDefault) {
            return Effect.fail(
              `Capability "${capability}" is not exposed over unscoped MCP; use an assignment-scoped worker.`
            )
          }
          return policy
            .enforce({
              assignment: caller.assignment,
              actor: caller.actor,
              capability,
              action: capability,
              resource: {
                kind: capability.split(".")[0] ?? "Capability",
                ...(matterId !== undefined ? { matterId } : {})
              }
            })
            .pipe(
              Effect.flatMap(() => fn(caller.actor, caller.assignment)),
              Effect.mapError(formatDomainError)
            )
        })

      return MvryksToolkit.of({
        workspace_status: () =>
          withPolicy("workspace.status", undefined, () => workspace.getWorkspace),
        client_list: () =>
          withPolicy("client.list", undefined, (actor) => clients.listClients(actor)),
        client_create: (params) =>
          withPolicy("client.create", undefined, (actor) =>
            clients.createClient(actor, {
              name: params.name,
              ...(params.kind !== undefined ? { kind: params.kind } : {}),
              ...(params.email !== undefined ? { email: params.email } : {}),
              ...(params.phone !== undefined ? { phone: params.phone } : {}),
              ...(params.notes !== undefined ? { notes: params.notes } : {}),
              ...(params.referenceCode !== undefined ? { referenceCode: params.referenceCode } : {})
            })
          ),
        matter_list: () =>
          withPolicy("matter.list", undefined, (actor) => matters.listMatters(actor)),
        matter_open: (params) =>
          withPolicy("matter.open", undefined, (actor) =>
            matters.openMatter(actor, {
              title: params.title,
              ...(params.clientId !== undefined ? { clientId: params.clientId } : {}),
              ...(params.summary !== undefined ? { summary: params.summary } : {})
            })
          ),
        matter_get_context: (params) =>
          withPolicy("matter.context", params.matterId, (actor) =>
            contextSvc.getMatterContext(actor, params.matterId).pipe(
              Effect.map((ctx) => ({
                matter: ctx.matter,
                folderPath: ctx.folderPath,
                client: ctx.client,
                assignmentCount: ctx.assignments.length
              }))
            )
          ),
        matter_resolve_context: (params) =>
          withPolicy("matter.resolveContext", params.matterId ?? undefined, (actor, activeAssignment) =>
            contextResolver
              .resolveContext({
                actorHandle: actor.handle,
                ...(params.matterId !== undefined ? { matterId: params.matterId } : {}),
                ...(activeAssignment !== undefined ? { assignment: activeAssignment } : {}),
                ...(params.legalRecords !== undefined ? { legalRecords: params.legalRecords } : {}),
                ...(params.matterConfig !== undefined ? { matterConfig: params.matterConfig } : {}),
                ...(params.firmPolicies !== undefined ? { firmPolicies: params.firmPolicies } : {}),
                ...(params.lawyerProfile !== undefined ? { lawyerProfile: params.lawyerProfile } : {}),
                ...(params.extensionDefaults !== undefined ? { extensionDefaults: params.extensionDefaults } : {}),
                ...(params.agentSuggestions !== undefined ? { agentSuggestions: params.agentSuggestions } : {})
              })
              .pipe(Effect.map((out) => ({ ...out })))
          ),
        matter_summarize: (params) =>
          withPolicy("matter.summarize", params.matterId, (actor) =>
            contextSvc.summarizeMatter(actor, params.matterId)
          ),
        note_add: (params) =>
          withPolicy("note.add", params.matterId, (actor) => notes.addNote(actor, params)),
        note_list: (params) =>
          withPolicy("note.list", params.matterId, (actor) => notes.listNotes(actor, params.matterId)),
        task_assign: (params) =>
          withPolicy("task.assign", params.matterId, (actor) => {
            const assigneeIdOrHandle = params.assignee ?? params.assigneeIdOrHandle
            return tasks.assignTask(actor, {
              ...(params.matterId !== undefined ? { matterId: params.matterId } : {}),
              title: params.title,
              ...(params.description !== undefined ? { description: params.description } : {}),
              ...(assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle } : {}),
              ...(params.dueAt !== undefined ? { dueAt: params.dueAt } : {})
            })
          }),
        task_update_status: (params) =>
          withPolicy("task.status", undefined, (actor) =>
            tasks.updateTaskStatus(actor, params.taskId, params.status)
          ),
        task_reschedule: (params) =>
          withPolicy("task.reschedule", undefined, (actor) =>
            tasks.rescheduleTask(actor, params.taskId, params.dueAt)
          ),
        task_list: (params) =>
          withPolicy("task.list", params.matterId, (actor) => tasks.listTasks(actor, params.matterId)),
        hearing_upsert: (params) =>
          withPolicy("hearing.upsert", params.matterId, (actor) =>
            hearings.upsertHearing(actor, {
              matterId: params.matterId,
              forum: params.forum,
              scheduledAt: params.scheduledAt,
              purpose: params.purpose,
              ...(params.id !== undefined ? { id: params.id } : {}),
              ...(params.caseNumber !== undefined ? { caseNumber: params.caseNumber } : {}),
              ...(params.outcome !== undefined ? { outcome: params.outcome } : {})
            })
          ),
        hearing_list: (params) =>
          withPolicy("hearing.list", params.matterId, (actor) =>
            hearings.listHearings(actor, params.matterId)
          ),
        calendar_upcoming: () =>
          withPolicy("calendar.upcoming", undefined, (actor) => schedule.agenda(actor, { days: 365 })),
        document_register: (params) =>
          withPolicy("document.register", params.matterId, (actor, activeAssignment) =>
            "sourcePath" in (params as Record<string, unknown>)
              ? Effect.fail(
                  new ValidationFailed({
                    field: "sourcePath",
                    reason: "Host file path imports are disabled; upload bytesBase64 instead"
                  })
                )
              : documents.registerDocument(actor, {
                  matterId: params.matterId,
                  relativePath: params.relativePath,
                  title: params.title,
                  docType: params.docType,
                  ...(params.bytesBase64 !== undefined
                    ? { bytes: Uint8Array.from(Buffer.from(params.bytesBase64, "base64")) }
                    : {}),
                  ...(params.content !== undefined ? { content: params.content } : {}),
                  ...(params.template !== undefined ? { template: params.template } : {}),
                  ...(params.lifecycleState !== undefined ? { lifecycleState: params.lifecycleState } : {}),
                  ...(activeAssignment !== undefined ? { assignment: activeAssignment } : {})
                })
          ),
        document_list: (params) =>
          withPolicy("document.list", params.matterId, (actor) =>
            documents.listDocuments(actor, params.matterId)
          ),
        document_history: (params) =>
          withPolicy("document.history", undefined, (actor) =>
            documents.getDocumentHistory(actor, params.documentId)
          ),
        document_sync: (params) =>
          withPolicy("document.sync", undefined, (actor) =>
            documents.syncDocumentFromDisk(actor, params.documentId)
          ),
        document_save_bytes: (params) =>
          withPolicy("document.saveBytes", undefined, (actor, activeAssignment) =>
            documents.commitNewVersion(actor, {
              documentId: params.documentId,
              expectedSha256: params.expectedSha256,
              newBytes: Uint8Array.from(Buffer.from(params.bytesBase64, "base64")),
              ...(params.source !== undefined ? { source: params.source } : {}),
              ...(activeAssignment !== undefined ? { assignment: activeAssignment } : {}),
              ...(params.approvalId !== undefined ? { approvalId: params.approvalId } : {})
            })
          ),
        document_export_pdf_job: (params) =>
          withPolicy("document.exportPdf", undefined, (actor) =>
            jobs.submit(actor, {
              kind: "document.exportPdf",
              documentId: params.documentId,
              ...(params.targetRelativePath !== undefined ? { targetRelativePath: params.targetRelativePath } : {})
            })
          ),
        matter_list_assigned_files: (params) =>
          withPolicy("matter.list_assigned_files", params.matterId, (actor, activeAssignment) =>
            fileBroker.listAssignedFiles({ actor, assignment: activeAssignment }, params.matterId)
          ),
        matter_read_evidence: (params) =>
          withPolicy("matter.read_evidence", params.matterId, (actor, activeAssignment) =>
            fileBroker.readEvidence(
              { actor, assignment: activeAssignment },
              {
                matterId: params.matterId,
                ...(params.documentId !== undefined ? { documentId: params.documentId } : {}),
                ...(params.relativePath !== undefined ? { relativePath: params.relativePath } : {})
              }
            )
          ),
        matter_read_document: (params) =>
          withPolicy("matter.read_document", params.matterId, (actor, activeAssignment) =>
            fileBroker.readDocument(
              { actor, assignment: activeAssignment },
              {
                matterId: params.matterId,
                ...(params.documentId !== undefined ? { documentId: params.documentId } : {}),
                ...(params.relativePath !== undefined ? { relativePath: params.relativePath } : {})
              }
            )
          ),
        matter_extract_text: (params) =>
          withPolicy("matter.extract_text", params.matterId, (actor, activeAssignment) =>
            fileBroker.extractText(
              { actor, assignment: activeAssignment },
              { matterId: params.matterId, documentId: params.documentId }
            )
          ),
        matter_create_draft: (params) =>
          withPolicy("matter.create_draft", params.matterId, (actor, activeAssignment) =>
            fileBroker.createDraft({ actor, assignment: activeAssignment }, params)
          ),
        matter_edit_own_draft: (params) =>
          withPolicy("matter.edit_own_draft", undefined, (actor, activeAssignment) =>
            fileBroker.editOwnDraft(
              { actor, assignment: activeAssignment },
              {
                documentId: params.documentId,
                expectedSha256: params.expectedSha256,
                content: params.content,
                ...(params.approvalId !== undefined ? { approvalId: params.approvalId } : {})
              }
            )
          ),
        matter_propose_document_change: (params) =>
          withPolicy("matter.propose_document_change", undefined, (actor, activeAssignment) =>
            fileBroker.proposeDocumentChange(
              { actor, assignment: activeAssignment },
              {
                targetDocumentId: params.targetDocumentId,
                proposedContent: params.proposedContent,
                summary: params.summary,
                ...(params.relativePath !== undefined ? { relativePath: params.relativePath } : {})
              }
            )
          ),
        matter_submit_for_approval: (params) =>
          withPolicy("matter.submit_for_approval", undefined, (actor, activeAssignment) =>
            fileBroker.submitForApproval(
              { actor, assignment: activeAssignment },
              {
                documentId: params.documentId,
                operation: params.operation,
                ...(params.proposedContent !== undefined ? { proposedContent: params.proposedContent } : {}),
                ...(params.targetDocId !== undefined ? { targetDocId: params.targetDocId } : {}),
                ...(params.expiresAt !== undefined ? { expiresAt: params.expiresAt } : {})
              }
            )
          ),
        approval_request: (params) =>
          withPolicy("approval.request", params.matterId, (actor, activeAssignment) =>
            approvals.requestApproval(actor, {
              assignmentId: activeAssignment?.assignmentId ?? null,
              workerId: activeAssignment?.workerId ?? null,
              matterId: params.matterId ?? null,
              resource: params.resource,
              operation: params.operation,
              targetDocId: params.targetDocId ?? null,
              targetVersion: params.targetVersion ?? null,
              contentHash: params.contentHash,
              policyVersion: activeAssignment?.policyVersion ?? "v1",
              expiresAt: params.expiresAt ?? null,
              correlationId: activeAssignment?.correlationId ?? null
            })
          ),
        approval_list: (params) =>
          withPolicy("approval.list", params.matterId, (actor) =>
            approvals.listApprovals(actor, {
              ...(params.status !== undefined ? { status: params.status } : {}),
              ...(params.matterId !== undefined ? { matterId: params.matterId } : {}),
              ...(params.limit !== undefined ? { limit: params.limit } : {})
            })
          ),
        approval_decide: (params) =>
          withPolicy("approval.decide", undefined, (actor) =>
            approvals.decideApproval(actor, {
              approvalId: params.approvalId,
              decision: params.decision,
              ...(params.rationale !== undefined ? { rationale: params.rationale } : {})
            })
          ),
        capability_execute: (params) =>
          CurrentMcpCaller.use((caller) => {
            const definition = findCapabilityDefinition(params.capability)
            if (!definition) {
              return Effect.fail(`Unknown capability "${params.capability}"`)
            }
            if (!caller.assignment && !definition.mcpExposedByDefault) {
              return Effect.fail(
                `Capability "${params.capability}" is not exposed over unscoped MCP; use an assignment-scoped worker.`
              )
            }
            return executeCapability(params.capability, caller.actor.handle, params.payload ?? {}, {
              performerKind: caller.actor.performerKind,
              channel: "direct",
              ...(caller.assignment !== undefined ? { assignment: caller.assignment } : {}),
              ...(params.approvalId !== undefined ? { approvalId: params.approvalId } : {})
            }).pipe(
              Effect.provideContext(appContext),
              Effect.mapError(formatDomainError)
            )
          })
      })
    })
  )

  return McpServer.toolkit(MvryksToolkit).pipe(
    Layer.provide(visibilityMiddleware.combine(callerMiddleware).layer),
    Layer.provide(handlersLayer)
  )
}

export const MVRYKS_MCP_PROTOCOLS = [
  McpProtocol.v2025_11_25,
  McpProtocol.v2025_06_18,
  McpProtocol.v2025_03_26,
  McpProtocol.v2024_11_05
] as const
