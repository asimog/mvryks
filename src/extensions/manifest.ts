import * as Effect from "effect/Effect"
import { JsonSchema, Schema } from "effect"
import YAML from "yaml"
import { CustomFieldDataType } from "../capabilities/schemas.ts"
import { ValidationFailed } from "../domain/errors.ts"
import { PROVIDER_CONTRACT_KEYS } from "./sdk.ts"
import { isSemver } from "./semver.ts"

export const ExtensionKind = Schema.Literals(["atomic", "domain-package", "practice-profile"])
export type ExtensionKind = typeof ExtensionKind.Type

export const PublicCategory = Schema.Literals([
  "Legal",
  "Knowledge",
  "Research",
  "Workflows",
  "Agents and Tools",
  "Workspace"
])
export type PublicCategory = typeof PublicCategory.Type

export const TrustLevel = Schema.Literals(["Official", "Verified", "Private"])
export type TrustLevel = typeof TrustLevel.Type

export const DependencyRef = Schema.Struct({
  id: Schema.NonEmptyString,
  range: Schema.optional(Schema.String)
})
export type DependencyRef = typeof DependencyRef.Type

export const ProviderRef = Schema.Struct({
  contract: Schema.NonEmptyString,
  id: Schema.NonEmptyString,
  priority: Schema.optional(Schema.Finite)
})
export type ProviderRef = typeof ProviderRef.Type

export const ExtensionPermissions = Schema.Struct({
  capabilities: Schema.optional(Schema.Array(Schema.String)),
  filesystem: Schema.optional(Schema.Literals(["none", "read", "write"])),
  network: Schema.optional(Schema.Literals(["none", "allowlisted"])),
  secrets: Schema.optional(Schema.Array(Schema.String))
})
export type ExtensionPermissions = typeof ExtensionPermissions.Type

export const ContributionDescriptor = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  config: Schema.optional(Schema.Unknown)
})
export type ContributionDescriptor = typeof ContributionDescriptor.Type

export const CustomFieldSeed = Schema.Struct({
  name: Schema.NonEmptyString,
  label: Schema.NonEmptyString,
  description: Schema.optional(Schema.String),
  dataType: CustomFieldDataType,
  entityKind: Schema.NonEmptyString,
  required: Schema.optional(Schema.Boolean),
  validationJson: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  allowedValues: Schema.optional(Schema.Array(Schema.String)),
  matterTypes: Schema.optional(Schema.Array(Schema.String)),
  visibility: Schema.optional(Schema.Literals(["all", "owner", "staff"])),
  editPermission: Schema.optional(Schema.Literals(["owner", "owner_and_staff", "agents_with_approval"])),
  approvalRequired: Schema.optional(Schema.Boolean)
})
export type CustomFieldSeed = typeof CustomFieldSeed.Type

export const MatterTypeSeed = Schema.Struct({
  slug: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite)
})
export type MatterTypeSeed = typeof MatterTypeSeed.Type

export const PracticeAreaSeed = Schema.Struct({
  slug: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  description: Schema.optional(Schema.String),
  sortOrder: Schema.optional(Schema.Finite)
})
export type PracticeAreaSeed = typeof PracticeAreaSeed.Type

export const ExtensionContributions = Schema.Struct({
  tools: Schema.optional(Schema.Array(ContributionDescriptor)),
  skills: Schema.optional(Schema.Array(Schema.String)),
  commands: Schema.optional(Schema.Array(ContributionDescriptor)),
  hooks: Schema.optional(Schema.Array(ContributionDescriptor)),
  uiPanels: Schema.optional(Schema.Array(ContributionDescriptor)),
  jurisdictionProviders: Schema.optional(Schema.Array(ContributionDescriptor)),
  courtAdapters: Schema.optional(Schema.Array(ContributionDescriptor)),
  statuteSourceProviders: Schema.optional(Schema.Array(ContributionDescriptor)),
  caseLawSourceProviders: Schema.optional(Schema.Array(ContributionDescriptor)),
  citationResolvers: Schema.optional(Schema.Array(ContributionDescriptor)),
  procedureProviders: Schema.optional(Schema.Array(ContributionDescriptor)),
  contractTypeProviders: Schema.optional(Schema.Array(ContributionDescriptor)),
  workflowProviders: Schema.optional(Schema.Array(ContributionDescriptor)),
  documentProcessors: Schema.optional(Schema.Array(ContributionDescriptor)),
  reviewTableSchemas: Schema.optional(Schema.Array(ContributionDescriptor)),
  eventTypes: Schema.optional(Schema.Array(ContributionDescriptor)),
  customFields: Schema.optional(Schema.Array(CustomFieldSeed)),
  matterTypes: Schema.optional(Schema.Array(MatterTypeSeed)),
  practiceAreas: Schema.optional(Schema.Array(PracticeAreaSeed))
})
export type ExtensionContributions = typeof ExtensionContributions.Type

export const ExtensionLegalScope = Schema.Struct({
  jurisdictions: Schema.optional(Schema.Array(Schema.String)),
  matterTypes: Schema.optional(Schema.Array(Schema.String)),
  practiceAreas: Schema.optional(Schema.Array(Schema.String))
})
export type ExtensionLegalScope = typeof ExtensionLegalScope.Type

export const ExtensionManifest = Schema.Struct({
  schemaVersion: Schema.Finite,
  id: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  version: Schema.NonEmptyString,
  kind: ExtensionKind,
  publicCategory: PublicCategory,
  trustLevel: TrustLevel,
  description: Schema.String,
  publisher: Schema.optional(Schema.String),
  license: Schema.optional(Schema.String),
  keywords: Schema.optional(Schema.Array(Schema.String)),
  requires: Schema.optional(Schema.Array(DependencyRef)),
  provides: Schema.optional(Schema.Array(ProviderRef)),
  conflicts: Schema.optional(Schema.Array(DependencyRef)),
  permissions: Schema.optional(ExtensionPermissions),
  contributions: Schema.optional(ExtensionContributions),
  legalScope: Schema.optional(ExtensionLegalScope),
  configSchema: Schema.optional(Schema.Unknown),
  entrypoints: Schema.optional(
    Schema.Struct({
      runtime: Schema.optional(Schema.String),
      tests: Schema.optional(Schema.String)
    })
  ),
  signature: Schema.optional(Schema.Unknown)
})
export type ExtensionManifest = typeof ExtensionManifest.Type

export const EXTENSION_ID_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/

const decodeManifest = Schema.decodeUnknownEffect(ExtensionManifest)

export const validateManifestObject = (
  raw: unknown
): Effect.Effect<ExtensionManifest, ValidationFailed> =>
  Effect.gen(function*() {
    const manifest = yield* decodeManifest(raw).pipe(
      Effect.mapError(
        (err) =>
          new ValidationFailed({
            field: "manifest",
            reason: String(err)
          })
      )
    )
    if (!EXTENSION_ID_PATTERN.test(manifest.id)) {
      return yield* new ValidationFailed({
        field: "manifest.id",
        reason: `Extension id "${manifest.id}" must be a lowercase reverse-dns identifier (e.g. mvryks.knowledge-rag)`
      })
    }
    if (manifest.schemaVersion !== 1) {
      return yield* new ValidationFailed({
        field: "manifest.schemaVersion",
        reason: `Unsupported manifest schemaVersion "${manifest.schemaVersion}" (expected 1)`
      })
    }
    if (!isSemver(manifest.version)) {
      return yield* new ValidationFailed({
        field: "manifest.version",
        reason: `Extension version "${manifest.version}" must be semver (major.minor.patch)`
      })
    }
    if (manifest.requires?.some((dep) => dep.id === manifest.id)) {
      return yield* new ValidationFailed({
        field: "manifest.requires",
        reason: "An extension cannot require itself"
      })
    }
    const providerKeys = new Set<string>()
    const canonicalProviderContracts = new Set<string>(PROVIDER_CONTRACT_KEYS)
    for (const provider of manifest.provides ?? []) {
      const key = `${provider.contract}:${provider.id}`
      if (providerKeys.has(key)) {
        return yield* new ValidationFailed({
          field: "manifest.provides",
          reason: `Duplicate provider declaration "${key}"`
        })
      }
      if (!canonicalProviderContracts.has(provider.contract)) {
        return yield* new ValidationFailed({
          field: "manifest.provides",
          reason: `Unknown provider contract "${provider.contract}" (expected one of: ${PROVIDER_CONTRACT_KEYS.join(", ")})`
        })
      }
      providerKeys.add(key)
    }
    return manifest
  })

export const parseExtensionManifest = (
  text: string,
  format: "yaml" | "json" = "yaml"
): Effect.Effect<ExtensionManifest, ValidationFailed> =>
  Effect.gen(function*() {
    const raw = yield* Effect.try({
      try: () => (format === "json" ? JSON.parse(text) : YAML.parse(text)) as unknown,
      catch: (err) =>
        new ValidationFailed({
          field: "manifest",
          reason: `Unable to parse ${format.toUpperCase()} manifest: ${err instanceof Error ? err.message : String(err)}`
        })
    })
    return yield* validateManifestObject(raw)
  })

export interface ContributionEntry {
  readonly contract: string
  readonly contributionId: string
  readonly priority: number
  readonly payload: unknown
}

const descriptorEntries = (
  contract: string,
  descriptors: ReadonlyArray<ContributionDescriptor> | undefined
): ReadonlyArray<ContributionEntry> =>
  (descriptors ?? []).map((descriptor) => ({
    contract,
    contributionId: descriptor.id,
    priority: 0,
    payload: descriptor
  }))

/**
 * Flattens manifest contributions into the registry's contract rows. This is the single mapping
 * between declarative manifest sections and stored `extension_contributions` rows.
 */
export const contributionEntries = (manifest: ExtensionManifest): ReadonlyArray<ContributionEntry> => {
  const c = manifest.contributions ?? {}

  const entries: Array<ContributionEntry> = [
    ...descriptorEntries("tool", c.tools),
    ...(c.skills ?? []).map((path) => ({
      contract: "skill",
      contributionId: path,
      priority: 0,
      payload: { path }
    })),
    ...descriptorEntries("command", c.commands),
    ...descriptorEntries("hook", c.hooks),
    ...descriptorEntries("ui.panel", c.uiPanels),
    ...descriptorEntries("jurisdiction.provider", c.jurisdictionProviders),
    ...descriptorEntries("court.adapter", c.courtAdapters),
    ...descriptorEntries("statute.source", c.statuteSourceProviders),
    ...descriptorEntries("caseLaw.source", c.caseLawSourceProviders),
    ...descriptorEntries("citation.resolver", c.citationResolvers),
    ...descriptorEntries("procedure.provider", c.procedureProviders),
    ...descriptorEntries("contract.type", c.contractTypeProviders),
    ...descriptorEntries("workflow.provider", c.workflowProviders),
    ...descriptorEntries("document.processor", c.documentProcessors),
    ...descriptorEntries("reviewTable.schema", c.reviewTableSchemas),
    ...descriptorEntries("event.type", c.eventTypes),
    ...(c.customFields ?? []).map((seed) => ({
      contract: "customField.seed",
      contributionId: `${seed.entityKind}:${seed.name}`,
      priority: 0,
      payload: seed
    })),
    ...(c.matterTypes ?? []).map((seed) => ({
      contract: "matterType.seed",
      contributionId: seed.slug,
      priority: 0,
      payload: seed
    })),
    ...(c.practiceAreas ?? []).map((seed) => ({
      contract: "practiceArea.seed",
      contributionId: seed.slug,
      priority: 0,
      payload: seed
    })),
    ...(manifest.provides ?? []).map((provider) => ({
      contract: provider.contract,
      contributionId: provider.id,
      priority: provider.priority ?? 0,
      payload: { provider: provider.id }
    }))
  ]

  // A manifest may declare a provider in `provides` and also describe it under contributions; the
  // richer descriptor wins and the row is stored once.
  const byKey = new Map<string, ContributionEntry>()
  for (const entry of entries) {
    const key = `${entry.contract}\u0000${entry.contributionId}`
    if (!byKey.has(key)) {
      byKey.set(key, entry)
    }
  }
  return Array.from(byKey.values())
}

export const manifestToJsonSchema = (): JsonSchema.Document<"draft-2020-12"> =>
  Schema.toJsonSchemaDocument(ExtensionManifest)
