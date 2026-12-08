import { timingSafeEqual } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import { Schema } from "effect"
import * as McpProtocol from "effect/ai/McpProtocol"
import * as McpSchema from "effect/ai/McpSchema"
import * as McpServer from "effect/ai/McpServer"
import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import {
  MCP_CORE_TOOLS,
  MCP_SAFE_TOOLS,
  executeCapability,
  findCapabilityDefinition
} from "../capabilities/catalogue.ts"
import { CapabilityDescriptorOutputSchema, CapabilitySummaryOutputSchema } from "../capabilities/schemas.ts"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import type { DomainError } from "../domain/errors.ts"
import type { ActorContext } from "../domain/models.ts"
import { ActorService } from "../features/actors/public.ts"
import type { AppServices } from "../services/AppLayer.ts"
import { AuthService } from "../features/auth/public.ts"
import { PolicyService } from "../services/PolicyService.ts"

const formatDomainError = (err: DomainError): string => {
  switch (err._tag) {
    case "Unauthorized":
      return `[Unauthorized] ${err.reason}`
    case "NotFound":
      return `[NotFound] ${err.entity} "${err.id}" was not found`
    case "ValidationFailed":
      return `[ValidationFailed] ${err.field}: ${err.reason}`
    case "ShareUnavailable":
      return `[ShareUnavailable] ${err.path}: ${err.reason}`
    case "ApprovalRequired":
      return `[ApprovalRequired] ${err.action} on ${err.subjectKind} ${err.subjectId}`
    case "FileConflict":
      return `[FileConflict] ${err.relativePath}: expected ${err.expectedSha256}, actual ${err.actualSha256}`
    case "StorageError":
      return `[StorageError] ${err.operation}: ${err.detail}`
  }
}

interface ResolvedMcpCaller {
  readonly actor: ActorContext
  readonly assignment?: TrustedAssignmentContext | undefined
}

class CurrentMcpCaller extends Context.Service<CurrentMcpCaller, ResolvedMcpCaller>()(
  "mvryks/McpRequestCaller"
) {}

const capabilityDefinition = (capability: string) => {
  const definition = findCapabilityDefinition(capability)
  if (!definition) {
    throw new Error(`Unknown capability "${capability}" in the generated MCP projection`)
  }
  return definition
}

/**
 * Progressive disclosure: three stable core tools. Everything else is the generated
 * safe projection of the capability contract.
 */
export const capability_search = Tool.make("capability_search", {
  description:
    "Search the mvryks capability catalogue by keyword and optional category. Follow with capability_describe for JSON Schemas, then capability_execute.",
  parameters: Schema.Struct({
    query: Schema.optional(Schema.String),
    category: Schema.optional(Schema.String)
  }),
  success: Schema.Array(CapabilitySummaryOutputSchema),
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const capability_describe = Tool.make("capability_describe", {
  description:
    "Describe one mvryks capability: permissions, execution type, and Draft 2020-12 / Draft-07 input and output JSON Schemas.",
  parameters: Schema.Struct({ name: Schema.String }),
  success: CapabilityDescriptorOutputSchema,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

export const capability_execute = Tool.make("capability_execute", {
  description:
    "Execute any catalogued mvryks capability. Policy, assignment scope, approval gates, and actor authority are enforced by the canonical capability layer.",
  parameters: Schema.Struct({
    capability: Schema.String,
    payload: Schema.optional(Schema.Unknown),
    approvalId: Schema.optional(Schema.String)
  }),
  success: Schema.Unknown,
  failure: Schema.String,
  failureMode: "return",
  dependencies: [CurrentMcpCaller]
})

const generatedSafeTools = MCP_SAFE_TOOLS.map(({ tool, capability }) => {
  const definition = capabilityDefinition(capability)
  return Tool.make(tool, {
    description: definition.description,
    parameters: definition.inputSchema,
    success: definition.outputSchema,
    failure: Schema.String,
    failureMode: "return",
    dependencies: [CurrentMcpCaller]
  })
})

export const MvryksToolkit = Toolkit.make(
  capability_search,
  capability_describe,
  capability_execute,
  ...generatedSafeTools
)

/** Every registered tool mapped to exactly one capability definition. */
export const MCP_TOOL_CAPABILITIES: Readonly<Record<string, string>> = Object.fromEntries(
  [...MCP_CORE_TOOLS, ...MCP_SAFE_TOOLS].map((projection) => [projection.tool, projection.capability] as const)
)

export const MCP_REGISTERED_TOOLS: ReadonlyArray<string> = Object.keys(MCP_TOOL_CAPABILITIES)

type MvryksToolHandlers = Toolkit.HandlersFrom<Toolkit.Tools<typeof MvryksToolkit>>

const CORE_TOOL_NAMES = new Set(MCP_CORE_TOOLS.map((projection) => projection.tool))

/**
 * Unscoped HTTP MCP is a legacy path (production requires a worker token plus an
 * assignment). When it is enabled, only these three tools are listed.
 */
const UNSCOPED_SAFE_TOOLS = new Set(["workspace_status", "matter_list", "matter_resolve_context"])

export interface MvryksMcpRegistrationOptions {
  readonly envAssignmentId?: string | undefined
  readonly expectedBearerToken?: string | undefined
  readonly requireWorkerToken?: boolean | undefined
  readonly restrictUnscopedByDefault?: boolean | undefined
  readonly onApprovalRequired?: ((info: {
    readonly assignment: TrustedAssignmentContext
    readonly assignmentId: string
    readonly capability: string
    readonly payload: unknown
    readonly action: string
    readonly subjectKind: string
    readonly subjectId: string
    readonly contentHash?: string | undefined
    readonly targetDocId?: string | undefined
    readonly targetVersion?: number | undefined
  }) => Effect.Effect<void, never, AppServices> | void) | undefined
}

const constantTimeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.byteLength !== bufB.byteLength) return false
  return timingSafeEqual(bufA, bufB)
}

const getHeader = (headers: Readonly<Record<string, string | undefined>>, key: string): string | undefined => {
  const direct = headers[key]
  if (typeof direct === "string" && direct.trim()) return direct.trim()
  const lower = key.toLowerCase()
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower && typeof v === "string" && v.trim()) {
      return v.trim()
    }
  }
  return undefined
}

export const makeMvryksMcpRegistrations = (
  actorHandle: string,
  assignment?: TrustedAssignmentContext,
  options?: MvryksMcpRegistrationOptions
): Layer.Layer<never, never, AppServices> => {
  const callerMiddleware = McpServer.middleware<{ provides: CurrentMcpCaller }>()(
    Effect.gen(function*() {
      const actors = yield* ActorService
      const policy = yield* PolicyService
      const authOpt = yield* Effect.serviceOption(AuthService)

      return (effect, { headers }) =>
        Effect.gen(function*() {
          const authHeader = getHeader(headers as Record<string, string | undefined>, "authorization")
          const rawBearer =
            authHeader && /^Bearer\s+/i.test(authHeader)
              ? authHeader.replace(/^Bearer\s+/i, "").trim()
              : undefined

          const headerAssignmentId = getHeader(headers as Record<string, string | undefined>, "x-mvryks-assignment")
          const headerActor = getHeader(headers as Record<string, string | undefined>, "x-mvryks-actor")
          if (headerActor !== undefined) {
            return yield* new McpSchema.InvalidRequest({
              message: "x-mvryks-actor is not accepted; the assignment actor is authoritative"
            })
          }

          if (options?.requireWorkerToken) {
            if (!rawBearer) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: missing Bearer worker token for /mcp"
              })
            }
            if (Option.isNone(authOpt)) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: AuthService unavailable to validate worker token for /mcp"
              })
            }
            const workerToken = yield* authOpt.value.resolveWorkerToken(rawBearer)
            if (!workerToken) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: invalid, expired, or revoked worker bearer token for /mcp"
              })
            }
            if (headerAssignmentId !== undefined && headerAssignmentId !== workerToken.assignmentId) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: x-mvryks-assignment must match the authenticated worker assignment"
              })
            }
            const resolvedAssignment = yield* policy.resolveTrustedAssignment(workerToken.assignmentId).pipe(
              Effect.mapError((err) => new McpSchema.InvalidRequest({ message: formatDomainError(err) }))
            )
            if (resolvedAssignment.actorId !== workerToken.actor.userId) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: assignment actor mismatch for /mcp worker token"
              })
            }
            return yield* Effect.provideService(effect, CurrentMcpCaller, {
              actor: workerToken.actor,
              assignment: resolvedAssignment
            })
          }

          if (options?.expectedBearerToken) {
            if (!rawBearer || !constantTimeEqual(options.expectedBearerToken, rawBearer)) {
              return yield* new McpSchema.InvalidRequest({
                message: "Unauthorized: missing or invalid Bearer token for /mcp"
              })
            }
          }

          const targetAssignmentId = headerAssignmentId ?? options?.envAssignmentId

          const resolvedAssignment = targetAssignmentId
            ? yield* policy.resolveTrustedAssignment(targetAssignmentId).pipe(
                Effect.mapError((err) => new McpSchema.InvalidRequest({ message: formatDomainError(err) }))
              )
            : assignment

          if (options?.expectedBearerToken && !resolvedAssignment) {
            return yield* new McpSchema.InvalidRequest({
              message: "HTTP MCP requires x-mvryks-assignment; unscoped owner authority is not accepted"
            })
          }

          const effectiveActorHandle = resolvedAssignment?.actorHandle ?? actorHandle

          const resolvedActor = yield* actors.resolveAssignmentActor(effectiveActorHandle).pipe(
            Effect.mapError((err) => new McpSchema.InvalidRequest({ message: formatDomainError(err) }))
          )

          return yield* Effect.provideService(effect, CurrentMcpCaller, {
            actor: resolvedActor,
            assignment: resolvedAssignment
          })
        })
    })
  )

  const visibilityMiddleware = McpServer.visibility(
    Effect.gen(function*() {
      const policy = yield* PolicyService
      return (req) =>
        Effect.gen(function*() {
          // Only filter discovery ("tools/list") via visibility; tool invocations route through
          // the canonical execution path so restricted calls fail with explicit diagnostics.
          if (req.method !== "tools/list") {
            return true
          }

          const capability = MCP_TOOL_CAPABILITIES[req.target]
          if (!capability) return false

          const caller = yield* CurrentMcpCaller
          if (caller.assignment) {
            const evalRes = policy.evaluate({
              assignment: caller.assignment,
              actor: caller.actor,
              capability,
              action: capability,
              resource: {
                kind: capability.split(".")[0] ?? "Capability",
                ...(caller.assignment.matterIds[0] !== undefined
                  ? { matterId: caller.assignment.matterIds[0] }
                  : {})
              }
            })
            return evalRes.decision !== "DENY"
          }

          if (CORE_TOOL_NAMES.has(req.target)) return true

          const definition = findCapabilityDefinition(capability)
          if (!definition || !definition.mcpExposedByDefault) return false

          if (options?.restrictUnscopedByDefault && !UNSCOPED_SAFE_TOOLS.has(req.target)) {
            return false
          }

          if (
            caller.actor.role === "staff" &&
            (definition.permissions.authority === "workspace_owner" ||
              (definition.permissions.authority === "matter_authority" &&
                definition.permissions.delegation === "none"))
          ) {
            return false
          }
          return true
        })
    })
  )

  const handlersLayer = MvryksToolkit.toLayer(
    Effect.gen(function*() {
      const appContext = yield* Effect.context<AppServices>()

      const runCapability = (
        caller: ResolvedMcpCaller,
        capability: string,
        payload: unknown,
        approvalId?: string,
        runtimeOptions?: { readonly allowUnscoped?: boolean }
      ): Effect.Effect<unknown, string> => {
        const definition = findCapabilityDefinition(capability)
        if (!definition) {
          return Effect.fail(`Unknown capability "${capability}"`)
        }
        if (definition.executionType === "runtime") {
          return Effect.fail(`Capability "${capability}" is a runtime operation and is not callable over MCP`)
        }
        if (!runtimeOptions?.allowUnscoped && !caller.assignment && !definition.mcpExposedByDefault) {
          return Effect.fail(
            `Capability "${capability}" is not exposed over unscoped MCP; use an assignment-scoped worker.`
          )
        }
        return executeCapability(capability, caller.actor.handle, payload, {
          performerKind: caller.actor.performerKind,
          channel: "direct",
          ...(caller.assignment !== undefined ? { assignment: caller.assignment } : {}),
          ...(approvalId !== undefined ? { approvalId } : {})
        }).pipe(
          Effect.provideContext(appContext),
          Effect.tapError((err) => {
            if (err._tag === "ApprovalRequired" && caller.assignment && options?.onApprovalRequired) {
              const out = options.onApprovalRequired({
                assignment: caller.assignment,
                assignmentId: caller.assignment.assignmentId,
                capability,
                payload,
                action: err.action,
                subjectKind: err.subjectKind,
                subjectId: err.subjectId,
                ...(err.contentHash !== undefined ? { contentHash: err.contentHash } : {}),
                ...(err.targetDocId !== undefined ? { targetDocId: err.targetDocId } : {}),
                ...(err.targetVersion !== undefined ? { targetVersion: err.targetVersion } : {})
              })
              if (Effect.isEffect(out)) {
                return out.pipe(Effect.provideContext(appContext), Effect.ignore)
              }
            }
            return Effect.void
          }),
          Effect.mapError(formatDomainError)
        )
      }

      type ToolHandler = (params: unknown) => Effect.Effect<unknown, string, CurrentMcpCaller>

      const handlers: Record<string, ToolHandler> = {
        capability_search: (params) => {
          const input = params as { readonly query?: string; readonly category?: string }
          const query = input.query?.trim() ?? ""
          const categoryPayload =
            input.category !== undefined ? { category: input.category } : {}
          const filterByCategory = (result: unknown): unknown => {
            if (input.category === undefined || !Array.isArray(result)) return result
            const wanted = input.category.toLowerCase()
            return result.filter((entry) => {
              if (typeof entry !== "object" || entry === null) return false
              const category = (entry as { readonly category?: unknown }).category
              return typeof category === "string" && category.toLowerCase() === wanted
            })
          }
          return CurrentMcpCaller.use((caller) =>
            query.length > 0
              ? runCapability(caller, "capabilities.search", { query }, undefined, { allowUnscoped: true }).pipe(
                  Effect.map(filterByCategory)
                )
              : runCapability(caller, "capabilities.list", categoryPayload, undefined, { allowUnscoped: true })
          )
        },
        capability_describe: (params) => {
          const input = params as { readonly name: string }
          return CurrentMcpCaller.use((caller) =>
            runCapability(caller, "capabilities.describe", { name: input.name }, undefined, {
              allowUnscoped: true
            })
          )
        },
        capability_execute: (params) => {
          const input = params as {
            readonly capability: string
            readonly payload?: unknown
            readonly approvalId?: string
          }
          return CurrentMcpCaller.use((caller) =>
            runCapability(caller, input.capability, input.payload ?? {}, input.approvalId)
          )
        }
      }

      for (const { tool, capability } of MCP_SAFE_TOOLS) {
        handlers[tool] = (params) =>
          CurrentMcpCaller.use((caller) => runCapability(caller, capability, params ?? {}))
      }

      // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- generated dynamic toolkit; check:contracts proves the handler map is complete
      return handlers as unknown as MvryksToolHandlers
    })
  )
  // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- generated dynamic toolkit; the daemon provides AppServices
  return McpServer.toolkit(MvryksToolkit).pipe(
    Layer.provide(visibilityMiddleware.combine(callerMiddleware).layer),
    Layer.provide(handlersLayer)
  ) as unknown as Layer.Layer<never, never, AppServices>
}

export const MVRYKS_MCP_PROTOCOLS = [
  McpProtocol.v2025_11_25,
  McpProtocol.v2025_06_18,
  McpProtocol.v2025_03_26,
  McpProtocol.v2024_11_05
] as const
