import * as fs from "node:fs"
import * as fsp from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import * as Effect from "effect/Effect"
import { Schema } from "effect"
import type { DomainError } from "../domain/errors.ts"
import { ValidationFailed } from "../domain/errors.ts"
import { ContactKind, TaskStatus } from "../domain/models.ts"
import { ActorService } from "../services/ActorService.ts"
import type { AppServices } from "../services/AppLayer.ts"
import { ClientService } from "../services/ClientService.ts"
import { ConverterService } from "../services/ConverterService.ts"
import { DocumentService } from "../services/DocumentService.ts"
import { HearingService } from "../services/HearingService.ts"
import { MatterContextService } from "../services/MatterContextService.ts"
import { MatterService } from "../services/MatterService.ts"
import { MaverickSupervisor } from "../services/MaverickSupervisor.ts"
import { NoteService } from "../services/NoteService.ts"
import { TaskService } from "../services/TaskService.ts"
import { WorkspaceService } from "../services/WorkspaceService.ts"

const InitWorkspacePayload = Schema.Struct({
  firmName: Schema.String,
  rootPath: Schema.String,
  ownerHandle: Schema.String,
  ownerDisplayName: Schema.String,
  ownerEmail: Schema.optional(Schema.String)
})

const ActorPayload = Schema.Struct({
  actor: Schema.String
})

const CreateClientPayload = Schema.Struct({
  actor: Schema.String,
  name: Schema.String,
  kind: Schema.optional(ContactKind),
  email: Schema.optional(Schema.String),
  phone: Schema.optional(Schema.String),
  referenceCode: Schema.optional(Schema.String)
})

const OpenMatterPayload = Schema.Struct({
  actor: Schema.String,
  title: Schema.String,
  clientId: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String)
})

const MatterIdPayload = Schema.Struct({
  actor: Schema.String,
  matterId: Schema.String
})

const AssignStaffPayload = Schema.Struct({
  actor: Schema.String,
  matterId: Schema.String,
  user: Schema.String
})

const AddNotePayload = Schema.Struct({
  actor: Schema.String,
  matterId: Schema.String,
  title: Schema.String,
  body: Schema.String
})

const AssignTaskPayload = Schema.Struct({
  actor: Schema.String,
  matterId: Schema.String,
  title: Schema.String,
  description: Schema.optional(Schema.String),
  assignee: Schema.optional(Schema.String),
  dueAt: Schema.optional(Schema.String)
})

const TaskStatusPayload = Schema.Struct({
  actor: Schema.String,
  taskId: Schema.String,
  status: TaskStatus
})

const TaskReschedulePayload = Schema.Struct({
  actor: Schema.String,
  taskId: Schema.String,
  dueAt: Schema.NullOr(Schema.String)
})

const UpsertHearingPayload = Schema.Struct({
  actor: Schema.String,
  id: Schema.optional(Schema.String),
  matterId: Schema.String,
  forum: Schema.String,
  caseNumber: Schema.optional(Schema.String),
  scheduledAt: Schema.String,
  purpose: Schema.String,
  outcome: Schema.optional(Schema.String)
})

const RegisterDocumentPayload = Schema.Struct({
  actor: Schema.String,
  matterId: Schema.String,
  relativePath: Schema.String,
  title: Schema.String,
  docType: Schema.String,
  sourcePath: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
  template: Schema.optional(Schema.Literals(["docx", "xlsx"]))
})

const DocumentIdPayload = Schema.Struct({
  actor: Schema.String,
  documentId: Schema.String
})

const DocumentExportPdfPayload = Schema.Struct({
  actor: Schema.String,
  documentId: Schema.String,
  targetRelativePath: Schema.optional(Schema.String)
})

const DocumentSaveBytesPayload = Schema.Struct({
  actor: Schema.String,
  documentId: Schema.String,
  expectedSha256: Schema.String,
  bytesBase64: Schema.String,
  source: Schema.optional(Schema.String)
})

const MaverickStartPayload = Schema.Struct({
  actor: Schema.String,
  dbPath: Schema.optional(Schema.String),
  workspaceCwd: Schema.String,
  matterId: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  noExtensions: Schema.optional(Schema.Boolean),
  noSession: Schema.optional(Schema.Boolean)
})

const MaverickPromptPayload = Schema.Struct({
  message: Schema.String
})

const decodePayload = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
  raw: unknown
): Effect.Effect<S["Type"], ValidationFailed> =>
  Schema.decodeUnknownEffect(schema)(raw).pipe(
    Effect.mapError((err) => new ValidationFailed({ field: "payload", reason: String(err) }))
  )

export const desktopChannels = [
  "mvryks:workspace:status",
  "mvryks:workspace:init",
  "mvryks:actor:list",
  "mvryks:client:list",
  "mvryks:client:create",
  "mvryks:matter:list",
  "mvryks:matter:open",
  "mvryks:matter:context",
  "mvryks:matter:assign",
  "mvryks:today:queue",
  "mvryks:note:add",
  "mvryks:note:list",
  "mvryks:task:assign",
  "mvryks:task:status",
  "mvryks:task:reschedule",
  "mvryks:task:list",
  "mvryks:hearing:upsert",
  "mvryks:hearing:list",
  "mvryks:document:register",
  "mvryks:document:list",
  "mvryks:document:history",
  "mvryks:document:sync",
  "mvryks:document:resolvePath",
  "mvryks:document:saveBytes",
  "mvryks:document:exportPdf",
  "mvryks:maverick:start",
  "mvryks:maverick:prompt",
  "mvryks:maverick:abort",
  "mvryks:maverick:newSession",
  "mvryks:maverick:state",
  "mvryks:maverick:stop"
] as const

export type DesktopChannel = (typeof desktopChannels)[number]

export const invokeDesktopChannel = (
  channel: DesktopChannel,
  rawPayload: unknown
): Effect.Effect<unknown, DomainError, AppServices | MaverickSupervisor> =>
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
    const conv = yield* ConverterService
    const maverick = yield* MaverickSupervisor

    switch (channel) {
      case "mvryks:workspace:status":
        return yield* workspace.getWorkspace

      case "mvryks:workspace:init": {
        const p = yield* decodePayload(InitWorkspacePayload, rawPayload)
        return yield* workspace.initWorkspace({
          firmName: p.firmName,
          rootPath: p.rootPath,
          ownerHandle: p.ownerHandle,
          ownerDisplayName: p.ownerDisplayName,
          ...(p.ownerEmail !== undefined ? { ownerEmail: p.ownerEmail } : {})
        })
      }

      case "mvryks:actor:list": {
        const p = yield* decodePayload(ActorPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* actors.listUsers(actor)
      }

      case "mvryks:client:list": {
        const p = yield* decodePayload(ActorPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* clients.listClients(actor)
      }

      case "mvryks:client:create": {
        const p = yield* decodePayload(CreateClientPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* clients.createClient(actor, {
          name: p.name,
          ...(p.kind !== undefined ? { kind: p.kind } : {}),
          ...(p.email !== undefined ? { email: p.email } : {}),
          ...(p.phone !== undefined ? { phone: p.phone } : {}),
          ...(p.referenceCode !== undefined ? { referenceCode: p.referenceCode } : {})
        })
      }

      case "mvryks:matter:list": {
        const p = yield* decodePayload(ActorPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* matters.listMatters(actor)
      }

      case "mvryks:matter:open": {
        const p = yield* decodePayload(OpenMatterPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* matters.openMatter(actor, {
          title: p.title,
          ...(p.clientId !== undefined ? { clientId: p.clientId } : {}),
          ...(p.summary !== undefined ? { summary: p.summary } : {})
        })
      }

      case "mvryks:matter:context": {
        const p = yield* decodePayload(MatterIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* contextSvc.getMatterContext(actor, p.matterId)
      }

      case "mvryks:matter:assign": {
        const p = yield* decodePayload(AssignStaffPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* matters.assignStaff(actor, p.matterId, p.user)
      }

      case "mvryks:today:queue": {
        const p = yield* decodePayload(ActorPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        const [calendar, openTasks] = yield* Effect.all([
          hearings.getUpcomingCalendar(actor),
          tasks.getTodayQueue(actor)
        ])
        return { calendar, openTasks }
      }

      case "mvryks:note:add": {
        const p = yield* decodePayload(AddNotePayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* notes.addNote(actor, { matterId: p.matterId, title: p.title, body: p.body })
      }

      case "mvryks:note:list": {
        const p = yield* decodePayload(MatterIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* notes.listNotes(actor, p.matterId)
      }

      case "mvryks:task:assign": {
        const p = yield* decodePayload(AssignTaskPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* tasks.assignTask(actor, {
          matterId: p.matterId,
          title: p.title,
          ...(p.description !== undefined ? { description: p.description } : {}),
          ...(p.assignee !== undefined ? { assigneeIdOrHandle: p.assignee } : {}),
          ...(p.dueAt !== undefined ? { dueAt: p.dueAt } : {})
        })
      }

      case "mvryks:task:status": {
        const p = yield* decodePayload(TaskStatusPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* tasks.updateTaskStatus(actor, p.taskId, p.status)
      }

      case "mvryks:task:reschedule": {
        const p = yield* decodePayload(TaskReschedulePayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* tasks.rescheduleTask(actor, p.taskId, p.dueAt)
      }

      case "mvryks:task:list": {
        const p = yield* decodePayload(MatterIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* tasks.listTasks(actor, p.matterId)
      }

      case "mvryks:hearing:upsert": {
        const p = yield* decodePayload(UpsertHearingPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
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

      case "mvryks:hearing:list": {
        const p = yield* decodePayload(MatterIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* hearings.listHearings(actor, p.matterId)
      }

      case "mvryks:document:register": {
        const p = yield* decodePayload(RegisterDocumentPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        let sourcePath = p.sourcePath
        if (!sourcePath && p.content === undefined && p.template !== undefined) {
          const eoRoot = yield* conv.getEuroOfficeRoot
          sourcePath = path.join(eoRoot, "converter", "empty", "en-US", `new.${p.template}`)
        }
        return yield* docs.registerDocument(actor, {
          matterId: p.matterId,
          relativePath: p.relativePath,
          title: p.title,
          docType: p.docType,
          ...(sourcePath !== undefined ? { sourcePath } : {}),
          ...(p.content !== undefined ? { content: p.content } : {})
        })
      }

      case "mvryks:document:list": {
        const p = yield* decodePayload(MatterIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* docs.listDocuments(actor, p.matterId)
      }

      case "mvryks:document:history": {
        const p = yield* decodePayload(DocumentIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* docs.getDocumentHistory(actor, p.documentId)
      }

      case "mvryks:document:sync": {
        const p = yield* decodePayload(DocumentIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* docs.syncDocumentFromDisk(actor, p.documentId)
      }

      case "mvryks:document:resolvePath": {
        const p = yield* decodePayload(DocumentIdPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        return yield* docs.resolveDocumentAbsolutePath(actor, p.documentId)
      }

      case "mvryks:document:saveBytes": {
        const p = yield* decodePayload(DocumentSaveBytesPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        const bytes = Uint8Array.from(Buffer.from(p.bytesBase64, "base64"))
        return yield* docs.commitNewVersion(actor, {
          documentId: p.documentId,
          expectedSha256: p.expectedSha256,
          newBytes: bytes,
          ...(p.source !== undefined ? { source: p.source } : {})
        })
      }

      case "mvryks:document:exportPdf": {
        const p = yield* decodePayload(DocumentExportPdfPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        const history = yield* docs.getDocumentHistory(actor, p.documentId)
        const absPath = yield* docs.resolveDocumentAbsolutePath(actor, p.documentId)
        const parsed = path.posix.parse(history.document.relativePath)
        const pdfRelPath =
          p.targetRelativePath?.trim() ||
          path.posix.join(parsed.dir, `${parsed.name}.pdf`)

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-export-"))
        const tmpPdf = path.join(tmpDir, `${parsed.name}.pdf`)
        try {
          yield* conv.exportToPdf(absPath, tmpPdf)
          const pdfBytes = yield* Effect.tryPromise({
            try: () => fsp.readFile(tmpPdf),
            catch: (err) =>
              new ValidationFailed({
                field: "exportPdf",
                reason: err instanceof Error ? err.message : String(err)
              })
          })
          const existing = yield* docs.listDocuments(actor, history.document.matterId)
          const match = existing.find((d) => d.relativePath === pdfRelPath)
          if (match) {
            const matchHistory = yield* docs.getDocumentHistory(actor, match.id)
            const latest = matchHistory.versions[0]
            if (latest) {
              const ver = yield* docs.commitNewVersion(actor, {
                documentId: match.id,
                expectedSha256: latest.sha256,
                newBytes: pdfBytes,
                source: "pdf_export"
              })
              return { document: match, versions: [ver, ...matchHistory.versions] }
            }
          }
          return yield* docs.registerDocument(actor, {
            matterId: history.document.matterId,
            relativePath: pdfRelPath,
            title: `${history.document.title} (PDF)`,
            docType: "pdf_export",
            bytes: pdfBytes
          })
        } finally {
          fs.rmSync(tmpDir, { recursive: true, force: true })
        }
      }

      case "mvryks:maverick:start": {
        const p = yield* decodePayload(MaverickStartPayload, rawPayload)
        const actor = yield* actors.resolveActor(p.actor, "human")
        const resolvedDb =
          p.dbPath && p.dbPath.trim().length > 0
            ? p.dbPath
            : process.env.MVRYKS_DB || path.join(os.homedir(), ".mvryks", "mvryks.db")
        fs.mkdirSync(path.dirname(resolvedDb), { recursive: true })
        return yield* maverick.startSession({
          actorHandle: actor.handle,
          dbPath: resolvedDb,
          workspaceCwd: p.workspaceCwd,
          ...(p.matterId !== undefined ? { matterId: p.matterId } : {}),
          ...(p.agentDir !== undefined ? { agentDir: p.agentDir } : {}),
          ...(p.noExtensions !== undefined ? { noExtensions: p.noExtensions } : {}),
          ...(p.noSession !== undefined ? { noSession: p.noSession } : {})
        })
      }

      case "mvryks:maverick:prompt": {
        const p = yield* decodePayload(MaverickPromptPayload, rawPayload)
        return yield* maverick.prompt(p.message)
      }

      case "mvryks:maverick:abort":
        return yield* maverick.abort

      case "mvryks:maverick:newSession":
        return yield* maverick.newSession

      case "mvryks:maverick:state":
        return yield* maverick.getState

      case "mvryks:maverick:stop":
        return yield* maverick.stop
    }
  })
