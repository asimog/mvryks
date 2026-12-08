/**
 * Capability catalogue facade.
 *
 * Composition lives in the generated index (one writer). This module keeps the
 * historical import surface and owns execution over the immutable catalogue.
 */
import { Schema } from "effect"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as SqlClient from "effect/sql/SqlClient"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import { ValidationFailed } from "../domain/errors.ts"
import type { DomainError } from "../domain/errors.ts"
import type { ActorContext, DocumentScopeKind, PerformerKind } from "../domain/models.ts"
import { ActorService } from "../features/actors/public.ts"
import type { AppServices } from "../services/AppLayer.ts"
import { requireCapabilityAuthority } from "../services/Authorization.ts"
import { PolicyService } from "../services/PolicyService.ts"
import { capabilityIndex } from "../contracts/index.generated.ts"
import { setCapabilityExecutor } from "./executor.ts"
import { requireActor } from "./catalogue-core.ts"
import type { CapabilityExecutionOptions, CapabilitySchema } from "./catalogue-core.ts"

export type {
  CapabilityAuthority,
  CapabilityCategory,
  CapabilityContract,
  CapabilityDelegation,
  CapabilityDescriptor,
  CapabilityEntry,
  CapabilityExecutionType,
  CapabilityJsonSchemaPair,
  CapabilityPermissions,
  CapabilityQueryOptions,
  CapabilitySchema,
  CapabilitySummary
} from "./catalogue-core.ts"

export {
  CAPABILITY_CATALOGUE,
  CAPABILITY_DEFINITIONS,
  CAPABILITY_ENTRIES,
  MCP_CORE_TOOLS,
  MCP_SAFE_TOOLS,
  capabilityIndex,
  describeCapability,
  describeCapabilityEffect,
  findCapabilityDefinition,
  listCapabilities,
  searchCapabilities
} from "../contracts/index.generated.ts"

export const decodeCapabilityInput = <S extends CapabilitySchema>(
  schema: S,
  raw: unknown
): Effect.Effect<S["Type"], ValidationFailed> =>
  Schema.decodeUnknownEffect(schema)(raw).pipe(
    Effect.mapError((err) => new ValidationFailed({ field: "payload", reason: String(err) }))
  )

export const executeCapability = Effect.fn("CapabilityCatalogue.executeCapability")(function*(
  name: string,
  actorInput: string | undefined,
  rawPayload: unknown,
  options?: CapabilityExecutionOptions
): Effect.fn.Return<unknown, DomainError, AppServices> {
  const resolved = capabilityIndex.find(name)
  const entry = resolved !== null ? capabilityIndex.entryByName.get(resolved.name) : undefined
  if (!entry) {
    return yield* new ValidationFailed({
      field: "capability",
      reason: `Unknown capability "${name}"`
    })
  }

  const { definition, rawCheck, handler } = entry
  if (definition.executionType === "runtime" || !handler) {
    return yield* new ValidationFailed({
      field: "capability",
      reason: `Capability "${name}" is a runtime/CLI operation and must be invoked via its runtime endpoint`
    })
  }

  const policy = yield* PolicyService
  let assignment: TrustedAssignmentContext | undefined = options?.assignment
  if (!assignment && options?.assignmentId) {
    assignment = yield* policy.resolveTrustedAssignment(options.assignmentId)
  }

  const actors = yield* ActorService
  const performerKind: PerformerKind = options?.performerKind ?? (assignment ? "agent" : "human")
  const effectiveActorInput = actorInput?.trim() || assignment?.actorHandle
  let actor: ActorContext | undefined

  if (definition.permissions.actorRequired) {
    if (!effectiveActorInput) {
      return yield* new ValidationFailed({
        field: "actor",
        reason: `Capability "${name}" requires an explicit actor handle or userId`
      })
    }
    actor = yield* actors.resolveActor(effectiveActorInput, performerKind)
  } else if (effectiveActorInput) {
    actor = yield* actors.resolveActor(effectiveActorInput, performerKind)
  }

  if (
    definition.permissions.authority === "workspace_owner" ||
    definition.permissions.authority === "matter_authority"
  ) {
    const sqlOpt = yield* Effect.serviceOption(SqlClient.SqlClient)
    const rawObj =
      typeof rawPayload === "object" && rawPayload !== null
        ? (rawPayload as Record<string, unknown>)
        : {}
    const rawMatterId = typeof rawObj.matterId === "string" ? rawObj.matterId : undefined
    yield* requireCapabilityAuthority(requireActor(actor, name), definition.name, definition.permissions, {
      ...(Option.isSome(sqlOpt) ? { sql: sqlOpt.value } : {}),
      ...(rawMatterId !== undefined ? { matterId: rawMatterId } : {})
    })
  }

  const decodedInput = yield* (rawCheck ? rawCheck(rawPayload ?? {}) : Effect.void).pipe(
    Effect.andThen(decodeCapabilityInput(definition.inputSchema, rawPayload ?? {}))
  )

  if (actor) {
    const payloadObj =
      typeof decodedInput === "object" && decodedInput !== null
        ? (decodedInput as Record<string, unknown>)
        : {}
    const matterIdVal = typeof payloadObj.matterId === "string" ? payloadObj.matterId : undefined
    const scopeKindVal =
      payloadObj.scopeKind === "matter" ||
      payloadObj.scopeKind === "personal" ||
      payloadObj.scopeKind === "firm" ||
      payloadObj.scopeKind === "legal_source"
        ? (payloadObj.scopeKind as DocumentScopeKind)
        : undefined
    const scopeOwnerIdVal =
      typeof payloadObj.scopeOwnerId === "string" ? payloadObj.scopeOwnerId : undefined
    const targetDocVal =
      typeof payloadObj.documentId === "string"
        ? payloadObj.documentId
        : typeof payloadObj.targetDocumentId === "string"
          ? payloadObj.targetDocumentId
          : undefined
    const approvalIdVal =
      options?.approvalId ?? (typeof payloadObj.approvalId === "string" ? payloadObj.approvalId : undefined)

    yield* policy.enforce(
      {
        assignment,
        actor,
        capability: definition.name,
        action: definition.name,
        permissions: definition.permissions,
        ...(options?.channel !== undefined ? { channel: options.channel } : {}),
        resource: {
          kind: definition.category,
          ...(targetDocVal !== undefined ? { id: targetDocVal } : {}),
          ...(matterIdVal !== undefined ? { matterId: matterIdVal } : {}),
          ...(scopeKindVal !== undefined ? { scopeKind: scopeKindVal } : {}),
          ...(scopeOwnerIdVal !== undefined ? { scopeOwnerId: scopeOwnerIdVal } : {})
        }
      },
      approvalIdVal !== undefined ? { approvalId: approvalIdVal } : undefined
    )
  }

  return yield* handler(decodedInput, actor, assignment, capabilityIndex)
})

setCapabilityExecutor((name, actorHandle, payload, options) =>
  // oxlint-disable-next-line effecttsgo/unsafe-effect-type-assertion -- execution runs inside the AppServices layer
  executeCapability(name, actorHandle, payload, options) as Effect.Effect<unknown, DomainError, never>
)
