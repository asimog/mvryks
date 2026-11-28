import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as McpTest from "effect/ai/McpTest"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { runCli } from "../src/cli/main.ts"
import { MVRYKS_MCP_PROTOCOLS, makeMvryksMcpRegistrations } from "../src/mcp/server.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { HearingService } from "../src/services/HearingService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { NoteService } from "../src/services/NoteService.ts"
import { TaskService } from "../src/services/TaskService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s4-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace")
  }
}

describe("Slice 4 — Notes, Tasks & Hearings", () => {
  it.effect("enforces assignor/owner due-date control and builds derived calendar", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = makeAppLayer(env.dbPath)

      const out = yield* Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const actors = yield* ActorService
        const matters = yield* MatterService
        const notes = yield* NoteService
        const tasks = yield* TaskService
        const hearings = yield* HearingService

        yield* ws.initWorkspace({
          firmName: "Chambers",
          rootPath: env.rootPath,
          ownerHandle: "rahul",
          ownerDisplayName: "Rahul"
        })
        const owner = yield* actors.resolveActor("rahul")
        const asha = yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
        const ashaActor = yield* actors.resolveActor("asha")

        const m1 = yield* matters.openMatter(owner, { title: "Writ Petition 101" })
        const m2 = yield* matters.openMatter(owner, { title: "Unassigned Appeal" })
        yield* matters.assignStaff(owner, m1.id, asha.id)

        const note = yield* notes.addNote(ashaActor, {
          matterId: m1.id,
          title: "Case Prep",
          body: "Review annexures A-C"
        })

        const task = yield* tasks.assignTask(owner, {
          matterId: m1.id,
          title: "File Rejoinder",
          assigneeIdOrHandle: "asha",
          dueAt: "2026-12-10T10:00:00.000Z"
        })

        // Assignee staff can update status, but CANNOT reschedule dueAt
        const updatedStatus = yield* tasks.updateTaskStatus(ashaActor, task.id, "in_progress")
        const deniedReschedule = yield* Effect.flip(
          tasks.rescheduleTask(ashaActor, task.id, "2026-12-20T10:00:00.000Z")
        )
        const ownerRescheduled = yield* tasks.rescheduleTask(owner, task.id, "2026-12-12T10:00:00.000Z")

        yield* hearings.upsertHearing(owner, {
          matterId: m1.id,
          forum: "Delhi High Court",
          caseNumber: "WP(C) 101/2026",
          scheduledAt: "2026-12-08T05:00:00.000Z",
          purpose: "Admission hearing"
        })
        yield* hearings.upsertHearing(owner, {
          matterId: m2.id,
          forum: "Supreme Court",
          scheduledAt: "2026-12-09T05:00:00.000Z",
          purpose: "Secret matter hearing"
        })

        const ashaCalendar = yield* hearings.getUpcomingCalendar(ashaActor)
        const ownerCalendar = yield* hearings.getUpcomingCalendar(owner)
        const todayAsha = yield* tasks.getTodayQueue(ashaActor)

        return {
          note,
          updatedStatus,
          deniedReschedule,
          ownerRescheduled,
          ashaCalendar,
          ownerCalendar,
          todayAsha
        }
      }).pipe(Effect.provide(layer))

      expect(out.note.title).toBe("Case Prep")
      expect(out.updatedStatus.status).toBe("in_progress")
      expect(out.deniedReschedule._tag).toBe("Unauthorized")
      expect(out.ownerRescheduled.dueAt).toBe("2026-12-12T10:00:00.000Z")
      expect(out.ashaCalendar).toHaveLength(2) // 1 hearing + 1 task due in m1
      expect(out.ownerCalendar).toHaveLength(3) // includes m2 hearing
      expect(out.todayAsha).toHaveLength(1)
    }))

  it.effect("exposes note, task, hearing, and calendar tools via MCP and CLI", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()

      yield* runCli([
        "workspace",
        "init",
        "--db",
        env.dbPath,
        "--firm",
        "CLI Practice",
        "--root",
        env.rootPath,
        "--owner-handle",
        "owner1",
        "--owner-name",
        "Owner One"
      ])

      const layer = makeAppLayer(env.dbPath)
      const matter = yield* Effect.gen(function*() {
        const actors = yield* ActorService
        const matters = yield* MatterService
        const owner = yield* actors.resolveActor("owner1")
        return yield* matters.openMatter(owner, { title: "MCP Work Matter" })
      }).pipe(Effect.provide(layer))

      yield* runCli([
        "note",
        "add",
        "--db",
        env.dbPath,
        "--actor",
        "owner1",
        "--matter-id",
        matter.id,
        "--title",
        "CLI Note",
        "--body",
        "Created from CLI"
      ])

      const regs = makeMvryksMcpRegistrations("owner1").pipe(Layer.provide(layer))
      const mcpOut = yield* Effect.gen(function*() {
        const client = yield* McpTest.makeClient(regs, { protocols: MVRYKS_MCP_PROTOCOLS })
        const addedTask = yield* client.callTool({
          name: "task_assign",
          arguments: { matterId: matter.id, title: "Draft Reply", dueAt: "2026-12-15T09:00:00.000Z" }
        })
        const hearing = yield* client.callTool({
          name: "hearing_upsert",
          arguments: {
            matterId: matter.id,
            forum: "NCLT",
            scheduledAt: "2026-12-11T05:30:00.000Z",
            purpose: "Arguments"
          }
        })
        const cal = yield* client.callTool({ name: "calendar_upcoming", arguments: {} })
        return { addedTask, hearing, cal }
      }).pipe(Effect.scoped)

      expect(mcpOut.addedTask.isError).not.toBe(true)
      expect(mcpOut.hearing.isError).not.toBe(true)
      expect(mcpOut.cal.isError).not.toBe(true)
    }))
})
