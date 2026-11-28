import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { runCli } from "../src/cli/main.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { ClientService } from "../src/services/ClientService.ts"
import { MATTER_SUBFOLDERS, MatterService } from "../src/services/MatterService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s2-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace")
  }
}

describe("Slice 2 — Clients, Matters & Assignments", () => {
  it.effect("opens notes-first and client-linked Matters with standard subfolder tree", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = makeAppLayer(env.dbPath)

      const out = yield* Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const actors = yield* ActorService
        const clients = yield* ClientService
        const matters = yield* MatterService

        yield* ws.initWorkspace({
          firmName: "Khatri Chambers",
          rootPath: env.rootPath,
          ownerHandle: "rahul",
          ownerDisplayName: "Rahul"
        })
        const owner = yield* actors.resolveActor("rahul")

        const notesFirst = yield* matters.openMatter(owner, {
          title: "Urgent Injunction Intake",
          summary: "Initial call notes"
        })

        const client = yield* clients.createClient(owner, {
          kind: "organisation",
          name: "Acme Holdings Ltd",
          referenceCode: "ACME-001"
        })
        const clientLinked = yield* matters.openMatter(owner, {
          title: "Acme vs Beta Corp",
          clientId: client.id,
          summary: "Commercial contract dispute"
        })

        const folder = yield* matters.resolveMatterFolder(owner, clientLinked.id)
        const all = yield* matters.listMatters(owner)

        return { notesFirst, client, clientLinked, folder, all }
      }).pipe(Effect.provide(layer))

      expect(out.notesFirst.clientId).toBeNull()
      expect(out.clientLinked.clientId).toBe(out.client.id)
      expect(out.all).toHaveLength(2)
      for (const sub of MATTER_SUBFOLDERS) {
        expect(fs.existsSync(path.join(out.folder, sub))).toBe(true)
      }
    }))

  it.effect("isolates Matter visibility for staff and enforces owner-only assign/close", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = makeAppLayer(env.dbPath)

      const out = yield* Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const actors = yield* ActorService
        const matters = yield* MatterService

        yield* ws.initWorkspace({
          firmName: "Khatri Chambers",
          rootPath: env.rootPath,
          ownerHandle: "rahul",
          ownerDisplayName: "Rahul"
        })
        const owner = yield* actors.resolveActor("rahul")
        const staffA = yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
        const staffB = yield* actors.createStaffUser(owner, { handle: "vikram", displayName: "Vikram" })
        const actorA = yield* actors.resolveActor("asha")
        const actorB = yield* actors.resolveActor("vikram")

        const m1 = yield* matters.openMatter(owner, { title: "Alpha Writ" })
        const m2 = yield* matters.openMatter(owner, { title: "Beta Appeal" })

        yield* matters.assignStaff(owner, m1.id, staffA.id)

        const listA = yield* matters.listMatters(actorA)
        const listB = yield* matters.listMatters(actorB)
        const bDeniedGet = yield* Effect.flip(matters.getMatter(actorB, m1.id))
        const aDeniedAssign = yield* Effect.flip(matters.assignStaff(actorA, m1.id, staffB.id))
        const aDeniedClose = yield* Effect.flip(matters.closeMatter(actorA, m1.id, "Settled"))

        const closed = yield* matters.closeMatter(owner, m1.id, "Disposed")

        return { m1, m2, listA, listB, bDeniedGet, aDeniedAssign, aDeniedClose, closed }
      }).pipe(Effect.provide(layer))

      expect(out.listA.map((m) => m.id)).toEqual([out.m1.id])
      expect(out.listB).toHaveLength(0)
      expect(out.bDeniedGet._tag).toBe("Unauthorized")
      expect(out.aDeniedAssign._tag).toBe("Unauthorized")
      expect(out.aDeniedClose._tag).toBe("Unauthorized")
      expect(out.closed.status).toBe("closed")
      expect(out.closed.closeDisposition).toBe("Disposed")
    }))

  it.effect("supports client and matter CLI commands end-to-end", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()

      yield* runCli([
        "workspace",
        "init",
        "--db",
        env.dbPath,
        "--firm",
        "CLI Firm",
        "--root",
        env.rootPath,
        "--owner-handle",
        "owner1",
        "--owner-name",
        "Owner One"
      ])

      yield* runCli([
        "client",
        "create",
        "--db",
        env.dbPath,
        "--actor",
        "owner1",
        "--name",
        "Neha Verma",
        "--kind",
        "person"
      ])

      yield* runCli([
        "matter",
        "open",
        "--db",
        env.dbPath,
        "--actor",
        "owner1",
        "--title",
        "Verma Arbitration"
      ])

      const layer = makeAppLayer(env.dbPath)
      const matters = yield* Effect.gen(function*() {
        const actors = yield* ActorService
        const m = yield* MatterService
        const owner = yield* actors.resolveActor("owner1")
        return yield* m.listMatters(owner)
      }).pipe(Effect.provide(layer))

      expect(matters).toHaveLength(1)
      expect(matters[0]?.title).toBe("Verma Arbitration")
    }))
})
