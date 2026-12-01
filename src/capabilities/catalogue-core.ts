/** Shared capability types and entry constructors. */
import { Schema, JsonSchema } from "effect";
import { ValidationFailed } from "../domain/errors.ts";
import type { DomainError } from "../domain/errors.ts";
import { PerformerKind, ActorContext, ExecutionChannel } from "../domain/models.ts";
import { TrustedAssignmentContext } from "../domain/assignment.ts";
import * as Effect from "effect/Effect";
import type { AppServices } from "../services/AppLayer.ts";
export type CapabilityCategory =
  | "system"
  | "service"
  | "workspace"
  | "staff"
  | "client"
  | "matter"
  | "note"
  | "task"
  | "hearing"
  | "calendar"
  | "document"
  | "approval"
  | "audit"
  | "jobs"
  | "editor"
  | "agent"
  | "capabilities"
  | "context"
  | "codemode"
  | "extension"
  | "practice"
  | "knowledge"
  | "authority"
  | "matterType"
  | "practiceArea"
  | "party"
  | "customField"
  | "dashboard"
  | "schedule"
  | "memory"
  | "reviewTable"
  | "thread"
  | "workspaceSession"

export type CapabilityExecutionType = "sync" | "job" | "runtime"

export interface CapabilityPermissions {
  readonly actorRequired: boolean
  readonly ownerOnly: boolean
  readonly approvalRequired: boolean
}

export type CapabilitySchema = Schema.Top & { readonly DecodingServices: never }

export interface CapabilityDefinition<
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
  readonly relatedSkill?: string
  readonly cliCommand: string
  readonly mcpExposedByDefault: boolean
}

export interface CapabilityJsonSchemaPair {
  readonly draft2020_12: JsonSchema.Document<"draft-2020-12">
  readonly draft07: JsonSchema.Document<"draft-07">
}

export interface CapabilitySummary {
  readonly name: string
  readonly category: CapabilityCategory
  readonly cliCommand: string
  readonly description: string
  readonly permissions: CapabilityPermissions
  readonly actorRequired: boolean
  readonly ownerOnly: boolean
  readonly errorTags: ReadonlyArray<DomainError["_tag"]>
  readonly executionType: CapabilityExecutionType
  readonly supportsCancellation: boolean
  readonly relatedSkill?: string
  readonly mcpExposedByDefault: boolean
  readonly inputFields: ReadonlyArray<string>
}

export interface CapabilityDescriptor extends CapabilitySummary {
  readonly inputJsonSchema: CapabilityJsonSchemaPair
  readonly outputJsonSchema: CapabilityJsonSchemaPair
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
  assignment: TrustedAssignmentContext | undefined
) => Effect.Effect<unknown, DomainError, AppServices>

export interface CapabilityEntry {
  readonly definition: CapabilityDefinition
  readonly rawCheck?: (rawInput: unknown) => Effect.Effect<void, ValidationFailed>
  readonly handler?: CapabilityHandler
}

export const defineExecutable = <I extends CapabilitySchema, O extends Schema.Top>(
  definition: CapabilityDefinition<I, O>,
  handler: (ctx: {
    readonly input: I["Type"]
    readonly actor: ActorContext | undefined
    readonly assignment: TrustedAssignmentContext | undefined
  }) => Effect.Effect<O["Type"], DomainError, AppServices>,
  options?: {
    readonly rawCheck?: (rawInput: unknown) => Effect.Effect<void, ValidationFailed>
  }
): CapabilityEntry => ({
  definition,
  ...(options?.rawCheck !== undefined ? { rawCheck: options.rawCheck } : {}),
  handler: (decodedInput, actor, assignment) =>
    handler({ input: decodedInput as I["Type"], actor, assignment })
})

export const defineRuntime = <I extends CapabilitySchema, O extends Schema.Top>(
  definition: CapabilityDefinition<I, O>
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

