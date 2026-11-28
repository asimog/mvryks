import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { Command, Flag } from "effect/cli"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as os from "node:os"
import * as path from "node:path"
import * as fs from "node:fs"
import { ActorService } from "../services/ActorService.ts"
import { makeAppLayer } from "../services/AppLayer.ts"
import { ClientService } from "../services/ClientService.ts"
import { DocumentService } from "../services/DocumentService.ts"
import { HearingService } from "../services/HearingService.ts"
import { MatterService } from "../services/MatterService.ts"
import { NoteService } from "../services/NoteService.ts"
import { TaskService } from "../services/TaskService.ts"
import { WorkspaceService } from "../services/WorkspaceService.ts"

export const defaultDbPath = (): string =>
  process.env.MVRYKS_DB || path.join(os.homedir(), ".mvryks", "mvryks.db")

const dbFlag = Flag.String("db").pipe(
  Flag.withDescription("Path to local mvryks SQLite database"),
  Flag.optional
)

const resolveDb = (dbOpt: Option.Option<string>): string => {
  const target = Option.getOrElse(dbOpt, defaultDbPath)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  return target
}

const workspaceInit = Command.make(
  "init",
  {
    db: dbFlag,
    firm: Flag.String("firm").pipe(Flag.withDescription("Firm or practice name")),
    root: Flag.String("root").pipe(Flag.withDescription("Shared workspace root folder path")),
    ownerHandle: Flag.String("owner-handle").pipe(Flag.withDescription("Owner handle (e.g. rahul)")),
    ownerName: Flag.String("owner-name").pipe(Flag.withDescription("Owner display name")),
    ownerEmail: Flag.String("owner-email").pipe(Flag.withDescription("Owner email"), Flag.optional)
  },
  Effect.fn("cli.workspace.init")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const result = yield* Effect.gen(function*() {
      const ws = yield* WorkspaceService
      return yield* ws.initWorkspace({
        firmName: opts.firm,
        rootPath: opts.root,
        ownerHandle: opts.ownerHandle,
        ownerDisplayName: opts.ownerName,
        ...(Option.isSome(opts.ownerEmail) ? { ownerEmail: opts.ownerEmail.value } : {})
      })
    }).pipe(Effect.provide(layer))

    yield* Console.log(JSON.stringify(result, null, 2))
  })
).pipe(Command.withDescription("Initialize a new mvryks workspace and owner identity"))

const workspaceStatus = Command.make(
  "status",
  { db: dbFlag },
  Effect.fn("cli.workspace.status")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const ws = yield* WorkspaceService.use((s) => s.getWorkspace).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(ws, null, 2))
  })
).pipe(Command.withDescription("Show workspace metadata"))

const workspaceCmd = Command.make("workspace").pipe(
  Command.withDescription("Manage the local mvryks workspace"),
  Command.withSubcommands([workspaceInit, workspaceStatus])
)

const staffAdd = Command.make(
  "add",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting owner handle or ID")),
    handle: Flag.String("handle").pipe(Flag.withDescription("New staff handle")),
    name: Flag.String("name").pipe(Flag.withDescription("Staff display name")),
    email: Flag.String("email").pipe(Flag.withDescription("Staff email"), Flag.optional)
  },
  Effect.fn("cli.staff.add")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const user = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* actors.createStaffUser(actor, {
        handle: opts.handle,
        displayName: opts.name,
        ...(Option.isSome(opts.email) ? { email: opts.email.value } : {})
      })
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(user, null, 2))
  })
).pipe(Command.withDescription("Add a staff user (owner only)"))

const staffList = Command.make(
  "list",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting user handle or ID"))
  },
  Effect.fn("cli.staff.list")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const users = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* actors.listUsers(actor)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(users, null, 2))
  })
).pipe(Command.withDescription("List workspace users"))

const staffDeactivate = Command.make(
  "deactivate",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting owner handle or ID")),
    userId: Flag.String("user-id").pipe(Flag.withDescription("Staff user ID or handle"))
  },
  Effect.fn("cli.staff.deactivate")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const user = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* actors.setUserActive(actor, opts.userId, false)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(user, null, 2))
  })
).pipe(Command.withDescription("Deactivate a staff user (owner only)"))

const staffCmd = Command.make("staff").pipe(
  Command.withDescription("Manage staff identities"),
  Command.withSubcommands([staffAdd, staffList, staffDeactivate])
)

const clientCreate = Command.make(
  "create",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting user handle or ID")),
    name: Flag.String("name").pipe(Flag.withDescription("Client full name or organisation")),
    kind: Flag.Literals("kind", ["person", "organisation"]).pipe(
      Flag.withDescription("Contact kind"),
      Flag.withDefault("person" as const)
    ),
    email: Flag.String("email").pipe(Flag.withDescription("Client email"), Flag.optional),
    phone: Flag.String("phone").pipe(Flag.withDescription("Client phone"), Flag.optional),
    ref: Flag.String("ref").pipe(Flag.withDescription("Client reference code"), Flag.optional)
  },
  Effect.fn("cli.client.create")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const client = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const clients = yield* ClientService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* clients.createClient(actor, {
        kind: opts.kind,
        name: opts.name,
        ...(Option.isSome(opts.email) ? { email: opts.email.value } : {}),
        ...(Option.isSome(opts.phone) ? { phone: opts.phone.value } : {}),
        ...(Option.isSome(opts.ref) ? { referenceCode: opts.ref.value } : {})
      })
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(client, null, 2))
  })
).pipe(Command.withDescription("Create a contact and client record"))

const clientList = Command.make(
  "list",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting user handle or ID"))
  },
  Effect.fn("cli.client.list")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const items = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const clients = yield* ClientService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* clients.listClients(actor)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(items, null, 2))
  })
).pipe(Command.withDescription("List clients"))

const clientCmd = Command.make("client").pipe(
  Command.withDescription("Manage clients and contacts"),
  Command.withSubcommands([clientCreate, clientList])
)

const matterOpen = Command.make(
  "open",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting user handle or ID")),
    title: Flag.String("title").pipe(Flag.withDescription("Matter title")),
    clientId: Flag.String("client-id").pipe(Flag.withDescription("Optional client ID"), Flag.optional),
    summary: Flag.String("summary").pipe(Flag.withDescription("Initial Matter summary"), Flag.optional)
  },
  Effect.fn("cli.matter.open")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const matter = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const matters = yield* MatterService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* matters.openMatter(actor, {
        title: opts.title,
        ...(Option.isSome(opts.clientId) ? { clientId: opts.clientId.value } : {}),
        ...(Option.isSome(opts.summary) ? { summary: opts.summary.value } : {})
      })
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(matter, null, 2))
  })
).pipe(Command.withDescription("Open a new Matter"))

const matterList = Command.make(
  "list",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting user handle or ID"))
  },
  Effect.fn("cli.matter.list")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const items = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const matters = yield* MatterService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* matters.listMatters(actor)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(items, null, 2))
  })
).pipe(Command.withDescription("List Matters visible to actor"))

const matterAssign = Command.make(
  "assign",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting owner handle or ID")),
    matterId: Flag.String("matter-id").pipe(Flag.withDescription("Matter ID or slug")),
    user: Flag.String("user").pipe(Flag.withDescription("Staff user ID or handle"))
  },
  Effect.fn("cli.matter.assign")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const assignment = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const matters = yield* MatterService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* matters.assignStaff(actor, opts.matterId, opts.user)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(assignment, null, 2))
  })
).pipe(Command.withDescription("Assign staff to a Matter (owner only)"))

const matterClose = Command.make(
  "close",
  {
    db: dbFlag,
    actor: Flag.String("actor").pipe(Flag.withDescription("Acting owner handle or ID")),
    matterId: Flag.String("matter-id").pipe(Flag.withDescription("Matter ID or slug")),
    disposition: Flag.String("disposition").pipe(Flag.withDescription("Close disposition"), Flag.optional)
  },
  Effect.fn("cli.matter.close")(function*(opts) {
    const dbFile = resolveDb(opts.db)
    const layer = makeAppLayer(dbFile)
    const matter = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const matters = yield* MatterService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* matters.closeMatter(
        actor,
        opts.matterId,
        Option.isSome(opts.disposition) ? opts.disposition.value : undefined
      )
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(matter, null, 2))
  })
).pipe(Command.withDescription("Close a Matter (owner only)"))

const matterCmd = Command.make("matter").pipe(
  Command.withDescription("Manage legal Matters"),
  Command.withSubcommands([matterOpen, matterList, matterAssign, matterClose])
)

const noteAdd = Command.make(
  "add",
  {
    db: dbFlag,
    actor: Flag.String("actor"),
    matterId: Flag.String("matter-id"),
    title: Flag.String("title"),
    body: Flag.String("body")
  },
  Effect.fn("cli.note.add")(function*(opts) {
    const layer = makeAppLayer(resolveDb(opts.db))
    const note = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const notes = yield* NoteService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* notes.addNote(actor, { matterId: opts.matterId, title: opts.title, body: opts.body })
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(note, null, 2))
  })
).pipe(Command.withDescription("Add a note to a Matter"))

const noteList = Command.make(
  "list",
  {
    db: dbFlag,
    actor: Flag.String("actor"),
    matterId: Flag.String("matter-id")
  },
  Effect.fn("cli.note.list")(function*(opts) {
    const layer = makeAppLayer(resolveDb(opts.db))
    const items = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const notes = yield* NoteService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* notes.listNotes(actor, opts.matterId)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(items, null, 2))
  })
).pipe(Command.withDescription("List Matter notes"))

const noteCmd = Command.make("note").pipe(
  Command.withDescription("Manage Matter notes"),
  Command.withSubcommands([noteAdd, noteList])
)

const taskAssign = Command.make(
  "assign",
  {
    db: dbFlag,
    actor: Flag.String("actor"),
    matterId: Flag.String("matter-id"),
    title: Flag.String("title"),
    assignee: Flag.String("assignee").pipe(Flag.optional),
    dueAt: Flag.String("due-at").pipe(Flag.optional)
  },
  Effect.fn("cli.task.assign")(function*(opts) {
    const layer = makeAppLayer(resolveDb(opts.db))
    const task = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const tasks = yield* TaskService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* tasks.assignTask(actor, {
        matterId: opts.matterId,
        title: opts.title,
        ...(Option.isSome(opts.assignee) ? { assigneeIdOrHandle: opts.assignee.value } : {}),
        ...(Option.isSome(opts.dueAt) ? { dueAt: opts.dueAt.value } : {})
      })
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(task, null, 2))
  })
).pipe(Command.withDescription("Assign a Matter task"))

const taskCmd = Command.make("task").pipe(
  Command.withDescription("Manage Matter tasks"),
  Command.withSubcommands([taskAssign])
)

const hearingAdd = Command.make(
  "add",
  {
    db: dbFlag,
    actor: Flag.String("actor"),
    matterId: Flag.String("matter-id"),
    forum: Flag.String("forum"),
    scheduledAt: Flag.String("scheduled-at"),
    purpose: Flag.String("purpose"),
    caseNumber: Flag.String("case-number").pipe(Flag.optional)
  },
  Effect.fn("cli.hearing.add")(function*(opts) {
    const layer = makeAppLayer(resolveDb(opts.db))
    const hearing = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const hearings = yield* HearingService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* hearings.upsertHearing(actor, {
        matterId: opts.matterId,
        forum: opts.forum,
        scheduledAt: opts.scheduledAt,
        purpose: opts.purpose,
        ...(Option.isSome(opts.caseNumber) ? { caseNumber: opts.caseNumber.value } : {})
      })
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(hearing, null, 2))
  })
).pipe(Command.withDescription("Schedule a Matter hearing"))

const hearingCmd = Command.make("hearing").pipe(
  Command.withDescription("Manage Matter hearings"),
  Command.withSubcommands([hearingAdd])
)

const calendarUpcoming = Command.make(
  "upcoming",
  {
    db: dbFlag,
    actor: Flag.String("actor")
  },
  Effect.fn("cli.calendar.upcoming")(function*(opts) {
    const layer = makeAppLayer(resolveDb(opts.db))
    const items = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const hearings = yield* HearingService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* hearings.getUpcomingCalendar(actor)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(items, null, 2))
  })
).pipe(Command.withDescription("Show upcoming hearings and task due dates"))

const calendarCmd = Command.make("calendar").pipe(
  Command.withDescription("View derived schedule"),
  Command.withSubcommands([calendarUpcoming])
)

const documentRegister = Command.make(
  "register",
  {
    db: dbFlag,
    actor: Flag.String("actor"),
    matterId: Flag.String("matter-id"),
    relativePath: Flag.String("path"),
    title: Flag.String("title"),
    docType: Flag.String("type").pipe(Flag.withDefault("pleading")),
    source: Flag.String("source").pipe(Flag.optional)
  },
  Effect.fn("cli.document.register")(function*(opts) {
    const layer = makeAppLayer(resolveDb(opts.db))
    const out = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const docs = yield* DocumentService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* docs.registerDocument(actor, {
        matterId: opts.matterId,
        relativePath: opts.relativePath,
        title: opts.title,
        docType: opts.docType,
        ...(Option.isSome(opts.source) ? { sourcePath: opts.source.value } : {})
      })
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(out, null, 2))
  })
).pipe(Command.withDescription("Register or import a document into a Matter"))

const documentSync = Command.make(
  "sync",
  {
    db: dbFlag,
    actor: Flag.String("actor"),
    documentId: Flag.String("document-id")
  },
  Effect.fn("cli.document.sync")(function*(opts) {
    const layer = makeAppLayer(resolveDb(opts.db))
    const ver = yield* Effect.gen(function*() {
      const actors = yield* ActorService
      const docs = yield* DocumentService
      const actor = yield* actors.resolveActor(opts.actor, "human")
      return yield* docs.syncDocumentFromDisk(actor, opts.documentId)
    }).pipe(Effect.provide(layer))
    yield* Console.log(JSON.stringify(ver, null, 2))
  })
).pipe(Command.withDescription("Sync document SHA-256 from disk"))

const documentCmd = Command.make("document").pipe(
  Command.withDescription("Manage local Matter documents and versions"),
  Command.withSubcommands([documentRegister, documentSync])
)

export const mvryksCli = Command.make("mvryks").pipe(
  Command.withDescription("mvryks local-first legal workspace CLI"),
  Command.withSubcommands([
    workspaceCmd,
    staffCmd,
    clientCmd,
    matterCmd,
    noteCmd,
    taskCmd,
    hearingCmd,
    calendarCmd,
    documentCmd
  ])
)

export const runCli = (args: ReadonlyArray<string>) =>
  Command.runWith(mvryksCli, { version: "0.1.0" })(args).pipe(
    Effect.provide(NodeServices.layer)
  )
