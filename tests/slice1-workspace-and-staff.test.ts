import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { runCli } from "../src/cli/main.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s1-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace")
  }
}

describe("Slice 1 — Workspace & Staff", () => {
  it.effect("initializes workspace, enforces foreign keys, and rejects double init", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = makeAppLayer(env.dbPath)

      const result = yield* Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const sql = yield* SqlClient.SqlClient
        const audit = yield* AuditService

        const init = yield* ws.initWorkspace({
          firmName: "Chambers of Rahul",
          rootPath: env.rootPath,
          ownerHandle: "Rahul",
          ownerDisplayName: "Rahul Khatri",
          ownerEmail: "rahul@example.com"
        })

        const fkRows = yield* sql<{ readonly foreign_keys: number }>`PRAGMA foreign_keys`
        const events = yield* audit.listRecent(10)
        const doubleInitErr = yield* Effect.flip(
          ws.initWorkspace({
            firmName: "Other",
            rootPath: env.rootPath,
            ownerHandle: "other",
            ownerDisplayName: "Other"
          })
        )

        return { init, fkRows, events, doubleInitErr }
      }).pipe(Effect.provide(layer))

      expect(result.init.workspace.firmName).toBe("Chambers of Rahul")
      expect(result.init.owner.handle).toBe("rahul")
      expect(result.init.owner.role).toBe("owner")
      expect(fs.existsSync(path.join(env.rootPath, "Matters"))).toBe(true)
      expect(result.fkRows[0]?.foreign_keys).toBe(1)
      expect(result.events.some((e) => e.action === "workspace.initialized")).toBe(true)
      expect(result.doubleInitErr._tag).toBe("ValidationFailed")
    }))

  it.effect("enforces owner-only staff management and active actor resolution", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = makeAppLayer(env.dbPath)

      const out = yield* Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const actors = yield* ActorService

        yield* ws.initWorkspace({
          firmName: "Khatri Law",
          rootPath: env.rootPath,
          ownerHandle: "owner1",
          ownerDisplayName: "Lead Counsel"
        })

        const ownerActor = yield* actors.resolveActor("owner1", "human")
        const staff1 = yield* actors.createStaffUser(ownerActor, {
          handle: "asha",
          displayName: "Asha Associate",
          email: "asha@example.com"
        })
        const staffActor = yield* actors.resolveActor("asha", "human")

        const staffDeniedCreate = yield* Effect.flip(
          actors.createStaffUser(staffActor, {
            handle: "rogue",
            displayName: "Rogue"
          })
        )

        const ownerDeactivateSelf = yield* Effect.flip(
          actors.setUserActive(ownerActor, ownerActor.userId, false)
        )

        const deactivated = yield* actors.setUserActive(ownerActor, staff1.id, false)
        const inactiveResolveErr = yield* Effect.flip(actors.resolveActor("asha", "human"))
        const users = yield* actors.listUsers(ownerActor)

        return {
          staff1,
          staffDeniedCreate,
          ownerDeactivateSelf,
          deactivated,
          inactiveResolveErr,
          users
        }
      }).pipe(Effect.provide(layer))

      expect(out.staff1.role).toBe("staff")
      expect(out.staffDeniedCreate._tag).toBe("Unauthorized")
      expect(out.ownerDeactivateSelf._tag).toBe("ValidationFailed")
      expect(out.deactivated.active).toBe(false)
      expect(out.inactiveResolveErr._tag).toBe("Unauthorized")
      expect(out.users).toHaveLength(2)
    }))

  it.effect("executes workspace and staff CLI commands end-to-end", () =>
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
        "ownercli",
        "--owner-name",
        "Owner CLI"
      ])

      yield* runCli([
        "staff",
        "add",
        "--db",
        env.dbPath,
        "--actor",
        "ownercli",
        "--handle",
        "paralegal1",
        "--name",
        "Paralegal One"
      ])

      const layer = makeAppLayer(env.dbPath)
      const users = yield* Effect.gen(function*() {
        const actors = yield* ActorService
        const owner = yield* actors.resolveActor("ownercli")
        return yield* actors.listUsers(owner)
      }).pipe(Effect.provide(layer))

      expect(users.map((u) => u.handle)).toEqual(["ownercli", "paralegal1"])
    }))
})
