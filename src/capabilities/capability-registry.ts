/**
 * Query layer over the composed capability catalogue. Keeping this in its own
 * module lets the capability-discovery domain call list/search/describe without a
 * circular import back to the composer.
 */
import * as Effect from "effect/Effect"
import { JsonSchema, Schema } from "effect"
import type {
  CapabilityDefinition,
  CapabilityDescriptor,
  CapabilityJsonSchemaPair,
  CapabilitySummary
} from "./catalogue-core.ts"
import { NotFound, Unauthorized } from "../domain/errors.ts"
import type { Role } from "../domain/models.ts"

let catalogue: ReadonlyArray<CapabilityDefinition> = []

export const setCapabilityCatalogue = (definitions: ReadonlyArray<CapabilityDefinition>): void => {
  catalogue = definitions
}

export const toCapabilityJsonSchemas = (schema: Schema.Constraint): CapabilityJsonSchemaPair => {
  const draft2020_12 = Schema.toJsonSchemaDocument(schema)
  const draft07 = JsonSchema.toDocumentDraft07(draft2020_12)
  return { draft2020_12, draft07 }
}

const extractInputFields = (inputSchema: Schema.Constraint): ReadonlyArray<string> => {
  const doc = Schema.toJsonSchemaDocument(inputSchema)
  const props = doc.schema.properties
  if (typeof props === "object" && props !== null && !Array.isArray(props)) {
    return Object.keys(props)
  }
  return []
}

const toCapabilitySummary = (def: CapabilityDefinition): CapabilitySummary => ({
  name: def.name,
  category: def.category,
  cliCommand: def.cliCommand,
  description: def.description,
  permissions: def.permissions,
  actorRequired: def.permissions.actorRequired,
  ownerOnly: def.permissions.ownerOnly,
  errorTags: def.errorTags,
  executionType: def.executionType,
  supportsCancellation: def.supportsCancellation,
  ...(def.relatedSkill !== undefined ? { relatedSkill: def.relatedSkill } : {}),
  mcpExposedByDefault: def.mcpExposedByDefault,
  inputFields: extractInputFields(def.inputSchema)
})

const toCapabilityDescriptor = (def: CapabilityDefinition): CapabilityDescriptor => ({
  ...toCapabilitySummary(def),
  inputJsonSchema: toCapabilityJsonSchemas(def.inputSchema),
  outputJsonSchema: toCapabilityJsonSchemas(def.outputSchema)
})

const isVisibleToRole = (def: CapabilityDefinition, actorRole: Role | undefined): boolean =>
  actorRole === "staff" ? !def.permissions.ownerOnly : true

export const findCapabilityDefinition = (nameOrCommand: string): CapabilityDefinition | null => {
  const key = nameOrCommand.trim().toLowerCase()
  if (!key) return null
  for (const def of catalogue) {
    if (def.name.toLowerCase() === key || def.cliCommand.toLowerCase() === key) {
      return def
    }
  }
  return null
}

export const listCapabilities = (options?: {
  readonly category?: string
  readonly actorRole?: Role
}): ReadonlyArray<CapabilitySummary> => {
  const category = options?.category?.trim().toLowerCase()
  return catalogue
    .filter((def) => {
      if (!isVisibleToRole(def, options?.actorRole)) return false
      if (category && def.category.toLowerCase() !== category) return false
      return true
    })
    .map(toCapabilitySummary)
}

export const searchCapabilities = (
  query: string,
  options?: {
    readonly category?: string
    readonly actorRole?: Role
  }
): ReadonlyArray<CapabilitySummary> => {
  const q = query.trim().toLowerCase()
  const category = options?.category?.trim().toLowerCase()
  return catalogue
    .filter((def) => {
      if (!isVisibleToRole(def, options?.actorRole)) return false
      if (category && def.category.toLowerCase() !== category) return false
      if (!q) return true
      return (
        def.name.toLowerCase().includes(q) ||
        def.cliCommand.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q) ||
        (def.relatedSkill?.toLowerCase().includes(q) ?? false)
      )
    })
    .map(toCapabilitySummary)
}

export const describeCapability = (
  nameOrCommand: string,
  options?: { readonly actorRole?: Role }
): CapabilityDescriptor | null => {
  const def = findCapabilityDefinition(nameOrCommand)
  if (!def) return null
  if (!isVisibleToRole(def, options?.actorRole)) return null
  return toCapabilityDescriptor(def)
}

export const describeCapabilityEffect = (
  nameOrCommand: string,
  actor?: { readonly userId: string; readonly role: Role }
): Effect.Effect<CapabilityDescriptor, NotFound | Unauthorized> =>
  Effect.gen(function*() {
    const def = findCapabilityDefinition(nameOrCommand)
    if (!def) {
      return yield* new NotFound({ entity: "Capability", id: nameOrCommand })
    }
    if (!isVisibleToRole(def, actor?.role)) {
      return yield* new Unauthorized({
        actorId: actor?.userId ?? "unknown",
        action: `capabilities.describe:${def.name}`,
        reason: `Capability "${def.name}" is restricted to workspace owners`
      })
    }
    return toCapabilityDescriptor(def)
  })
