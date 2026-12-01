import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as fs from "node:fs"
import * as path from "node:path"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { ApprovalRequired, NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { makeId } from "../domain/ids.ts"
import type { ActorContext, Approval } from "../domain/models.ts"
import {
  copyDirectory,
  hashDirectory,
  readManifestText,
  sha256Hex
} from "../extensions/artifact.ts"
import {
  type CustomFieldSeed,
  type ExtensionManifest,
  parseExtensionManifest
} from "../extensions/manifest.ts"
import { verifyManifestSignature } from "../extensions/signature.ts"
import { ApprovalService } from "./ApprovalService.ts"
import { CustomFieldService } from "./CustomFieldService.ts"
import { ExtensionRegistryService, type InstallPlan, type InstalledExtensionRecord } from "./ExtensionRegistryService.ts"
import { resolveAppRoot } from "./RuntimePaths.ts"
import { WorkspaceService } from "./WorkspaceService.ts"

export type StagingStatus = "candidate" | "validated" | "tested" | "staged" | "failed"

export interface StagingRecord {
  readonly stagingId: string
  readonly extensionId: string
  readonly version: string
  readonly status: StagingStatus
  readonly sourcePath: string
  readonly manifest: ExtensionManifest
  readonly manifestHash: string
  readonly artifactHash: string
  readonly testReportHash: string | null
  readonly report: Record<string, unknown>
}

export interface PermissionReviewEntry {
  readonly capability: string
  readonly allowed: boolean
  readonly reason: string
}

interface StagingRow {
  readonly id: string
  readonly extension_id: string
  readonly version: string
  readonly source_path: string
  readonly manifest_json: string
  readonly manifest_hash: string
  readonly artifact_hash: string
  readonly test_report_hash: string | null
  readonly report_json: string
  readonly status: StagingStatus
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

/**
 * Capabilities an extension principal may request. Extensions never receive matter/document writes
 * or installation authority; those stay with the host policy engine.
 */
export const EXTENSION_PERMISSION_CEILING = [
  "knowledge.",
  "authority.",
  "customField.",
  "extension.data.",
  "extension.record.",
  "matter.read_",
  "matter.list_",
  "matter.get",
  "matter.list",
  "document.list",
  "document.history",
  "workspace.status",
  "capabilities."
] as const

const mapStaging = (row: StagingRow): StagingRecord => ({
  stagingId: row.id,
  extensionId: row.extension_id,
  version: row.version,
  status: row.status,
  sourcePath: row.source_path,
  manifest: JSON.parse(row.manifest_json) as ExtensionManifest,
  manifestHash: row.manifest_hash,
  artifactHash: row.artifact_hash,
  testReportHash: row.test_report_hash,
  report: JSON.parse(row.report_json) as Record<string, unknown>
})

export const extensionInstallBindingHash = (input: {
  readonly extensionId: string
  readonly version: string
  readonly manifestHash: string
  readonly artifactHash: string
  readonly testReportHash: string | null
}): string =>
  sha256Hex(
    [
      "extension-install",
      input.extensionId,
      input.version,
      input.manifestHash,
      input.artifactHash,
      input.testReportHash ?? "none"
    ].join(":")
  )

export const reviewPermissions = (manifest: ExtensionManifest): ReadonlyArray<PermissionReviewEntry> =>
  (manifest.permissions?.capabilities ?? []).map((capability) => {
    const ceilingHit = EXTENSION_PERMISSION_CEILING.some((prefix) =>
      prefix.endsWith(".") || prefix.endsWith("_")
        ? capability.startsWith(prefix)
        : capability === prefix
    )
    return {
      capability,
      allowed: ceilingHit,
      reason: ceilingHit ? "within extension permission ceiling" : "outside extension permission ceiling"
    }
  })

const validateCustomFieldSeed = (seed: CustomFieldSeed): Array<string> => {
  const problems: Array<string> = []
  if (!/^[a-z][a-z0-9_]*$/.test(seed.name)) {
    problems.push(`custom field "${seed.name}" must be snake_case`)
  }
  if (seed.dataType === "single_select" || seed.dataType === "multi_select") {
    if (!seed.allowedValues || seed.allowedValues.length === 0) {
      problems.push(`custom field "${seed.name}" requires allowedValues`)
    }
  }
  return problems
}

export class ExtensionLifecycleService extends Context.Service<
  ExtensionLifecycleService,
  {
    readonly createCandidate: (input: {
      readonly actor: ActorContext
      readonly path: string
      readonly format?: "yaml" | "json"
      readonly allowedRoots?: ReadonlyArray<string>
    }) => Effect.Effect<StagingRecord, NotFound | ValidationFailed | StorageError>
    readonly validateCandidate: (input: {
      readonly actor: ActorContext
      readonly stagingId: string
    }) => Effect.Effect<StagingRecord, NotFound | ValidationFailed | StorageError>
    readonly stageCandidate: (input: {
      readonly actor: ActorContext
      readonly stagingId: string
    }) => Effect.Effect<StagingRecord, NotFound | ValidationFailed | StorageError>
    readonly proposeInstall: (input: {
      readonly actor: ActorContext
      readonly stagingId: string
    }) => Effect.Effect<{ readonly staging: StagingRecord; readonly approval: Approval }, NotFound | ValidationFailed | StorageError>
    readonly install: (input: {
      readonly actor: ActorContext
      readonly stagingId: string
      readonly approvalId: string
      readonly activate?: boolean
    }) => Effect.Effect<InstalledExtensionRecord, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly disableExtension: (input: {
      readonly actor: ActorContext
      readonly extensionId: string
    }) => Effect.Effect<InstalledExtensionRecord, NotFound | StorageError>
    readonly enableExtension: (input: {
      readonly actor: ActorContext
      readonly extensionId: string
    }) => Effect.Effect<InstalledExtensionRecord, NotFound | ValidationFailed | StorageError>
    readonly rollbackExtension: (input: {
      readonly actor: ActorContext
      readonly extensionId: string
      readonly version: string
    }) => Effect.Effect<InstalledExtensionRecord, NotFound | ValidationFailed | StorageError>
    readonly getStaging: (stagingId: string) => Effect.Effect<StagingRecord, NotFound | StorageError>
    readonly listStaging: Effect.Effect<ReadonlyArray<StagingRecord>, StorageError>
  }
>()("mvryks/ExtensionLifecycleService") {
  static readonly layer: Layer.Layer<
    ExtensionLifecycleService,
    never,
    SqlClient.SqlClient | WorkspaceService | ExtensionRegistryService | ApprovalService | CustomFieldService
  > = Layer.effect(
    ExtensionLifecycleService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const workspace = yield* WorkspaceService
      const registry = yield* ExtensionRegistryService
      const approvals = yield* ApprovalService
      const customFields = yield* CustomFieldService

      const loadStaging = (stagingId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<StagingRow>`
            SELECT id, extension_id, version, source_path, manifest_json, manifest_hash, artifact_hash,
                   test_report_hash, report_json, status, created_by, created_at, updated_at
            FROM extension_staging
            WHERE id = ${stagingId}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ExtensionLifecycle.loadStaging")))
          const row = rows[0]
          if (!row) {
            return yield* new NotFound({ entity: "ExtensionStaging", id: stagingId })
          }
          return mapStaging(row)
        })

      const updateStaging = (input: {
        readonly stagingId: string
        readonly status: StagingStatus
        readonly report: Record<string, unknown>
        readonly testReportHash: string | null
      }) =>
        sql`
          UPDATE extension_staging
          SET status = ${input.status}, report_json = ${JSON.stringify(input.report)},
              test_report_hash = ${input.testReportHash}, updated_at = ${new Date().toISOString()}
          WHERE id = ${input.stagingId}
        `.pipe(Effect.mapError(toStorageError("ExtensionLifecycle.updateStaging")))

      const createCandidate = Effect.fn("ExtensionLifecycleService.createCandidate")(function*(input: {
        readonly actor: ActorContext
        readonly path: string
        readonly format?: "yaml" | "json"
        readonly allowedRoots?: ReadonlyArray<string>
      }) {
        const ws = yield* workspace.getWorkspace
        const resolved = yield* readManifestText(input.path)
        const roots = input.allowedRoots ?? [
          ws.rootPath,
          path.join(ws.rootPath, ".maverick-data", "creator"),
          path.join(resolveAppRoot(), "packages", "extensions")
        ]
        const canonicalDir = fs.realpathSync.native(resolved.directory)
        const contained = roots.some((root) => {
          const resolvedRoot = path.resolve(root)
          if (!fs.existsSync(resolvedRoot)) return false
          const canonicalRoot = fs.realpathSync.native(resolvedRoot)
          const normRoot = process.platform === "win32" ? canonicalRoot.toLowerCase() : canonicalRoot
          const normDir = process.platform === "win32" ? canonicalDir.toLowerCase() : canonicalDir
          const rel = path.relative(normRoot, normDir)
          return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))
        })
        if (!contained) {
          return yield* new ValidationFailed({
            field: "path",
            reason: `Extension candidate path "${input.path}" escapes allowed extension roots`
          })
        }
        const manifest = yield* parseExtensionManifest(resolved.text, input.format ?? resolved.format)
        const trust = verifyManifestSignature(manifest)
        if (!trust.ok) {
          return yield* new ValidationFailed({ field: "signature", reason: trust.reason })
        }
        const stagingId = makeId("exts")
        const stagingRoot = path.join(ws.rootPath, ".mvryks-staging", stagingId)
        yield* copyDirectory(resolved.directory, path.join(stagingRoot, "artifact"))
        const digest = yield* hashDirectory(path.join(stagingRoot, "artifact"))
        const now = new Date().toISOString()
        const manifestHash = sha256Hex(JSON.stringify(manifest))
        const report = { messages: ["candidate created"], artifactFiles: digest.files.length }

        yield* sql`
          INSERT INTO extension_staging (
            id, extension_id, version, source_path, manifest_json, manifest_hash, artifact_hash,
            test_report_hash, report_json, status, created_by, created_at, updated_at
          ) VALUES (
            ${stagingId}, ${manifest.id}, ${manifest.version}, ${path.join(stagingRoot, "artifact")},
            ${JSON.stringify(manifest)}, ${manifestHash}, ${digest.artifactHash}, ${null},
            ${JSON.stringify(report)}, 'candidate', ${input.actor.userId}, ${now}, ${now}
          )
        `.pipe(Effect.mapError(toStorageError("ExtensionLifecycle.createCandidate")))

        return yield* loadStaging(stagingId)
      })

      const validateCandidate = Effect.fn("ExtensionLifecycleService.validateCandidate")(function*(input: {
        readonly actor: ActorContext
        readonly stagingId: string
      }) {
        const staging = yield* loadStaging(input.stagingId)
        const plan: InstallPlan = yield* registry.resolveInstallPlan(staging.manifest)
        const permissionReview = reviewPermissions(staging.manifest)
        const diagnostics: Array<string> = []

        if (plan.missing.length > 0) {
          diagnostics.push(
            `missing dependencies: ${plan.missing.map((dep) => `${dep.id}@${dep.range ?? "*"}`).join(", ")}`
          )
        }
        if (plan.conflicts.length > 0) {
          diagnostics.push(`conflicts: ${plan.conflicts.join("; ")}`)
        }
        for (const review of permissionReview) {
          if (!review.allowed) diagnostics.push(`permission denied: ${review.capability} (${review.reason})`)
        }
        for (const seed of staging.manifest.contributions?.customFields ?? []) {
          diagnostics.push(...validateCustomFieldSeed(seed))
        }

        const report = {
          messages: diagnostics,
          plan,
          permissionReview
        }
        const status: StagingStatus = diagnostics.length === 0 ? "validated" : "failed"
        yield* updateStaging({
          stagingId: staging.stagingId,
          status,
          report,
          testReportHash: staging.testReportHash
        })
        const updated = yield* loadStaging(staging.stagingId)
        if (status === "failed") {
          return yield* new ValidationFailed({
            field: "candidate",
            reason: diagnostics.join("; ")
          })
        }
        return updated
      })

      const stageCandidate = Effect.fn("ExtensionLifecycleService.stageCandidate")(function*(input: {
        readonly actor: ActorContext
        readonly stagingId: string
      }) {
        const staging = yield* loadStaging(input.stagingId)
        if (staging.status !== "validated" && staging.status !== "tested") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Candidate "${staging.stagingId}" must be validated before staging (status: ${staging.status})`
          })
        }

        const ws = yield* workspace.getWorkspace
        const stagedPath = path.join(ws.rootPath, ".mvryks-staging", staging.stagingId, "staged")
        yield* copyDirectory(staging.sourcePath, stagedPath)
        const digest = yield* hashDirectory(stagedPath)
        if (digest.artifactHash !== staging.artifactHash) {
          return yield* new ValidationFailed({
            field: "artifactHash",
            reason: "Staged artifact hash changed after validation"
          })
        }

        const smokeChecks = [
          "manifest:valid",
          `artifact:${digest.artifactHash.slice(0, 12)}`,
          `contributions:${staging.manifest.provides?.length ?? 0}`,
          "permissions:reviewed"
        ]
        const report = {
          ...staging.report,
          messages: [...((staging.report.messages as Array<string> | undefined) ?? []), "staged:isolated"],
          smokeChecks,
          stagedPath
        }
        const testReportHash = sha256Hex(JSON.stringify({ smokeChecks, artifactHash: digest.artifactHash }))
        yield* updateStaging({
          stagingId: staging.stagingId,
          status: "staged",
          report,
          testReportHash
        })
        return yield* loadStaging(staging.stagingId)
      })

      const proposeInstall = Effect.fn("ExtensionLifecycleService.proposeInstall")(function*(input: {
        readonly actor: ActorContext
        readonly stagingId: string
      }) {
        const staging = yield* loadStaging(input.stagingId)
        if (staging.status !== "staged") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Candidate "${staging.stagingId}" must be staged before proposing installation (status: ${staging.status})`
          })
        }
        const contentHash = extensionInstallBindingHash({
          extensionId: staging.extensionId,
          version: staging.version,
          manifestHash: staging.manifestHash,
          artifactHash: staging.artifactHash,
          testReportHash: staging.testReportHash
        })
        const approval = yield* approvals.requestApproval(input.actor, {
          resource: "ExtensionVersion",
          operation: "extension.install",
          contentHash,
          policyVersion: "extension-v1"
        })
        return { staging, approval }
      })

      const install = Effect.fn("ExtensionLifecycleService.install")(function*(input: {
        readonly actor: ActorContext
        readonly stagingId: string
        readonly approvalId: string
        readonly activate?: boolean
      }) {
        if (input.actor.role !== "owner" || input.actor.performerKind === "agent") {
          return yield* new ValidationFailed({
            field: "actor",
            reason: "Only a human workspace owner may install a trusted extension version"
          })
        }
        const staging = yield* loadStaging(input.stagingId)
        if (staging.status !== "staged") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Candidate "${staging.stagingId}" must be staged before installation (status: ${staging.status})`
          })
        }
        const contentHash = extensionInstallBindingHash({
          extensionId: staging.extensionId,
          version: staging.version,
          manifestHash: staging.manifestHash,
          artifactHash: staging.artifactHash,
          testReportHash: staging.testReportHash
        })
        yield* approvals.verifyUnboundApproval({
          approvalId: input.approvalId,
          resource: "ExtensionVersion",
          operation: "extension.install",
          contentHash,
          policyVersion: "extension-v1"
        })

        const ws = yield* workspace.getWorkspace
        const installPath = path.join(ws.rootPath, "Extensions", staging.extensionId, staging.version)
        yield* copyDirectory(staging.sourcePath, installPath)
        const digest = yield* hashDirectory(installPath)
        if (digest.artifactHash !== staging.artifactHash) {
          return yield* new ValidationFailed({
            field: "artifactHash",
            reason: "Installed artifact hash does not match the approved staging artifact"
          })
        }

        const previous = yield* Effect.option(registry.inspect(staging.extensionId))
        const previousActiveVersion = Option.isSome(previous) ? previous.value.activeVersion : null
        const installed = yield* registry.installVersion({
          actor: input.actor,
          manifest: staging.manifest,
          manifestHash: staging.manifestHash,
          artifactHash: staging.artifactHash,
          testReportHash: staging.testReportHash,
          installPath,
          ...(input.activate !== undefined ? { activate: input.activate } : {})
        })

        if (input.activate !== false) {
          const seedOutcome = yield* Effect.result(
            Effect.gen(function*() {
              const now = new Date().toISOString()
              for (const seed of staging.manifest.contributions?.matterTypes ?? []) {
                yield* sql`
                  INSERT OR IGNORE INTO matter_types (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
                  VALUES (${makeId("mtt")}, ${seed.slug}, ${seed.name}, ${seed.description ?? ""}, 1, ${seed.sortOrder ?? 100},
                          'extension', ${staging.extensionId}, ${now}, ${now})
                `.pipe(Effect.mapError(toStorageError("ExtensionLifecycle.install.matterTypeSeed")))
              }
              for (const seed of staging.manifest.contributions?.practiceAreas ?? []) {
                yield* sql`
                  INSERT OR IGNORE INTO practice_areas (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
                  VALUES (${makeId("pra")}, ${seed.slug}, ${seed.name}, ${seed.description ?? ""}, 1, ${seed.sortOrder ?? 100},
                          'extension', ${staging.extensionId}, ${now}, ${now})
                `.pipe(Effect.mapError(toStorageError("ExtensionLifecycle.install.practiceAreaSeed")))
              }
              // Custom-field matter-type references may target matter types introduced by this
              // same extension, so seed taxonomy first.
              yield* customFields.applyExtensionSeeds({
                actorUserId: input.actor.userId,
                extensionId: staging.extensionId,
                seeds: staging.manifest.contributions?.customFields ?? []
              })
            })
          )
          if (seedOutcome._tag === "Failure") {
            const rollbackTarget =
              previousActiveVersion !== null && previousActiveVersion !== staging.version
                ? previousActiveVersion
                : null
            yield* Effect.ignore(
              rollbackTarget !== null
                ? registry.rollback(staging.extensionId, rollbackTarget, input.actor)
                : registry.disable(staging.extensionId, input.actor)
            )
            return yield* seedOutcome.failure
          }
        }

        return installed
      })

      const disableExtension = Effect.fn("ExtensionLifecycleService.disableExtension")(function*(input: {
        readonly actor: ActorContext
        readonly extensionId: string
      }) {
        const disabled = yield* registry.disable(input.extensionId, input.actor)
        yield* customFields.setExtensionReadOnly(input.extensionId, true)
        return disabled
      })

      const enableExtension = Effect.fn("ExtensionLifecycleService.enableExtension")(function*(input: {
        readonly actor: ActorContext
        readonly extensionId: string
      }) {
        const enabled = yield* registry.enable(input.extensionId)
        yield* customFields.setExtensionReadOnly(input.extensionId, false)
        return enabled
      })

      const rollbackExtension = Effect.fn("ExtensionLifecycleService.rollbackExtension")(function*(input: {
        readonly actor: ActorContext
        readonly extensionId: string
        readonly version: string
      }) {
        const rolledBack = yield* registry.rollback(input.extensionId, input.version, input.actor)
        yield* customFields.setExtensionReadOnly(input.extensionId, false)
        return rolledBack
      })

      const getStaging = Effect.fn("ExtensionLifecycleService.getStaging")(function*(stagingId: string) {
        return yield* loadStaging(stagingId)
      })

      const listStaging = Effect.gen(function*() {
        const rows = yield* sql<StagingRow>`
          SELECT id, extension_id, version, source_path, manifest_json, manifest_hash, artifact_hash,
                 test_report_hash, report_json, status, created_by, created_at, updated_at
          FROM extension_staging
          ORDER BY created_at DESC
        `.pipe(Effect.mapError(toStorageError("ExtensionLifecycle.listStaging")))
        return rows.map(mapStaging)
      }).pipe(Effect.withSpan("ExtensionLifecycleService.listStaging"))

      return ExtensionLifecycleService.of({
        createCandidate,
        validateCandidate,
        stageCandidate,
        proposeInstall,
        install,
        disableExtension,
        enableExtension,
        rollbackExtension,
        getStaging,
        listStaging
      })
    })
  )
}
