import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"
import { Argument, Command, Flag } from "effect/cli"
import { NotFound, ValidationFailed } from "../domain/errors.ts"
import { JobStatus, TaskStatus } from "../domain/models.ts"
import { ActorService } from "../services/ActorService.ts"
import { AuditService } from "../services/AuditService.ts"
import { requireOwner } from "../services/Authorization.ts"
import { ClientService } from "../services/ClientService.ts"
import { DocumentService } from "../services/DocumentService.ts"
import { HearingService } from "../services/HearingService.ts"
import { JobService } from "../services/JobService.ts"
import { MatterContextService } from "../services/MatterContextService.ts"
import { MatterService } from "../services/MatterService.ts"
import { MaverickSupervisor } from "../services/MaverickSupervisor.ts"
import { NoteService } from "../services/NoteService.ts"
import { TaskService } from "../services/TaskService.ts"
import { WorkspaceService } from "../services/WorkspaceService.ts"
import { CAPABILITY_REGISTRY } from "./capabilities.ts"
import { emitErrorSync, emitSuccess, makeJsonSafePresenterLayer } from "./format.ts"
import {
  allCliGlobalFlags,
  callLiveAgentEndpoint,
  executeAgentSessionOp,
  executeCapability,
  getServiceStatusSnapshot,
  pickBoolean,
  pickFinite,
  pickString,
  readCliContext,
  requireActorInput,
  requireString,
  runStandaloneApp,
  startServiceDaemonProcess,
  stopServiceDaemonProcess
} from "./runtime.ts"

const optStringFlag = (name: string, description: string) =>
  Flag.String(name).pipe(Flag.withDescription(description), Flag.optional)

const optStringArg = (name: string, description: string) =>
  Argument.String(name).pipe(Argument.withDescription(description), Argument.optional)

// ---------------------------------------------------------------------------
// Top-level status & today
// ---------------------------------------------------------------------------

const statusCmd = Command.make("status", {}, Effect.fn("cli.status")(function*() {
  const ctx = yield* readCliContext
  const service = yield* getServiceStatusSnapshot(ctx)

  let workspace: unknown = service.running ? (service.workspace ?? null) : null
  if (!service.running) {
    const wsRes = yield* Effect.result(
      runStandaloneApp(
        ctx.dbPath,
        WorkspaceService.use((s) => s.getWorkspace)
      )
    )
    workspace = Result.isSuccess(wsRes) ? wsRes.success : null
  }

  yield* emitSuccess(
    {
      dbPath: ctx.dbPath,
      workspace,
      service: {
        running: Boolean(service.running),
        ...(service.running
          ? {
              pid: service.pid,
              port: service.port,
              startedAt: service.startedAt,
              baseUrl: service.baseUrl
            }
          : {}),
        runtimeFile: service.runtimeFile
      },
      maverick: service.running ? (service.maverick ?? { status: "stopped" }) : { status: "stopped" }
    },
    ctx.json
  )
})).pipe(Command.withDescription("Show workspace, database, and service health status"))

const todayCmd = Command.make("today", {}, Effect.fn("cli.today")(function*() {
  yield* executeCapability({
    capability: "today.queue",
    requireActor: true,
    local: (actor) => MatterContextService.use((s) => s.getTodayQueue(actor!))
  })
})).pipe(Command.withDescription("Show combined upcoming calendar and open tasks queue"))

// ---------------------------------------------------------------------------
// service
// ---------------------------------------------------------------------------

const serviceStart = Command.make(
  "start",
  {
    port: Flag.Int("port").pipe(Flag.withDescription("Port to bind (default 0 ephemeral)"), Flag.optional),
    foreground: Flag.Boolean("foreground").pipe(
      Flag.withDescription("Run service in foreground instead of detaching"),
      Flag.optional
    )
  },
  Effect.fn("cli.service.start")(function*(opts) {
    const ctx = yield* readCliContext
    const port = pickFinite(opts.port, ctx.inputData, "port") ?? 0
    const foreground = pickBoolean(opts.foreground, ctx.inputData, "foreground", false)
    const result = yield* startServiceDaemonProcess({ ctx, port, foreground })
    if (!foreground) {
      yield* emitSuccess(result, ctx.json)
    }
  })
).pipe(Command.withDescription("Start the headless mvryks application service"))

const serviceStatus = Command.make("status", {}, Effect.fn("cli.service.status")(function*() {
  const ctx = yield* readCliContext
  const snapshot = yield* getServiceStatusSnapshot(ctx)
  yield* emitSuccess(snapshot, ctx.json)
})).pipe(Command.withDescription("Check mvryks service daemon status"))

const serviceStop = Command.make("stop", {}, Effect.fn("cli.service.stop")(function*() {
  const ctx = yield* readCliContext
  const result = yield* stopServiceDaemonProcess(ctx)
  yield* emitSuccess(result, ctx.json)
})).pipe(Command.withDescription("Stop the running mvryks service daemon"))

const serviceCmd = Command.make("service").pipe(
  Command.withDescription("Manage the long-lived headless mvryks service"),
  Command.withSubcommands([serviceStart, serviceStatus, serviceStop])
)

// ---------------------------------------------------------------------------
// workspace
// ---------------------------------------------------------------------------

const workspaceInit = Command.make(
  "init",
  {
    firm: optStringFlag("firm", "Firm or practice name"),
    root: optStringFlag("root", "Shared workspace root folder path"),
    ownerHandle: optStringFlag("owner-handle", "Owner handle (e.g. rahul)"),
    ownerName: optStringFlag("owner-name", "Owner display name"),
    ownerEmail: optStringFlag("owner-email", "Owner email")
  },
  Effect.fn("cli.workspace.init")(function*(opts) {
    const ctx = yield* readCliContext
    const firmName = yield* requireString(opts.firm, ctx.inputData, "firmName", "--firm")
    const rootPath = yield* requireString(opts.root, ctx.inputData, "rootPath", "--root")
    const ownerHandle = yield* requireString(opts.ownerHandle, ctx.inputData, "ownerHandle", "--owner-handle")
    const ownerDisplayName = yield* requireString(opts.ownerName, ctx.inputData, "ownerDisplayName", "--owner-name")
    const ownerEmail = pickString(opts.ownerEmail, ctx.inputData, "ownerEmail")

    const payload = {
      firmName,
      rootPath,
      ownerHandle,
      ownerDisplayName,
      ...(ownerEmail !== undefined ? { ownerEmail } : {})
    }

    yield* executeCapability({
      capability: "workspace.init",
      requireActor: false,
      payload,
      local: () => WorkspaceService.use((s) => s.initWorkspace(payload))
    })
  })
).pipe(Command.withDescription("Initialize a new mvryks workspace and owner identity"))

const workspaceStatus = Command.make("status", {}, Effect.fn("cli.workspace.status")(function*() {
  yield* executeCapability({
    capability: "workspace.status",
    requireActor: false,
    local: () => WorkspaceService.use((s) => s.getWorkspace)
  })
})).pipe(Command.withDescription("Show workspace metadata"))

const workspaceCmd = Command.make("workspace").pipe(
  Command.withDescription("Manage the local mvryks workspace"),
  Command.withSubcommands([workspaceInit, workspaceStatus])
)

// ---------------------------------------------------------------------------
// staff
// ---------------------------------------------------------------------------

const staffAdd = Command.make(
  "add",
  {
    handle: optStringFlag("handle", "New staff handle"),
    name: optStringFlag("name", "Staff display name"),
    email: optStringFlag("email", "Staff email")
  },
  Effect.fn("cli.staff.add")(function*(opts) {
    const ctx = yield* readCliContext
    const handle = yield* requireString(opts.handle, ctx.inputData, "handle", "--handle")
    const displayName = yield* requireString(opts.name, ctx.inputData, "displayName", "--name")
    const email = pickString(opts.email, ctx.inputData, "email")
    const payload = { handle, displayName, ...(email !== undefined ? { email } : {}) }

    yield* executeCapability({
      capability: "actor.createStaff",
      requireActor: true,
      payload,
      local: (actor) => ActorService.use((s) => s.createStaffUser(actor!, payload))
    })
  })
).pipe(Command.withDescription("Add a staff user (owner only)"))

const staffList = Command.make("list", {}, Effect.fn("cli.staff.list")(function*() {
  yield* executeCapability({
    capability: "actor.list",
    requireActor: true,
    local: (actor) => ActorService.use((s) => s.listUsers(actor!))
  })
})).pipe(Command.withDescription("List workspace users"))

const makeStaffActiveCmd = (active: boolean) =>
  Command.make(
    active ? "activate" : "deactivate",
    {
      idArg: optStringArg("user-id", "Staff user ID or handle"),
      userId: optStringFlag("user-id", "Staff user ID or handle")
    },
    Effect.fn(active ? "cli.staff.activate" : "cli.staff.deactivate")(function*(opts) {
      const ctx = yield* readCliContext
      const userIdOrHandle = yield* requireString(opts.userId, ctx.inputData, "userId", "--user-id", opts.idArg)
      yield* executeCapability({
        capability: "actor.setUserActive",
        requireActor: true,
        payload: { userIdOrHandle, active },
        local: (actor) => ActorService.use((s) => s.setUserActive(actor!, userIdOrHandle, active))
      })
    })
  ).pipe(Command.withDescription(active ? "Activate a staff user (owner only)" : "Deactivate a staff user (owner only)"))

const staffCmd = Command.make("staff").pipe(
  Command.withDescription("Manage staff identities"),
  Command.withSubcommands([staffAdd, staffList, makeStaffActiveCmd(true), makeStaffActiveCmd(false)])
)

// ---------------------------------------------------------------------------
// client
// ---------------------------------------------------------------------------

const clientCreate = Command.make(
  "create",
  {
    name: optStringFlag("name", "Client full name or organisation"),
    kind: Flag.Literals("kind", ["person", "organisation"]).pipe(
      Flag.withDescription("Contact kind"),
      Flag.optional
    ),
    email: optStringFlag("email", "Client email"),
    phone: optStringFlag("phone", "Client phone"),
    ref: optStringFlag("ref", "Client reference code")
  },
  Effect.fn("cli.client.create")(function*(opts) {
    const ctx = yield* readCliContext
    const name = yield* requireString(opts.name, ctx.inputData, "name", "--name")
    const kindRaw = pickString(opts.kind, ctx.inputData, "kind") ?? "person"
    if (kindRaw !== "person" && kindRaw !== "organisation") {
      return yield* new ValidationFailed({ field: "kind", reason: `Invalid client kind "${kindRaw}"` })
    }
    const kind: "person" | "organisation" = kindRaw
    const email = pickString(opts.email, ctx.inputData, "email")
    const phone = pickString(opts.phone, ctx.inputData, "phone")
    const referenceCode = pickString(opts.ref, ctx.inputData, "referenceCode")

    const payload = {
      kind,
      name,
      ...(email !== undefined ? { email } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(referenceCode !== undefined ? { referenceCode } : {})
    }

    yield* executeCapability({
      capability: "client.create",
      requireActor: true,
      payload,
      local: (actor) => ClientService.use((s) => s.createClient(actor!, payload))
    })
  })
).pipe(Command.withDescription("Create a contact and client record"))

const clientGet = Command.make(
  "get",
  {
    idArg: optStringArg("client-id", "Client ID"),
    clientId: optStringFlag("client-id", "Client ID")
  },
  Effect.fn("cli.client.get")(function*(opts) {
    const ctx = yield* readCliContext
    const clientId = yield* requireString(opts.clientId, ctx.inputData, "clientId", "--client-id", opts.idArg)
    yield* executeCapability({
      capability: "client.get",
      requireActor: true,
      payload: { clientId },
      local: (actor) => ClientService.use((s) => s.getClient(actor!, clientId))
    })
  })
).pipe(Command.withDescription("Get a client record by ID"))

const clientList = Command.make("list", {}, Effect.fn("cli.client.list")(function*() {
  yield* executeCapability({
    capability: "client.list",
    requireActor: true,
    local: (actor) => ClientService.use((s) => s.listClients(actor!))
  })
})).pipe(Command.withDescription("List clients"))

const clientCmd = Command.make("client").pipe(
  Command.withDescription("Manage clients and contacts"),
  Command.withSubcommands([clientCreate, clientGet, clientList])
)

// ---------------------------------------------------------------------------
// matter
// ---------------------------------------------------------------------------

const matterOpen = Command.make(
  "open",
  {
    title: optStringFlag("title", "Matter title"),
    clientId: optStringFlag("client-id", "Optional client ID"),
    summary: optStringFlag("summary", "Initial Matter summary")
  },
  Effect.fn("cli.matter.open")(function*(opts) {
    const ctx = yield* readCliContext
    const title = yield* requireString(opts.title, ctx.inputData, "title", "--title")
    const clientId = pickString(opts.clientId, ctx.inputData, "clientId")
    const summary = pickString(opts.summary, ctx.inputData, "summary")
    const payload = {
      title,
      ...(clientId !== undefined ? { clientId } : {}),
      ...(summary !== undefined ? { summary } : {})
    }
    yield* executeCapability({
      capability: "matter.open",
      requireActor: true,
      payload,
      local: (actor) => MatterService.use((s) => s.openMatter(actor!, payload))
    })
  })
).pipe(Command.withDescription("Open a new Matter"))

const matterGet = Command.make(
  "get",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.matter.get")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "matter.get",
      requireActor: true,
      payload: { matterId },
      local: (actor) => MatterService.use((s) => s.getMatter(actor!, matterId))
    })
  })
).pipe(Command.withDescription("Get an authorized Matter by ID or slug"))

const matterList = Command.make("list", {}, Effect.fn("cli.matter.list")(function*() {
  yield* executeCapability({
    capability: "matter.list",
    requireActor: true,
    local: (actor) => MatterService.use((s) => s.listMatters(actor!))
  })
})).pipe(Command.withDescription("List Matters visible to actor"))

const matterContext = Command.make(
  "context",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.matter.context")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "matter.context",
      requireActor: true,
      payload: { matterId },
      local: (actor) => MatterContextService.use((s) => s.getMatterContext(actor!, matterId))
    })
  })
).pipe(Command.withDescription("Get full structured context for a Matter"))

const matterSummarize = Command.make(
  "summarize",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.matter.summarize")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "matter.summarize",
      requireActor: true,
      payload: { matterId },
      local: (actor) => MatterContextService.use((s) => s.summarizeMatter(actor!, matterId))
    })
  })
).pipe(Command.withDescription("Summarize an authorized Matter"))

const matterAssign = Command.make(
  "assign",
  {
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    user: optStringFlag("user", "Staff user ID or handle")
  },
  Effect.fn("cli.matter.assign")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
    const user = yield* requireString(opts.user, ctx.inputData, "user", "--user")
    yield* executeCapability({
      capability: "matter.assign",
      requireActor: true,
      payload: { matterId, user },
      local: (actor) => MatterService.use((s) => s.assignStaff(actor!, matterId, user))
    })
  })
).pipe(Command.withDescription("Assign staff to a Matter (owner only)"))

const matterUnassign = Command.make(
  "unassign",
  {
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    user: optStringFlag("user", "Staff user ID or handle")
  },
  Effect.fn("cli.matter.unassign")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
    const user = yield* requireString(opts.user, ctx.inputData, "user", "--user")
    yield* executeCapability({
      capability: "matter.unassign",
      requireActor: true,
      payload: { matterId, user },
      local: (actor) =>
        MatterService.use((s) => s.unassignStaff(actor!, matterId, user)).pipe(
          Effect.as({ unassigned: true, matterId, user })
        )
    })
  })
).pipe(Command.withDescription("Unassign staff from a Matter (owner only)"))

const matterAssignments = Command.make(
  "assignments",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.matter.assignments")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "matter.assignments",
      requireActor: true,
      payload: { matterId },
      local: (actor) => MatterService.use((s) => s.listAssignments(actor!, matterId))
    })
  })
).pipe(Command.withDescription("List staff assignments on a Matter"))

const matterClose = Command.make(
  "close",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    disposition: optStringFlag("disposition", "Close disposition")
  },
  Effect.fn("cli.matter.close")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    const disposition = pickString(opts.disposition, ctx.inputData, "disposition")
    yield* executeCapability({
      capability: "matter.close",
      requireActor: true,
      payload: { matterId, ...(disposition !== undefined ? { disposition } : {}) },
      local: (actor) => MatterService.use((s) => s.closeMatter(actor!, matterId, disposition))
    })
  })
).pipe(Command.withDescription("Close a Matter (owner only)"))

const matterArchive = Command.make(
  "archive",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.matter.archive")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "matter.archive",
      requireActor: true,
      payload: { matterId },
      local: (actor) => MatterService.use((s) => s.archiveMatter(actor!, matterId))
    })
  })
).pipe(Command.withDescription("Archive a Matter (owner only)"))

const matterFolder = Command.make(
  "folder",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.matter.folder")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "matter.folder",
      requireActor: true,
      payload: { matterId },
      local: (actor) => MatterService.use((s) => s.resolveMatterFolder(actor!, matterId))
    })
  })
).pipe(Command.withDescription("Resolve local folder path for a Matter"))

const matterCmd = Command.make("matter").pipe(
  Command.withDescription("Manage legal Matters"),
  Command.withSubcommands([
    matterOpen,
    matterGet,
    matterList,
    matterContext,
    matterSummarize,
    matterAssign,
    matterUnassign,
    matterAssignments,
    matterClose,
    matterArchive,
    matterFolder
  ])
)

// ---------------------------------------------------------------------------
// note
// ---------------------------------------------------------------------------

const noteAdd = Command.make(
  "add",
  {
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    title: optStringFlag("title", "Note title"),
    body: optStringFlag("body", "Note body")
  },
  Effect.fn("cli.note.add")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
    const title = yield* requireString(opts.title, ctx.inputData, "title", "--title")
    const body = pickString(opts.body, ctx.inputData, "body") ?? ""
    yield* executeCapability({
      capability: "note.add",
      requireActor: true,
      payload: { matterId, title, body },
      local: (actor) => NoteService.use((s) => s.addNote(actor!, { matterId, title, body }))
    })
  })
).pipe(Command.withDescription("Add a note to a Matter"))

const noteList = Command.make(
  "list",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.note.list")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "note.list",
      requireActor: true,
      payload: { matterId },
      local: (actor) => NoteService.use((s) => s.listNotes(actor!, matterId))
    })
  })
).pipe(Command.withDescription("List Matter notes"))

const noteCmd = Command.make("note").pipe(
  Command.withDescription("Manage Matter notes"),
  Command.withSubcommands([noteAdd, noteList])
)

// ---------------------------------------------------------------------------
// task
// ---------------------------------------------------------------------------

const taskAssign = Command.make(
  "assign",
  {
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    title: optStringFlag("title", "Task title"),
    description: optStringFlag("description", "Task description"),
    assignee: optStringFlag("assignee", "Assignee handle or ID"),
    dueAt: optStringFlag("due-at", "Due timestamp (ISO 8601)")
  },
  Effect.fn("cli.task.assign")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
    const title = yield* requireString(opts.title, ctx.inputData, "title", "--title")
    const description = pickString(opts.description, ctx.inputData, "description")
    const assignee = pickString(opts.assignee, ctx.inputData, "assignee")
    const dueAt = pickString(opts.dueAt, ctx.inputData, "dueAt")

    yield* executeCapability({
      capability: "task.assign",
      requireActor: true,
      payload: {
        matterId,
        title,
        ...(description !== undefined ? { description } : {}),
        ...(assignee !== undefined ? { assignee } : {}),
        ...(dueAt !== undefined ? { dueAt } : {})
      },
      local: (actor) =>
        TaskService.use((s) =>
          s.assignTask(actor!, {
            matterId,
            title,
            ...(description !== undefined ? { description } : {}),
            ...(assignee !== undefined ? { assigneeIdOrHandle: assignee } : {}),
            ...(dueAt !== undefined ? { dueAt } : {})
          })
        )
    })
  })
).pipe(Command.withDescription("Assign a Matter task"))

const taskList = Command.make(
  "list",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.task.list")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "task.list",
      requireActor: true,
      payload: { matterId },
      local: (actor) => TaskService.use((s) => s.listTasks(actor!, matterId))
    })
  })
).pipe(Command.withDescription("List tasks on a Matter"))

const taskStatus = Command.make(
  "status",
  {
    idArg: optStringArg("task-id", "Task ID"),
    taskId: optStringFlag("task-id", "Task ID"),
    status: Flag.Literals("status", ["open", "in_progress", "done", "cancelled"]).pipe(
      Flag.withDescription("New task status"),
      Flag.optional
    )
  },
  Effect.fn("cli.task.status")(function*(opts) {
    const ctx = yield* readCliContext
    const taskId = yield* requireString(opts.taskId, ctx.inputData, "taskId", "--task-id", opts.idArg)
    const statusRaw = yield* requireString(opts.status, ctx.inputData, "status", "--status")
    if (statusRaw !== "open" && statusRaw !== "in_progress" && statusRaw !== "done" && statusRaw !== "cancelled") {
      return yield* new ValidationFailed({ field: "status", reason: `Invalid task status "${statusRaw}"` })
    }
    const status: TaskStatus = statusRaw
    yield* executeCapability({
      capability: "task.status",
      requireActor: true,
      payload: { taskId, status },
      local: (actor) => TaskService.use((s) => s.updateTaskStatus(actor!, taskId, status))
    })
  })
).pipe(Command.withDescription("Update task status"))

const taskReschedule = Command.make(
  "reschedule",
  {
    idArg: optStringArg("task-id", "Task ID"),
    taskId: optStringFlag("task-id", "Task ID"),
    dueAt: optStringFlag("due-at", "New due timestamp (ISO 8601)"),
    clear: Flag.Boolean("clear").pipe(Flag.withDescription("Clear the task due date"), Flag.optional)
  },
  Effect.fn("cli.task.reschedule")(function*(opts) {
    const ctx = yield* readCliContext
    const taskId = yield* requireString(opts.taskId, ctx.inputData, "taskId", "--task-id", opts.idArg)
    const shouldClear = pickBoolean(opts.clear, ctx.inputData, "clear", false) || ctx.inputData.dueAt === null
    let dueAt: string | null
    if (shouldClear) {
      dueAt = null
    } else {
      dueAt = yield* requireString(opts.dueAt, ctx.inputData, "dueAt", "--due-at (or --clear)")
    }
    yield* executeCapability({
      capability: "task.reschedule",
      requireActor: true,
      payload: { taskId, dueAt },
      local: (actor) => TaskService.use((s) => s.rescheduleTask(actor!, taskId, dueAt))
    })
  })
).pipe(Command.withDescription("Reschedule or clear a task due date"))

const taskToday = Command.make("today", {}, Effect.fn("cli.task.today")(function*() {
  yield* executeCapability({
    capability: "task.today",
    requireActor: true,
    local: (actor) => TaskService.use((s) => s.getTodayQueue(actor!))
  })
})).pipe(Command.withDescription("List open and in-progress tasks visible to actor"))

const taskCmd = Command.make("task").pipe(
  Command.withDescription("Manage Matter tasks"),
  Command.withSubcommands([taskAssign, taskList, taskStatus, taskReschedule, taskToday])
)

// ---------------------------------------------------------------------------
// hearing & calendar
// ---------------------------------------------------------------------------

const hearingAdd = Command.make(
  "add",
  {
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    forum: optStringFlag("forum", "Court or forum name"),
    scheduledAt: optStringFlag("scheduled-at", "Scheduled timestamp (ISO 8601)"),
    purpose: optStringFlag("purpose", "Hearing purpose"),
    caseNumber: optStringFlag("case-number", "Case number"),
    outcome: optStringFlag("outcome", "Optional initial outcome")
  },
  Effect.fn("cli.hearing.add")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
    const forum = yield* requireString(opts.forum, ctx.inputData, "forum", "--forum")
    const scheduledAt = yield* requireString(opts.scheduledAt, ctx.inputData, "scheduledAt", "--scheduled-at")
    const purpose = pickString(opts.purpose, ctx.inputData, "purpose") ?? ""
    const caseNumber = pickString(opts.caseNumber, ctx.inputData, "caseNumber")
    const outcome = pickString(opts.outcome, ctx.inputData, "outcome")

    const payload = {
      matterId,
      forum,
      scheduledAt,
      purpose,
      ...(caseNumber !== undefined ? { caseNumber } : {}),
      ...(outcome !== undefined ? { outcome } : {})
    }
    yield* executeCapability({
      capability: "hearing.upsert",
      requireActor: true,
      payload,
      local: (actor) => HearingService.use((s) => s.upsertHearing(actor!, payload))
    })
  })
).pipe(Command.withDescription("Schedule a Matter hearing"))

const hearingUpdate = Command.make(
  "update",
  {
    idArg: optStringArg("hearing-id", "Hearing ID"),
    hearingId: optStringFlag("hearing-id", "Hearing ID"),
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    forum: optStringFlag("forum", "Court or forum name"),
    scheduledAt: optStringFlag("scheduled-at", "Scheduled timestamp (ISO 8601)"),
    purpose: optStringFlag("purpose", "Hearing purpose"),
    caseNumber: optStringFlag("case-number", "Case number"),
    outcome: optStringFlag("outcome", "Outcome text")
  },
  Effect.fn("cli.hearing.update")(function*(opts) {
    const ctx = yield* readCliContext
    const idFromInput = typeof ctx.inputData.id === "string" ? ctx.inputData.id : undefined
    const id =
      pickString(opts.hearingId, ctx.inputData, "hearingId", opts.idArg) ??
      idFromInput ??
      (yield* requireString(opts.hearingId, ctx.inputData, "id", "--hearing-id", opts.idArg))
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
    const forum = yield* requireString(opts.forum, ctx.inputData, "forum", "--forum")
    const scheduledAt = yield* requireString(opts.scheduledAt, ctx.inputData, "scheduledAt", "--scheduled-at")
    const purpose = pickString(opts.purpose, ctx.inputData, "purpose") ?? ""
    const caseNumber = pickString(opts.caseNumber, ctx.inputData, "caseNumber")
    const outcome = pickString(opts.outcome, ctx.inputData, "outcome")

    const payload = {
      id,
      matterId,
      forum,
      scheduledAt,
      purpose,
      ...(caseNumber !== undefined ? { caseNumber } : {}),
      ...(outcome !== undefined ? { outcome } : {})
    }
    yield* executeCapability({
      capability: "hearing.upsert",
      requireActor: true,
      payload,
      local: (actor) => HearingService.use((s) => s.upsertHearing(actor!, payload))
    })
  })
).pipe(Command.withDescription("Update an existing Matter hearing"))

const hearingList = Command.make(
  "list",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.hearing.list")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "hearing.list",
      requireActor: true,
      payload: { matterId },
      local: (actor) => HearingService.use((s) => s.listHearings(actor!, matterId))
    })
  })
).pipe(Command.withDescription("List Matter hearings"))

const hearingOutcome = Command.make(
  "outcome",
  {
    idArg: optStringArg("hearing-id", "Hearing ID"),
    hearingId: optStringFlag("hearing-id", "Hearing ID"),
    outcome: optStringFlag("outcome", "Recorded outcome")
  },
  Effect.fn("cli.hearing.outcome")(function*(opts) {
    const ctx = yield* readCliContext
    const hearingId = yield* requireString(opts.hearingId, ctx.inputData, "hearingId", "--hearing-id", opts.idArg)
    const outcome = yield* requireString(opts.outcome, ctx.inputData, "outcome", "--outcome")
    yield* executeCapability({
      capability: "hearing.recordOutcome",
      requireActor: true,
      payload: { hearingId, outcome },
      local: (actor) => HearingService.use((s) => s.recordOutcome(actor!, hearingId, outcome))
    })
  })
).pipe(Command.withDescription("Record outcome of a hearing"))

const hearingCmd = Command.make("hearing").pipe(
  Command.withDescription("Manage Matter hearings"),
  Command.withSubcommands([hearingAdd, hearingUpdate, hearingList, hearingOutcome])
)

const calendarUpcoming = Command.make("upcoming", {}, Effect.fn("cli.calendar.upcoming")(function*() {
  yield* executeCapability({
    capability: "calendar.upcoming",
    requireActor: true,
    local: (actor) => HearingService.use((s) => s.getUpcomingCalendar(actor!))
  })
})).pipe(Command.withDescription("Show upcoming hearings and task due dates"))

const calendarCmd = Command.make("calendar").pipe(
  Command.withDescription("View derived schedule"),
  Command.withSubcommands([calendarUpcoming])
)

// ---------------------------------------------------------------------------
// document
// ---------------------------------------------------------------------------

const documentRegister = Command.make(
  "register",
  {
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    relativePath: optStringFlag("path", "Relative path inside Matter folder"),
    title: optStringFlag("title", "Document title"),
    docType: optStringFlag("type", "Document type (default 'pleading')"),
    source: optStringFlag("source", "Optional source file path to import"),
    content: optStringFlag("content", "Optional inline text content"),
    template: Flag.Literals("template", ["docx", "xlsx"]).pipe(
      Flag.withDescription("Optional blank Euro-Office template (docx or xlsx)"),
      Flag.optional
    )
  },
  Effect.fn("cli.document.register")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
    const relativePath = yield* requireString(opts.relativePath, ctx.inputData, "relativePath", "--path")
    const title = yield* requireString(opts.title, ctx.inputData, "title", "--title")
    const docType = pickString(opts.docType, ctx.inputData, "docType") ?? "pleading"
    const sourcePath = pickString(opts.source, ctx.inputData, "sourcePath")
    const content = pickString(opts.content, ctx.inputData, "content")
    const templateRaw = pickString(opts.template, ctx.inputData, "template")
    let template: "docx" | "xlsx" | undefined
    if (templateRaw !== undefined) {
      if (templateRaw !== "docx" && templateRaw !== "xlsx") {
        return yield* new ValidationFailed({ field: "template", reason: `Invalid template "${templateRaw}"` })
      }
      template = templateRaw
    }

    const payload = {
      matterId,
      relativePath,
      title,
      docType,
      ...(sourcePath !== undefined ? { sourcePath } : {}),
      ...(content !== undefined ? { content } : {}),
      ...(template !== undefined ? { template } : {})
    }
    yield* executeCapability({
      capability: "document.register",
      requireActor: true,
      payload,
      local: (actor) => DocumentService.use((s) => s.registerDocument(actor!, payload))
    })
  })
).pipe(Command.withDescription("Register, import, or create a document into a Matter"))

const documentList = Command.make(
  "list",
  {
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug")
  },
  Effect.fn("cli.document.list")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
    yield* executeCapability({
      capability: "document.list",
      requireActor: true,
      payload: { matterId },
      local: (actor) => DocumentService.use((s) => s.listDocuments(actor!, matterId))
    })
  })
).pipe(Command.withDescription("List tracked documents on a Matter"))

const documentHistory = Command.make(
  "history",
  {
    idArg: optStringArg("document-id", "Document ID"),
    documentId: optStringFlag("document-id", "Document ID")
  },
  Effect.fn("cli.document.history")(function*(opts) {
    const ctx = yield* readCliContext
    const documentId = yield* requireString(opts.documentId, ctx.inputData, "documentId", "--document-id", opts.idArg)
    yield* executeCapability({
      capability: "document.history",
      requireActor: true,
      payload: { documentId },
      local: (actor) => DocumentService.use((s) => s.getDocumentHistory(actor!, documentId))
    })
  })
).pipe(Command.withDescription("Show version history of a document"))

const documentSync = Command.make(
  "sync",
  {
    idArg: optStringArg("document-id", "Document ID"),
    documentId: optStringFlag("document-id", "Document ID")
  },
  Effect.fn("cli.document.sync")(function*(opts) {
    const ctx = yield* readCliContext
    const documentId = yield* requireString(opts.documentId, ctx.inputData, "documentId", "--document-id", opts.idArg)
    yield* executeCapability({
      capability: "document.sync",
      requireActor: true,
      payload: { documentId },
      local: (actor) => DocumentService.use((s) => s.syncDocumentFromDisk(actor!, documentId))
    })
  })
).pipe(Command.withDescription("Sync document SHA-256 from disk"))

const documentPath = Command.make(
  "path",
  {
    idArg: optStringArg("document-id", "Document ID"),
    documentId: optStringFlag("document-id", "Document ID")
  },
  Effect.fn("cli.document.path")(function*(opts) {
    const ctx = yield* readCliContext
    const documentId = yield* requireString(opts.documentId, ctx.inputData, "documentId", "--document-id", opts.idArg)
    yield* executeCapability({
      capability: "document.resolvePath",
      requireActor: true,
      payload: { documentId },
      local: (actor) => DocumentService.use((s) => s.resolveDocumentAbsolutePath(actor!, documentId))
    })
  })
).pipe(Command.withDescription("Resolve absolute file path for a document"))

const documentExportPdf = Command.make(
  "export-pdf",
  {
    idArg: optStringArg("document-id", "Document ID"),
    documentId: optStringFlag("document-id", "Document ID"),
    target: optStringFlag("target", "Optional target relative path inside Matter folder"),
    async: Flag.Boolean("async").pipe(Flag.withDescription("Submit export as a background job"), Flag.optional)
  },
  Effect.fn("cli.document.exportPdf")(function*(opts) {
    const ctx = yield* readCliContext
    const documentId = yield* requireString(opts.documentId, ctx.inputData, "documentId", "--document-id", opts.idArg)
    const targetRelativePath = pickString(opts.target, ctx.inputData, "targetRelativePath")
    const isAsync = pickBoolean(opts.async, ctx.inputData, "async", false)

    if (isAsync) {
      const jobInput = {
        kind: "document.exportPdf" as const,
        documentId,
        ...(targetRelativePath !== undefined ? { targetRelativePath } : {})
      }
      yield* executeCapability({
        capability: "jobs.submit",
        requireActor: true,
        payload: jobInput,
        local: (actor) => JobService.use((s) => s.submit(actor!, jobInput))
      })
      return
    }

    const payload = {
      documentId,
      ...(targetRelativePath !== undefined ? { targetRelativePath } : {})
    }
    yield* executeCapability({
      capability: "document.exportPdf",
      requireActor: true,
      payload,
      local: (actor) => DocumentService.use((s) => s.exportDocumentPdf(actor!, payload))
    })
  })
).pipe(Command.withDescription("Export a tracked document to PDF"))

const documentCmd = Command.make("document").pipe(
  Command.withDescription("Manage local Matter documents and versions"),
  Command.withSubcommands([documentRegister, documentList, documentHistory, documentSync, documentPath, documentExportPdf])
)

// ---------------------------------------------------------------------------
// audit
// ---------------------------------------------------------------------------

const auditList = Command.make(
  "list",
  {
    limit: Flag.Int("limit").pipe(Flag.withDescription("Maximum events to return"), Flag.optional)
  },
  Effect.fn("cli.audit.list")(function*(opts) {
    const ctx = yield* readCliContext
    const limit = pickFinite(opts.limit, ctx.inputData, "limit")
    yield* executeCapability({
      capability: "audit.listRecent",
      requireActor: true,
      payload: limit !== undefined ? { limit } : {},
      local: (actor) =>
        Effect.gen(function*() {
          yield* requireOwner(actor!, "audit.listRecent")
          const audit = yield* AuditService
          return yield* audit.listRecent(limit)
        })
    })
  })
).pipe(Command.withDescription("List recent global audit events (owner only)"))

const auditCmd = Command.make("audit").pipe(
  Command.withDescription("Inspect workspace audit history"),
  Command.withSubcommands([auditList])
)

// ---------------------------------------------------------------------------
// jobs
// ---------------------------------------------------------------------------

const jobsList = Command.make(
  "list",
  {
    matterId: optStringFlag("matter-id", "Optional Matter ID filter"),
    status: Flag.Literals("status", ["queued", "running", "succeeded", "failed", "cancelled"]).pipe(
      Flag.withDescription("Optional status filter"),
      Flag.optional
    ),
    limit: Flag.Int("limit").pipe(Flag.withDescription("Maximum jobs to return"), Flag.optional)
  },
  Effect.fn("cli.jobs.list")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = pickString(opts.matterId, ctx.inputData, "matterId")
    const statusRaw = pickString(opts.status, ctx.inputData, "status")
    let status: JobStatus | undefined
    if (statusRaw !== undefined) {
      if (
        statusRaw !== "queued" &&
        statusRaw !== "running" &&
        statusRaw !== "succeeded" &&
        statusRaw !== "failed" &&
        statusRaw !== "cancelled"
      ) {
        return yield* new ValidationFailed({ field: "status", reason: `Invalid job status "${statusRaw}"` })
      }
      status = statusRaw
    }
    const limit = pickFinite(opts.limit, ctx.inputData, "limit")
    const filter = {
      ...(matterId !== undefined ? { matterId } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(limit !== undefined ? { limit } : {})
    }
    yield* executeCapability({
      capability: "jobs.list",
      requireActor: true,
      payload: filter,
      local: (actor) => JobService.use((s) => s.listJobs(actor!, filter))
    })
  })
).pipe(Command.withDescription("List background jobs"))

const jobsGet = Command.make(
  "get",
  {
    idArg: optStringArg("job-id", "Job ID"),
    jobId: optStringFlag("job-id", "Job ID")
  },
  Effect.fn("cli.jobs.get")(function*(opts) {
    const ctx = yield* readCliContext
    const jobId = yield* requireString(opts.jobId, ctx.inputData, "jobId", "--job-id", opts.idArg)
    yield* executeCapability({
      capability: "jobs.get",
      requireActor: true,
      payload: { jobId },
      local: (actor) => JobService.use((s) => s.getJob(actor!, jobId))
    })
  })
).pipe(Command.withDescription("Inspect a background job"))

const jobsCancel = Command.make(
  "cancel",
  {
    idArg: optStringArg("job-id", "Job ID"),
    jobId: optStringFlag("job-id", "Job ID")
  },
  Effect.fn("cli.jobs.cancel")(function*(opts) {
    const ctx = yield* readCliContext
    const jobId = yield* requireString(opts.jobId, ctx.inputData, "jobId", "--job-id", opts.idArg)
    yield* executeCapability({
      capability: "jobs.cancel",
      requireActor: true,
      payload: { jobId },
      local: (actor) => JobService.use((s) => s.cancelJob(actor!, jobId))
    })
  })
).pipe(Command.withDescription("Cancel a background job"))

const jobsResult = Command.make(
  "result",
  {
    idArg: optStringArg("job-id", "Job ID"),
    jobId: optStringFlag("job-id", "Job ID")
  },
  Effect.fn("cli.jobs.result")(function*(opts) {
    const ctx = yield* readCliContext
    const jobId = yield* requireString(opts.jobId, ctx.inputData, "jobId", "--job-id", opts.idArg)
    yield* executeCapability({
      capability: "jobs.result",
      requireActor: true,
      payload: { jobId },
      local: (actor) => JobService.use((s) => s.getJobResult(actor!, jobId))
    })
  })
).pipe(Command.withDescription("Get the result of a succeeded background job"))

const jobsCmd = Command.make("jobs").pipe(
  Command.withDescription("Manage background jobs"),
  Command.withSubcommands([jobsList, jobsGet, jobsCancel, jobsResult])
)

// ---------------------------------------------------------------------------
// capabilities
// ---------------------------------------------------------------------------

const capabilitiesList = Command.make(
  "list",
  {
    category: optStringFlag("category", "Optional category filter")
  },
  Effect.fn("cli.capabilities.list")(function*(opts) {
    const ctx = yield* readCliContext
    const category = pickString(opts.category, ctx.inputData, "category")?.trim().toLowerCase()
    const items = category
      ? CAPABILITY_REGISTRY.filter((c) => c.category.toLowerCase() === category)
      : CAPABILITY_REGISTRY
    yield* emitSuccess(items, ctx.json)
  })
).pipe(Command.withDescription("List available mvryks capabilities"))

const capabilitiesSearch = Command.make(
  "search",
  {
    queryArg: optStringArg("query", "Search keyword"),
    queryFlag: optStringFlag("query", "Search keyword")
  },
  Effect.fn("cli.capabilities.search")(function*(opts) {
    const ctx = yield* readCliContext
    const query = (yield* requireString(opts.queryFlag, ctx.inputData, "query", "<query>", opts.queryArg))
      .trim()
      .toLowerCase()
    const matches = CAPABILITY_REGISTRY.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.cliCommand.toLowerCase().includes(query) ||
        c.description.toLowerCase().includes(query) ||
        c.category.toLowerCase().includes(query)
    )
    yield* emitSuccess(matches, ctx.json)
  })
).pipe(Command.withDescription("Search capabilities by keyword"))

const capabilitiesDescribe = Command.make(
  "describe",
  {
    nameArg: optStringArg("name", "Capability name or CLI command"),
    nameFlag: optStringFlag("name", "Capability name or CLI command")
  },
  Effect.fn("cli.capabilities.describe")(function*(opts) {
    const ctx = yield* readCliContext
    const key = (yield* requireString(opts.nameFlag, ctx.inputData, "name", "<name>", opts.nameArg))
      .trim()
      .toLowerCase()
    const found = CAPABILITY_REGISTRY.find(
      (c) => c.name.toLowerCase() === key || c.cliCommand.toLowerCase() === key
    )
    if (!found) {
      return yield* new NotFound({ entity: "Capability", id: key })
    }
    yield* emitSuccess(found, ctx.json)
  })
).pipe(Command.withDescription("Describe a specific capability"))

const capabilitiesCmd = Command.make("capabilities").pipe(
  Command.withDescription("Discover mvryks capabilities and CLI commands"),
  Command.withSubcommands([capabilitiesList, capabilitiesSearch, capabilitiesDescribe])
)

// ---------------------------------------------------------------------------
// agent (Slice 2C)
// ---------------------------------------------------------------------------

const agentStatus = Command.make("status", {}, Effect.fn("cli.agent.status")(function*() {
  const ctx = yield* readCliContext
  const data = yield* callLiveAgentEndpoint({ method: "GET", endpoint: "/agent/status" })
  yield* emitSuccess(data, ctx.json)
})).pipe(Command.withDescription("Show supervised Maverick agent status (requires running mvryks service)"))

const agentStart = Command.make(
  "start",
  {
    matter: optStringFlag("matter", "Optional Matter ID or slug to bind"),
    cwd: optStringFlag("cwd", "Workspace working directory (defaults to current directory)"),
    agentDir: optStringFlag("agent-dir", "Optional Maverick agent directory"),
    noExtensions: Flag.Boolean("no-extensions").pipe(
      Flag.withoutNegation,
      Flag.withDescription("Disable Maverick extensions"),
      Flag.optional
    ),
    noSession: Flag.Boolean("no-session").pipe(
      Flag.withoutNegation,
      Flag.withDescription("Run without persistent session file"),
      Flag.optional
    )
  },
  Effect.fn("cli.agent.start")(function*(opts) {
    const ctx = yield* readCliContext
    const actor = yield* requireActorInput(ctx)
    const matterId = pickString(opts.matter, ctx.inputData, "matterId")
    const workspaceCwd = pickString(opts.cwd, ctx.inputData, "workspaceCwd") ?? process.cwd()
    const agentDir = pickString(opts.agentDir, ctx.inputData, "agentDir")
    const noExtensions = pickBoolean(opts.noExtensions, ctx.inputData, "noExtensions", false)
    const noSession = pickBoolean(opts.noSession, ctx.inputData, "noSession", false)

    const data = yield* callLiveAgentEndpoint({
      method: "POST",
      endpoint: "/agent/start",
      body: {
        actor,
        workspaceCwd,
        dbPath: ctx.dbPath,
        ...(matterId !== undefined ? { matterId } : {}),
        ...(agentDir !== undefined ? { agentDir } : {}),
        ...(noExtensions ? { noExtensions: true } : {}),
        ...(noSession ? { noSession: true } : {})
      }
    })
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Start supervised Maverick session via running mvryks service"))

const agentStop = Command.make("stop", {}, Effect.fn("cli.agent.stop")(function*() {
  const ctx = yield* readCliContext
  const data = yield* callLiveAgentEndpoint({ method: "POST", endpoint: "/agent/stop" })
  yield* emitSuccess(data, ctx.json)
})).pipe(Command.withDescription("Stop supervised Maverick runtime session"))

const agentNewSession = Command.make("new-session", {}, Effect.fn("cli.agent.newSession")(function*() {
  const ctx = yield* readCliContext
  const data = yield* callLiveAgentEndpoint({ method: "POST", endpoint: "/agent/newSession" })
  yield* emitSuccess(data, ctx.json)
})).pipe(Command.withDescription("Start a new session inside active Maverick runtime"))

const agentRun = Command.make(
  "run",
  {
    prompt: optStringFlag("prompt", "Prompt text to send to Maverick"),
    matter: optStringFlag("matter", "Optional Matter ID if starting session on demand"),
    cwd: optStringFlag("cwd", "Optional workspace working directory"),
    agentDir: optStringFlag("agent-dir", "Optional Maverick agent directory")
  },
  Effect.fn("cli.agent.run")(function*(opts) {
    const ctx = yield* readCliContext
    const message = yield* requireString(opts.prompt, ctx.inputData, "prompt", "--prompt")
    const current = (yield* callLiveAgentEndpoint({ method: "GET", endpoint: "/agent/status" })) as {
      readonly status?: string
    }

    if (current.status !== "running") {
      const actor = yield* requireActorInput(ctx)
      const matterId = pickString(opts.matter, ctx.inputData, "matterId")
      const workspaceCwd = pickString(opts.cwd, ctx.inputData, "workspaceCwd") ?? process.cwd()
      const agentDir = pickString(opts.agentDir, ctx.inputData, "agentDir")
      yield* callLiveAgentEndpoint({
        method: "POST",
        endpoint: "/agent/start",
        body: {
          actor,
          workspaceCwd,
          dbPath: ctx.dbPath,
          ...(matterId !== undefined ? { matterId } : {}),
          ...(agentDir !== undefined ? { agentDir } : {})
        }
      })
    }

    const data = yield* callLiveAgentEndpoint({
      method: "POST",
      endpoint: "/agent/prompt",
      body: { message }
    })
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Send a prompt to the supervised Maverick runtime"))

const agentAbort = Command.make("abort", {}, Effect.fn("cli.agent.abort")(function*() {
  const ctx = yield* readCliContext
  const data = yield* callLiveAgentEndpoint({ method: "POST", endpoint: "/agent/abort" })
  yield* emitSuccess(data, ctx.json)
})).pipe(Command.withDescription("Abort active Maverick turn"))

const agentSessionList = Command.make(
  "list",
  {
    cwd: optStringFlag("cwd", "Working directory to filter sessions"),
    agentDir: optStringFlag("agent-dir", "Maverick agent directory"),
    all: Flag.Boolean("all").pipe(Flag.withDescription("List sessions across all directories"), Flag.optional)
  },
  Effect.fn("cli.agent.session.list")(function*(opts) {
    const ctx = yield* readCliContext
    const cwd = pickString(opts.cwd, ctx.inputData, "cwd")
    const agentDir = pickString(opts.agentDir, ctx.inputData, "agentDir")
    const all = pickBoolean(opts.all, ctx.inputData, "all", false)
    const body = {
      ...(cwd !== undefined ? { cwd } : {}),
      ...(agentDir !== undefined ? { agentDir } : {}),
      ...(all ? { all: true } : {})
    }
    yield* executeAgentSessionOp({
      endpoint: "/agent/sessions/list",
      body,
      local: MaverickSupervisor.use((s) => s.listSessions(body))
    })
  })
).pipe(Command.withDescription("List Maverick JSONL sessions"))

const agentSessionShow = Command.make(
  "show",
  {
    idArg: optStringArg("session-id", "Session ID or JSONL path"),
    sessionId: optStringFlag("session-id", "Session ID or JSONL path"),
    cwd: optStringFlag("cwd", "Working directory"),
    agentDir: optStringFlag("agent-dir", "Maverick agent directory")
  },
  Effect.fn("cli.agent.session.show")(function*(opts) {
    const ctx = yield* readCliContext
    const sessionId = yield* requireString(opts.sessionId, ctx.inputData, "sessionId", "<id>", opts.idArg)
    const cwd = pickString(opts.cwd, ctx.inputData, "cwd")
    const agentDir = pickString(opts.agentDir, ctx.inputData, "agentDir")
    const body = {
      sessionId,
      ...(cwd !== undefined ? { cwd } : {}),
      ...(agentDir !== undefined ? { agentDir } : {})
    }
    yield* executeAgentSessionOp({
      endpoint: "/agent/sessions/show",
      body,
      local: MaverickSupervisor.use((s) =>
        s.getSession({
          sessionIdOrPath: sessionId,
          ...(cwd !== undefined ? { cwd } : {}),
          ...(agentDir !== undefined ? { agentDir } : {})
        })
      )
    })
  })
).pipe(Command.withDescription("Inspect a Maverick session"))

const agentSessionFork = Command.make(
  "fork",
  {
    idArg: optStringArg("session-id", "Source session ID or JSONL path"),
    sessionId: optStringFlag("session-id", "Source session ID or JSONL path"),
    cwd: optStringFlag("cwd", "Source working directory"),
    targetCwd: optStringFlag("target-cwd", "Target working directory for forked session"),
    agentDir: optStringFlag("agent-dir", "Maverick agent directory")
  },
  Effect.fn("cli.agent.session.fork")(function*(opts) {
    const ctx = yield* readCliContext
    const sessionId = yield* requireString(opts.sessionId, ctx.inputData, "sessionId", "<id>", opts.idArg)
    const cwd = pickString(opts.cwd, ctx.inputData, "cwd")
    const targetCwd = pickString(opts.targetCwd, ctx.inputData, "targetCwd")
    const agentDir = pickString(opts.agentDir, ctx.inputData, "agentDir")
    const body = {
      sessionId,
      ...(cwd !== undefined ? { cwd } : {}),
      ...(targetCwd !== undefined ? { targetCwd } : {}),
      ...(agentDir !== undefined ? { agentDir } : {})
    }
    yield* executeAgentSessionOp({
      endpoint: "/agent/sessions/fork",
      body,
      local: MaverickSupervisor.use((s) =>
        s.forkSession({
          sessionIdOrPath: sessionId,
          ...(cwd !== undefined ? { cwd } : {}),
          ...(targetCwd !== undefined ? { targetCwd } : {}),
          ...(agentDir !== undefined ? { agentDir } : {})
        })
      )
    })
  })
).pipe(Command.withDescription("Fork a Maverick session into a new session file"))

const agentSessionCmd = Command.make("session").pipe(
  Command.withDescription("Inspect and fork Maverick sessions"),
  Command.withSubcommands([agentSessionList, agentSessionShow, agentSessionFork])
)

const agentCmd = Command.make("agent").pipe(
  Command.withDescription("Control supervised Maverick legal agent runtime"),
  Command.withSubcommands([
    agentStatus,
    agentStart,
    agentStop,
    agentNewSession,
    agentRun,
    agentAbort,
    agentSessionCmd
  ])
)

// ---------------------------------------------------------------------------
// Root command & runners
// ---------------------------------------------------------------------------

export const mvryksCli = Command.make("mvryks").pipe(
  Command.withDescription("mvryks local-first legal workspace CLI"),
  Command.withSubcommands([
    statusCmd,
    todayCmd,
    serviceCmd,
    workspaceCmd,
    staffCmd,
    clientCmd,
    matterCmd,
    noteCmd,
    taskCmd,
    hearingCmd,
    calendarCmd,
    documentCmd,
    auditCmd,
    jobsCmd,
    capabilitiesCmd,
    agentCmd
  ]),
  Command.withGlobalFlags(allCliGlobalFlags)
)

export const runCli = (args: ReadonlyArray<string>) => {
  const isJson = args.includes("--json")
  return Command.runWith(mvryksCli, { version: "0.1.0", renderErrors: false })(args).pipe(
    Effect.provide(Layer.mergeAll(makeJsonSafePresenterLayer(isJson), NodeServices.layer))
  )
}

export const runCliMain = (args: ReadonlyArray<string>) => {
  const isJson = args.includes("--json")
  return runCli(args).pipe(
    Effect.catchCause((cause) =>
      Effect.sync(() => {
        const err = cause.reasons.find((r) => r._tag === "Fail")
        const target =
          err && err._tag === "Fail"
            ? err.error
            : new Error(cause.reasons.map((r) => String(r)).join("; "))
        process.exitCode = emitErrorSync(target, isJson)
      })
    )
  )
}
