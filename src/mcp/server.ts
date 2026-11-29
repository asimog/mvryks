import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { Schema } from "effect"
import * as McpProtocol from "effect/ai/McpProtocol"
import * as McpServer from "effect/ai/McpServer"
import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import {
  AddNoteInputSchema,
  AssignTaskInputSchema,
  CalendarListOutputSchema,
  ClientListOutputSchema,
  CreateClientInputSchema,
  DocumentIdInputSchema,
  DocumentListOutputSchema,
  DocumentWithVersionsOutputSchema,
  EmptyInputSchema,
  HearingListOutputSchema,
  MatterIdInputSchema,
  MatterListOutputSchema,
  MatterSummaryOutputSchema,
  NoteListOutputSchema,
  OpenMatterInputSchema,
  RegisterDocumentInputSchema,
  TaskListOutputSchema,
  TaskRescheduleInputSchema,
  TaskStatusInputSchema,
  UpsertHearingInputSchema
} from "../capabilities/schemas.ts"
import type { DomainError } from "../domain/errors.ts"
import {
  type ActorContext,
  Client,
  DocumentVersion,
  Hearing,
  Matter,
  Note,
  Task,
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
  parameters: EmptyInputSchema,
  success: Workspace,
  failure: Schema.String,
  failureMode: "return"
})

export const client_list = Tool.make("client_list", {
  description: "List instructing clients visible in the workspace",
  parameters: EmptyInputSchema,
  success: ClientListOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const client_create = Tool.make("client_create", {
  description: "Create a deduplicated contact and client record",
  parameters: CreateClientInputSchema,
  success: Client,
  failure: Schema.String,
  failureMode: "return"
})

export const matter_list = Tool.make("matter_list", {
  description: "List Matters accessible to the current acting user",
  parameters: EmptyInputSchema,
  success: MatterListOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const matter_open = Tool.make("matter_open", {
  description: "Open a new Matter (client-linked or notes-first)",
  parameters: OpenMatterInputSchema,
  success: Matter,
  failure: Schema.String,
  failureMode: "return"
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
  failureMode: "return"
})

export const matter_summarize = Tool.make("matter_summarize", {
  description: "Produce a structured summary of an authorized Matter",
  parameters: MatterIdInputSchema,
  success: MatterSummaryOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const note_add = Tool.make("note_add", {
  description: "Add a working note to an authorized Matter",
  parameters: AddNoteInputSchema,
  success: Note,
  failure: Schema.String,
  failureMode: "return"
})

export const note_list = Tool.make("note_list", {
  description: "List working notes for an authorized Matter",
  parameters: MatterIdInputSchema,
  success: NoteListOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const task_assign = Tool.make("task_assign", {
  description: "Assign a task on an authorized Matter",
  parameters: AssignTaskInputSchema,
  success: Task,
  failure: Schema.String,
  failureMode: "return"
})

export const task_update_status = Tool.make("task_update_status", {
  description: "Update a task status (open, in_progress, done, cancelled)",
  parameters: TaskStatusInputSchema,
  success: Task,
  failure: Schema.String,
  failureMode: "return"
})

export const task_reschedule = Tool.make("task_reschedule", {
  description: "Change a task due date (assignor or owner only)",
  parameters: TaskRescheduleInputSchema,
  success: Task,
  failure: Schema.String,
  failureMode: "return"
})

export const task_list = Tool.make("task_list", {
  description: "List tasks on an authorized Matter",
  parameters: MatterIdInputSchema,
  success: TaskListOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const hearing_upsert = Tool.make("hearing_upsert", {
  description: "Schedule or update a court hearing on an authorized Matter",
  parameters: UpsertHearingInputSchema,
  success: Hearing,
  failure: Schema.String,
  failureMode: "return"
})

export const hearing_list = Tool.make("hearing_list", {
  description: "List hearings for an authorized Matter",
  parameters: MatterIdInputSchema,
  success: HearingListOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const calendar_upcoming = Tool.make("calendar_upcoming", {
  description: "Get upcoming derived calendar entries (hearings and task due dates) visible to the actor",
  parameters: EmptyInputSchema,
  success: CalendarListOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const document_register = Tool.make("document_register", {
  description: "Register or create a local file inside an authorized Matter folder with SHA-256 versioning",
  parameters: RegisterDocumentInputSchema,
  success: DocumentWithVersionsOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const document_list = Tool.make("document_list", {
  description: "List tracked documents on an authorized Matter",
  parameters: MatterIdInputSchema,
  success: DocumentListOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const document_history = Tool.make("document_history", {
  description: "Inspect version history and SHA-256 hashes of a tracked document",
  parameters: DocumentIdInputSchema,
  success: DocumentWithVersionsOutputSchema,
  failure: Schema.String,
  failureMode: "return"
})

export const document_sync = Tool.make("document_sync", {
  description: "Check disk SHA-256 and append a new DocumentVersion if edited externally",
  parameters: DocumentIdInputSchema,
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
              ...(params.notes !== undefined ? { notes: params.notes } : {}),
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
          withActor((actor) => {
            const assigneeIdOrHandle = params.assignee ?? params.assigneeIdOrHandle
            return tasks.assignTask(actor, {
              matterId: params.matterId,
              title: params.title,
              ...(params.description !== undefined ? { description: params.description } : {}),
              ...(assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle } : {}),
              ...(params.dueAt !== undefined ? { dueAt: params.dueAt } : {})
            })
          }),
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
              ...(params.sourcePath !== undefined ? { sourcePath: params.sourcePath } : {}),
              ...(params.content !== undefined ? { content: params.content } : {}),
              ...(params.template !== undefined ? { template: params.template } : {})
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
