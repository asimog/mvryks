/** Shared capability contract types, entry constructors, and the immutable catalogue projection. */
import { JsonSchema, Schema } from "effect"
import * as Effect from "effect/Effect"
import { NotFound, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import type { DomainError } from "../domain/errors.ts"
import type { ActorContext, ExecutionChannel, PerformerKind, Role } from "../domain/models.ts"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import {
  CAPABILITY_AUTHORITIES,
  CAPABILITY_DELEGATIONS,
  isAgentDelegablePermission,
  isDirectGovernancePermission,
  isMcpSafePermission,
  isStaffVisiblePermission
} from "../domain/permissions.ts"
import type { CapabilityAuthority, CapabilityDelegation, CapabilityPermissions } from "../domain/permissions.ts"
import type { AppServices } from "../services/AppLayer.ts"

export const CAPABILITY_CATEGORIES = [
  "system",
  "service",
  "workspace",
  "staff",
  "client",
  "matter",
  "note",
  "task",
  "hearing",
  "calendar",
  "document",
  "approval",
  "audit",
  "jobs",
  "editor",
  "agent",
  "capabilities",
  "context",
  "codemode",
  "extension",
  "practice",
  "knowledge",
  "authority",
  "matterType",
  "practiceArea",
  "party",
  "customField",
  "dashboard",
  "schedule",
  "memory",
  "reviewTable",
  "thread",
  "workspaceSession",
  "verification"
] as const

export type CapabilityCategory = (typeof CAPABILITY_CATEGORIES)[number]

export type CapabilityExecutionType = "sync" | "job" | "runtime"

export {
  CAPABILITY_AUTHORITIES,
  CAPABILITY_DELEGATIONS,
  isAgentDelegablePermission,
  isDirectGovernancePermission,
  isMcpSafePermission,
  isStaffVisiblePermission
}
export type { CapabilityAuthority, CapabilityDelegation, CapabilityPermissions }

export type CapabilitySchema = Schema.Top & { readonly DecodingServices: never }

/**
 * The single capability contract. HTTP, CLI, MCP, desktop and agent tool surfaces
 * are projections of this descriptor; projections never carry their own metadata.
 */
export interface CapabilityContract<
  InputSchema extends CapabilitySchema = CapabilitySchema,
  OutputSchema extends Schema.Top = Schema.Top
> {
  readonly name: string
  readonly category: CapabilityCategory
  readonly description: string
  readonly inputSchema: InputSchema
  readonly outputSchema: OutputSchema
  readonly errorTags: ReadonlyArray<DomainError["_tag"]>
  readonly permissions: CapabilityPermissions
  readonly executionType: CapabilityExecutionType
  readonly supportsCancellation: boolean
  readonly skill?: string
  /** Advertised CLI invocation. Absent means the capability is not reachable from the CLI. */
  readonly cliAlias?: string
  /** Desktop IPC channel projected from this capability. */
  readonly desktopChannel?: string
  /** MCP tool name override; otherwise derived from the capability name by the generator. */
  readonly mcpTool?: string
  readonly mcpExposedByDefault: boolean
}

export interface CapabilityJsonSchemaPair {
  readonly draft2020_12: JsonSchema.Document<"draft-2020-12">
  readonly draft07: JsonSchema.Document<"draft-07">
}

export interface CapabilitySummary {
  readonly name: string
  readonly category: CapabilityCategory
  readonly description: string
  readonly permissions: CapabilityPermissions
  readonly actorRequired: boolean
  readonly authority: CapabilityAuthority
  readonly delegation: CapabilityDelegation
  readonly errorTags: ReadonlyArray<DomainError["_tag"]>
  readonly executionType: CapabilityExecutionType
  readonly supportsCancellation: boolean
  readonly skill?: string
  readonly cliAlias?: string
  readonly desktopChannel?: string
  readonly mcpExposedByDefault: boolean
  readonly inputFields: ReadonlyArray<string>
}

export interface CapabilityDescriptor extends CapabilitySummary {
  readonly inputJsonSchema: CapabilityJsonSchemaPair
  readonly outputJsonSchema: CapabilityJsonSchemaPair
}

export interface CapabilityQueryOptions {
  readonly category?: string
  readonly actorRole?: Role
}

export interface CapabilityExecutionOptions {
  readonly performerKind?: PerformerKind
  readonly assignment?: TrustedAssignmentContext
  readonly assignmentId?: string
  readonly approvalId?: string
  readonly channel?: ExecutionChannel
}

export type CapabilityHandler = (
  decodedInput: unknown,
  actor: ActorContext | undefined,
  assignment: TrustedAssignmentContext | undefined,
  catalogue: CapabilityCatalogue
) => Effect.Effect<unknown, DomainError, AppServices>

export interface CapabilityEntry {
  readonly definition: CapabilityContract
  readonly rawCheck?: (rawInput: unknown) => Effect.Effect<void, ValidationFailed>
  readonly handler?: CapabilityHandler
}

export interface CapabilityCatalogue {
  readonly entries: ReadonlyArray<CapabilityEntry>
  readonly definitions: ReadonlyArray<CapabilityContract>
  readonly entryByName: ReadonlyMap<string, CapabilityEntry>
  readonly find: (nameOrAlias: string) => CapabilityContract | null
  readonly list: (options?: CapabilityQueryOptions) => ReadonlyArray<CapabilitySummary>
  readonly search: (query: string, options?: CapabilityQueryOptions) => ReadonlyArray<CapabilitySummary>
  readonly describe: (nameOrAlias: string, options?: { readonly actorRole?: Role }) => CapabilityDescriptor | null
  readonly describeEffect: (
    nameOrAlias: string,
    actor?: { readonly userId: string; readonly role: Role }
  ) => Effect.Effect<CapabilityDescriptor, NotFound | Unauthorized>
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

export const toCapabilitySummary = (definition: CapabilityContract): CapabilitySummary => ({
  name: definition.name,
  category: definition.category,
  description: definition.description,
  permissions: definition.permissions,
  actorRequired: definition.permissions.actorRequired,
  authority: definition.permissions.authority,
  delegation: definition.permissions.delegation,
  errorTags: definition.errorTags,
  executionType: definition.executionType,
  supportsCancellation: definition.supportsCancellation,
  ...(definition.skill !== undefined ? { skill: definition.skill } : {}),
  ...(definition.cliAlias !== undefined ? { cliAlias: definition.cliAlias } : {}),
  ...(definition.desktopChannel !== undefined ? { desktopChannel: definition.desktopChannel } : {}),
  mcpExposedByDefault: definition.mcpExposedByDefault,
  inputFields: extractInputFields(definition.inputSchema)
})

export const toCapabilityDescriptor = (definition: CapabilityContract): CapabilityDescriptor => ({
  ...toCapabilitySummary(definition),
  inputJsonSchema: toCapabilityJsonSchemas(definition.inputSchema),
  outputJsonSchema: toCapabilityJsonSchemas(definition.outputSchema)
})

const isVisibleToRole = (definition: CapabilityContract, actorRole: Role | undefined): boolean =>
  actorRole === "staff" ? isStaffVisiblePermission(definition.permissions) : true

/**
 * Builds the whole catalogue index once from the generated entry list. The result is
 * immutable; there is no module-level mutation and no second source of definitions.
 */
export const makeCapabilityCatalogue = (entries: ReadonlyArray<CapabilityEntry>): CapabilityCatalogue => {
  const entryByName = new Map<string, CapabilityEntry>()
  const aliasByName = new Map<string, CapabilityEntry>()
  for (const entry of entries) {
    const { definition } = entry
    if (entryByName.has(definition.name)) {
      throw new Error(`Duplicate capability name "${definition.name}"`)
    }
    entryByName.set(definition.name, entry)
    if (definition.cliAlias !== undefined) {
      const previous = aliasByName.get(definition.cliAlias)
      if (previous !== undefined && previous !== entry) {
        throw new Error(
          `Duplicate capability CLI alias "${definition.cliAlias}" for "${previous.definition.name}" and "${definition.name}"`
        )
      }
      aliasByName.set(definition.cliAlias, entry)
    }
  }
  const definitions = entries.map((entry) => entry.definition)

  const find = (nameOrAlias: string): CapabilityContract | null => {
    const key = nameOrAlias.trim().toLowerCase()
    if (!key) return null
    for (const definition of definitions) {
      if (definition.name.toLowerCase() === key) return definition
      if (definition.cliAlias !== undefined && definition.cliAlias.toLowerCase() === key) return definition
    }
    return null
  }

  const list = (options?: CapabilityQueryOptions): ReadonlyArray<CapabilitySummary> => {
    const category = options?.category?.trim().toLowerCase()
    return definitions
      .filter((definition) => {
        if (!isVisibleToRole(definition, options?.actorRole)) return false
        if (category && definition.category.toLowerCase() !== category) return false
        return true
      })
      .map(toCapabilitySummary)
  }

  const search = (query: string, options?: CapabilityQueryOptions): ReadonlyArray<CapabilitySummary> => {
    const q = query.trim().toLowerCase()
    const category = options?.category?.trim().toLowerCase()
    return definitions
      .filter((definition) => {
        if (!isVisibleToRole(definition, options?.actorRole)) return false
        if (category && definition.category.toLowerCase() !== category) return false
        if (!q) return true
        return (
          definition.name.toLowerCase().includes(q) ||
          (definition.cliAlias?.toLowerCase().includes(q) ?? false) ||
          definition.description.toLowerCase().includes(q) ||
          definition.category.toLowerCase().includes(q) ||
          (definition.skill?.toLowerCase().includes(q) ?? false)
        )
      })
      .map(toCapabilitySummary)
  }

  const describe = (
    nameOrAlias: string,
    options?: { readonly actorRole?: Role }
  ): CapabilityDescriptor | null => {
    const definition = find(nameOrAlias)
    if (!definition) return null
    if (!isVisibleToRole(definition, options?.actorRole)) return null
    return toCapabilityDescriptor(definition)
  }

  const describeEffect = (
    nameOrAlias: string,
    actor?: { readonly userId: string; readonly role: Role }
  ): Effect.Effect<CapabilityDescriptor, NotFound | Unauthorized> =>
    Effect.gen(function*() {
      const definition = find(nameOrAlias)
      if (!definition) {
        return yield* new NotFound({ entity: "Capability", id: nameOrAlias })
      }
      if (!isVisibleToRole(definition, actor?.role)) {
        return yield* new Unauthorized({
          actorId: actor?.userId ?? "unknown",
          action: `capabilities.describe:${definition.name}`,
          reason: `Capability "${definition.name}" is restricted to workspace owners`
        })
      }
      return toCapabilityDescriptor(definition)
    })

  return {
    entries,
    definitions,
    entryByName,
    find,
    list,
    search,
    describe,
    describeEffect
  }
}

export const defineExecutable = <I extends CapabilitySchema, O extends Schema.Top>(
  definition: CapabilityContract<I, O>,
  handler: (ctx: {
    readonly input: I["Type"]
    readonly actor: ActorContext | undefined
    readonly assignment: TrustedAssignmentContext | undefined
    readonly catalogue: CapabilityCatalogue
  }) => Effect.Effect<O["Type"], DomainError, AppServices>,
  options?: {
    readonly rawCheck?: (rawInput: unknown) => Effect.Effect<void, ValidationFailed>
  }
): CapabilityEntry => ({
  definition,
  ...(options?.rawCheck !== undefined ? { rawCheck: options.rawCheck } : {}),
  handler: (decodedInput, actor, assignment, catalogue) =>
    handler({ input: decodedInput as I["Type"], actor, assignment, catalogue })
})

export const defineRuntime = <I extends CapabilitySchema, O extends Schema.Top>(
  definition: CapabilityContract<I, O>
): CapabilityEntry => ({
  definition
})

export const requireActor = (actor: ActorContext | undefined, capability: string): ActorContext => {
  if (!actor) {
    // Unreachable when actorRequired is true, kept for strict narrowing
    throw new Error(`Capability "${capability}" requires an actor context`)
  }
  return actor
}
