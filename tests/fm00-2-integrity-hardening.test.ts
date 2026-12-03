import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { executeCapability } from "../src/capabilities/catalogue.ts"
import { ContextAssembleInputSchema } from "../src/features/context/public.ts"
import { MatterResolveContextInputSchema } from "../src/features/matters/public.ts"
import { DocumentService } from "../src/features/documents/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { ReviewTableService } from "../src/features/review-tables/public.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { KnowledgeService } from "../src/features/knowledge/public.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"

const makeTempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix))

const cleanup = (directory: string) => Effect.sync(() => fs.rmSync(directory, { recursive: true, force: true }))

const forbiddenContextFields = [
  "legalRecords",
  "matterConfig",
  "firmPolicies",
  "lawyerProfile",
  "extensionDefaults",
  "agentSuggestions"
] as const

describe("FM-00.2 merge pinning", () => {
  it.effect("applies pinned source bytes after the source advances and rejects drift", () => {
    const baseDir = makeTempDir("mvryks-fm00-2-merge-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const docs = yield* DocumentService

      yield* workspace.initWorkspace({
        firmName: "Integrity Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      const matter = yield* matters.openMatter(owner, { title: "Merge Matter" })
      const source = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/source.txt",
        title: "Source",
        docType: "note",
        content: "pinned source v1"
      })
      const target = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/target.txt",
        title: "Target",
        docType: "note",
        content: "target base"
      })
      const sourceV1 = source.versions[0]!
      const targetV1 = target.versions[0]!
      const ws = yield* workspace.getWorkspace

      const first = yield* docs.proposeMerge(owner, {
        sourceDocumentId: source.document.id,
        targetDocumentId: target.document.id
      })
      expect(first.status).toBe("proposed")
      expect(first.sourceVersionNo).toBe(1)
      expect(first.sourceSha256).toBe(sourceV1.sha256)
      const firstSnapshot = path.join(ws.rootPath, ".mvryks", "merges", `${first.id}.bin`)
      expect(fs.existsSync(firstSnapshot)).toBe(true)

      yield* docs.commitNewVersion(owner, {
        documentId: source.document.id,
        expectedSha256: sourceV1.sha256,
        newContent: "advanced source v2"
      })

      const applied = yield* docs.applyMerge(owner, {
        mergeId: first.id,
        expectedTargetSha256: targetV1.sha256
      })
      expect(applied.merge.status).toBe("applied")
      expect(applied.merge.sourceVersionNo).toBe(1)
      expect(applied.merge.sourceSha256).toBe(sourceV1.sha256)
      expect(applied.version.versionNo).toBe(2)
      const mergedBytes = yield* docs.readDocumentBytes(owner, target.document.id)
      expect(new TextDecoder().decode(mergedBytes.bytes)).toBe("pinned source v1")
      expect(fs.existsSync(firstSnapshot)).toBe(false)

      const second = yield* docs.proposeMerge(owner, {
        sourceDocumentId: source.document.id,
        targetDocumentId: target.document.id
      })
      const secondSnapshot = path.join(ws.rootPath, ".mvryks", "merges", `${second.id}.bin`)
      yield* docs.commitNewVersion(owner, {
        documentId: target.document.id,
        expectedSha256: applied.version.sha256,
        newContent: "target drifted"
      })
      const driftErr = yield* Effect.flip(
        docs.applyMerge(owner, {
          mergeId: second.id,
          expectedTargetSha256: applied.version.sha256
        })
      )
      expect(driftErr._tag).toBe("FileConflict")
      const mergesAfterDrift = yield* docs.listMerges(owner, { documentId: target.document.id })
      expect(mergesAfterDrift.find((merge) => merge.id === second.id)?.status).toBe("proposed")
      expect(fs.existsSync(secondSnapshot)).toBe(true)

      const third = yield* docs.proposeMerge(owner, {
        sourceDocumentId: source.document.id,
        targetDocumentId: target.document.id
      })
      const thirdSnapshot = path.join(ws.rootPath, ".mvryks", "merges", `${third.id}.bin`)
      const targetBeforeThird = yield* docs.readDocumentBytes(owner, target.document.id)
      fs.writeFileSync(thirdSnapshot, "tampered bytes")
      const tamperErr = yield* Effect.flip(
        docs.applyMerge(owner, {
          mergeId: third.id,
          expectedTargetSha256: targetBeforeThird.latestVersion.sha256
        })
      )
      expect(tamperErr._tag).toBe("FileConflict")
      const mergesAfterTamper = yield* docs.listMerges(owner, { documentId: target.document.id })
      expect(mergesAfterTamper.find((merge) => merge.id === third.id)?.status).toBe("proposed")

      fs.rmSync(thirdSnapshot)
      const missingErr = yield* Effect.flip(
        docs.applyMerge(owner, {
          mergeId: third.id,
          expectedTargetSha256: targetBeforeThird.latestVersion.sha256
        })
      )
      expect(missingErr._tag).toBe("FileConflict")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.2 review table atomicity", () => {
  it.effect("leaves no table when a row insert fails after the table insert", () => {
    const baseDir = makeTempDir("mvryks-fm00-2-review-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const reviewTables = yield* ReviewTableService

      yield* workspace.initWorkspace({
        firmName: "Atomic Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const staff = yield* actors.resolveActor("asha", "human")
      const agent = yield* actors.resolveActor("asha", "agent")
      const matter = yield* matters.openMatter(owner, { title: "Atomic Matter" })
      yield* matters.assignStaff(owner, matter.id, "asha")

      const valid = yield* reviewTables.create(staff, {
        matterId: matter.id,
        title: "Valid Table",
        rows: [{ cells: { finding: "draft" }, provenance: [{ source: "exhibit-a" }] }]
      })
      expect(valid.rows).toHaveLength(1)

      const missingProvenance = yield* Effect.flip(
        reviewTables.create(agent, {
          matterId: matter.id,
          title: "Agent Denied Table",
          rows: [{ cells: { finding: "draft" } }]
        })
      )
      expect(missingProvenance._tag).toBe("ValidationFailed")
      const afterValidation = yield* reviewTables.list(staff, { matterId: matter.id })
      expect(afterValidation.some((table) => table.title === "Agent Denied Table")).toBe(false)

      const circular: Record<string, unknown> = {}
      circular.self = circular
      const rollbackExit = yield* Effect.exit(
        reviewTables.create(staff, {
          matterId: matter.id,
          title: "Rollback Table",
          rows: [{ cells: circular }]
        })
      )
      expect(rollbackExit._tag).toBe("Failure")
      const afterRollback = yield* reviewTables.list(staff, { matterId: matter.id })
      expect(afterRollback.some((table) => table.title === "Rollback Table")).toBe(false)
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.2 knowledge status scope", () => {
  it.effect("excludes unassigned matters for staff and includes all matters for the owner", () => {
    const baseDir = makeTempDir("mvryks-fm00-2-knowledge-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const knowledge = yield* KnowledgeService

      yield* workspace.initWorkspace({
        firmName: "Scoped Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const staff = yield* actors.resolveActor("asha", "human")
      const matterA = yield* matters.openMatter(owner, { title: "Assigned Matter" })
      const matterB = yield* matters.openMatter(owner, { title: "Unassigned Matter" })
      yield* matters.assignStaff(owner, matterA.id, "asha")

      const docA = yield* docs.registerDocument(owner, {
        matterId: matterA.id,
        relativePath: "Notes/assigned.txt",
        title: "Assigned Note",
        docType: "note",
        content: "alpha"
      })
      const docB = yield* docs.registerDocument(owner, {
        matterId: matterB.id,
        relativePath: "Notes/unassigned.txt",
        title: "Unassigned Note",
        docType: "note",
        content: "beta"
      })
      yield* knowledge.indexDocument({ actor: owner, matterId: matterA.id, documentId: docA.document.id })
      yield* knowledge.indexDocument({ actor: owner, matterId: matterB.id, documentId: docB.document.id })

      const staffStatus = yield* knowledge.status({ actor: staff })
      expect(staffStatus.documents).toBe(1)
      expect(staffStatus.chunks).toBe(1)

      const ownerStatus = yield* knowledge.status({ actor: owner })
      expect(ownerStatus.documents).toBe(2)
      expect(ownerStatus.chunks).toBe(2)

      const scopedStatus = yield* knowledge.status({ actor: staff, matterId: matterA.id })
      expect(scopedStatus.documents).toBe(1)
      expect(scopedStatus.chunks).toBe(1)

      const denied = yield* Effect.flip(knowledge.status({ actor: staff, matterId: matterB.id }))
      expect(denied._tag).toBe("Unauthorized")

      const capabilityStatus = (yield* executeCapability("knowledge.status", "asha", {})) as {
        readonly documents: number
        readonly chunks: number
      }
      expect(capabilityStatus.documents).toBe(1)
      expect(capabilityStatus.chunks).toBe(1)
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.2 context input", () => {
  it("pins the context input schemas", () => {
    expect(Object.keys(MatterResolveContextInputSchema.fields)).toEqual(["matterId"])
    expect(Object.keys(ContextAssembleInputSchema.fields)).toEqual(["matterIds", "threadId", "purpose"])
    for (const field of forbiddenContextFields) {
      expect(field in MatterResolveContextInputSchema.fields).toBe(false)
      expect(field in ContextAssembleInputSchema.fields).toBe(false)
    }
  })

  it.effect("ignores caller-supplied authoritative legal tiers", () => {
    const baseDir = makeTempDir("mvryks-fm00-2-context-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService

      yield* workspace.initWorkspace({
        firmName: "Context Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      const matter = yield* matters.openMatter(owner, { title: "Context Matter" })
      yield* matters.setLegalContext(owner, {
        matterId: matter.id,
        jurisdictions: ["IN"],
        governingLaws: ["Indian Contract Act"]
      })

      const tierPayload = {
        legalRecords: { jurisdiction: "ZZ" },
        matterConfig: { jurisdiction: "ZZ" },
        firmPolicies: { jurisdiction: "ZZ" },
        lawyerProfile: { jurisdiction: "ZZ" },
        extensionDefaults: { jurisdiction: "ZZ" },
        agentSuggestions: { jurisdiction: "ZZ" }
      }

      const resolved = (yield* executeCapability("matter.resolveContext", "owner", {
        matterId: matter.id,
        ...tierPayload
      })) as { readonly resolved: { readonly jurisdiction: string | null } }
      expect(resolved.resolved.jurisdiction).toBe("IN")

      const assembled = (yield* executeCapability("context.assemble", "owner", {
        matterIds: [matter.id],
        ...tierPayload
      })) as { readonly resolved: { readonly jurisdiction: string | null } }
      expect(assembled.resolved.jurisdiction).toBe("IN")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})
