import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { NotFound, StorageError, ValidationFailed } from "../domain/errors.ts"
import { ApprovalRequired } from "../domain/errors.ts"
import { makeId } from "../domain/ids.ts"
import type { ActorContext } from "../domain/models.ts"
import { sha256Hex } from "../extensions/artifact.ts"
import { canonicalJson } from "../extensions/canonical.ts"
import type { ExtensionManifest } from "../extensions/manifest.ts"
import { PROVIDER_CONTRACT_KEYS } from "../extensions/sdk.ts"
import { AuditService } from "./AuditService.ts"
import { ApprovalService } from "./ApprovalService.ts"
import { ExtensionRegistryService, type InstallPlan, type InstalledExtensionRecord } from "./ExtensionRegistryService.ts"
import { reviewPermissions, type PermissionReviewEntry } from "./ExtensionLifecycleService.ts"

export interface PracticeRequirements {
  readonly jurisdictions: ReadonlyArray<string>
  readonly matterTypes: ReadonlyArray<string>
  readonly practiceAreas: ReadonlyArray<string>
  readonly workflows: ReadonlyArray<string>
  readonly categories: ReadonlyArray<string>
}

export interface PracticePlanProposal {
  readonly id: string
  readonly version: string
  readonly name: string
  readonly publicCategory: string
  readonly trustLevel: string
  readonly reason: string
}

export interface PracticeInstallationPlan {
  readonly description: string
  readonly requirements: PracticeRequirements
  readonly proposed: ReadonlyArray<PracticePlanProposal>
  readonly order: ReadonlyArray<string>
  readonly missingDependencies: ReadonlyArray<{ readonly id: string; readonly range: string | null }>
  readonly conflicts: ReadonlyArray<string>
  readonly permissionReview: ReadonlyArray<PermissionReviewEntry>
  readonly planHash: string
}

export interface ProviderListEntry {
  readonly contract: string
  readonly providers: ReadonlyArray<{
    readonly id: string
    readonly label: string
    readonly extensionId: string
    readonly version: string
    readonly priority: number
    readonly source: "builtin" | "installed"
  }>
  readonly routedProviderId: string | null
  readonly selectedProviderId: string | null
  readonly selection: "auto" | "routed" | "ambiguous" | "none" | "invalid_route"
}

const PROVIDER_CONTRACTS = new Set<string>(PROVIDER_CONTRACT_KEYS)

const providerLabel = (payload: unknown, fallback: string): string => {
  if (typeof payload === "object" && payload !== null) {
    const record = payload as Record<string, unknown>
    if (typeof record.label === "string" && record.label.trim()) return record.label
    if (typeof record.name === "string" && record.name.trim()) return record.name
  }
  return fallback
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "our",
  "firm",
  "work",
  "legal",
  "matter",
  "matters",
  "need",
  "needs",
  "want",
  "wants",
  "help",
  "support",
  "case",
  "cases",
  "that",
  "this",
  "from",
  "into",
  "use",
  "using"
])

export const extractPracticeTokens = (description: string): ReadonlyArray<string> =>
  Array.from(
    new Set(
      description
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
    )
  )

const manifestFor = (record: InstalledExtensionRecord): ExtensionManifest | null => {
  const version = record.versions.find((candidate) => candidate.version === record.activeVersion)
  return version?.manifest ?? record.versions[0]?.manifest ?? null
}

const scoreManifest = (manifest: ExtensionManifest, tokens: ReadonlyArray<string>): number => {
  const haystack = [
    manifest.id,
    manifest.name,
    manifest.publicCategory,
    manifest.description,
    ...(manifest.keywords ?? []),
    ...(manifest.legalScope?.jurisdictions ?? []),
    ...(manifest.legalScope?.matterTypes ?? []),
    ...(manifest.legalScope?.practiceAreas ?? [])
  ]
    .join(" ")
    .toLowerCase()
  return tokens.reduce((score, token) => score + (haystack.includes(token) ? 1 : 0), 0)
}

export class PracticeConfigService extends Context.Service<
  PracticeConfigService,
  {
    readonly plan: (input: {
      readonly actor: ActorContext
      readonly description: string
    }) => Effect.Effect<PracticeInstallationPlan, ValidationFailed | StorageError>
    readonly providers: (input?: {
      readonly contract?: string
    }) => Effect.Effect<ReadonlyArray<ProviderListEntry>, StorageError>
    readonly routeProvider: (input: {
      readonly actor: ActorContext
      readonly contract: string
      readonly providerId: string
    }) => Effect.Effect<{ readonly contract: string; readonly providerId: string }, ValidationFailed | StorageError>
    readonly install: (input: {
      readonly actor: ActorContext
      readonly planJson: string
      readonly approvalId: string
    }) => Effect.Effect<
      { readonly planHash: string; readonly activated: ReadonlyArray<string> },
      NotFound | ApprovalRequired | ValidationFailed | StorageError
    >
  }
>()("mvryks/PracticeConfigService") {
  static readonly layer: Layer.Layer<
    PracticeConfigService,
    never,
    SqlClient.SqlClient | ExtensionRegistryService | ApprovalService | AuditService
  > = Layer.effect(
    PracticeConfigService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const registry = yield* ExtensionRegistryService
      const approvals = yield* ApprovalService
      const audit = yield* AuditService

      const plan = Effect.fn("PracticeConfigService.plan")(function*(input: {
        readonly actor: ActorContext
        readonly description: string
      }) {
        const description = input.description.trim()
        if (!description) {
          return yield* new ValidationFailed({ field: "description", reason: "Practice description is required" })
        }
        const tokens = extractPracticeTokens(description)
        if (tokens.length === 0) {
          return yield* new ValidationFailed({
            field: "description",
            reason: "Practice description did not contain any matching keywords"
          })
        }
        const installed = yield* registry.list
        const byId = new Map<string, { manifest: ExtensionManifest; version: string }>()
        for (const record of installed) {
          const manifest = manifestFor(record)
          if (manifest && record.status === "installed") {
            byId.set(record.id, { manifest, version: record.activeVersion ?? manifest.version })
          }
        }

        const selected: Array<PracticePlanProposal> = []
        for (const record of installed) {
          const manifest = manifestFor(record)
          if (!manifest) continue
          const score = scoreManifest(manifest, tokens)
          if (score === 0) continue
          selected.push({
            id: manifest.id,
            version: record.activeVersion ?? manifest.version,
            name: manifest.name,
            publicCategory: manifest.publicCategory,
            trustLevel: manifest.trustLevel,
            reason: `matched keywords: ${tokens.filter((token) => scoreManifest(manifest, [token]) > 0).join(", ")}`
          })
        }

        const requiredIds = new Set<string>(selected.map((proposal) => proposal.id))
        const queue = [...requiredIds]
        while (queue.length > 0) {
          const id = queue.pop()
          if (id === undefined) continue
          const entry = byId.get(id)
          for (const dependency of entry?.manifest.requires ?? []) {
            if (!byId.has(dependency.id)) continue
            if (!requiredIds.has(dependency.id)) {
              requiredIds.add(dependency.id)
              queue.push(dependency.id)
            }
          }
        }

        const proposed = Array.from(requiredIds).map((id) => {
          const existing = selected.find((proposal) => proposal.id === id)
          if (existing) return existing
          const entry = byId.get(id)
          return {
            id,
            version: entry?.version ?? "unknown",
            name: entry?.manifest.name ?? id,
            publicCategory: entry?.manifest.publicCategory ?? "Workspace",
            trustLevel: entry?.manifest.trustLevel ?? "Private",
            reason: "required dependency of a matched extension"
          } satisfies PracticePlanProposal
        })

        const order: Array<string> = []
        const visit = (id: string): void => {
          if (order.includes(id)) return
          const entry = byId.get(id)
          for (const dependency of entry?.manifest.requires ?? []) {
            if (requiredIds.has(dependency.id)) visit(dependency.id)
          }
          order.push(id)
        }
        for (const proposal of proposed) visit(proposal.id)

        const missingDependencies: Array<{ id: string; range: string | null }> = []
        const conflicts: Array<string> = []
        const permissionReview: Array<PermissionReviewEntry> = []
        for (const proposal of proposed) {
          const entry = byId.get(proposal.id)
          if (!entry) continue
          const resolution: InstallPlan = yield* registry.resolveInstallPlan(entry.manifest)
          missingDependencies.push(...resolution.missing)
          conflicts.push(...resolution.conflicts)
          permissionReview.push(...reviewPermissions(entry.manifest))
        }

        const declaredJurisdictions = proposed.flatMap(
          (proposal) => byId.get(proposal.id)?.manifest.legalScope?.jurisdictions ?? []
        )
        const jurisdictionByLower = new Map<string, string>()
        for (const declared of declaredJurisdictions) {
          const trimmed = declared.trim()
          if (!trimmed || trimmed === "*") continue
          const lower = trimmed.toLowerCase()
          if (!tokens.includes(lower)) continue
          if (!jurisdictionByLower.has(lower)) jurisdictionByLower.set(lower, trimmed)
        }
        const jurisdictions = Array.from(jurisdictionByLower.values()).sort((left, right) =>
          left.localeCompare(right)
        )
        const matterTypes = proposed.flatMap((proposal) => byId.get(proposal.id)?.manifest.legalScope?.matterTypes ?? [])
        const practiceAreas = proposed.flatMap((proposal) => byId.get(proposal.id)?.manifest.legalScope?.practiceAreas ?? [])
        const workflows = proposed
          .map((proposal) => byId.get(proposal.id)?.manifest)
          .flatMap((manifest) => (manifest?.contributions?.workflowProviders ?? []).map((provider) => provider.id))

        const basePlan = {
          description,
          requirements: {
            jurisdictions: Array.from(new Set(jurisdictions)),
            matterTypes: Array.from(new Set(matterTypes)),
            practiceAreas: Array.from(new Set(practiceAreas)),
            workflows: Array.from(new Set(workflows)),
            categories: Array.from(new Set(proposed.map((proposal) => proposal.publicCategory)))
          },
          proposed,
          order,
          missingDependencies,
          conflicts,
          permissionReview: permissionReview.map((review) => ({
            capability: review.capability,
            allowed: review.allowed,
            reason: review.reason
          }))
        }
        return {
          ...basePlan,
          planHash: sha256Hex(canonicalJson(basePlan))
        } satisfies PracticeInstallationPlan
      })

      const providers = Effect.fn("PracticeConfigService.providers")(function*(input?: {
        readonly contract?: string
      }) {
        const entries = yield* registry.contributions()
        const contracts = Array.from(new Set(entries.map((entry) => entry.contract)))
          .filter((contract) => PROVIDER_CONTRACTS.has(contract))
          .filter((contract) => input?.contract === undefined || contract === input.contract)
          .sort((left, right) => left.localeCompare(right))
        const result: Array<ProviderListEntry> = []
        for (const contract of contracts) {
          const byId = new Map<string, (typeof entries)[number]>()
          for (const entry of entries) {
            if (entry.contract !== contract) continue
            if (!byId.has(entry.contributionId)) byId.set(entry.contributionId, entry)
          }
          const providerEntries = Array.from(byId.values())
            .sort(
              (left, right) =>
                right.priority - left.priority || left.contributionId.localeCompare(right.contributionId)
            )
            .map((entry) => ({
              id: entry.contributionId,
              label: providerLabel(entry.payload, entry.contributionId),
              extensionId: entry.extensionId,
              version: entry.version,
              priority: entry.priority,
              source: entry.source
            }))
          const routedProviderId = yield* registry.providerRouting(contract)
          const selected = yield* registry.selectProvider(contract).pipe(Effect.option)
          const selectedProviderId = selected._tag === "Some" ? selected.value : null
          const selection: ProviderListEntry["selection"] =
            providerEntries.length === 0
              ? "none"
              : routedProviderId !== null
                ? selectedProviderId === null
                  ? "invalid_route"
                  : "routed"
                : providerEntries.length === 1
                  ? "auto"
                  : "ambiguous"
          result.push({
            contract,
            providers: providerEntries,
            routedProviderId,
            selectedProviderId,
            selection
          })
        }
        return result
      })

      const routeProvider = Effect.fn("PracticeConfigService.routeProvider")(function*(input: {
        readonly actor: ActorContext
        readonly contract: string
        readonly providerId: string
      }) {
        yield* registry.setProviderRouting({
          actor: input.actor,
          contract: input.contract,
          providerId: input.providerId
        })
        return { contract: input.contract, providerId: input.providerId }
      })

      const install = Effect.fn("PracticeConfigService.install")(function*(input: {
        readonly actor: ActorContext
        readonly planJson: string
        readonly approvalId: string
      }) {
        const parsed = yield* Effect.try({
          try: () => JSON.parse(input.planJson) as PracticeInstallationPlan,
          catch: () => new ValidationFailed({ field: "planJson", reason: "planJson must be valid JSON" })
        })
        if (!parsed.planHash || !Array.isArray(parsed.proposed)) {
          return yield* new ValidationFailed({
            field: "planJson",
            reason: "planJson must contain planHash and proposed extensions"
          })
        }
        const { planHash, ...basePlan } = parsed
        const recomputed = sha256Hex(canonicalJson(basePlan))
        if (recomputed !== planHash) {
          return yield* new ValidationFailed({
            field: "planHash",
            reason: "planHash does not match the plan contents"
          })
        }

        yield* approvals.verifyUnboundApproval({
          approvalId: input.approvalId,
          resource: "PracticeInstallationPlan",
          operation: "practice.install",
          contentHash: planHash,
          policyVersion: "practice-v1"
        })

        const activated: Array<string> = []
        for (const proposal of parsed.proposed) {
          const record = yield* registry.inspect(proposal.id).pipe(Effect.option)
          if (record._tag === "None") {
            return yield* new NotFound({ entity: "Extension", id: proposal.id })
          }
          const version = record.value.activeVersion ?? record.value.versions[0]?.version
          if (!version) {
            return yield* new ValidationFailed({
              field: "extensionId",
              reason: `Extension "${proposal.id}" has no installed version`
            })
          }
          yield* registry.activate(proposal.id, version)
          activated.push(proposal.id)
        }

        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO extension_records (id, extension_id, collection, record_key, matter_id, value_json, created_at, updated_at)
          VALUES (${makeId("extr")}, 'mvryks.practice', 'installation', ${planHash}, ${null},
                  ${JSON.stringify(parsed)}, ${now}, ${now})
          ON CONFLICT(extension_id, collection, record_key) DO UPDATE SET
            value_json = excluded.value_json, updated_at = excluded.updated_at
        `.pipe(Effect.mapError(toStorageError("PracticeConfigService.install.record")))
        yield* audit.append({
          actorUserId: input.actor.userId,
          performerKind: input.actor.performerKind,
          action: "practice.configured",
          subjectKind: "PracticeInstallationPlan",
          subjectId: planHash,
          detail: { activated }
        })

        return { planHash, activated }
      })

      return PracticeConfigService.of({ plan, providers, routeProvider, install })
    })
  )
}
