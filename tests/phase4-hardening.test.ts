import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import {
  canViewCustomField,
  customFieldEditDecision
} from "../src/domain/customFieldPermissions.ts"
import { isUncPath, isUnsafeWorkspaceRoot } from "../src/domain/workspacePath.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { ThreadService } from "../src/features/threads/public.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"

describe("workspace path safety", () => {
  const installRoot = path.resolve(process.cwd(), "install-root")
  const outsideRoot = path.resolve(installRoot, "..", "firm-data")

  it("rejects UNC paths and the install tree", () => {
    expect(isUncPath("\\\\server\\share\\mvryks")).toBe(true)
    expect(isUncPath("//server/share/mvryks")).toBe(true)
    expect(isUncPath("C:/firm-data")).toBe(false)
    expect(isUnsafeWorkspaceRoot(path.join(installRoot, "Matters"), installRoot)).toBe(true)
    expect(isUnsafeWorkspaceRoot(installRoot, installRoot)).toBe(true)
    expect(isUnsafeWorkspaceRoot(outsideRoot, installRoot)).toBe(false)
    expect(isUnsafeWorkspaceRoot(path.parse(installRoot).root, installRoot)).toBe(true)
  })
})

describe("custom field permissions", () => {
  const field = { visibility: "owner", editPermission: "agents_with_approval" } as const

  it("never exposes owner-only visibility to agents", () => {
    expect(canViewCustomField({ role: "owner", performerKind: "human" }, field)).toBe(true)
    expect(canViewCustomField({ role: "owner", performerKind: "agent" }, field)).toBe(false)
    expect(canViewCustomField({ role: "staff", performerKind: "human" }, field)).toBe(false)
  })

  it("requires approval for agents and denies owner_and_staff to agents", () => {
    expect(
      customFieldEditDecision({ role: "staff", performerKind: "agent" }, field)
    ).toBe("approval")
    expect(
      customFieldEditDecision(
        { role: "staff", performerKind: "agent" },
        { visibility: "all", editPermission: "owner_and_staff" }
      )
    ).toBe("deny")
    expect(
      customFieldEditDecision(
        { role: "staff", performerKind: "agent" },
        { visibility: "all", editPermission: "owner_and_staff", approvalRequired: true }
      )
    ).toBe("approval")
    expect(
      customFieldEditDecision(
        { role: "staff", performerKind: "human" },
        { visibility: "all", editPermission: "owner_and_staff" }
      )
    ).toBe("allow")
  })
})

describe("thread matter join table", () => {
  it.effect("filters and authorizes threads through thread_matters", () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-phase4-"))
    const dbPath = path.join(baseDir, "mvryks.db")
    const rootPath = path.join(baseDir, "firm-root")
    const layer = makeCoreAppLayer(dbPath)

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const threads = yield* ThreadService

      yield* workspace.initWorkspace({
        firmName: "Phase 4 Chambers",
        rootPath,
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner")
      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const staff = yield* actors.resolveActor("asha")

      const alpha = yield* matters.openMatter(owner, { title: "Alpha" })
      const beta = yield* matters.openMatter(owner, { title: "Beta" })
      yield* matters.assignStaff(owner, alpha.id, "asha")
      yield* matters.assignStaff(owner, beta.id, "asha")

      const alphaThread = yield* threads.create(owner, {
        title: "Alpha thread",
        purpose: "general",
        scope: "single_matter",
        matterIds: [alpha.id]
      })
      const betaThread = yield* threads.create(owner, {
        title: "Beta thread",
        purpose: "general",
        scope: "single_matter",
        matterIds: [beta.id]
      })

      const alphaList = yield* threads.list(staff, { matterId: alpha.id })
      const betaList = yield* threads.list(staff, { matterId: beta.id })
      expect(alphaList.map((thread) => thread.id)).toEqual([alphaThread.id])
      expect(betaList.map((thread) => thread.id)).toEqual([betaThread.id])
      expect(yield* threads.get(staff, alphaThread.id)).toMatchObject({ id: alphaThread.id })

      const global = yield* threads.create(owner, {
        title: "Global",
        purpose: "general",
        scope: "global"
      })
      const linked = yield* threads.linkMatter(owner, {
        threadId: global.id,
        matterId: alpha.id,
        confirmed: true
      })
      expect(linked.matterIds).toEqual([alpha.id])
      const linkedList = yield* threads.list(staff, { matterId: alpha.id })
      expect(linkedList.map((thread) => thread.id).sort()).toEqual([alphaThread.id, global.id].sort())
    }).pipe(
      Effect.provide(layer),
      Effect.ensuring(Effect.sync(() => fs.rmSync(baseDir, { recursive: true, force: true })))
    )
  })
})
