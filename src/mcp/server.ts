import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { Schema } from "effect"
import * as McpProtocol from "effect/ai/McpProtocol"
import * as McpServer from "effect/ai/McpServer"
import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import type { DomainError } from "../domain/errors.ts"
import {
  type ActorContext,
  CalendarEntry,
  Client,
  ContactKind,
  Document,
  DocumentVersion,
  Hearing,
  Matter,
  Note,
  Task,
  TaskStatus,
  Workspace
} from "../domain/models.ts"
import { ActorService } from "../services/ActorService.ts"
import { ClientService } from "../services/ClientService.ts"
import { DocumentService } from "../services/DocumentService.ts"
import { HearingService } from "../services/HearingService.ts"
import { MatterContextService } from "../services/MatterContextService.ts"
import { MatterService } from "../services/MatterService.ts"
import { NoteService } from "../services/NoteService.ts"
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

export const workspace_status = Tool.make("workspace_status", {
  description: "Return workspace metadata for the current mvryks installation",
  parameters: Tool.EmptyParams,
  success: Workspace,
  failure: Schema.String,
  failureMode: "return"
})

export const client_list = Tool.make("client_list", {
  description: "List instructing clients visible in the workspace",
  parameters: Tool.EmptyParams,
  success: Schema.Array(Client),
  failure: Schema.String,
  failureMode: "return"
})

export const client_create = Tool.make("client_create", {
  description: "Create a deduplicated contact and client record",
  parameters: Schema.Struct({
    name: Schema.String,
    kind: Schema.optional(ContactKind),
    email: Schema.optional(Schema.String),
    phone: Schema.optional(Schema.String),
    referenceCode: Schema.optional(Schema.String)
  }),
  success: Client,
  failure: Schema.String,
  failureMode: "return"
})

export const matter_list = Tool.make("matter_list", {
  description: "List Matters accessible to the current acting user",
  parameters: Tool.EmptyParams,
  success: Schema.Array(Matter),
  failure: Schema.String,
  failureMode: "return"
})

export const matter_open = Tool.make("matter_open", {
  description: "Open a new Matter (client-linked or notes-first)",
  parameters: Schema.Struct({
    title: Schema.String,
    clientId: Schema.optional(Schema.String),
    summary: Schema.optional(Schema.String)
  }),
  success: Matter,
  failure: Schema.String,
  failureMode: "return"
})

export const matter_get_context = Tool.make("matter_get_context", {
  description: "Retrieve structured context for an authorized Matter by ID or slug",
  parameters: Schema.Struct({
    matterId: Schema.String
  }),
  success: Schema.Struct({
    matter: Matter,
    folderPath: Schema.String,
    client: Schema.NullOr(Client),
    assignmentCount: Schema.Finite
  }),
  failure: Schema.String,
  failureMode: "return"
})

export const matter_summarize = Tool.make("matter_summarize", {
  description: "Produce a structured summary of an authorized Matter",
  parameters: Schema.Struct({
    matterId: Schema.String
  }),
  success: Schema.Struct({
    matterId: Schema.String,
    slug: Schema.String,
    title: Schema.String,
    status: Schema.String,
    clientName: Schema.NullOr(Schema.String),
    assignedCount: Schema.Finite,
    briefText: Schema.String
  }),
  failure: Schema.String,
  failureMode: "return"
})

export const note_add = Tool.make("note_add", {
  description: "Add a working note to an authorized Matter",
  parameters: Schema.Struct({
    matterId: Schema.String,
    title: Schema.String,
    body: Schema.String
  }),
  success: Note,
  failure: Schema.String,
  failureMode: "return"
})

export const note_list = Tool.make("note_list", {
  description: "List working notes for an authorized Matter",
  parameters: Schema.Struct({
    matterId: Schema.String
  }),
  success: Schema.Array(Note),
  failure: Schema.String,
  failureMode: "return"
})

export const task_assign = Tool.make("task_assign", {
  description: "Assign a task on an authorized Matter",
  parameters: Schema.Struct({
    matterId: Schema.String,
    title: Schema.String,
    description: Schema.optional(Schema.String),
    assigneeIdOrHandle: Schema.optional(Schema.String),
    dueAt: Schema.optional(Schema.String)
  }),
  success: Task,
  failure: Schema.String,
  failureMode: "return"
})

export const task_update_status = Tool.make("task_update_status", {
  description: "Update a task status (open, in_progress, done, cancelled)",
  parameters: Schema.Struct({
    taskId: Schema.String,
    status: TaskStatus
  }),
  success: Task,
  failure: Schema.String,
  failureMode: "return"
})

export const task_reschedule = Tool.make("task_reschedule", {
  description: "Change a task due date (assignor or owner only)",
  parameters: Schema.Struct({
    taskId: Schema.String,
    dueAt: Schema.NullOr(Schema.String)
  }),
  success: Task,
  failure: Schema.String,
  failureMode: "return"
})

export const task_list = Tool.make("task_list", {
  description: "List tasks on an authorized Matter",
  parameters: Schema.Struct({
    matterId: Schema.String
  }),
  success: Schema.Array(Task),
  failure: Schema.String,
  failureMode: "return"
})

export const hearing_upsert = Tool.make("hearing_upsert", {
  description: "Schedule or update a court hearing on an authorized Matter",
  parameters: Schema.Struct({
    id: Schema.optional(Schema.String),
    matterId: Schema.String,
    forum: Schema.String,
    caseNumber: Schema.optional(Schema.String),
    scheduledAt: Schema.String,
    purpose: Schema.String,
    outcome: Schema.optional(Schema.String)
  }),
  success: Hearing,
  failure: Schema.String,
  failureMode: "return"
})

export const hearing_list = Tool.make("hearing_list", {
  description: "List hearings for an authorized Matter",
  parameters: Schema.Struct({
    matterId: Schema.String
  }),
  success: Schema.Array(Hearing),
  failure: Schema.String,
  failureMode: "return"
})

export const calendar_upcoming = Tool.make("calendar_upcoming", {
  description: "Get upcoming derived calendar entries (hearings and task due dates) visible to the actor",
  parameters: Tool.EmptyParams,
  success: Schema.Array(CalendarEntry),
  failure: Schema.String,
  failureMode: "return"
})

export const document_register = Tool.make("document_register", {
  description: "Register or create a local file inside an authorized Matter folder with SHA-256 versioning",
  parameters: Schema.Struct({
    matterId: Schema.String,
    relativePath: Schema.String,
    title: Schema.String,
    docType: Schema.String,
    content: Schema.optional(Schema.String)
  }),
  success: Schema.Struct({
    document: Document,
    versions: Schema.Array(DocumentVersion)
  }),
  failure: Schema.String,
  failureMode: "return"
})

export const document_list = Tool.make("document_list", {
  description: "List tracked documents on an authorized Matter",
  parameters: Schema.Struct({
    matterId: Schema.String
  }),
  success: Schema.Array(Document),
  failure: Schema.String,
  failureMode: "return"
})

export const document_history = Tool.make("document_history", {
  description: "Inspect version history and SHA-256 hashes of a tracked document",
  parameters: Schema.Struct({
    documentId: Schema.String
  }),
  success: Schema.Struct({
    document: Document,
    versions: Schema.Array(DocumentVersion)
  }),
  failure: Schema.String,
  failureMode: "return"
})

export const document_sync = Tool.make("document_sync", {
  description: "Check disk SHA-256 and append a new DocumentVersion if edited externally",
  parameters: Schema.Struct({
    documentId: Schema.String
  }),
  success: DocumentVersion,
  failure: Schema.String,
  failureMode: "return"
})

export const MvryksToolkit = Toolkit.make(
  workspace_status,
  client_list,
  client_create,
  matter_list,
  matter_open,
  matter_get_context,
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
  document_sync
)

export const makeMvryksMcpRegistrations = (actorHandle: string) => {
  const handlersLayer = MvryksToolkit.toLayer(
    Effect.gen(function*() {
      const actors = yield* ActorService
      const workspace = yield* WorkspaceService
      const clients = yield* ClientService
      const matters = yield* MatterService
      const contextSvc = yield* MatterContextService
      const notes = yield* NoteService
      const tasks = yield* TaskService
      const hearings = yield* HearingService
      const documents = yield* DocumentService

      const withActor = <A, E extends DomainError>(
        fn: (actor: ActorContext) => Effect.Effect<A, E>
      ): Effect.Effect<A, string> =>
        actors.resolveActor(actorHandle, "agent").pipe(
          Effect.flatMap(fn),
          Effect.mapError(formatDomainError)
        )

      return MvryksToolkit.of({
        workspace_status: () =>
          withActor(() => workspace.getWorkspace),
        client_list: () =>
          withActor((actor) => clients.listClients(actor)),
        client_create: (params) =>
          withActor((actor) =>
            clients.createClient(actor, {
              name: params.name,
              ...(params.kind !== undefined ? { kind: params.kind } : {}),
              ...(params.email !== undefined ? { email: params.email } : {}),
              ...(params.phone !== undefined ? { phone: params.phone } : {}),
              ...(params.referenceCode !== undefined ? { referenceCode: params.referenceCode } : {})
            })
          ),
        matter_list: () =>
          withActor((actor) => matters.listMatters(actor)),
        matter_open: (params) =>
          withActor((actor) =>
            matters.openMatter(actor, {
              title: params.title,
              ...(params.clientId !== undefined ? { clientId: params.clientId } : {}),
              ...(params.summary !== undefined ? { summary: params.summary } : {})
            })
          ),
        matter_get_context: (params) =>
          withActor((actor) =>
            contextSvc.getMatterContext(actor, params.matterId).pipe(
              Effect.map((ctx) => ({
                matter: ctx.matter,
                folderPath: ctx.folderPath,
                client: ctx.client,
                assignmentCount: ctx.assignments.length
              }))
            )
          ),
        matter_summarize: (params) =>
          withActor((actor) => contextSvc.summarizeMatter(actor, params.matterId)),
        note_add: (params) =>
          withActor((actor) => notes.addNote(actor, params)),
        note_list: (params) =>
          withActor((actor) => notes.listNotes(actor, params.matterId)),
        task_assign: (params) =>
          withActor((actor) =>
            tasks.assignTask(actor, {
              matterId: params.matterId,
              title: params.title,
              ...(params.description !== undefined ? { description: params.description } : {}),
              ...(params.assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle: params.assigneeIdOrHandle } : {}),
              ...(params.dueAt !== undefined ? { dueAt: params.dueAt } : {})
            })
          ),
        task_update_status: (params) =>
          withActor((actor) => tasks.updateTaskStatus(actor, params.taskId, params.status)),
        task_reschedule: (params) =>
          withActor((actor) => tasks.rescheduleTask(actor, params.taskId, params.dueAt)),
        task_list: (params) =>
          withActor((actor) => tasks.listTasks(actor, params.matterId)),
        hearing_upsert: (params) =>
          withActor((actor) =>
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
          withActor((actor) => hearings.listHearings(actor, params.matterId)),
        calendar_upcoming: () =>
          withActor((actor) => hearings.getUpcomingCalendar(actor)),
        document_register: (params) =>
          withActor((actor) =>
            documents.registerDocument(actor, {
              matterId: params.matterId,
              relativePath: params.relativePath,
              title: params.title,
              docType: params.docType,
              ...(params.content !== undefined ? { content: params.content } : {})
            })
          ),
        document_list: (params) =>
          withActor((actor) => documents.listDocuments(actor, params.matterId)),
        document_history: (params) =>
          withActor((actor) => documents.getDocumentHistory(actor, params.documentId)),
        document_sync: (params) =>
          withActor((actor) => documents.syncDocumentFromDisk(actor, params.documentId))
      })
    })
  )

  return McpServer.toolkit(MvryksToolkit).pipe(Layer.provide(handlersLayer))
}

export const MVRYKS_MCP_PROTOCOLS = [
  McpProtocol.v2025_11_25,
  McpProtocol.v2025_06_18,
  McpProtocol.v2025_03_26,
  McpProtocol.v2024_11_05
] as const
