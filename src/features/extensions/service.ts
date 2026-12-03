import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import * as fs from "node:fs"
import * as path from "node:path"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext } from "../../domain/models.ts"
import { hashDirectory, readManifestText, sha256Hex } from "../../extensions/artifact.ts"
import {
  contributionEntries,
  type ExtensionManifest,
  parseExtensionManifest,
  type PublicCategory,
  type TrustLevel
} from "../../extensions/manifest.ts"
import { isSupportedRange, satisfiesRange } from "../../extensions/semver.ts"
import { verifyManifestSignature } from "../../extensions/signature.ts"
import { AuditService } from "../../services/AuditService.ts"

export interface ExtensionVersionRecord {
  readonly extensionId: string
  readonly version: string
  readonly manifestHash: string
  readonly artifactHash: string
  readonly testReportHash: string | null
  readonly installPath: string
  readonly installedBy: string
  readonly installedAt: string
  readonly manifest: ExtensionManifest
}

export interface InstalledExtensionRecord {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly publicCategory: PublicCategory
  readonly trustLevel: TrustLevel
  readonly status: "installed" | "disabled" | "failed"
  readonly activeVersion: string | null
  readonly publisher: string | null
  readonly createdAt: string
  readonly updatedAt: string
  readonly versions: ReadonlyArray<ExtensionVersionRecord>
  readonly contributions: ReadonlyArray<ExtensionContributionRecord>
}

export interface ExtensionContributionRecord {
  readonly extensionId: string
  readonly version: string
  readonly contract: string
  readonly contributionId: string
  readonly priority: number
  readonly payload: unknown
  readonly active: boolean
  readonly source: "builtin" | "installed"
}

export interface InstallPlan {
  readonly extensionId: string
  readonly version: string
  readonly order: ReadonlyArray<string>
  readonly missing: ReadonlyArray<{ readonly id: string; readonly range: string | null }>
  readonly conflicts: ReadonlyArray<string>
  readonly routingRequired: ReadonlyArray<string>
  readonly resolved: ReadonlyArray<{ readonly id: string; readonly version: string }>
}

export interface ValidatePathResult {
  readonly manifest: ExtensionManifest
  readonly manifestHash: string
  readonly artifactHash: string
  readonly directory: string
}

interface ExtensionRow {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly public_category: PublicCategory
  readonly trust_level: TrustLevel
  readonly status: "installed" | "disabled" | "failed"
  readonly active_version: string | null
  readonly publisher: string | null
  readonly created_at: string
  readonly updated_at: string
}

interface VersionRow {
  readonly extension_id: string
  readonly version: string
  readonly manifest_json: string
  readonly manifest_hash: string
  readonly artifact_hash: string
  readonly test_report_hash: string | null
  readonly install_path: string
  readonly installed_by: string
  readonly installed_at: string
}

interface ContributionRow {
  readonly extension_id: string
  readonly version: string
  readonly contract: string
  readonly contribution_id: string
  readonly priority: number
  readonly payload_json: string
  readonly active: number
}

const mapVersion = (row: VersionRow): ExtensionVersionRecord => ({
  extensionId: row.extension_id,
  version: row.version,
  manifestHash: row.manifest_hash,
  artifactHash: row.artifact_hash,
  testReportHash: row.test_report_hash,
  installPath: row.install_path,
  installedBy: row.installed_by,
  installedAt: row.installed_at,
  manifest: JSON.parse(row.manifest_json) as ExtensionManifest
})

const mapContribution = (row: ContributionRow): ExtensionContributionRecord => ({
  extensionId: row.extension_id,
  version: row.version,
  contract: row.contract,
  contributionId: row.contribution_id,
  priority: row.priority,
  payload: JSON.parse(row.payload_json) as unknown,
  active: row.active === 1,
  source: "installed"
})

const PROVIDER_ROUTING_EXTENSION = "mvryks.core"
const PROVIDER_ROUTING_COLLECTION = "providerRouting"

const BUILTIN_CONTRIBUTIONS: ReadonlyArray<ExtensionContributionRecord> = [
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "viewer.engine.word",
    contributionId: "mvryks.viewer.mammoth",
    priority: 100,
    payload: { id: "mvryks.viewer.mammoth", label: "Mammoth DOCX Reader", formats: ["docx", "doc", "odt", "rtf"] },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "viewer.engine.cell",
    contributionId: "mvryks.viewer.sheet-grid",
    priority: 100,
    payload: { id: "mvryks.viewer.sheet-grid", label: "Spreadsheet Grid Viewer", formats: ["xlsx", "xls", "ods", "csv"] },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "viewer.engine.pdf",
    contributionId: "mvryks.viewer.pdfjs",
    priority: 100,
    payload: { id: "mvryks.viewer.pdfjs", label: "PDF.js Embedded Reader", formats: ["pdf"] },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "viewer.engine.text",
    contributionId: "mvryks.viewer.plain-text",
    priority: 100,
    payload: {
      id: "mvryks.viewer.plain-text",
      label: "Plain Text / Markdown Reader",
      formats: ["txt", "md", "json", "xml", "yaml", "yml", "log", "html", "htm"]
    },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "editor.engine",
    contributionId: "mvryks.editor.euro-office",
    priority: 100,
    payload: {
      id: "mvryks.editor.euro-office",
      label: "Euro-Office 9.3.8",
      formats: ["docx", "xlsx", "pdf", "doc", "odt", "rtf", "xls", "ods", "csv"]
    },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "editor.engine.word",
    contributionId: "mvryks.editor.euro-office",
    priority: 100,
    payload: { id: "mvryks.editor.euro-office", label: "Euro-Office 9.3.8 (Word)" },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "editor.engine.cell",
    contributionId: "mvryks.editor.euro-office",
    priority: 100,
    payload: { id: "mvryks.editor.euro-office", label: "Euro-Office 9.3.8 (Spreadsheet)" },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "editor.engine.pdf",
    contributionId: "mvryks.editor.euro-office",
    priority: 100,
    payload: { id: "mvryks.editor.euro-office", label: "Euro-Office 9.3.8 (PDF Editor)", formats: ["pdf"] },
    active: true,
    source: "builtin"
  },
  {
    extensionId: "mvryks.core.editor",
    version: "1.0.0",
    contract: "editor.engine.text",
    contributionId: "mvryks.editor.plain-text",
    priority: 100,
    payload: {
      id: "mvryks.editor.plain-text",
      label: "Plain Text / Markdown Editor",
      formats: ["txt", "md", "json", "xml", "yaml", "yml", "log", "html", "htm"]
    },
    active: true,
    source: "builtin"
  }
]

export interface InstallVersionInput {
  readonly actor: ActorContext
  readonly manifest: ExtensionManifest
  readonly manifestHash: string
  readonly artifactHash: string
  readonly testReportHash?: string | null
  readonly installPath: string
  readonly activate?: boolean
}

export class ExtensionRegistryService extends Context.Service<
  ExtensionRegistryService,
  {
    readonly list: Effect.Effect<ReadonlyArray<InstalledExtensionRecord>, StorageError>
    readonly inspect: (
      extensionId: string
    ) => Effect.Effect<InstalledExtensionRecord, NotFound | StorageError>
    readonly validatePath: (input: {
      readonly path: string
      readonly format?: "yaml" | "json"
      readonly allowedRoots?: ReadonlyArray<string>
    }) => Effect.Effect<ValidatePathResult, ValidationFailed | StorageError>
    readonly resolveInstallPlan: (
      manifest: ExtensionManifest
    ) => Effect.Effect<InstallPlan, ValidationFailed | StorageError>
    readonly installVersion: (
      input: InstallVersionInput
    ) => Effect.Effect<InstalledExtensionRecord, NotFound | ValidationFailed | StorageError>
    readonly activate: (
      extensionId: string,
      version: string
    ) => Effect.Effect<InstalledExtensionRecord, NotFound | ValidationFailed | StorageError>
    readonly disable: (
      extensionId: string,
      actor: ActorContext
    ) => Effect.Effect<InstalledExtensionRecord, NotFound | StorageError>
    readonly enable: (
      extensionId: string
    ) => Effect.Effect<InstalledExtensionRecord, NotFound | ValidationFailed | StorageError>
    readonly rollback: (
      extensionId: string,
      version: string,
      actor: ActorContext
    ) => Effect.Effect<InstalledExtensionRecord, NotFound | ValidationFailed | StorageError>
    readonly recordInstallation: (input: {
      readonly extensionId: string
      readonly collection: string
      readonly recordKey: string
      readonly value: unknown
    }) => Effect.Effect<void, StorageError>
    readonly contributions: (
      contract?: string
    ) => Effect.Effect<ReadonlyArray<ExtensionContributionRecord>, StorageError>
    readonly selectProvider: (
      contract: string
    ) => Effect.Effect<string, ValidationFailed | StorageError>
    readonly providerRouting: (contract: string) => Effect.Effect<string | null, StorageError>
    readonly setProviderRouting: (input: {
      readonly contract: string
      readonly providerId: string
      readonly actor: ActorContext
    }) => Effect.Effect<void, ValidationFailed | StorageError>
    readonly lockfile: Effect.Effect<ReadonlyArray<Record<string, unknown>>, StorageError>
    readonly verifyLockfile: Effect.Effect<boolean, StorageError>
  }
>()("mvryks/ExtensionRegistryService") {
  static readonly layer: Layer.Layer<
    ExtensionRegistryService,
    never,
    SqlClient.SqlClient | AuditService
  > = Layer.effect(
    ExtensionRegistryService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const loadExtensionRows = () =>
        sql<ExtensionRow>`
          SELECT id, name, kind, public_category, trust_level, status, active_version, publisher, created_at, updated_at
          FROM extensions
          ORDER BY id ASC
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.list")))

      const loadVersions = (extensionId: string) =>
        sql<VersionRow>`
          SELECT extension_id, version, manifest_json, manifest_hash, artifact_hash, test_report_hash,
                 install_path, installed_by, installed_at
          FROM extension_versions
          WHERE extension_id = ${extensionId}
          ORDER BY installed_at DESC
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.loadVersions")))

      const loadContributions = (extensionId?: string) =>
        sql<ContributionRow>`
          SELECT extension_id, version, contract, contribution_id, priority, payload_json, active
          FROM extension_contributions
          WHERE (${extensionId ?? null} IS NULL OR extension_id = ${extensionId ?? null})
          ORDER BY contract ASC, priority DESC, contribution_id ASC
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.loadContributions")))

      const toRecord = (
        row: ExtensionRow,
        versions: ReadonlyArray<ExtensionVersionRecord>,
        contributions: ReadonlyArray<ExtensionContributionRecord>
      ): InstalledExtensionRecord => ({
        id: row.id,
        name: row.name,
        kind: row.kind,
        publicCategory: row.public_category,
        trustLevel: row.trust_level,
        status: row.status,
        activeVersion: row.active_version,
        publisher: row.publisher,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        versions,
        contributions
      })

      const list = Effect.gen(function*() {
        const rows = yield* loadExtensionRows()
        const out: Array<InstalledExtensionRecord> = []
        for (const row of rows) {
          const versions = (yield* loadVersions(row.id)).map(mapVersion)
          const contributions = (yield* loadContributions(row.id)).map(mapContribution)
          out.push(toRecord(row, versions, contributions))
        }
        return out
      }).pipe(Effect.withSpan("ExtensionRegistryService.list"))

      const inspect = Effect.fn("ExtensionRegistryService.inspect")(function*(extensionId: string) {
        const rows = yield* loadExtensionRows()
        const row = rows.find((candidate) => candidate.id === extensionId)
        if (!row) {
          return yield* new NotFound({ entity: "Extension", id: extensionId })
        }
        const versions = (yield* loadVersions(extensionId)).map(mapVersion)
        const contributions = (yield* loadContributions(extensionId)).map(mapContribution)
        return toRecord(row, versions, contributions)
      })

      const validatePath = Effect.fn("ExtensionRegistryService.validatePath")(function*(input: {
        readonly path: string
        readonly format?: "yaml" | "json"
        readonly allowedRoots?: ReadonlyArray<string>
      }) {
        const resolved = yield* readManifestText(input.path)
        if (input.allowedRoots !== undefined) {
          const canonicalDir = fs.realpathSync.native(resolved.directory)
          const contained = input.allowedRoots.some((root) => {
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
              reason: `Extension path "${input.path}" is outside allowed extension roots`
            })
          }
        }
        const manifest = yield* parseExtensionManifest(resolved.text, input.format ?? resolved.format)
        for (const dep of manifest.requires ?? []) {
          if (!isSupportedRange(dep.range)) {
            return yield* new ValidationFailed({
              field: `manifest.requires.${dep.id}`,
              reason: `Unsupported version range "${dep.range ?? ""}"`
            })
          }
        }
        const digest = yield* hashDirectory(resolved.directory)
        return {
          manifest,
          manifestHash: sha256Hex(JSON.stringify(manifest)),
          artifactHash: digest.artifactHash,
          directory: resolved.directory
        } satisfies ValidatePathResult
      })

      const installedManifests = Effect.fn("ExtensionRegistryService.installedManifests")(function*() {
        const rows = yield* loadExtensionRows()
        const active = rows.filter((row) => row.status === "installed" && row.active_version !== null)
        const manifests = new Map<string, ExtensionManifest>()
        for (const row of active) {
          const versions = yield* loadVersions(row.id)
          const version = versions.find((candidate) => candidate.version === row.active_version)
          if (version) {
            manifests.set(row.id, JSON.parse(version.manifest_json) as ExtensionManifest)
          }
        }
        return { rows: active, manifests }
      })

      const activeContracts = Effect.fn("ExtensionRegistryService.activeContracts")(function*() {
        const rows = yield* sql<{
          readonly contract: string
          readonly contribution_id: string
        }>`
          SELECT ec.contract, ec.contribution_id
          FROM extension_contributions ec
          JOIN extensions e ON e.id = ec.extension_id
          WHERE ec.active = 1 AND e.status = 'installed' AND e.active_version = ec.version
          ORDER BY ec.contract ASC, ec.priority DESC
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.activeContracts")))
        const byContract = new Map<string, Array<string>>()
        for (const row of rows) {
          const list = byContract.get(row.contract) ?? []
          if (!list.includes(row.contribution_id)) list.push(row.contribution_id)
          byContract.set(row.contract, list)
        }
        for (const entry of BUILTIN_CONTRIBUTIONS) {
          if (!entry.active) continue
          const list = byContract.get(entry.contract) ?? []
          if (!list.includes(entry.contributionId)) list.push(entry.contributionId)
          byContract.set(entry.contract, list)
        }
        return byContract
      })

      const resolveInstallPlan = Effect.fn("ExtensionRegistryService.resolveInstallPlan")(function*(
        manifest: ExtensionManifest
      ) {
        const { manifests } = yield* installedManifests()
        const missing: Array<{ id: string; range: string | null }> = []
        for (const dep of manifest.requires ?? []) {
          const installed = manifests.get(dep.id)
          if (!installed) {
            missing.push({ id: dep.id, range: dep.range ?? null })
            continue
          }
          if (!satisfiesRange(installed.version, dep.range)) {
            missing.push({ id: dep.id, range: dep.range ?? null })
          }
        }

        const conflicts: Array<string> = []
        for (const conflict of manifest.conflicts ?? []) {
          const installed = manifests.get(conflict.id)
          if (installed && satisfiesRange(installed.version, conflict.range)) {
            conflicts.push(`${conflict.id}@${installed.version} conflicts with ${manifest.id}`)
          }
        }
        for (const [id, installed] of manifests) {
          if ((installed.conflicts ?? []).some((conflict) => conflict.id === manifest.id && satisfiesRange(manifest.version, conflict.range))) {
            conflicts.push(`${id}@${installed.version} conflicts with ${manifest.id}`)
          }
        }

        const existingContracts = yield* activeContracts()
        const routingRequired: Array<string> = []
        for (const provider of manifest.provides ?? []) {
          const existing = existingContracts.get(provider.contract) ?? []
          if (existing.some((id) => id !== provider.id) && !existing.includes(provider.id)) {
            routingRequired.push(provider.contract)
          }
        }

        const order: Array<string> = []
        const visit = (id: string): void => {
          if (order.includes(id)) return
          const current = manifests.get(id)
          for (const dep of current?.requires ?? []) {
            if (manifests.has(dep.id)) visit(dep.id)
          }
          order.push(id)
        }
        for (const dep of manifest.requires ?? []) {
          if (manifests.has(dep.id)) visit(dep.id)
        }
        order.push(manifest.id)

        return {
          extensionId: manifest.id,
          version: manifest.version,
          order,
          missing,
          conflicts,
          routingRequired,
          resolved: order
            .filter((id) => id !== manifest.id)
            .flatMap((id) => {
              const installed = manifests.get(id)
              return installed ? [{ id, version: installed.version }] : []
            })
        } satisfies InstallPlan
      })

      const writeLockfileRow = (extensionId: string, version: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<{
            readonly version: string
            readonly manifest_json: string
          }>`
            SELECT version, manifest_json FROM extension_versions WHERE extension_id = ${extensionId}
            ORDER BY installed_at ASC
          `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.lockfile.versions")))
          const resolved = { extensionId, version, versions: rows.map((row) => row.version) }
          const resolvedJson = JSON.stringify(resolved)
          yield* sql`
            INSERT INTO extension_lockfile (extension_id, version, resolved_json, lock_hash, updated_at)
            VALUES (${extensionId}, ${version}, ${resolvedJson}, ${sha256Hex(resolvedJson)}, ${new Date().toISOString()})
            ON CONFLICT(extension_id) DO UPDATE SET
              version = excluded.version,
              resolved_json = excluded.resolved_json,
              lock_hash = excluded.lock_hash,
              updated_at = excluded.updated_at
          `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.lockfile.write")))
        })

      const installVersion = Effect.fn("ExtensionRegistryService.installVersion")(function*(
        input: InstallVersionInput
      ) {
        const manifest = input.manifest
        const trust = verifyManifestSignature(manifest)
        if (!trust.ok) {
          return yield* new ValidationFailed({ field: "signature", reason: trust.reason })
        }
        const now = new Date().toISOString()
        const activate = input.activate ?? true
        const entries = contributionEntries(manifest)
        const versionId = makeId("extv")

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO extensions (id, name, kind, public_category, trust_level, status, active_version, publisher, created_at, updated_at)
                VALUES (${manifest.id}, ${manifest.name}, ${manifest.kind}, ${manifest.publicCategory}, ${manifest.trustLevel},
                        'installed', ${activate ? manifest.version : null}, ${manifest.publisher ?? null}, ${now}, ${now})
                ON CONFLICT(id) DO UPDATE SET
                  name = excluded.name,
                  kind = excluded.kind,
                  public_category = excluded.public_category,
                  trust_level = excluded.trust_level,
                  status = 'installed',
                  active_version = ${activate ? manifest.version : null},
                  publisher = excluded.publisher,
                  updated_at = excluded.updated_at
              `
              yield* sql`
                INSERT INTO extension_versions (
                  id, extension_id, version, manifest_json, manifest_hash, artifact_hash, test_report_hash,
                  install_path, signature_json, installed_by, installed_at, status, spec_json
                ) VALUES (
                  ${versionId}, ${manifest.id}, ${manifest.version}, ${JSON.stringify(manifest)}, ${input.manifestHash},
                  ${input.artifactHash}, ${input.testReportHash ?? null}, ${input.installPath},
                  ${JSON.stringify(manifest.signature ?? null)}, ${input.actor.userId}, ${now}, 'installed',
                  ${JSON.stringify(manifest.legalScope ?? {})}
                )
                ON CONFLICT(extension_id, version) DO UPDATE SET
                  manifest_json = excluded.manifest_json,
                  manifest_hash = excluded.manifest_hash,
                  artifact_hash = excluded.artifact_hash,
                  test_report_hash = excluded.test_report_hash,
                  install_path = excluded.install_path,
                  installed_by = excluded.installed_by,
                  installed_at = excluded.installed_at,
                  status = 'installed'
              `
              yield* sql`
                DELETE FROM extension_contributions
                WHERE extension_id = ${manifest.id} AND version = ${manifest.version}
              `
              for (const entry of entries) {
                yield* sql`
                  INSERT INTO extension_contributions (
                    id, extension_id, version, contract, contribution_id, priority, payload_json, active, created_at
                  ) VALUES (
                    ${makeId("extc")}, ${manifest.id}, ${manifest.version}, ${entry.contract}, ${entry.contributionId},
                    ${entry.priority}, ${JSON.stringify(entry.payload)}, ${activate ? 1 : 0}, ${now}
                  )
                `
              }
              if (activate) {
                yield* sql`
                  UPDATE extension_contributions SET active = 0
                  WHERE extension_id = ${manifest.id} AND version <> ${manifest.version}
                `
              }
              yield* audit.append({
                actorUserId: input.actor.userId,
                performerKind: input.actor.performerKind,
                action: "extension.installed",
                subjectKind: "Extension",
                subjectId: manifest.id,
                detail: {
                  version: manifest.version,
                  manifestHash: input.manifestHash,
                  artifactHash: input.artifactHash,
                  testReportHash: input.testReportHash ?? null,
                  activated: activate
                }
              })
              yield* writeLockfileRow(manifest.id, manifest.version)
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ExtensionRegistry.installVersion.tx")(err)
            )
          )

        return yield* inspect(manifest.id)
      })

      const activate = Effect.fn("ExtensionRegistryService.activate")(function*(
        extensionId: string,
        version: string
      ) {
        const versions = yield* loadVersions(extensionId)
        if (!versions.some((candidate) => candidate.version === version)) {
          return yield* new NotFound({ entity: "ExtensionVersion", id: `${extensionId}@${version}` })
        }
        const now = new Date().toISOString()
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE extensions SET status = 'installed', active_version = ${version}, updated_at = ${now}
                WHERE id = ${extensionId}
              `
              yield* sql`
                UPDATE extension_contributions SET active = CASE WHEN version = ${version} THEN 1 ELSE 0 END
                WHERE extension_id = ${extensionId}
              `
              yield* writeLockfileRow(extensionId, version)
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ExtensionRegistry.activate.tx")(err)
            )
          )
        return yield* inspect(extensionId)
      })

      const disable = Effect.fn("ExtensionRegistryService.disable")(function*(extensionId: string, actor: ActorContext) {
        const now = new Date().toISOString()
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              const updated = yield* sql<{ readonly id: string }>`
                UPDATE extensions SET status = 'disabled', updated_at = ${now} WHERE id = ${extensionId}
                RETURNING id
              `
              if (updated.length === 0) {
                return yield* new NotFound({ entity: "Extension", id: extensionId })
              }
              yield* sql`
                UPDATE extension_contributions SET active = 0 WHERE extension_id = ${extensionId}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                action: "extension.disabled",
                subjectKind: "Extension",
                subjectId: extensionId,
                detail: { preservedRecords: true }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError || err instanceof NotFound
                ? err
                : toStorageError("ExtensionRegistry.disable.tx")(err)
            )
          )
        return yield* inspect(extensionId)
      })

      const enable = Effect.fn("ExtensionRegistryService.enable")(function*(extensionId: string) {
        const record = yield* inspect(extensionId)
        const version = record.activeVersion ?? record.versions[0]?.version
        if (!version) {
          return yield* new ValidationFailed({
            field: "extensionId",
            reason: `Extension "${extensionId}" has no installed version to activate`
          })
        }
        return yield* activate(extensionId, version)
      })

      const rollback = Effect.fn("ExtensionRegistryService.rollback")(function*(
        extensionId: string,
        version: string,
        actor: ActorContext
      ) {
        const record = yield* inspect(extensionId)
        if (!record.versions.some((candidate) => candidate.version === version)) {
          return yield* new ValidationFailed({
            field: "version",
            reason: `Extension "${extensionId}" has no installed version "${version}"`
          })
        }
        if (record.activeVersion === version) {
          return record
        }
        const activated = yield* activate(extensionId, version)
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "extension.rolled_back",
          subjectKind: "Extension",
          subjectId: extensionId,
          detail: { fromVersion: record.activeVersion, toVersion: version }
        })
        return activated
      })

      const contributions = Effect.fn("ExtensionRegistryService.contributions")(function*(
        contract?: string
      ) {
        const rows = yield* sql<ContributionRow>`
          SELECT ec.extension_id, ec.version, ec.contract, ec.contribution_id, ec.priority, ec.payload_json, ec.active
          FROM extension_contributions ec
          JOIN extensions e ON e.id = ec.extension_id
          WHERE ec.active = 1 AND e.status = 'installed' AND e.active_version = ec.version
            AND (${contract ?? null} IS NULL OR ec.contract = ${contract ?? null})
          ORDER BY ec.priority DESC, ec.contribution_id ASC
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.contributions")))
        const installed = rows.map(mapContribution)
        const builtins = BUILTIN_CONTRIBUTIONS.filter(
          (entry) => contract === undefined || entry.contract === contract
        )
        const seen = new Set(installed.map((entry) => `${entry.contract}:${entry.contributionId}`))
        return [
          ...installed,
          ...builtins.filter((entry) => !seen.has(`${entry.contract}:${entry.contributionId}`))
        ]
      })

      const readRouting = (contract: string) =>
        sql<{ readonly value_json: string }>`
          SELECT value_json FROM extension_records
          WHERE extension_id = ${PROVIDER_ROUTING_EXTENSION}
            AND collection = ${PROVIDER_ROUTING_COLLECTION}
            AND record_key = ${contract}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.readRouting")))

      const providerRouting = Effect.fn("ExtensionRegistryService.providerRouting")(function*(
        contract: string
      ) {
        const rows = yield* readRouting(contract)
        const row = rows[0]
        if (!row) return null
        const parsed = JSON.parse(row.value_json) as { readonly providerId?: string }
        return typeof parsed.providerId === "string" && parsed.providerId.length > 0
          ? parsed.providerId
          : null
      })

      const selectProvider = Effect.fn("ExtensionRegistryService.selectProvider")(function*(
        contract: string
      ) {        const active = yield* contributions(contract)
        const ids = Array.from(new Set(active.map((entry) => entry.contributionId)))
        const routing = yield* readRouting(contract)
        const routed = routing[0]
        if (routed) {
          const parsed = JSON.parse(routed.value_json) as { readonly providerId?: string }
          const providerId = parsed.providerId
          if (providerId && ids.includes(providerId)) return providerId
          return yield* new ValidationFailed({
            field: "providerRouting",
            reason: `Routed provider "${providerId ?? ""}" for "${contract}" is not active (available: ${ids.join(", ") || "none"})`
          })
        }
        if (ids.length === 1 && ids[0] !== undefined) return ids[0]
        if (ids.length === 0) {
          return yield* new ValidationFailed({
            field: "contract",
            reason: `No active provider contributes "${contract}"`
          })
        }
        return yield* new ValidationFailed({
          field: "providerRouting",
          reason: `Multiple providers contribute "${contract}" (${ids.join(", ")}); explicit routing is required`
        })
      })

      const setProviderRouting = Effect.fn("ExtensionRegistryService.setProviderRouting")(function*(
        input: {
          readonly contract: string
          readonly providerId: string
          readonly actor: ActorContext
        }
      ) {
        const active = yield* contributions(input.contract)
        const ids = Array.from(new Set(active.map((entry) => entry.contributionId)))
        if (!ids.includes(input.providerId)) {
          return yield* new ValidationFailed({
            field: "providerId",
            reason: `Provider "${input.providerId}" does not contribute "${input.contract}"`
          })
        }
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO extension_records (id, extension_id, collection, record_key, matter_id, value_json, created_at, updated_at)
          VALUES (${makeId("extr")}, ${PROVIDER_ROUTING_EXTENSION}, ${PROVIDER_ROUTING_COLLECTION}, ${input.contract},
                  ${null}, ${JSON.stringify({ providerId: input.providerId })}, ${now}, ${now})
          ON CONFLICT(extension_id, collection, record_key) DO UPDATE SET
            value_json = excluded.value_json,
            updated_at = excluded.updated_at
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.setProviderRouting")))
        yield* audit.append({
          actorUserId: input.actor.userId,
          performerKind: input.actor.performerKind,
          action: "extension.provider_routed",
          subjectKind: "ExtensionContract",
          subjectId: input.contract,
          detail: { providerId: input.providerId }
        })
      })

      const lockfile = Effect.gen(function*() {
        const rows = yield* sql<{
          readonly extension_id: string
          readonly version: string
          readonly resolved_json: string
          readonly lock_hash: string
        }>`
          SELECT extension_id, version, resolved_json, lock_hash FROM extension_lockfile ORDER BY extension_id ASC
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.lockfile")))
        return rows.map((row) => ({
          extensionId: row.extension_id,
          version: row.version,
          lockHash: row.lock_hash,
          resolved: JSON.parse(row.resolved_json) as unknown
        }))
      }).pipe(Effect.withSpan("ExtensionRegistryService.lockfile"))

      const verifyLockfile = Effect.gen(function*() {
        const rows = yield* sql<{
          readonly extension_id: string
          readonly version: string
          readonly resolved_json: string
          readonly lock_hash: string
        }>`
          SELECT extension_id, version, resolved_json, lock_hash FROM extension_lockfile
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistry.verifyLockfile")))
        return rows.every((row) => sha256Hex(row.resolved_json) === row.lock_hash)
      }).pipe(Effect.withSpan("ExtensionRegistryService.verifyLockfile"))

      const recordInstallation = Effect.fn("ExtensionRegistryService.recordInstallation")(function*(input: {
        readonly extensionId: string
        readonly collection: string
        readonly recordKey: string
        readonly value: unknown
      }) {
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO extension_records (id, extension_id, collection, record_key, matter_id, value_json, created_at, updated_at)
          VALUES (${makeId("extr")}, ${input.extensionId}, ${input.collection}, ${input.recordKey}, ${null},
                  ${JSON.stringify(input.value)}, ${now}, ${now})
          ON CONFLICT(extension_id, collection, record_key) DO UPDATE SET
            value_json = excluded.value_json, updated_at = excluded.updated_at
        `.pipe(Effect.mapError(toStorageError("ExtensionRegistryService.recordInstallation")))
      })

      return ExtensionRegistryService.of({
        list,
        inspect,
        validatePath,
        resolveInstallPlan,
        installVersion,
        activate,
        disable,
        enable,
        rollback,
        recordInstallation,
        contributions,
        selectProvider,
        providerRouting,
        setProviderRouting,
        lockfile,
        verifyLockfile
      })
    })
  )
}
