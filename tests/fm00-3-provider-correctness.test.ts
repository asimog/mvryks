import { describe, expect, it } from "@effect/vitest"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import type { ActorContext } from "../src/domain/models.ts"
import type { DomainError } from "../src/domain/errors.ts"
import type { AppServices } from "../src/services/AppLayer.ts"
import { executeCapability } from "../src/capabilities/catalogue.ts"
import {
  contributionEntries,
  type ExtensionManifest,
  parseExtensionManifest,
  validateManifestObject
} from "../src/extensions/manifest.ts"
import { PROVIDER_CONTRACT_KEYS } from "../src/extensions/sdk.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { ApprovalService } from "../src/services/ApprovalService.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { ExtensionLifecycleService } from "../src/features/extensions/public.ts"
import { ExtensionRegistryService } from "../src/features/extensions/public.ts"
import { PracticeConfigService, type ProviderListEntry } from "../src/features/practice/public.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { DocumentService } from "../src/features/documents/public.ts"
import { MatterService } from "../src/features/matters/public.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const officialPacks = ["contract-practice", "india-legal", "knowledge-rag", "litigation-practice", "research-studio"]
const canonicalProviderContracts = PROVIDER_CONTRACT_KEYS as ReadonlyArray<string>

const makeTempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix))
const cleanup = (directory: string) =>
  Effect.sync(() => fs.rmSync(directory, { recursive: true, force: true }))

const packPath = (id: string): string => path.join(repoRoot, "packages", "extensions", id)

const baseManifest = (overrides: Partial<ExtensionManifest> & Pick<ExtensionManifest, "id">): ExtensionManifest => ({
  schemaVersion: 1,
  id: overrides.id,
  name: overrides.name ?? "Synthetic Extension",
  version: overrides.version ?? "0.1.0",
  kind: overrides.kind ?? "domain-package",
  publicCategory: overrides.publicCategory ?? "Legal",
  trustLevel: overrides.trustLevel ?? "Private",
  description: overrides.description ?? "Synthetic extension used by the provider tests",
  publisher: overrides.publisher ?? "local",
  ...(overrides.keywords !== undefined ? { keywords: overrides.keywords } : {}),
  ...(overrides.provides !== undefined ? { provides: overrides.provides } : {}),
  ...(overrides.contributions !== undefined ? { contributions: overrides.contributions } : {}),
  ...(overrides.legalScope !== undefined ? { legalScope: overrides.legalScope } : {})
})

const writeSyntheticExtension = (directory: string, manifest: ExtensionManifest): string => {
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(path.join(directory, "extension.json"), JSON.stringify(manifest), "utf8")
  return directory
}

const installExtension = (input: {
  readonly lifecycle: Context.Service.Shape<typeof ExtensionLifecycleService>
  readonly approvals: Context.Service.Shape<typeof ApprovalService>
  readonly actor: ActorContext
  readonly sourcePath: string
}) =>
  Effect.gen(function*() {
    const candidate = yield* input.lifecycle.createCandidate({
      actor: input.actor,
      path: input.sourcePath
    })
    yield* input.lifecycle.validateCandidate({ actor: input.actor, stagingId: candidate.stagingId })
    yield* input.lifecycle.stageCandidate({ actor: input.actor, stagingId: candidate.stagingId })
    const proposed = yield* input.lifecycle.proposeInstall({
      actor: input.actor,
      stagingId: candidate.stagingId
    })
    yield* input.approvals.decideApproval(input.actor, {
      approvalId: proposed.approval.id,
      decision: "approved"
    })
    return yield* input.lifecycle.install({
      actor: input.actor,
      stagingId: candidate.stagingId,
      approvalId: proposed.approval.id
    })
  })

const capabilityFailure = (effect: Effect.Effect<unknown, DomainError, AppServices>) =>
  Effect.gen(function*() {
    const result = yield* Effect.result(effect)
    if (result._tag !== "Failure") {
      return yield* Effect.die(new Error("Expected capability to fail"))
    }
    return result.failure
  })

const initWorkspace = (baseDir: string, firmName: string) =>
  Effect.gen(function*() {
    const workspace = yield* WorkspaceService
    const actors = yield* ActorService
    yield* workspace.initWorkspace({
      firmName,
      rootPath: path.join(baseDir, "firm"),
      ownerHandle: "owner",
      ownerDisplayName: "Owner"
    })
    const owner = yield* actors.resolveActor("owner", "human")
    return { workspace, actors, owner }
  })

describe("FM-00.3 canonical provider contracts", () => {
  it("pins official manifests and materializes provides", () => {
    for (const pack of officialPacks) {
      const manifest = Effect.runSync(
        parseExtensionManifest(fs.readFileSync(path.join(packPath(pack), "extension.yaml"), "utf8"), "yaml")
      )
      for (const provider of manifest.provides ?? []) {
        expect(canonicalProviderContracts, `${pack}:${provider.contract}`).toContain(provider.contract)
      }
      const entries = contributionEntries(manifest)
      for (const provider of manifest.provides ?? []) {
        expect(
          entries.some(
            (entry) => entry.contract === provider.contract && entry.contributionId === provider.id
          ),
          `${pack}:${provider.contract}:${provider.id}`
        ).toBe(true)
      }
    }

    const invalid = Effect.runSync(
      Effect.flip(
        validateManifestObject(
          baseManifest({
            id: "local.invalid",
            provides: [{ contract: "court.rules", id: "x" }]
          })
        )
      )
    )
    expect(invalid._tag).toBe("ValidationFailed")

    const retiredGeneric = Effect.runSync(
      Effect.flip(
        validateManifestObject(
          baseManifest({
            id: "local.legacy.generic",
            provides: [{ contract: "legal.source", id: "x" }]
          })
        )
      )
    )
    expect(retiredGeneric._tag).toBe("ValidationFailed")

    const splitValid = Effect.runSync(
      validateManifestObject(
        baseManifest({
          id: "local.split.valid",
          provides: [
            { contract: "statute.source", id: "statute.feed" },
            { contract: "caseLaw.source", id: "caselaw.feed" }
          ]
        })
      )
    )
    expect(splitValid.provides?.length).toBe(2)

    const valid = Effect.runSync(validateManifestObject(baseManifest({ id: "local.valid" })))
    expect(valid.id).toBe("local.valid")
  })
})

describe("FM-00.3 installed providers", () => {
  it.effect("makes official pack providers selectable", () => {
    const baseDir = makeTempDir("mvryks-fm00-3-packs-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const lifecycle = yield* ExtensionLifecycleService
      const approvals = yield* ApprovalService
      const registry = yield* ExtensionRegistryService
      const { owner } = yield* initWorkspace(baseDir, "Provider Chambers")

      yield* installExtension({
        lifecycle,
        approvals,
        actor: owner,
        sourcePath: packPath("india-legal")
      })

      expect(yield* registry.selectProvider("court.adapter")).toBe("in.supreme-court")
      expect(yield* registry.selectProvider("citation.resolver")).toBe("in.citation")
      expect(yield* registry.selectProvider("procedure.provider")).toBe("in.criminal.procedure")
      expect(yield* registry.selectProvider("statute.source")).toBe("in.legislation")

      const indiaContributions = yield* registry.contributions()
      for (const expected of [
        "court.adapter:in.supreme-court",
        "citation.resolver:in.citation",
        "procedure.provider:in.criminal.procedure",
        "statute.source:in.legislation"
      ]) {
        expect(
          indiaContributions.some(
            (entry) => `${entry.contract}:${entry.contributionId}` === expected && entry.source === "installed"
          ),
          expected
        ).toBe(true)
      }

      yield* installExtension({
        lifecycle,
        approvals,
        actor: owner,
        sourcePath: packPath("knowledge-rag")
      })
      expect(yield* registry.selectProvider("knowledge.retrieval")).toBe(
        "mvryks.knowledge-rag.local-hybrid"
      )

      const listed = (yield* executeCapability("provider.list", "owner", {})) as ReadonlyArray<ProviderListEntry>
      const court = listed.find((entry) => entry.contract === "court.adapter")
      expect(court?.selection).toBe("auto")
      expect(court?.selectedProviderId).toBe("in.supreme-court")
      expect(court?.providers[0]?.source).toBe("installed")

      const filtered = (yield* executeCapability("provider.list", "owner", {
        contract: "court.adapter"
      })) as ReadonlyArray<ProviderListEntry>
      expect(filtered).toHaveLength(1)
      expect(filtered[0]?.contract).toBe("court.adapter")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })

  it.effect("requires an owner route for competing providers", () => {
    const baseDir = makeTempDir("mvryks-fm00-3-route-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const lifecycle = yield* ExtensionLifecycleService
      const approvals = yield* ApprovalService
      const registry = yield* ExtensionRegistryService
      const practice = yield* PracticeConfigService
      const audit = yield* AuditService
      const { workspace, actors, owner } = yield* initWorkspace(baseDir, "Routing Chambers")

      const ws = yield* workspace.getWorkspace
      const synthetic = writeSyntheticExtension(
        path.join(ws.rootPath, ".maverick-data", "creator", "zzcourt"),
        baseManifest({
          id: "local.zzcourt",
          name: "ZZ Court Pack",
          provides: [{ contract: "court.adapter", id: "zz.court", priority: 50 }]
        })
      )

      yield* installExtension({ lifecycle, approvals, actor: owner, sourcePath: packPath("india-legal") })
      yield* installExtension({ lifecycle, approvals, actor: owner, sourcePath: synthetic })

      const ambiguous = yield* Effect.flip(registry.selectProvider("court.adapter"))
      expect(ambiguous._tag).toBe("ValidationFailed")

      const beforeRoute = yield* practice.providers({ contract: "court.adapter" })
      expect(beforeRoute[0]?.selection).toBe("ambiguous")
      expect(beforeRoute[0]?.providers.map((provider) => provider.id).sort()).toEqual([
        "in.supreme-court",
        "zz.court"
      ])

      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const staffRoute = yield* capabilityFailure(
        executeCapability("provider.route", "asha", { contract: "court.adapter", providerId: "zz.court" })
      )
      expect(staffRoute._tag).toBe("Unauthorized")

      const agentRoute = yield* capabilityFailure(
        executeCapability(
          "provider.route",
          "asha",
          { contract: "court.adapter", providerId: "zz.court" },
          { performerKind: "agent" }
        )
      )
      expect(agentRoute._tag).toBe("Unauthorized")

      const invalidRoute = yield* capabilityFailure(
        executeCapability("provider.route", "owner", {
          contract: "knowledge.retrieval",
          providerId: "zz.court"
        })
      )
      expect(invalidRoute._tag).toBe("ValidationFailed")

      const routed = (yield* executeCapability("provider.route", "owner", {
        contract: "court.adapter",
        providerId: "zz.court"
      })) as { readonly contract: string; readonly providerId: string }
      expect(routed).toEqual({ contract: "court.adapter", providerId: "zz.court" })
      expect(yield* registry.selectProvider("court.adapter")).toBe("zz.court")

      const afterRoute = (yield* executeCapability("provider.list", "owner", {
        contract: "court.adapter"
      })) as ReadonlyArray<ProviderListEntry>
      expect(afterRoute[0]?.selection).toBe("routed")
      expect(afterRoute[0]?.routedProviderId).toBe("zz.court")

      const recent = yield* audit.listRecent(100)
      expect(
        recent.some((event) => {
          if (event.action !== "extension.provider_routed" || event.subjectId !== "court.adapter") return false
          const detail = JSON.parse(event.detailJson) as { readonly providerId?: string }
          return detail.providerId === "zz.court"
        })
      ).toBe(true)

      yield* lifecycle.disableExtension({ actor: owner, extensionId: "local.zzcourt" })
      const inactiveRoute = yield* Effect.flip(registry.selectProvider("court.adapter"))
      expect(inactiveRoute._tag).toBe("ValidationFailed")
      const afterDisable = yield* practice.providers({ contract: "court.adapter" })
      expect(afterDisable[0]?.selection).toBe("invalid_route")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})

describe("FM-00.3 provider consumers", () => {
  it.effect("fails a routed plugin editor cleanly when no runtime adapter exists", () => {
    const baseDir = makeTempDir("mvryks-fm00-3-editor-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const lifecycle = yield* ExtensionLifecycleService
      const approvals = yield* ApprovalService
      const registry = yield* ExtensionRegistryService
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const { workspace, owner } = yield* initWorkspace(baseDir, "Editor Chambers")

      const ws = yield* workspace.getWorkspace
      const synthetic = writeSyntheticExtension(
        path.join(ws.rootPath, ".maverick-data", "creator", "zzeditor"),
        baseManifest({
          id: "local.zzeditor",
          name: "ZZ Editor",
          provides: [{ contract: "editor.engine.word", id: "zz.editor", priority: 50 }]
        })
      )
      yield* installExtension({ lifecycle, approvals, actor: owner, sourcePath: synthetic })

      expect(yield* Effect.flip(registry.selectProvider("editor.engine.word"))).toMatchObject({
        _tag: "ValidationFailed"
      })

      yield* executeCapability("provider.route", "owner", {
        contract: "editor.engine.word",
        providerId: "zz.editor"
      })

      const matter = yield* matters.openMatter(owner, { title: "Editor Matter" })
      const registered = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/plugin.docx",
        title: "Plugin Draft",
        docType: "pleading",
        bytes: new Uint8Array([1, 2, 3, 4])
      })

      const opened = yield* capabilityFailure(
        executeCapability("editor.open", "owner", { documentId: registered.document.id })
      )
      expect(opened._tag).toBe("ValidationFailed")
      expect("reason" in opened ? opened.reason : "").toContain("zz.editor")
      expect("reason" in opened ? opened.reason : "").toContain("no registered runtime adapter")

      yield* executeCapability("provider.route", "owner", {
        contract: "editor.engine.word",
        providerId: "mvryks.editor.euro-office"
      })
      expect(yield* registry.selectProvider("editor.engine.word")).toBe("mvryks.editor.euro-office")
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })

  it.effect("derives practice jurisdictions from manifest metadata", () => {
    const baseDir = makeTempDir("mvryks-fm00-3-practice-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const lifecycle = yield* ExtensionLifecycleService
      const approvals = yield* ApprovalService
      const practice = yield* PracticeConfigService
      const { workspace, owner } = yield* initWorkspace(baseDir, "Practice Chambers")

      const ws = yield* workspace.getWorkspace
      const synthetic = writeSyntheticExtension(
        path.join(ws.rootPath, ".maverick-data", "creator", "ontario"),
        baseManifest({
          id: "local.ontario",
          name: "Ontario Family Pack",
          kind: "practice-profile",
          publicCategory: "Workflows",
          keywords: ["ontario", "family"],
          legalScope: {
            jurisdictions: ["Ontario"],
            matterTypes: ["family"],
            practiceAreas: ["family"]
          },
          contributions: {
            practiceAreas: [{ slug: "family", name: "Family" }]
          }
        })
      )

      yield* installExtension({ lifecycle, approvals, actor: owner, sourcePath: synthetic })

      const ontario = yield* practice.plan({ actor: owner, description: "Ontario family law" })
      expect(ontario.requirements.jurisdictions).toEqual(["Ontario"])

      const narnia = yield* practice.plan({ actor: owner, description: "Narnia family law" })
      expect(narnia.requirements.jurisdictions).toEqual([])

      yield* installExtension({ lifecycle, approvals, actor: owner, sourcePath: packPath("india-legal") })

      const india = yield* practice.plan({ actor: owner, description: "India litigation" })
      expect(india.requirements.jurisdictions).toEqual(["India"])

      const toronto = yield* practice.plan({
        actor: owner,
        description: "Toronto commercial litigation"
      })
      expect(toronto.requirements.jurisdictions).toEqual([])
    }).pipe(Effect.provide(layer), Effect.ensuring(cleanup(baseDir)))
  })
})
