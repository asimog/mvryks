import { Schema, SchemaTransformation } from "effect"
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
  HttpApiSecurity
} from "effect/http-api"
import { CurrentAuth } from "../domain/auth.ts"
import { CapabilityDescriptorOutputSchema, CapabilityEnvelopeSchema, CapabilitySummaryOutputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema } from "../capabilities/schemas.ts"
import { AgentMessageInputSchema, AgentPromptInputSchema, AgentRunInputSchema, AgentStartInputSchema } from "../features/agents/public.ts"
import { CodemodeRunFinishInputSchema, CodemodeRunOutputSchema, CodemodeRunStartInputSchema } from "../features/codemode/public.ts"
import { EditorCloseOutputSchema, EditorOpenInputSchema, EditorOpenOutputSchema, EditorSaveInputSchema, EditorSessionInfoOutputSchema, EditorTokenInputSchema } from "../features/editor/public.ts"
import {
  ApprovalRequired,
  FileConflict,
  NotFound,
  ShareUnavailable,
  StorageError,
  Unauthorized,
  ValidationFailed
} from "../domain/errors.ts"
import { DocumentVersion, JobRecord, Workspace } from "../domain/models.ts"

// ---------------------------------------------------------------------------
// Wire Envelope & Error Codecs (preserves Stage 1-3 JSON compatibility)
// ---------------------------------------------------------------------------

export const wireOkEnvelope = <S extends Schema.Top>(dataSchema: S) =>
  Schema.Struct({
    ok: Schema.Literal(true),
    data: dataSchema
  }).pipe(
    Schema.decodeTo(
      Schema.toType(dataSchema),
      SchemaTransformation.transform({
        decode: (wire) => (wire as { readonly data: S["Type"] }).data,
        encode: (data) => ({ ok: true as const, data })
      })
    )
  )

const wireDomainError = <Tag extends string, S extends Schema.Top & { readonly Encoded: { readonly _tag: Tag } }>(
  tag: Tag,
  schema: S,
  statusCode: number
) =>
  Schema.Struct({
    ok: Schema.Literal(false),
    error: Schema.Struct({
      tag: Schema.Literal(tag),
      detail: schema
    })
  }).pipe(
    Schema.decodeTo(
      Schema.toType(schema),
      SchemaTransformation.transform({
        decode: (wire) => (wire as { readonly error: { readonly detail: S["Type"] } }).error.detail,
        encode: (detail) => ({ ok: false as const, error: { tag, detail } })
      })
    ),
    HttpApiSchema.status(statusCode)
  )

export const WireValidationFailed = wireDomainError("ValidationFailed", ValidationFailed, 400)
export const WireUnauthorized = wireDomainError("Unauthorized", Unauthorized, 403)
export const WireApprovalRequired = wireDomainError("ApprovalRequired", ApprovalRequired, 403)
export const WireNotFound = wireDomainError("NotFound", NotFound, 404)
export const WireShareUnavailable = wireDomainError("ShareUnavailable", ShareUnavailable, 404)
export const WireFileConflict = wireDomainError("FileConflict", FileConflict, 409)
export const WireStorageError = wireDomainError("StorageError", StorageError, 500)

export const DomainErrorWireSchemas = [
  WireValidationFailed,
  WireUnauthorized,
  WireApprovalRequired,
  WireNotFound,
  WireShareUnavailable,
  WireFileConflict,
  WireStorageError
] as const

export class BearerUnauthorized extends Schema.TaggedError<
  BearerUnauthorized,
  { readonly brand: unique symbol }
>()("BearerUnauthorized", {
  reason: Schema.String
}) {}

export const WireBearerUnauthorized = Schema.Struct({
  ok: Schema.Literal(false),
  error: Schema.Struct({
    tag: Schema.Literal("Unauthorized"),
    reason: Schema.String
  })
}).pipe(
  Schema.decodeTo(
    Schema.toType(BearerUnauthorized),
    SchemaTransformation.transform({
      decode: (wire) => new BearerUnauthorized({ reason: wire.error.reason }),
      encode: (err) => ({ ok: false as const, error: { tag: "Unauthorized" as const, reason: err.reason } })
    })
  ),
  HttpApiSchema.status(401)
)

export class BearerAuthMiddleware extends HttpApiMiddleware.Service<BearerAuthMiddleware, { provides: CurrentAuth }>()(
  "mvryks/BearerAuth",
  {
    error: WireBearerUnauthorized,
    security: {
      bearer: HttpApiSecurity.bearer
    }
  }
) {}

// ---------------------------------------------------------------------------
// Endpoint Payload & Response Schemas
// ---------------------------------------------------------------------------

export const RpcSessionStateSchema = Schema.Struct({
  model: Schema.optional(Schema.Unknown),
  thinkingLevel: Schema.String,
  isStreaming: Schema.Boolean,
  isCompacting: Schema.Boolean,
  steeringMode: Schema.String,
  followUpMode: Schema.String,
  sessionFile: Schema.optional(Schema.String),
  sessionId: Schema.String,
  sessionName: Schema.optional(Schema.String),
  autoCompactionEnabled: Schema.Boolean,
  messageCount: Schema.Finite,
  pendingMessageCount: Schema.Finite
})

export const MaverickHealthStatusSchema = Schema.Literals(["stopped", "running", "degraded"])

export const MaverickSupervisorStatusSchema = Schema.Struct({
  status: MaverickHealthStatusSchema,
  actorHandle: Schema.NullOr(Schema.String),
  matterId: Schema.NullOr(Schema.String),
  workspaceCwd: Schema.NullOr(Schema.String),
  lastError: Schema.NullOr(Schema.String),
  session: Schema.NullOr(RpcSessionStateSchema)
})

export const SystemHealthOutputSchema = Schema.Struct({
  ok: Schema.Literal(true),
  pid: Schema.Finite,
  port: Schema.Finite,
  dbPath: Schema.String,
  startedAt: Schema.String,
  workspace: Schema.NullOr(Workspace),
  maverick: MaverickSupervisorStatusSchema
})

export const SystemShutdownOutputSchema = Schema.Struct({
  ok: Schema.Literal(true),
  shuttingDown: Schema.Boolean
})

export const CapabilitySummarySchema = CapabilitySummaryOutputSchema

export const EditorOpenHttpInputSchema = Schema.Struct({
  actor: Schema.String,
  ...EditorOpenInputSchema.fields
})

export const EditorSaveHttpInputSchema = Schema.Struct({
  actor: Schema.String,
  ...EditorSaveInputSchema.fields
})

export const EditorFontsEnsureInputSchema = Schema.Struct({
  outDir: Schema.optional(Schema.String)
})

export const EditorFontsEnsureOutputSchema = Schema.Struct({
  dir: Schema.String,
  allFontsJsPath: Schema.String,
  allFontsJsContent: Schema.String,
  files: Schema.Array(Schema.String)
})

export const AgentSessionSummarySchema = Schema.Struct({
  id: Schema.String,
  path: Schema.String,
  cwd: Schema.String,
  name: Schema.NullOr(Schema.String),
  parentSessionPath: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  modifiedAt: Schema.String,
  messageCount: Schema.Finite,
  firstMessage: Schema.String
})

export const AgentSessionDetailSchema = Schema.Struct({
  id: Schema.String,
  sessionFile: Schema.NullOr(Schema.String),
  cwd: Schema.String,
  name: Schema.NullOr(Schema.String),
  header: Schema.NullOr(Schema.Unknown),
  entries: Schema.Array(Schema.Unknown)
})

export const AgentSessionForkHttpInputSchema = Schema.Struct({
  cwd: Schema.optional(Schema.String),
  targetCwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

export const AgentSessionForkResultSchema = Schema.Struct({
  sourceSessionId: Schema.String,
  id: Schema.String,
  sessionFile: Schema.NullOr(Schema.String),
  cwd: Schema.String
})

export const AgentRunStatusValueSchema = Schema.Literals(["running", "paused", "completed", "aborted", "failed"])

export const AgentRunRecordSchema = Schema.Struct({
  runId: Schema.String,
  sessionId: Schema.String,
  status: AgentRunStatusValueSchema,
  prompt: Schema.String,
  error: Schema.NullOr(Schema.String),
  startedAt: Schema.String,
  finishedAt: Schema.NullOr(Schema.String)
})

// ---------------------------------------------------------------------------
// SSE Event Contract
// ---------------------------------------------------------------------------

export const MvryksMaverickServerEventSchema = Schema.Struct({
  channel: Schema.Literal("maverick"),
  event: Schema.Unknown,
  timestamp: Schema.String
})

export const MvryksJobServerEventSchema = Schema.Struct({
  channel: Schema.Literal("job"),
  job: JobRecord,
  timestamp: Schema.String
})

export const MvryksAguiServerEventSchema = Schema.Struct({
  channel: Schema.Literal("agui"),
  event: Schema.Unknown,
  timestamp: Schema.String
})

export const MvryksServerEventSchema = Schema.Union([
  MvryksMaverickServerEventSchema,
  MvryksJobServerEventSchema,
  MvryksAguiServerEventSchema
])
export type MvryksServerEvent = typeof MvryksServerEventSchema.Type

// ---------------------------------------------------------------------------
// HttpApi Groups & Contract
// ---------------------------------------------------------------------------

export const SystemGroup = HttpApiGroup.make("system")
  .add(
    HttpApiEndpoint.get("health", "/health", {
      success: SystemHealthOutputSchema
    }),
    HttpApiEndpoint.post("shutdown", "/shutdown", {
      success: SystemShutdownOutputSchema,
      error: [WireUnauthorized]
    }).middleware(BearerAuthMiddleware)
  )

export const CapabilitiesGroup = HttpApiGroup.make("capabilities")
  .add(
    HttpApiEndpoint.get("list", "/capabilities", {
      query: {
        category: Schema.optional(Schema.String),
        query: Schema.optional(Schema.String),
        actor: Schema.optional(Schema.String)
      },
      success: wireOkEnvelope(Schema.Array(CapabilitySummarySchema)),
      error: [WireValidationFailed, WireUnauthorized, WireNotFound, WireStorageError]
    }),
    HttpApiEndpoint.get("describe", "/capabilities/:name", {
      params: { name: Schema.String },
      query: { actor: Schema.optional(Schema.String) },
      success: wireOkEnvelope(CapabilityDescriptorOutputSchema),
      error: [WireValidationFailed, WireUnauthorized, WireNotFound, WireStorageError]
    }),
    HttpApiEndpoint.post("execute", "/capabilities/execute", {
      payload: CapabilityEnvelopeSchema,
      success: Schema.Unknown,
      error: [...DomainErrorWireSchemas]
    })
  )
  .middleware(BearerAuthMiddleware)

export const EditorGroup = HttpApiGroup.make("editor")
  .add(
    HttpApiEndpoint.post("open", "/editor/open", {
      payload: EditorOpenHttpInputSchema,
      success: EditorOpenOutputSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.get("info", "/editor/:token/info", {
      params: { token: Schema.String },
      success: EditorSessionInfoOutputSchema,
      error: [WireUnauthorized, WireNotFound, WireStorageError]
    }),
    HttpApiEndpoint.get("bin", "/editor/:token/bin", {
      params: { token: Schema.String },
      success: Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array()),
      error: [WireUnauthorized, WireNotFound, WireStorageError]
    }),
    HttpApiEndpoint.post("save", "/editor/save", {
      payload: EditorSaveHttpInputSchema,
      success: DocumentVersion,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("close", "/editor/close", {
      payload: EditorTokenInputSchema,
      success: EditorCloseOutputSchema,
      error: [WireUnauthorized, WireNotFound, WireValidationFailed, WireStorageError]
    }),
    HttpApiEndpoint.post("ensureFonts", "/editor/fonts/ensure", {
      payload: EditorFontsEnsureInputSchema,
      success: EditorFontsEnsureOutputSchema,
      error: [WireUnauthorized, WireValidationFailed, WireStorageError]
    }),
    HttpApiEndpoint.get("allFontsJs", "/editor/fonts/all-fonts.js", {
      query: { outDir: Schema.optional(Schema.String) },
      success: Schema.String.pipe(HttpApiSchema.asText({ contentType: "application/javascript; charset=utf-8" })),
      error: [WireUnauthorized, WireValidationFailed, WireStorageError]
    })
  )
  .middleware(BearerAuthMiddleware)

export const AgentGroup = HttpApiGroup.make("agent")
  .add(
    HttpApiEndpoint.get("status", "/agent/status", {
      success: wireOkEnvelope(MaverickSupervisorStatusSchema),
      error: [WireUnauthorized, WireStorageError]
    }),
    HttpApiEndpoint.post("start", "/agent/start", {
      payload: AgentStartInputSchema,
      success: wireOkEnvelope(GenericRecordOutputSchema),
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("stop", "/agent/stop", {
      success: wireOkEnvelope(Schema.Struct({ stopped: Schema.Boolean })),
      error: [WireUnauthorized, WireStorageError]
    }),
    HttpApiEndpoint.post("newSession", "/agent/new-session", {
      success: Schema.Struct({ started: Schema.Boolean }),
      error: [WireUnauthorized, WireStorageError]
    }),
    HttpApiEndpoint.post("prompt", "/agent/prompt", {
      payload: AgentPromptInputSchema,
      success: wireOkEnvelope(Schema.Struct({ disposition: Schema.String })),
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("abort", "/agent/abort", {
      success: wireOkEnvelope(Schema.Struct({ aborted: Schema.Boolean })),
      error: [WireUnauthorized, WireStorageError]
    }),
    HttpApiEndpoint.get("listSessions", "/agent/sessions", {
      query: {
        cwd: Schema.optional(Schema.String),
        agentDir: Schema.optional(Schema.String),
        all: Schema.optional(Schema.Boolean)
      },
      success: Schema.Array(AgentSessionSummarySchema),
      error: [WireUnauthorized, WireValidationFailed, WireStorageError]
    }),
    HttpApiEndpoint.get("getSession", "/agent/sessions/:id", {
      params: { id: Schema.String },
      query: {
        cwd: Schema.optional(Schema.String),
        agentDir: Schema.optional(Schema.String)
      },
      success: AgentSessionDetailSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("forkSession", "/agent/sessions/:id/fork", {
      params: { id: Schema.String },
      payload: AgentSessionForkHttpInputSchema,
      success: AgentSessionForkResultSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.delete("disposeSession", "/agent/sessions/:id", {
      params: { id: Schema.String },
      success: Schema.Struct({ disposed: Schema.Boolean, sessionId: Schema.String }),
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("submitRun", "/agent/runs", {
      payload: AgentRunInputSchema,
      success: AgentRunRecordSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.get("getRunStatus", "/agent/runs/:runId", {
      params: { runId: Schema.String },
      success: AgentRunRecordSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("abortRun", "/agent/runs/:runId/abort", {
      params: { runId: Schema.String },
      success: AgentRunRecordSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("steer", "/agent/steer", {
      payload: AgentMessageInputSchema,
      success: Schema.Struct({ disposition: Schema.String }),
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("followUp", "/agent/follow-up", {
      payload: AgentMessageInputSchema,
      success: Schema.Struct({ disposition: Schema.String }),
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.get("listProfiles", "/agent/profiles", {
      success: GenericArrayOutputSchema,
      error: [WireUnauthorized, WireStorageError]
    }),
    HttpApiEndpoint.post("assignWorker", "/agent/assignments", {
      payload: Schema.Struct({
        actor: Schema.String,
        profileId: Schema.String,
        matterIds: Schema.optional(Schema.Array(Schema.String)),
        capabilities: Schema.optional(Schema.Array(Schema.String)),
        sharedAgentDir: Schema.optional(Schema.String),
        startWorker: Schema.optional(Schema.Boolean),
        enforceOsIsolation: Schema.optional(Schema.Boolean),
        noExtensions: Schema.optional(Schema.Boolean)
      }),
      success: GenericRecordOutputSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.get("listAssignments", "/agent/assignments", {
      query: {
        profileId: Schema.optional(Schema.String),
        status: Schema.optional(Schema.Literals(["pending", "running", "stopped", "failed", "terminated"]))
      },
      success: GenericArrayOutputSchema,
      error: [WireUnauthorized, WireStorageError]
    }),
    HttpApiEndpoint.get("listWorkers", "/agent/workers", {
      success: GenericArrayOutputSchema,
      error: [WireUnauthorized, WireStorageError]
    }),
    HttpApiEndpoint.post("stopWorker", "/agent/workers/:assignmentId/stop", {
      params: { assignmentId: Schema.String },
      payload: Schema.Struct({ actor: Schema.String }),
      success: GenericRecordOutputSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.get("listProviderCredentials", "/provider/credentials", {
      query: {
        sharedAgentDir: Schema.optional(Schema.String)
      },
      success: GenericRecordOutputSchema,
      error: [WireUnauthorized, WireValidationFailed, WireStorageError]
    }),
    HttpApiEndpoint.post("setProviderCredential", "/provider/credentials", {
      payload: Schema.Struct({
        actor: Schema.String,
        providerId: Schema.String,
        apiKey: Schema.String,
        env: Schema.optional(Schema.String),
        sharedAgentDir: Schema.optional(Schema.String)
      }),
      success: GenericRecordOutputSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("removeProviderCredential", "/provider/credentials/:providerId/remove", {
      params: { providerId: Schema.String },
      payload: Schema.Struct({
        actor: Schema.String,
        sharedAgentDir: Schema.optional(Schema.String)
      }),
      success: GenericRecordOutputSchema,
      error: [...DomainErrorWireSchemas]
    })
  )
  .middleware(BearerAuthMiddleware)

export const WorkerGroup = HttpApiGroup.make("worker")
  .add(
    HttpApiEndpoint.post("executeCapability", "/worker/capabilities/execute", {
      headers: {
        "x-mvryks-assignment": Schema.optional(Schema.String)
      },
      payload: CapabilityEnvelopeSchema,
      success: Schema.Unknown,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("expandTools", "/worker/tools/expand", {
      headers: {
        "x-mvryks-assignment": Schema.optional(Schema.String)
      },
      payload: Schema.Struct({
        capabilities: Schema.Array(Schema.String),
        reason: Schema.optional(Schema.String)
      }),
      success: Schema.Struct({
        expanded: Schema.Array(Schema.String),
        activeCapabilities: Schema.Array(Schema.String),
        allowedCapabilities: Schema.Array(Schema.String),
        activeTools: Schema.Array(Schema.String)
      }),
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("startCodemodeRun", "/worker/codemode/runs/start", {
      headers: {
        "x-mvryks-assignment": Schema.optional(Schema.String)
      },
      payload: CodemodeRunStartInputSchema,
      success: CodemodeRunOutputSchema,
      error: [...DomainErrorWireSchemas]
    }),
    HttpApiEndpoint.post("finishCodemodeRun", "/worker/codemode/runs/finish", {
      headers: {
        "x-mvryks-assignment": Schema.optional(Schema.String)
      },
      payload: CodemodeRunFinishInputSchema,
      success: CodemodeRunOutputSchema,
      error: [...DomainErrorWireSchemas]
    })
  )
  .middleware(BearerAuthMiddleware)

export const MvryksApi = HttpApi.make("MvryksApi").add(
  SystemGroup,
  CapabilitiesGroup,
  EditorGroup,
  AgentGroup,
  WorkerGroup
)
