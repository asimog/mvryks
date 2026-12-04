import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type * as Option from "effect/Option"
import * as fs from "node:fs"
import { Argument, Command, Flag } from "effect/cli"
import { ValidationFailed } from "../domain/errors.ts"
import { JobStatus, TaskStatus } from "../domain/models.ts"
import { emitErrorSync, emitSuccess, makeJsonSafePresenterLayer } from "./format.ts"
import {
  allCliGlobalFlags,
  ensureLiveService,
  executeCapability,
  getServiceStatusSnapshot,
  pickBoolean,
  pickFinite,
  pickString,
  readCliContext,
  requireActorInput,
  requireString,
  startServiceDaemonProcess,
  stopServiceDaemonProcess
} from "./runtime.ts"

const optStringFlag = (name: string, description: string) =>
  Flag.String(name).pipe(Flag.withDescription(description), Flag.optional)

const optStringArg = (name: string, description: string) =>
  Argument.String(name).pipe(Argument.withDescription(description), Argument.optional)

/**
 * Thin capability adapter: the CLI owns no business logic, only flag shaping.
 * `--input <file|->` supplies the payload for commands without typed flags.
 */
const inputOnly = (name: string, capability: string, description: string) =>
  Command.make(
    name,
    {},
    Effect.fn(`cli.${capability}`)(function*() {
      const ctx = yield* readCliContext
      yield* executeCapability({ capability, payload: ctx.inputData })
    })
  ).pipe(Command.withDescription(description))

const runCapabilityCommand = (
  capabilityFlag: Option.Option<string>,
  capabilityArg: Option.Option<string>,
  payloadFlag: Option.Option<string>
) =>
  Effect.gen(function*() {
    const ctx = yield* readCliContext
    const capability = (
      yield* requireString(capabilityFlag, ctx.inputData, "capability", "<capability>", capabilityArg)
    ).trim()
    const payloadText = pickString(payloadFlag, ctx.inputData, "payload")
    const payload = payloadText
      ? yield* Effect.try({
          try: () => JSON.parse(payloadText) as unknown,
          catch: (err) =>
            new ValidationFailed({
              field: "payload",
              reason: err instanceof Error ? err.message : String(err)
            })
        })
      : typeof ctx.inputData === "object" && ctx.inputData !== null
        ? ctx.inputData
        : {}
    yield* executeCapability({ capability, payload })
  })

// ---------------------------------------------------------------------------
// Top-level status & today
// ---------------------------------------------------------------------------

const statusCmd = Command.make("status", {}, Effect.fn("cli.status")(function*() {
  const ctx = yield* readCliContext
  const service = yield* getServiceStatusSnapshot(ctx)

  const workspace: unknown = service.running ? (service.workspace ?? null) : null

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
  yield* executeCapability({ capability: "today.queue" })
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

    yield* executeCapability({
      capability: "workspace.init",
      payload: {
        firmName,
        rootPath,
        ownerHandle,
        ownerDisplayName,
        ...(ownerEmail !== undefined ? { ownerEmail } : {})
      }
    })
  })
).pipe(Command.withDescription("Initialize a new mvryks workspace and owner identity"))

const workspaceStatus = Command.make("status", {}, Effect.fn("cli.workspace.status")(function*() {
  yield* executeCapability({ capability: "workspace.status" })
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
    yield* executeCapability({
      capability: "actor.createStaff",
      payload: { handle, displayName, ...(email !== undefined ? { email } : {}) }
    })
  })
).pipe(Command.withDescription("Add a staff user (owner only)"))

const staffList = Command.make("list", {}, Effect.fn("cli.staff.list")(function*() {
  yield* executeCapability({ capability: "actor.list" })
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
        payload: { userIdOrHandle, active }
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

    yield* executeCapability({
      capability: "client.create",
      payload: {
        kind,
        name,
        ...(email !== undefined ? { email } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(referenceCode !== undefined ? { referenceCode } : {})
      }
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
      payload: { clientId }
    })
  })
).pipe(Command.withDescription("Get a client record by ID"))

const clientList = Command.make("list", {}, Effect.fn("cli.client.list")(function*() {
  yield* executeCapability({ capability: "client.list" })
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
    yield* executeCapability({
      capability: "matter.open",
      payload: {
        title,
        ...(clientId !== undefined ? { clientId } : {}),
        ...(summary !== undefined ? { summary } : {})
      }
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
      payload: { matterId }
    })
  })
).pipe(Command.withDescription("Get an authorized Matter by ID or slug"))

const matterList = Command.make("list", {}, Effect.fn("cli.matter.list")(function*() {
  yield* executeCapability({ capability: "matter.list" })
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
      payload: { matterId }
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
      payload: { matterId }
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
      payload: { matterId, user }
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
      payload: { matterId, user }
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
      payload: { matterId }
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
      payload: { matterId, ...(disposition !== undefined ? { disposition } : {}) }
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
      payload: { matterId }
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
      payload: { matterId }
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
      payload: { matterId, title, body }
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
      payload: { matterId }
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
      payload: {
        matterId,
        title,
        ...(description !== undefined ? { description } : {}),
        ...(assignee !== undefined ? { assignee } : {}),
        ...(dueAt !== undefined ? { dueAt } : {})
      }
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
      payload: { matterId }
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
      payload: { taskId, status }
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
      payload: { taskId, dueAt }
    })
  })
).pipe(Command.withDescription("Reschedule or clear a task due date"))

const taskToday = Command.make("today", {}, Effect.fn("cli.task.today")(function*() {
  yield* executeCapability({ capability: "task.today" })
})).pipe(Command.withDescription("List open and in-progress tasks visible to actor"))

const taskAll = Command.make(
  "all",
  {
    scope: Flag.Literals("scope", ["firm", "matter"]).pipe(Flag.optional),
    status: Flag.Literals("status", ["open", "in_progress", "done", "cancelled"]).pipe(Flag.optional),
    assignee: optStringFlag("assignee", "Assignee handle or ID")
  },
  Effect.fn("cli.task.listAll")(function*(opts) {
    const ctx = yield* readCliContext
    const scope = pickString(opts.scope, ctx.inputData, "scope")
    const status = pickString(opts.status, ctx.inputData, "status")
    const assigneeIdOrHandle = pickString(opts.assignee, ctx.inputData, "assigneeIdOrHandle")
    yield* executeCapability({
      capability: "task.listAll",
      payload: {
        ...(scope !== undefined ? { scope } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle } : {})
      }
    })
  })
).pipe(Command.withDescription("List tasks across the firm"))

const taskCmd = Command.make("task").pipe(
  Command.withDescription("Manage Matter and firm tasks"),
  Command.withSubcommands([taskAssign, taskList, taskAll, taskStatus, taskReschedule, taskToday])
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

    yield* executeCapability({
      capability: "hearing.upsert",
      payload: {
        matterId,
        forum,
        scheduledAt,
        purpose,
        ...(caseNumber !== undefined ? { caseNumber } : {}),
        ...(outcome !== undefined ? { outcome } : {})
      }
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

    yield* executeCapability({
      capability: "hearing.upsert",
      payload: {
        id,
        matterId,
        forum,
        scheduledAt,
        purpose,
        ...(caseNumber !== undefined ? { caseNumber } : {}),
        ...(outcome !== undefined ? { outcome } : {})
      }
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
      payload: { matterId }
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
      payload: { hearingId, outcome }
    })
  })
).pipe(Command.withDescription("Record outcome of a hearing"))

const hearingCmd = Command.make("hearing").pipe(
  Command.withDescription("Manage Matter hearings"),
  Command.withSubcommands([hearingAdd, hearingUpdate, hearingList, hearingOutcome])
)

const calendarUpcoming = Command.make("upcoming", {}, Effect.fn("cli.calendar.upcoming")(function*() {
  yield* executeCapability({ capability: "calendar.upcoming" })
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
    scope: Flag.Literals("scope", ["matter", "personal", "firm", "legal-source"]).pipe(
      Flag.withDescription("Document scope (default matter)"),
      Flag.optional
    ),
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    legalSourceId: optStringFlag("legal-source-id", "Legal source ID"),
    relativePath: optStringFlag("path", "Relative path inside the scope folder"),
    title: optStringFlag("title", "Document title"),
    docType: optStringFlag("type", "Document type (default 'pleading')"),
    artifactRole: Flag.Literals("artifact-role", [
      "original_evidence",
      "working_draft",
      "proposed_change",
      "approved_artifact",
      "filed_final",
      "legal_source"
    ]).pipe(Flag.withDescription("Optional artifact role"), Flag.optional),
    source: optStringFlag("source", "Optional source file path to import"),
    content: optStringFlag("content", "Optional inline text content"),
    template: Flag.Literals("template", ["docx", "xlsx"]).pipe(
      Flag.withDescription("Optional blank Euro-Office template (docx or xlsx)"),
      Flag.optional
    )
  },
  Effect.fn("cli.document.register")(function*(opts) {
    const ctx = yield* readCliContext
    const scope = pickString(opts.scope, ctx.inputData, "scope") ?? "matter"
    const matterId =
      scope === "matter"
        ? yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id")
        : pickString(opts.matterId, ctx.inputData, "matterId")
    const legalSourceId = pickString(opts.legalSourceId, ctx.inputData, "legalSourceId")
    const artifactRole = pickString(opts.artifactRole, ctx.inputData, "artifactRole")
    const relativePath = yield* requireString(opts.relativePath, ctx.inputData, "relativePath", "--path")
    const title = yield* requireString(opts.title, ctx.inputData, "title", "--title")
    const docType = pickString(opts.docType, ctx.inputData, "docType") ?? "pleading"
    const cliSourceFile = pickString(opts.source, {}, "source")
    if (ctx.inputData && "sourcePath" in ctx.inputData && ctx.inputData.sourcePath !== undefined) {
      return yield* new ValidationFailed({
        field: "sourcePath",
        reason: "sourcePath has been removed; pass bytesBase64 or use --source for local file upload"
      })
    }
    let bytesBase64: string | undefined =
      typeof ctx.inputData?.bytesBase64 === "string" ? ctx.inputData.bytesBase64 : undefined
    if (cliSourceFile !== undefined && bytesBase64 === undefined) {
      const fileBytes = yield* Effect.try({
        try: () => fs.readFileSync(cliSourceFile),
        catch: (err) =>
          new ValidationFailed({
            field: "source",
            reason: `Unable to read local file "${cliSourceFile}": ${err instanceof Error ? err.message : String(err)}`
          })
      })
      bytesBase64 = Buffer.from(fileBytes).toString("base64")
    }
    const content = pickString(opts.content, ctx.inputData, "content")
    const templateRaw = pickString(opts.template, ctx.inputData, "template")
    let template: "docx" | "xlsx" | undefined
    if (templateRaw !== undefined) {
      if (templateRaw !== "docx" && templateRaw !== "xlsx") {
        return yield* new ValidationFailed({ field: "template", reason: `Invalid template "${templateRaw}"` })
      }
      template = templateRaw
    }

    const scopeKind = scope === "legal-source" ? "legal_source" : scope
    yield* executeCapability({
      capability: "document.register",
      payload: {
        scopeKind,
        ...(scope === "matter" && matterId !== undefined ? { matterId } : {}),
        ...(legalSourceId !== undefined ? { legalSourceId } : {}),
        relativePath,
        title,
        docType,
        ...(artifactRole !== undefined ? { artifactRole } : {}),
        ...(bytesBase64 !== undefined ? { bytesBase64 } : {}),
        ...(content !== undefined ? { content } : {}),
        ...(template !== undefined ? { template } : {})
      }
    })
  })
).pipe(Command.withDescription("Register, import, or create a document in a scope"))

const documentList = Command.make(
  "list",
  {
    scope: Flag.Literals("scope", ["matter", "personal", "firm", "legal-source"]).pipe(
      Flag.withDescription("Document scope (default matter)"),
      Flag.optional
    ),
    idArg: optStringArg("matter-id", "Matter ID or slug"),
    matterId: optStringFlag("matter-id", "Matter ID or slug"),
    legalSourceId: optStringFlag("legal-source-id", "Legal source ID")
  },
  Effect.fn("cli.document.list")(function*(opts) {
    const ctx = yield* readCliContext
    const scope = pickString(opts.scope, ctx.inputData, "scope") ?? "matter"
    const matterId =
      scope === "matter"
        ? yield* requireString(opts.matterId, ctx.inputData, "matterId", "--matter-id", opts.idArg)
        : pickString(opts.matterId, ctx.inputData, "matterId")
    const legalSourceId = pickString(opts.legalSourceId, ctx.inputData, "legalSourceId")
    const scopeKind = scope === "legal-source" ? "legal_source" : scope
    yield* executeCapability({
      capability: "document.list",
      payload: {
        scopeKind,
        ...(scope === "matter" && matterId !== undefined ? { matterId } : {}),
        ...(legalSourceId !== undefined ? { legalSourceId } : {})
      }
    })
  })
).pipe(Command.withDescription("List tracked documents in a scope"))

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
      payload: { documentId }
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
      payload: { documentId }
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
      payload: { documentId }
    })
  })
).pipe(Command.withDescription("Resolve absolute file path for a document"))

const documentSaveBytes = Command.make(
  "save-bytes",
  {
    idArg: optStringArg("document-id", "Document ID"),
    documentId: optStringFlag("document-id", "Document ID"),
    expectedSha: optStringFlag("expected-sha256", "Expected current SHA-256"),
    bytesBase64: optStringFlag("bytes-base64", "Base64-encoded new document bytes"),
    source: optStringFlag("source", "Optional local file to upload as the new version"),
    sourceLabel: optStringFlag("source-label", "Optional provenance label recorded on the new version"),
    approvalId: optStringFlag("approval-id", "Optional approval ID")
  },
  Effect.fn("cli.document.saveBytes")(function*(opts) {
    const ctx = yield* readCliContext
    const documentId = yield* requireString(opts.documentId, ctx.inputData, "documentId", "--document-id", opts.idArg)
    const expectedSha256 = yield* requireString(opts.expectedSha, ctx.inputData, "expectedSha256", "--expected-sha256")
    const approvalId = pickString(opts.approvalId, ctx.inputData, "approvalId")
    const sourceLabel = pickString(opts.sourceLabel, ctx.inputData, "sourceLabel")
    const source = pickString(opts.source, ctx.inputData, "source")
    let bytesBase64 = pickString(opts.bytesBase64, ctx.inputData, "bytesBase64")
    if (bytesBase64 === undefined && source !== undefined) {
      const fileBytes = yield* Effect.try({
        try: () => fs.readFileSync(source),
        catch: (err) =>
          new ValidationFailed({
            field: "source",
            reason: `Unable to read local file "${source}": ${err instanceof Error ? err.message : String(err)}`
          })
      })
      bytesBase64 = Buffer.from(fileBytes).toString("base64")
    }
    if (bytesBase64 === undefined) {
      return yield* new ValidationFailed({
        field: "bytesBase64",
        reason: "Provide --bytes-base64 or --source"
      })
    }
    yield* executeCapability({
      capability: "document.saveBytes",
      payload: {
        documentId,
        expectedSha256,
        bytesBase64,
        ...(sourceLabel !== undefined ? { source: sourceLabel } : {}),
        ...(approvalId !== undefined ? { approvalId } : {})
      }
    })
  })
).pipe(Command.withDescription("Commit a new document version from base64 bytes or a local file"))

const documentApprove = Command.make(
  "approve",
  {
    idArg: optStringArg("document-id", "Document ID"),
    documentId: optStringFlag("document-id", "Document ID"),
    expectedSha: optStringFlag("expected-sha256", "Expected current SHA-256"),
    targetState: Flag.Literals("target-state", ["lawyer_approved", "approved_version"]).pipe(
      Flag.withDescription("Target lifecycle state"),
      Flag.optional
    ),
    approvalId: optStringFlag("approval-id", "Optional approval ID")
  },
  Effect.fn("cli.document.approve")(function*(opts) {
    const ctx = yield* readCliContext
    const documentId = yield* requireString(opts.documentId, ctx.inputData, "documentId", "--document-id", opts.idArg)
    const expectedSha256 = yield* requireString(opts.expectedSha, ctx.inputData, "expectedSha256", "--expected-sha256")
    const target = pickString(opts.targetState, ctx.inputData, "targetLifecycleState")
    let targetLifecycleState: "lawyer_approved" | "approved_version" | undefined
    if (target !== undefined) {
      if (target !== "lawyer_approved" && target !== "approved_version") {
        return yield* new ValidationFailed({
          field: "targetLifecycleState",
          reason: `Invalid lifecycle state "${target}" (expected lawyer_approved or approved_version)`
        })
      }
      targetLifecycleState = target
    }
    const approvalId = pickString(opts.approvalId, ctx.inputData, "approvalId")
    yield* executeCapability({
      capability: "document.approve",
      payload: {
        documentId,
        expectedSha256,
        ...(targetLifecycleState !== undefined ? { targetLifecycleState } : {}),
        ...(approvalId !== undefined ? { approvalId } : {})
      }
    })
  })
).pipe(Command.withDescription("Approve a document version (owner only)"))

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
      yield* executeCapability({
        capability: "jobs.submit",
        payload: {
          kind: "document.exportPdf",
          documentId,
          ...(targetRelativePath !== undefined ? { targetRelativePath } : {})
        }
      })
      return
    }

    yield* executeCapability({
      capability: "document.exportPdf",
      payload: {
        documentId,
        ...(targetRelativePath !== undefined ? { targetRelativePath } : {})
      }
    })
  })
).pipe(Command.withDescription("Export a tracked document to PDF"))

const documentCmd = Command.make("document").pipe(
  Command.withDescription("Manage local Matter documents and versions"),
  Command.withSubcommands([
    documentRegister,
    documentList,
    documentHistory,
    documentSync,
    documentPath,
    documentSaveBytes,
    documentApprove,
    documentExportPdf
  ])
)

// ---------------------------------------------------------------------------
// audit
// ---------------------------------------------------------------------------

const auditList = Command.make(
  "list",
  {
    limit: Flag.Int("limit").pipe(Flag.withDescription("Maximum events to return"), Flag.optional),
    matterId: optStringFlag("matter-id", "Filter audit events by Matter ID"),
    correlationId: optStringFlag("correlation-id", "Filter audit events by correlation ID"),
    assignmentId: optStringFlag("assignment-id", "Filter audit events by assignment ID")
  },
  Effect.fn("cli.audit.list")(function*(opts) {
    const ctx = yield* readCliContext
    const limit = pickFinite(opts.limit, ctx.inputData, "limit")
    const matterId = pickString(opts.matterId, ctx.inputData, "matterId")
    const correlationId = pickString(opts.correlationId, ctx.inputData, "correlationId")
    const assignmentId = pickString(opts.assignmentId, ctx.inputData, "assignmentId")
    yield* executeCapability({
      capability: "audit.listRecent",
      payload: {
        ...(limit !== undefined ? { limit } : {}),
        ...(matterId !== undefined ? { matterId } : {}),
        ...(correlationId !== undefined ? { correlationId } : {}),
        ...(assignmentId !== undefined ? { assignmentId } : {})
      }
    })
  })
).pipe(Command.withDescription("List recent global audit events (owner only)"))

const auditCmd = Command.make("audit").pipe(
  Command.withDescription("Inspect workspace audit history"),
  Command.withSubcommands([auditList])
)

// ---------------------------------------------------------------------------
// approval
// ---------------------------------------------------------------------------

const approvalList = Command.make(
  "list",
  {
    status: Flag.Literals("status", ["pending", "approved", "rejected", "revoked", "expired", "consumed"]).pipe(
      Flag.withDescription("Filter approvals by status"),
      Flag.optional
    ),
    matterId: optStringFlag("matter-id", "Filter approvals by Matter ID"),
    limit: Flag.Int("limit").pipe(Flag.withDescription("Maximum approvals to return"), Flag.optional)
  },
  Effect.fn("cli.approval.list")(function*(opts) {
    const ctx = yield* readCliContext
    const status = pickString(opts.status, ctx.inputData, "status")
    const matterId = pickString(opts.matterId, ctx.inputData, "matterId")
    const limit = pickFinite(opts.limit, ctx.inputData, "limit")
    yield* executeCapability({
      capability: "approval.list",
      payload: {
        ...(status !== undefined ? { status } : {}),
        ...(matterId !== undefined ? { matterId } : {}),
        ...(limit !== undefined ? { limit } : {})
      }
    })
  })
).pipe(Command.withDescription("List hash-bound approval requests and decisions"))

const approvalRequest = Command.make(
  "request",
  {
    matterId: optStringFlag("matter-id", "Optional Matter ID"),
    resource: optStringFlag("resource", "Target resource identifier"),
    operation: optStringFlag("operation", "Protected operation name"),
    targetDocId: optStringFlag("target-doc-id", "Target document ID"),
    targetVersion: Flag.Int("target-version").pipe(Flag.withDescription("Target version number"), Flag.optional),
    contentHash: optStringFlag("content-hash", "Expected SHA-256 content hash"),
    expiresAt: optStringFlag("expires-at", "Optional ISO expiration timestamp")
  },
  Effect.fn("cli.approval.request")(function*(opts) {
    const ctx = yield* readCliContext
    const matterId = pickString(opts.matterId, ctx.inputData, "matterId")
    const resource = yield* requireString(opts.resource, ctx.inputData, "resource", "--resource")
    const operation = yield* requireString(opts.operation, ctx.inputData, "operation", "--operation")
    const targetDocId = pickString(opts.targetDocId, ctx.inputData, "targetDocId")
    const targetVersion = pickFinite(opts.targetVersion, ctx.inputData, "targetVersion")
    const contentHash = yield* requireString(opts.contentHash, ctx.inputData, "contentHash", "--content-hash")
    const expiresAt = pickString(opts.expiresAt, ctx.inputData, "expiresAt")
    yield* executeCapability({
      capability: "approval.request",
      payload: {
        ...(matterId !== undefined ? { matterId } : {}),
        resource,
        operation,
        ...(targetDocId !== undefined ? { targetDocId } : {}),
        ...(targetVersion !== undefined ? { targetVersion } : {}),
        contentHash,
        ...(expiresAt !== undefined ? { expiresAt } : {})
      }
    })
  })
).pipe(Command.withDescription("Create a hash-bound approval request"))

const approvalDecide = Command.make(
  "decide",
  {
    idArg: optStringArg("approval-id", "Approval ID"),
    approvalId: optStringFlag("approval-id", "Approval ID"),
    decision: Flag.Literals("decision", ["approved", "rejected"]).pipe(
      Flag.withDescription("Owner decision: approved or rejected"),
      Flag.optional
    ),
    rationale: optStringFlag("rationale", "Optional decision rationale")
  },
  Effect.fn("cli.approval.decide")(function*(opts) {
    const ctx = yield* readCliContext
    const approvalId = yield* requireString(opts.approvalId, ctx.inputData, "approvalId", "--approval-id", opts.idArg)
    const decision = yield* requireString(opts.decision, ctx.inputData, "decision", "--decision")
    const rationale = pickString(opts.rationale, ctx.inputData, "rationale")
    yield* executeCapability({
      capability: "approval.decide",
      payload: {
        approvalId,
        decision,
        ...(rationale !== undefined ? { rationale } : {})
      }
    })
  })
).pipe(Command.withDescription("Approve or reject a pending request (owner only)"))

const approvalRevoke = Command.make(
  "revoke",
  {
    idArg: optStringArg("approval-id", "Approval ID"),
    approvalId: optStringFlag("approval-id", "Approval ID"),
    rationale: optStringFlag("rationale", "Optional revocation rationale")
  },
  Effect.fn("cli.approval.revoke")(function*(opts) {
    const ctx = yield* readCliContext
    const approvalId = yield* requireString(opts.approvalId, ctx.inputData, "approvalId", "--approval-id", opts.idArg)
    const rationale = pickString(opts.rationale, ctx.inputData, "rationale")
    yield* executeCapability({
      capability: "approval.revoke",
      payload: {
        approvalId,
        ...(rationale !== undefined ? { rationale } : {})
      }
    })
  })
).pipe(Command.withDescription("Revoke an existing approval (owner only)"))

const approvalCmd = Command.make("approval").pipe(
  Command.withDescription("Manage hash-bound owner approvals"),
  Command.withSubcommands([approvalList, approvalRequest, approvalDecide, approvalRevoke])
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
    yield* executeCapability({
      capability: "jobs.list",
      payload: {
        ...(matterId !== undefined ? { matterId } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(limit !== undefined ? { limit } : {})
      }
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
      payload: { jobId }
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
      payload: { jobId }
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
      payload: { jobId }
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
    const category = pickString(opts.category, ctx.inputData, "category")?.trim()
    const live = yield* ensureLiveService(ctx)
    const items = yield* live.client.listCapabilities({
      ...(category !== undefined ? { category } : {}),
      ...(ctx.actorInput ? { actor: ctx.actorInput } : {})
    })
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
    const query = (yield* requireString(opts.queryFlag, ctx.inputData, "query", "<query>", opts.queryArg)).trim()
    const live = yield* ensureLiveService(ctx)
    const matches = yield* live.client.listCapabilities({
      query,
      ...(ctx.actorInput ? { actor: ctx.actorInput } : {})
    })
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
    const key = (yield* requireString(opts.nameFlag, ctx.inputData, "name", "<name>", opts.nameArg)).trim()
    const live = yield* ensureLiveService(ctx)
    const desc = yield* live.client.describeCapability(
      key,
      ctx.actorInput ? { actor: ctx.actorInput } : undefined
    )
    yield* emitSuccess(desc, ctx.json)
  })
).pipe(Command.withDescription("Describe a specific capability and export JSON Schemas"))

const capabilitiesRun = Command.make(
  "run",
  {
    nameArg: optStringArg("capability", "Capability name or CLI command"),
    nameFlag: optStringFlag("capability", "Capability name or CLI command"),
    payloadFlag: optStringFlag("payload", "JSON payload")
  },
  Effect.fn("cli.capabilities.run")(function*(opts) {
    yield* runCapabilityCommand(opts.nameFlag, opts.nameArg, opts.payloadFlag)
  })
).pipe(Command.withDescription("Execute any catalogued capability by name or CLI command"))

const capabilitiesCmd = Command.make("capabilities").pipe(
  Command.withDescription("Discover mvryks capabilities and CLI commands"),
  Command.withSubcommands([capabilitiesList, capabilitiesSearch, capabilitiesDescribe, capabilitiesRun])
)

// ---------------------------------------------------------------------------
// agent (Slice 2C)
// ---------------------------------------------------------------------------

const agentStatus = Command.make("status", {}, Effect.fn("cli.agent.status")(function*() {
  const ctx = yield* readCliContext
  const live = yield* ensureLiveService(ctx)
  const data = yield* live.client.agentStatus()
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
    const live = yield* ensureLiveService(ctx)

    const data = yield* live.client.agentStart({
      actor,
      workspaceCwd,
      dbPath: ctx.dbPath,
      ...(matterId !== undefined ? { matterId } : {}),
      ...(agentDir !== undefined ? { agentDir } : {}),
      ...(noExtensions ? { noExtensions: true } : {}),
      ...(noSession ? { noSession: true } : {})
    })
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Start supervised Maverick session via running mvryks service"))

const agentStop = Command.make("stop", {}, Effect.fn("cli.agent.stop")(function*() {
  const ctx = yield* readCliContext
  const live = yield* ensureLiveService(ctx)
  const data = yield* live.client.agentStop()
  yield* emitSuccess(data, ctx.json)
})).pipe(Command.withDescription("Stop supervised Maverick runtime session"))

const agentNewSession = Command.make("new-session", {}, Effect.fn("cli.agent.newSession")(function*() {
  const ctx = yield* readCliContext
  const live = yield* ensureLiveService(ctx)
  const data = yield* live.client.agentNewSession()
  yield* emitSuccess(data, ctx.json)
})).pipe(Command.withDescription("Start a new session inside active Maverick runtime"))

const agentRunStatus = Command.make(
  "status",
  {
    runIdArg: optStringArg("run-id", "Run ID"),
    runId: optStringFlag("run-id", "Run ID")
  },
  Effect.fn("cli.agent.run.status")(function*(opts) {
    const ctx = yield* readCliContext
    const runId = yield* requireString(opts.runId, ctx.inputData, "runId", "<runId>", opts.runIdArg)
    const live = yield* ensureLiveService(ctx)
    const data = yield* live.client.getAgentRunStatus(runId)
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Check status of a Maverick agent run"))

const agentRunAbort = Command.make(
  "abort",
  {
    runIdArg: optStringArg("run-id", "Run ID"),
    runId: optStringFlag("run-id", "Run ID")
  },
  Effect.fn("cli.agent.run.abort")(function*(opts) {
    const ctx = yield* readCliContext
    const runId = yield* requireString(opts.runId, ctx.inputData, "runId", "<runId>", opts.runIdArg)
    const live = yield* ensureLiveService(ctx)
    const data = yield* live.client.abortAgentRun(runId)
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Abort a specific Maverick agent run"))

const agentRun = Command.make(
  "run",
  {
    prompt: optStringFlag("prompt", "Prompt text to send to Maverick"),
    assignmentId: optStringFlag("assignment-id", "Target concurrent worker assignment ID"),
    matter: optStringFlag("matter", "Optional Matter ID if starting session on demand"),
    cwd: optStringFlag("cwd", "Optional workspace working directory"),
    agentDir: optStringFlag("agent-dir", "Optional Maverick agent directory"),
    sessionId: optStringFlag("session-id", "Optional session ID"),
    wait: Flag.Boolean("wait").pipe(Flag.withDescription("Wait for run completion"), Flag.optional)
  },
  Effect.fn("cli.agent.run")(function*(opts) {
    const ctx = yield* readCliContext
    const message = yield* requireString(opts.prompt, ctx.inputData, "prompt", "--prompt")
    const assignmentId = pickString(opts.assignmentId, ctx.inputData, "assignmentId")
    const sessionId = pickString(opts.sessionId, ctx.inputData, "sessionId")
    const wait = pickBoolean(opts.wait, ctx.inputData, "wait", true)
    const live = yield* ensureLiveService(ctx)
    if (!assignmentId) {
      const current = (yield* live.client.agentStatus()) as {
        readonly status?: string
      }

      if (current.status !== "running") {
        const actor = yield* requireActorInput(ctx)
        const matterId = pickString(opts.matter, ctx.inputData, "matterId")
        const workspaceCwd = pickString(opts.cwd, ctx.inputData, "workspaceCwd") ?? process.cwd()
        const agentDir = pickString(opts.agentDir, ctx.inputData, "agentDir")
        yield* live.client.agentStart({
          actor,
          workspaceCwd,
          dbPath: ctx.dbPath,
          ...(matterId !== undefined ? { matterId } : {}),
          ...(agentDir !== undefined ? { agentDir } : {})
        })
      }
    }

    const data = yield* live.client.submitAgentRun({
      prompt: message,
      wait,
      ...(assignmentId !== undefined ? { assignmentId } : {}),
      ...(sessionId !== undefined ? { sessionId } : {})
    })
    yield* emitSuccess(data, ctx.json)
  })
).pipe(
  Command.withDescription("Submit or inspect Maverick agent runs"),
  Command.withSubcommands([agentRunStatus, agentRunAbort])
)

const agentSteer = Command.make(
  "steer",
  {
    message: optStringFlag("message", "Steering message"),
    sessionId: optStringFlag("session-id", "Optional session ID")
  },
  Effect.fn("cli.agent.steer")(function*(opts) {
    const ctx = yield* readCliContext
    const message = yield* requireString(opts.message, ctx.inputData, "message", "--message")
    const sessionId = pickString(opts.sessionId, ctx.inputData, "sessionId")
    const live = yield* ensureLiveService(ctx)
    const data = yield* live.client.steerAgent(message, sessionId)
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Send a steering message into an active Maverick session"))

const agentFollowUp = Command.make(
  "follow-up",
  {
    message: optStringFlag("message", "Follow-up message"),
    sessionId: optStringFlag("session-id", "Optional session ID")
  },
  Effect.fn("cli.agent.followUp")(function*(opts) {
    const ctx = yield* readCliContext
    const message = yield* requireString(opts.message, ctx.inputData, "message", "--message")
    const sessionId = pickString(opts.sessionId, ctx.inputData, "sessionId")
    const live = yield* ensureLiveService(ctx)
    const data = yield* live.client.followUpAgent(message, sessionId)
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Queue a follow-up message in an active Maverick session"))

const agentAbort = Command.make("abort", {}, Effect.fn("cli.agent.abort")(function*() {
  const ctx = yield* readCliContext
  const live = yield* ensureLiveService(ctx)
  const data = yield* live.client.agentAbort()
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
    const live = yield* ensureLiveService(ctx)
    const data = yield* live.client.listAgentSessions(body)
    yield* emitSuccess(data, ctx.json)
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
    const live = yield* ensureLiveService(ctx)
    const session = yield* live.client.getAgentSession(body.sessionId, {
      ...(cwd !== undefined ? { cwd } : {}),
      ...(agentDir !== undefined ? { agentDir } : {})
    })
    yield* emitSuccess(session, ctx.json)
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
    const live = yield* ensureLiveService(ctx)
    const forked = yield* live.client.forkAgentSession(body.sessionId, {
      ...(cwd !== undefined ? { cwd } : {}),
      ...(targetCwd !== undefined ? { targetCwd } : {}),
      ...(agentDir !== undefined ? { agentDir } : {})
    })
    yield* emitSuccess(forked, ctx.json)
  })
).pipe(Command.withDescription("Fork a Maverick session into a new session file"))

const agentSessionDispose = Command.make(
  "dispose",
  {
    idArg: optStringArg("session-id", "Active session ID"),
    sessionId: optStringFlag("session-id", "Active session ID")
  },
  Effect.fn("cli.agent.session.dispose")(function*(opts) {
    const ctx = yield* readCliContext
    const sessionId = yield* requireString(opts.sessionId, ctx.inputData, "sessionId", "<id>", opts.idArg)
    const live = yield* ensureLiveService(ctx)
    const data = yield* live.client.disposeAgentSession(sessionId)
    yield* emitSuccess(data, ctx.json)
  })
).pipe(Command.withDescription("Dispose an active Maverick session"))

const agentSessionCmd = Command.make("session").pipe(
  Command.withDescription("Inspect, fork, and dispose Maverick sessions"),
  Command.withSubcommands([agentSessionList, agentSessionShow, agentSessionFork, agentSessionDispose])
)

const agentProfiles = Command.make("profiles", {}, Effect.fn("cli.agent.profiles")(function*() {
  yield* executeCapability({
    capability: "agent.profiles",
    payload: {}
  })
})).pipe(Command.withDescription("List built-in and registered assignment profiles"))

const agentProfileCmd = Command.make("profile").pipe(
  Command.withDescription("Manage assignment profiles"),
  Command.withSubcommands([
    inputOnly("register", "agent.profile.register", "Register a custom assignment profile (owner only)")
  ])
)

const agentAssign = Command.make(
  "assign",
  {
    profile: optStringFlag("profile", "Assignment profile ID (maverick-legal | maverick-creator | maverick-admin | custom)"),
    matter: optStringFlag("matter", "Comma-separated Matter IDs for matter-scoped assignments"),
    sharedAgentDir: optStringFlag("shared-agent-dir", "Optional shared Pi SDK auth directory"),
    noStart: Flag.Boolean("no-start").pipe(Flag.withDescription("Create assignment/workspace without launching OS worker"), Flag.optional),
    noOsIsolation: Flag.Boolean("no-os-isolation").pipe(Flag.withDescription("Disable Windows OS isolation ACLs (dev only)"), Flag.optional)
  },
  Effect.fn("cli.agent.assign")(function*(opts) {
    const ctx = yield* readCliContext
    const profileId = yield* requireString(opts.profile, ctx.inputData, "profileId", "--profile")
    const matterStr = pickString(opts.matter, ctx.inputData, "matterId")
    const rawMatterIds = Array.isArray(ctx.inputData.matterIds)
      ? ctx.inputData.matterIds.filter((v): v is string => typeof v === "string")
      : matterStr
        ? matterStr.split(",").map((s) => s.trim()).filter(Boolean)
        : undefined
    const sharedAgentDir = pickString(opts.sharedAgentDir, ctx.inputData, "sharedAgentDir")
    const noStart = pickBoolean(opts.noStart, ctx.inputData, "noStart", false)
    const noOsIsolation = pickBoolean(opts.noOsIsolation, ctx.inputData, "noOsIsolation", false)
    const startWorker = ctx.inputData.startWorker !== undefined ? Boolean(ctx.inputData.startWorker) : !noStart
    const enforceOsIsolation =
      ctx.inputData.enforceOsIsolation !== undefined ? Boolean(ctx.inputData.enforceOsIsolation) : !noOsIsolation
    yield* executeCapability({
      capability: "agent.assign",
      payload: {
        profileId,
        ...(rawMatterIds !== undefined ? { matterIds: rawMatterIds } : {}),
        ...(sharedAgentDir !== undefined ? { sharedAgentDir } : {}),
        startWorker,
        enforceOsIsolation
      }
    })
  })
).pipe(Command.withDescription("Create TrustedAssignmentContext, provision workspace, and spawn isolated worker"))

const agentWorkers = Command.make(
  "workers",
  {
    profile: optStringFlag("profile", "Filter by assignment profile ID"),
    status: Flag.Literals("status", ["pending", "running", "stopped", "failed", "terminated"]).pipe(
      Flag.withDescription("Filter by assignment status"),
      Flag.optional
    )
  },
  Effect.fn("cli.agent.workers")(function*(opts) {
    const ctx = yield* readCliContext
    const profileId = pickString(opts.profile, ctx.inputData, "profileId")
    const status = pickString(opts.status, ctx.inputData, "status")
    yield* executeCapability({
      capability: "agent.assignments",
      payload: {
        ...(profileId !== undefined ? { profileId } : {}),
        ...(status !== undefined ? { status } : {})
      }
    })
  })
).pipe(Command.withDescription("List concurrent worker assignments and statuses"))

const makeAgentWorkerStopCmd = (name: "stop" | "kill", description: string) =>
  Command.make(
    name,
    {
      idArg: optStringArg("assignment-id", "Assignment ID"),
      assignmentId: optStringFlag("assignment-id", "Assignment ID")
    },
    Effect.fn(`cli.agent.worker.${name}`)(function*(opts) {
      const ctx = yield* readCliContext
      const assignmentId = yield* requireString(
        opts.assignmentId,
        ctx.inputData,
        "assignmentId",
        "--assignment-id",
        opts.idArg
      )
      yield* executeCapability({
        capability: "agent.worker.stop",
        payload: { assignmentId }
      })
    })
  ).pipe(Command.withDescription(description))

const agentWorkerCmd = Command.make("worker").pipe(
  Command.withDescription("Manage individual isolated worker processes"),
  Command.withSubcommands([
    makeAgentWorkerStopCmd("stop", "Stop an isolated worker process"),
    makeAgentWorkerStopCmd("kill", "Terminate an isolated worker process")
  ])
)

const agentCmd = Command.make("agent").pipe(
  Command.withDescription("Control supervised Maverick legal agent runtime"),
  Command.withSubcommands([
    agentStatus,
    agentStart,
    agentStop,
    agentNewSession,
    agentProfiles,
    agentProfileCmd,
    agentAssign,
    agentWorkers,
    agentWorkerCmd,
    agentRun,
    agentSteer,
    agentFollowUp,
    agentAbort,
    agentSessionCmd
  ])
)

// ---------------------------------------------------------------------------
// provider (shared Pi SDK AuthStorage credentials)
// ---------------------------------------------------------------------------

const providerList = Command.make(
  "list",
  {
    sharedAgentDir: optStringFlag("shared-agent-dir", "Optional shared Pi SDK directory")
  },
  Effect.fn("cli.provider.list")(function*(opts) {
    const ctx = yield* readCliContext
    const sharedAgentDir = pickString(opts.sharedAgentDir, ctx.inputData, "sharedAgentDir")
    yield* executeCapability({
      capability: "provider.credentials.list",
      payload: sharedAgentDir !== undefined ? { sharedAgentDir } : {}
    })
  })
).pipe(Command.withDescription("List shared model provider credentials (secret keys redacted)"))

const providerSet = Command.make(
  "set",
  {
    providerArg: optStringArg("provider-id", "Provider ID (e.g. anthropic, openai, google)"),
    providerId: optStringFlag("provider-id", "Provider ID (e.g. anthropic, openai, google)"),
    apiKey: optStringFlag("api-key", "Provider API key"),
    env: optStringFlag("env", "Optional env fallback variable"),
    sharedAgentDir: optStringFlag("shared-agent-dir", "Optional shared Pi SDK directory")
  },
  Effect.fn("cli.provider.set")(function*(opts) {
    const ctx = yield* readCliContext
    const providerId = yield* requireString(opts.providerId, ctx.inputData, "providerId", "--provider-id", opts.providerArg)
    const apiKey = yield* requireString(opts.apiKey, ctx.inputData, "apiKey", "--api-key")
    const env = pickString(opts.env, ctx.inputData, "env")
    const sharedAgentDir = pickString(opts.sharedAgentDir, ctx.inputData, "sharedAgentDir")
    yield* executeCapability({
      capability: "provider.credentials.set",
      payload: {
        providerId,
        apiKey,
        ...(env !== undefined ? { env } : {}),
        ...(sharedAgentDir !== undefined ? { sharedAgentDir } : {})
      }
    })
  })
).pipe(Command.withDescription("Store shared model provider API key in Pi SDK AuthStorage (owner only)"))

const providerRemove = Command.make(
  "remove",
  {
    providerArg: optStringArg("provider-id", "Provider ID"),
    providerId: optStringFlag("provider-id", "Provider ID"),
    sharedAgentDir: optStringFlag("shared-agent-dir", "Optional shared Pi SDK directory")
  },
  Effect.fn("cli.provider.remove")(function*(opts) {
    const ctx = yield* readCliContext
    const providerId = yield* requireString(opts.providerId, ctx.inputData, "providerId", "--provider-id", opts.providerArg)
    const sharedAgentDir = pickString(opts.sharedAgentDir, ctx.inputData, "sharedAgentDir")
    yield* executeCapability({
      capability: "provider.credentials.remove",
      payload: {
        providerId,
        ...(sharedAgentDir !== undefined ? { sharedAgentDir } : {})
      }
    })
  })
).pipe(Command.withDescription("Remove shared model provider credential from Pi SDK AuthStorage (owner only)"))

const providerCmd = Command.make("provider").pipe(
  Command.withDescription("Manage shared Pi SDK model provider credentials"),
  Command.withSubcommands([providerList, providerSet, providerRemove])
)

// ---------------------------------------------------------------------------
// extension (Stage 12)
// ---------------------------------------------------------------------------

const extensionList = Command.make("list", {}, Effect.fn("cli.extension.list")(function*() {
  yield* executeCapability({ capability: "extension.list" })
})).pipe(Command.withDescription("List installed extensions and trust levels"))

const extensionInspect = Command.make(
  "inspect",
  {
    idArg: optStringArg("extension-id", "Extension ID"),
    extensionId: optStringFlag("extension-id", "Extension ID")
  },
  Effect.fn("cli.extension.inspect")(function*(opts) {
    const ctx = yield* readCliContext
    const extensionId = yield* requireString(opts.extensionId, ctx.inputData, "extensionId", "--extension-id", opts.idArg)
    yield* executeCapability({ capability: "extension.inspect", payload: { extensionId } })
  })
).pipe(Command.withDescription("Inspect an installed extension and its contributions"))

const extensionValidate = Command.make(
  "validate",
  {
    path: optStringFlag("path", "Extension directory or manifest file"),
    format: Flag.Literals("format", ["yaml", "json"]).pipe(Flag.optional)
  },
  Effect.fn("cli.extension.validate")(function*(opts) {
    const ctx = yield* readCliContext
    const dirPath = yield* requireString(opts.path, ctx.inputData, "path", "--path")
    const format = pickString(opts.format, ctx.inputData, "format")
    yield* executeCapability({
      capability: "extension.validate",
      payload: { path: dirPath, ...(format !== undefined ? { format } : {}) }
    })
  })
).pipe(Command.withDescription("Validate an extension manifest, contributions, and artifact hash"))

const extensionCandidate = Command.make(
  "candidate",
  { path: optStringFlag("path", "Extension directory or manifest file") },
  Effect.fn("cli.extension.candidate")(function*(opts) {
    const ctx = yield* readCliContext
    const dirPath = yield* requireString(opts.path, ctx.inputData, "path", "--path")
    yield* executeCapability({ capability: "extension.candidate.create", payload: { path: dirPath } })
  })
).pipe(Command.withDescription("Copy an extension into the creator staging workspace"))

const extensionStage = Command.make(
  "stage",
  {
    idArg: optStringArg("staging-id", "Staging ID"),
    stagingId: optStringFlag("staging-id", "Staging ID")
  },
  Effect.fn("cli.extension.stage")(function*(opts) {
    const ctx = yield* readCliContext
    const stagingId = yield* requireString(opts.stagingId, ctx.inputData, "stagingId", "--staging-id", opts.idArg)
    yield* executeCapability({ capability: "extension.stage", payload: { stagingId } })
  })
).pipe(Command.withDescription("Validate and stage an extension candidate"))

const extensionPropose = Command.make(
  "propose",
  {
    idArg: optStringArg("staging-id", "Staging ID"),
    stagingId: optStringFlag("staging-id", "Staging ID")
  },
  Effect.fn("cli.extension.propose")(function*(opts) {
    const ctx = yield* readCliContext
    const stagingId = yield* requireString(opts.stagingId, ctx.inputData, "stagingId", "--staging-id", opts.idArg)
    yield* executeCapability({ capability: "extension.propose", payload: { stagingId } })
  })
).pipe(Command.withDescription("Propose installation of a staged extension for owner approval"))

const extensionInstall = Command.make(
  "install",
  {
    stagingId: optStringFlag("staging-id", "Staging ID"),
    approvalId: optStringFlag("approval-id", "Approval ID"),
    activate: Flag.Boolean("activate").pipe(Flag.withDescription("Activate after install"), Flag.optional)
  },
  Effect.fn("cli.extension.install")(function*(opts) {
    const ctx = yield* readCliContext
    const stagingId = yield* requireString(opts.stagingId, ctx.inputData, "stagingId", "--staging-id")
    const approvalId = yield* requireString(opts.approvalId, ctx.inputData, "approvalId", "--approval-id")
    yield* executeCapability({
      capability: "extension.install",
      payload: { stagingId, approvalId, activate: pickBoolean(opts.activate, ctx.inputData, "activate", true) }
    })
  })
).pipe(Command.withDescription("Install an approved staged extension version"))

const makeExtensionToggle = (active: boolean) =>
  Command.make(
    active ? "enable" : "disable",
    {
      idArg: optStringArg("extension-id", "Extension ID"),
      extensionId: optStringFlag("extension-id", "Extension ID")
    },
    Effect.fn(active ? "cli.extension.enable" : "cli.extension.disable")(function*(opts) {
      const ctx = yield* readCliContext
      const extensionId = yield* requireString(opts.extensionId, ctx.inputData, "extensionId", "--extension-id", opts.idArg)
      yield* executeCapability({
        capability: active ? "extension.enable" : "extension.disable",
        payload: { extensionId }
      })
    })
  ).pipe(Command.withDescription(active ? "Enable an extension" : "Disable an extension (preserves data)"))

const extensionRollback = Command.make(
  "rollback",
  {
    extensionId: optStringFlag("extension-id", "Extension ID"),
    version: optStringFlag("version", "Target version")
  },
  Effect.fn("cli.extension.rollback")(function*(opts) {
    const ctx = yield* readCliContext
    const extensionId = yield* requireString(opts.extensionId, ctx.inputData, "extensionId", "--extension-id")
    const version = yield* requireString(opts.version, ctx.inputData, "version", "--version")
    yield* executeCapability({ capability: "extension.rollback", payload: { extensionId, version } })
  })
).pipe(Command.withDescription("Roll an extension back to a previous version"))

const extensionCmd = Command.make("extension").pipe(
  Command.withDescription("Manage composable extensions and the creator lifecycle"),
  Command.withSubcommands([
    extensionList,
    extensionInspect,
    extensionValidate,
    extensionCandidate,
    extensionStage,
    extensionPropose,
    extensionInstall,
    makeExtensionToggle(true),
    makeExtensionToggle(false),
    extensionRollback
  ])
)

// ---------------------------------------------------------------------------
// practice (Stage 13)
// ---------------------------------------------------------------------------

const practicePlan = Command.make(
  "plan",
  { description: optStringFlag("description", "Natural-language practice description") },
  Effect.fn("cli.practice.plan")(function*(opts) {
    const ctx = yield* readCliContext
    const description = yield* requireString(opts.description, ctx.inputData, "description", "--description")
    yield* executeCapability({ capability: "practice.plan", payload: { description } })
  })
).pipe(Command.withDescription("Generate an installation plan from a practice description"))

const practiceInstall = Command.make(
  "install",
  {
    planFile: optStringFlag("plan-file", "Path to a saved practice plan JSON"),
    planJson: optStringFlag("plan-json", "Inline practice plan JSON"),
    approvalId: optStringFlag("approval-id", "Approval ID")
  },
  Effect.fn("cli.practice.install")(function*(opts) {
    const ctx = yield* readCliContext
    const approvalId = yield* requireString(opts.approvalId, ctx.inputData, "approvalId", "--approval-id")
    const inline = pickString(opts.planJson, ctx.inputData, "planJson")
    const filePath = pickString(opts.planFile, ctx.inputData, "planFile")
    const planJson =
      inline ??
      (filePath !== undefined
        ? yield* Effect.try({
            try: () => fs.readFileSync(filePath, "utf8"),
            catch: (err) =>
              new ValidationFailed({
                field: "planFile",
                reason: err instanceof Error ? err.message : String(err)
              })
          })
        : undefined)
    if (planJson === undefined) {
      return yield* new ValidationFailed({
        field: "planJson",
        reason: "Provide --plan-file or --plan-json"
      })
    }
    yield* executeCapability({ capability: "practice.install", payload: { planJson, approvalId } })
  })
).pipe(Command.withDescription("Install an approved practice configuration plan"))

const practiceCmd = Command.make("practice").pipe(
  Command.withDescription("Configure a practice from a natural-language description"),
  Command.withSubcommands([practicePlan, practiceInstall])
)

// ---------------------------------------------------------------------------
// field (Stage 14 custom fields)
// ---------------------------------------------------------------------------

const fieldList = Command.make(
  "list",
  { entityKind: optStringFlag("entity-kind", "Entity kind (matter, client, party, document, ...)") },
  Effect.fn("cli.field.list")(function*(opts) {
    const ctx = yield* readCliContext
    const entityKind = pickString(opts.entityKind, ctx.inputData, "entityKind")
    yield* executeCapability({
      capability: "customField.list",
      payload: entityKind !== undefined ? { entityKind } : {}
    })
  })
).pipe(Command.withDescription("List custom field definitions"))

const fieldDefine = Command.make(
  "define",
  { file: optStringFlag("file", "JSON file containing a field definition") },
  Effect.fn("cli.field.define")(function*(opts) {
    const ctx = yield* readCliContext
    const filePath = pickString(opts.file, ctx.inputData, "file")
    const payload =
      filePath !== undefined
        ? yield* Effect.try({
            try: () => JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown,
            catch: (err) =>
              new ValidationFailed({
                field: "file",
                reason: err instanceof Error ? err.message : String(err)
              })
          })
        : ctx.inputData
    yield* executeCapability({ capability: "customField.define", payload })
  })
).pipe(Command.withDescription("Define a typed custom field (owner only)"))

const fieldValues = Command.make(
  "values",
  {
    entityKind: optStringFlag("entity-kind", "Entity kind"),
    entityId: optStringFlag("entity-id", "Entity ID")
  },
  Effect.fn("cli.field.values")(function*(opts) {
    const ctx = yield* readCliContext
    const entityKind = yield* requireString(opts.entityKind, ctx.inputData, "entityKind", "--entity-kind")
    const entityId = yield* requireString(opts.entityId, ctx.inputData, "entityId", "--entity-id")
    yield* executeCapability({ capability: "customField.getValues", payload: { entityKind, entityId } })
  })
).pipe(Command.withDescription("Read custom field values for an entity"))

const fieldSet = Command.make(
  "set",
  {
    definitionId: optStringFlag("definition-id", "Definition ID"),
    entityKind: optStringFlag("entity-kind", "Entity kind"),
    entityId: optStringFlag("entity-id", "Entity ID"),
    value: optStringFlag("value", "JSON value"),
    approvalId: optStringFlag("approval-id", "Optional approval ID")
  },
  Effect.fn("cli.field.set")(function*(opts) {
    const ctx = yield* readCliContext
    const definitionId = yield* requireString(opts.definitionId, ctx.inputData, "definitionId", "--definition-id")
    const entityKind = yield* requireString(opts.entityKind, ctx.inputData, "entityKind", "--entity-kind")
    const entityId = yield* requireString(opts.entityId, ctx.inputData, "entityId", "--entity-id")
    const rawValue = yield* requireString(opts.value, ctx.inputData, "value", "--value")
    const value = yield* Effect.try({
      try: () => JSON.parse(rawValue) as unknown,
      catch: () => new ValidationFailed({ field: "value", reason: "value must be valid JSON" })
    })
    const approvalId = pickString(opts.approvalId, ctx.inputData, "approvalId")
    yield* executeCapability({
      capability: "customField.setValue",
      payload: {
        definitionId,
        entityKind,
        entityId,
        value,
        ...(approvalId !== undefined ? { approvalId } : {})
      }
    })
  })
).pipe(Command.withDescription("Set a custom field value (validated, permission-aware)"))

const fieldSuggest = Command.make(
  "suggest",
  { file: optStringFlag("file", "JSON file containing {payload, rationale}") },
  Effect.fn("cli.field.suggest")(function*(opts) {
    const ctx = yield* readCliContext
    const filePath = pickString(opts.file, ctx.inputData, "file")
    const payload =
      filePath !== undefined
        ? yield* Effect.try({
            try: () => JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>,
            catch: (err) =>
              new ValidationFailed({
                field: "file",
                reason: err instanceof Error ? err.message : String(err)
              })
          })
        : ctx.inputData
    const rationale = typeof payload.rationale === "string" ? payload.rationale : "Suggested by agent"
    yield* executeCapability({
      capability: "customField.suggestDefinition",
      payload: { payload, rationale }
    })
  })
).pipe(Command.withDescription("Suggest a custom field definition without altering it"))

const fieldSuggestions = Command.make("suggestions", {}, Effect.fn("cli.field.suggestions")(function*() {
  yield* executeCapability({ capability: "customField.suggestions" })
})).pipe(Command.withDescription("List custom field definition suggestions (owner only)"))

const fieldAccept = Command.make(
  "accept-suggestion",
  {
    idArg: optStringArg("definition-id", "Suggestion ID"),
    definitionId: optStringFlag("definition-id", "Suggestion ID")
  },
  Effect.fn("cli.field.acceptSuggestion")(function*(opts) {
    const ctx = yield* readCliContext
    const definitionId = yield* requireString(opts.definitionId, ctx.inputData, "definitionId", "--definition-id", opts.idArg)
    yield* executeCapability({ capability: "customField.acceptSuggestion", payload: { definitionId } })
  })
).pipe(Command.withDescription("Accept a custom field suggestion (owner only)"))

const fieldCmd = Command.make("field").pipe(
  Command.withDescription("Manage the core custom field system"),
  Command.withSubcommands([fieldList, fieldDefine, fieldValues, fieldSet, fieldSuggest, fieldSuggestions, fieldAccept])
)

// ---------------------------------------------------------------------------
// matter-type & practice-area
// ---------------------------------------------------------------------------

const matterTypeList = Command.make("list", {}, Effect.fn("cli.matterType.list")(function*() {
  yield* executeCapability({ capability: "matterType.list" })
})).pipe(Command.withDescription("List configurable matter types"))

const matterTypeAdd = Command.make(
  "add",
  {
    slug: optStringFlag("slug", "Slug"),
    name: optStringFlag("name", "Display name"),
    description: optStringFlag("description", "Description")
  },
  Effect.fn("cli.matterType.create")(function*(opts) {
    const ctx = yield* readCliContext
    const slug = yield* requireString(opts.slug, ctx.inputData, "slug", "--slug")
    const name = yield* requireString(opts.name, ctx.inputData, "name", "--name")
    const description = pickString(opts.description, ctx.inputData, "description")
    yield* executeCapability({
      capability: "matterType.create",
      payload: { slug, name, ...(description !== undefined ? { description } : {}) }
    })
  })
).pipe(Command.withDescription("Add a matter type without a schema change"))

const matterTypeCmd = Command.make("matter-type").pipe(
  Command.withDescription("Manage configurable matter types"),
  Command.withSubcommands([matterTypeList, matterTypeAdd])
)

const practiceAreaList = Command.make("list", {}, Effect.fn("cli.practiceArea.list")(function*() {
  yield* executeCapability({ capability: "practiceArea.list" })
})).pipe(Command.withDescription("List configurable practice areas"))

const practiceAreaAdd = Command.make(
  "add",
  {
    slug: optStringFlag("slug", "Slug"),
    name: optStringFlag("name", "Display name")
  },
  Effect.fn("cli.practiceArea.create")(function*(opts) {
    const ctx = yield* readCliContext
    const slug = yield* requireString(opts.slug, ctx.inputData, "slug", "--slug")
    const name = yield* requireString(opts.name, ctx.inputData, "name", "--name")
    yield* executeCapability({ capability: "practiceArea.create", payload: { slug, name } })
  })
).pipe(Command.withDescription("Add a practice area without a schema change"))

const practiceAreaCmd = Command.make("practice-area").pipe(
  Command.withDescription("Manage configurable practice areas"),
  Command.withSubcommands([practiceAreaList, practiceAreaAdd])
)

// ---------------------------------------------------------------------------
// dashboard, schedule, memory, review tables, threads, workspace sessions
// ---------------------------------------------------------------------------

const partyCmd = Command.make("party").pipe(
  Command.withDescription("Manage parties and contacts"),
  Command.withSubcommands([
    inputOnly("add", "party.create", "Create a party or contact record (use --input)"),
    inputOnly("list", "party.list", "List parties, optionally filtered by matter"),
    inputOnly("link", "party.linkToMatter", "Link a party to a matter with a role")
  ])
)

const knowledgeCmd = Command.make("knowledge").pipe(
  Command.withDescription("Index and query matter knowledge"),
  Command.withSubcommands([
    inputOnly("index", "knowledge.indexDocument", "Index a document for retrieval"),
    inputOnly("query", "knowledge.query", "Query indexed matter knowledge"),
    inputOnly("remove", "knowledge.removeDocument", "Remove a document from the knowledge index"),
    inputOnly("status", "knowledge.status", "Show index status")
  ])
)

const authorityCmd = Command.make("authority").pipe(
  Command.withDescription("Record, resolve, and compare legal authorities"),
  Command.withSubcommands([
    inputOnly("record", "authority.record", "Record a legal authority"),
    inputOnly("list", "authority.list", "List recorded authorities"),
    inputOnly("resolve", "authority.resolveCitation", "Resolve a citation to a recorded authority"),
    inputOnly("compare", "authority.compare", "Compare two authorities")
  ])
)

const contextPolicyCmd = Command.make("policy").pipe(
  Command.withDescription("Manage firm context policies"),
  Command.withSubcommands([inputOnly("set", "context.setFirmPolicy", "Create or update a firm context policy")])
)

const contextProfileCmd = Command.make("profile").pipe(
  Command.withDescription("Manage lawyer context profiles"),
  Command.withSubcommands([inputOnly("set", "context.setLawyerProfile", "Set a lawyer context profile")])
)

const contextCmd = Command.make("context").pipe(
  Command.withDescription("Assemble matter context and manage firm and lawyer context defaults"),
  Command.withSubcommands([
    inputOnly("assemble", "context.assemble", "Assemble context and tool loadout inputs for the actor"),
    contextPolicyCmd,
    contextProfileCmd
  ])
)

const callCmd = Command.make(
  "call",
  {
    capabilityArg: optStringArg("capability", "Capability name or CLI alias"),
    capability: optStringFlag("capability", "Capability name or CLI alias"),
    payload: optStringFlag("payload", "JSON payload")
  },
  Effect.fn("cli.call")(function*(opts) {
    yield* runCapabilityCommand(opts.capability, opts.capabilityArg, opts.payload)
  })
).pipe(Command.withDescription("Execute any catalogued capability by name (guaranteed CLI alias)"))

const dashboardCmd = Command.make("dashboard", {}, Effect.fn("cli.dashboard")(function*() {
  yield* executeCapability({ capability: "dashboard.summary" })
})).pipe(Command.withDescription("Show authoritative Home dashboard counts"))

const scheduleCmd = Command.make("schedule").pipe(
  Command.withDescription("Manage shared scheduling and extension-defined event types"),
  Command.withSubcommands([
    inputOnly("list", "schedule.list", "List scheduled events (use --input for filters)"),
    inputOnly("agenda", "schedule.agenda", "Unified agenda of events, hearings, and task due dates"),
    inputOnly("add", "schedule.create", "Create a hearing, meeting, appointment, deadline, or extension event"),
    inputOnly("cancel", "schedule.cancel", "Cancel a scheduled event")
  ])
)

const memoryCmd = Command.make("memory").pipe(
  Command.withDescription("Structured, provenance-aware matter and firm memory"),
  Command.withSubcommands([
    inputOnly("list", "memory.list", "List memory entries"),
    inputOnly("propose", "memory.propose", "Propose a memory entry"),
    inputOnly("promote", "memory.promote", "Promote a memory entry (approval required for agents)")
  ])
)

const reviewTableCmd = Command.make("review-table").pipe(
  Command.withDescription("Shared Review Tables for litigation, contracts, due diligence, and research"),
  Command.withSubcommands([
    inputOnly("list", "reviewTable.list", "List review tables"),
    inputOnly("get", "reviewTable.get", "Get a review table with rows"),
    inputOnly("create", "reviewTable.create", "Create a review table"),
    inputOnly("add-row", "reviewTable.addRow", "Add a row with source provenance"),
    inputOnly("update-row", "reviewTable.updateRow", "Update row cells, status, assignment, or comments"),
    inputOnly("approve", "reviewTable.approve", "Approve a review table (owner only)")
  ])
)

const threadCmd = Command.make("thread").pipe(
  Command.withDescription("Global, matter, and multi-matter threads"),
  Command.withSubcommands([
    inputOnly("list", "thread.list", "List threads"),
    inputOnly("get", "thread.get", "Get a thread"),
    inputOnly("create", "thread.create", "Create a thread with purpose and scope"),
    inputOnly("link-matter", "thread.linkMatter", "Link a thread to a matter after confirmation"),
    inputOnly("summarize", "thread.updateSummary", "Store a controlled thread summary")
  ])
)

const workspaceSessionCmd = Command.make("workspace-session").pipe(
  Command.withDescription("Restorable workspace sessions"),
  Command.withSubcommands([
    inputOnly("list", "workspaceSession.list", "List workspace sessions"),
    inputOnly("get", "workspaceSession.get", "Get a workspace session"),
    inputOnly("create", "workspaceSession.create", "Create a workspace session"),
    inputOnly("update", "workspaceSession.update", "Persist view/tabs/browser/editor state"),
    inputOnly("close", "workspaceSession.close", "Close a workspace session")
  ])
)

const verificationCmd = Command.make("verification").pipe(
  Command.withDescription("Matter verification records, evidence, and human-owner decisions"),
  Command.withSubcommands([
    inputOnly("request", "verification.request", "Request verification for a claim or artifact"),
    inputOnly("submit-evidence", "verification.submitEvidence", "Submit hash-validated verification evidence"),
    inputOnly("decide", "verification.decide", "Decide an in-review verification record (owner only)"),
    inputOnly("list", "verification.list", "List verification records"),
    inputOnly("get", "verification.get", "Get a verification record with evidence and checks")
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
    approvalCmd,
    jobsCmd,
    capabilitiesCmd,
    callCmd,
    agentCmd,
    providerCmd,
    extensionCmd,
    practiceCmd,
    fieldCmd,
    matterTypeCmd,
    practiceAreaCmd,
    dashboardCmd,
    partyCmd,
    knowledgeCmd,
    authorityCmd,
    contextCmd,
    scheduleCmd,
    memoryCmd,
    reviewTableCmd,
    threadCmd,
    workspaceSessionCmd,
    verificationCmd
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
