/**
 * Canonical typed Runtime Control Contract (`effect/Schema`) between the
 * `mvryks` daemon (`MaverickProcessManager`) and `@mvryks/maverick-runtime`.
 *
 * Pure schema + type contract: zero imports from `maverick` or
 * `@mvryks/maverick-runtime`.
 */
import { Schema } from "effect"

export const RuntimeActorRoleSchema = Schema.Literals(["owner", "staff"])
export type RuntimeActorRole = typeof RuntimeActorRoleSchema.Type

export const RuntimeMcpExposureSchema = Schema.Literals(["codemode", "deferred", "direct"])
export type RuntimeMcpExposure = typeof RuntimeMcpExposureSchema.Type

export const RuntimeRunStatusValueSchema = Schema.Literals([
  "running",
  "paused",
  "completed",
  "aborted",
  "failed"
])
export type RuntimeRunStatusValue = typeof RuntimeRunStatusValueSchema.Type

export const RuntimeSessionStateSchema = Schema.Struct({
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
export type RuntimeSessionState = typeof RuntimeSessionStateSchema.Type

export const RuntimeHealthSchema = Schema.Struct({
  ok: Schema.Literal(true),
  pid: Schema.optional(Schema.Finite),
  startedAt: Schema.optional(Schema.String),
  sessionCount: Schema.optional(Schema.Finite),
  primarySessionId: Schema.optional(Schema.NullOr(Schema.String)),
  activeRuns: Schema.optional(Schema.Finite),
  loadedExtensions: Schema.optional(Schema.Array(Schema.String)),
  session: Schema.NullOr(RuntimeSessionStateSchema)
})
export type RuntimeHealthResponse = typeof RuntimeHealthSchema.Type

export const RuntimeShutdownResponseSchema = Schema.Struct({
  ok: Schema.Literal(true),
  shuttingDown: Schema.Boolean
})
export type RuntimeShutdownResponse = typeof RuntimeShutdownResponseSchema.Type

export const RuntimeSkillDescriptorSchema = Schema.Struct({
  name: Schema.String,
  description: Schema.String,
  location: Schema.String
})
export type RuntimeSkillDescriptor = typeof RuntimeSkillDescriptorSchema.Type

export const RuntimeClarificationSchema = Schema.Struct({
  question: Schema.String,
  reason: Schema.String
})

export const RuntimeAssembledContextSchema = Schema.Struct({
  profileId: Schema.optional(Schema.String),
  instructions: Schema.optional(Schema.String),
  skills: Schema.optional(Schema.Array(RuntimeSkillDescriptorSchema)),
  promptSections: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  clarifications: Schema.optional(Schema.Array(RuntimeClarificationSchema)),
  allowedCapabilities: Schema.optional(Schema.Array(Schema.String)),
  recommendedCapabilities: Schema.optional(Schema.Array(Schema.String)),
  activeCapabilities: Schema.optional(Schema.Array(Schema.String))
})

export type RuntimeAssembledContext = typeof RuntimeAssembledContextSchema.Type

export const RuntimeCreateSessionRequestSchema = Schema.Struct({
  actorHandle: Schema.String,
  actorRole: Schema.optional(RuntimeActorRoleSchema),
  workspaceCwd: Schema.String,
  matterId: Schema.optional(Schema.String),
  assignmentId: Schema.optional(Schema.String),
  workerId: Schema.optional(Schema.String),
  profileId: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  sharedAgentDir: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String),
  noExtensions: Schema.optional(Schema.Boolean),
  noSession: Schema.optional(Schema.Boolean),
  mcpExposure: Schema.optional(RuntimeMcpExposureSchema),
  mcpServerUrl: Schema.optional(Schema.String),
  mcpServerHeaders: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  assembledContext: Schema.optional(RuntimeAssembledContextSchema),
  allowedCapabilities: Schema.optional(Schema.Array(Schema.String)),
  recommendedCapabilities: Schema.optional(Schema.Array(Schema.String)),
  sdkDocsDir: Schema.optional(Schema.String),
  replacePrimary: Schema.optional(Schema.Boolean)
})
export type RuntimeCreateSessionRequest = typeof RuntimeCreateSessionRequestSchema.Type

export const RuntimeCreateSessionResponseSchema = Schema.Struct({
  sessionId: Schema.String,
  state: RuntimeSessionStateSchema,
  loadedExtensions: Schema.optional(Schema.Array(Schema.String)),
  activeTools: Schema.optional(Schema.Array(Schema.String)),
  activeCapabilities: Schema.optional(Schema.Array(Schema.String)),
  allowedCapabilities: Schema.optional(Schema.Array(Schema.String))
})
export type RuntimeCreateSessionResponse = typeof RuntimeCreateSessionResponseSchema.Type

export const RuntimeActiveSessionSummarySchema = Schema.Struct({
  id: Schema.String,
  active: Schema.Literal(true),
  actorHandle: Schema.String,
  actorRole: RuntimeActorRoleSchema,
  matterId: Schema.NullOr(Schema.String),
  workspaceCwd: Schema.String,
  state: RuntimeSessionStateSchema
})

export const RuntimePersistedSessionSummarySchema = Schema.Struct({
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
export type RuntimePersistedSessionSummary = typeof RuntimePersistedSessionSummarySchema.Type

export const RuntimeSessionListResponseSchema = Schema.Struct({
  active: Schema.Array(RuntimeActiveSessionSummarySchema),
  persisted: Schema.Array(RuntimePersistedSessionSummarySchema)
})
export type RuntimeSessionListResponse = typeof RuntimeSessionListResponseSchema.Type

export const RuntimeSessionDetailSchema = Schema.Struct({
  id: Schema.String,
  active: Schema.Boolean,
  actorHandle: Schema.optional(Schema.String),
  actorRole: Schema.optional(RuntimeActorRoleSchema),
  matterId: Schema.optional(Schema.NullOr(Schema.String)),
  sessionFile: Schema.optional(Schema.NullOr(Schema.String)),
  cwd: Schema.optional(Schema.String),
  name: Schema.optional(Schema.NullOr(Schema.String)),
  header: Schema.optional(Schema.NullOr(Schema.Unknown)),
  details: Schema.optional(
    Schema.Struct({
      id: Schema.String,
      file: Schema.optional(Schema.String),
      cwd: Schema.String,
      messageCount: Schema.Finite
    })
  ),
  state: Schema.optional(RuntimeSessionStateSchema),
  loadedExtensions: Schema.optional(Schema.Array(Schema.String)),
  activeTools: Schema.optional(Schema.Array(Schema.String)),
  registeredTools: Schema.optional(Schema.Array(Schema.String)),
  entries: Schema.Array(Schema.Unknown)
})
export type RuntimeSessionDetail = typeof RuntimeSessionDetailSchema.Type

export const RuntimeDisposeSessionResponseSchema = Schema.Struct({
  disposed: Schema.Boolean,
  sessionId: Schema.String
})

export const RuntimeNewSessionResponseSchema = Schema.Struct({
  cancelled: Schema.Boolean,
  sessionId: Schema.String,
  state: RuntimeSessionStateSchema
})

export const RuntimeForkSessionRequestSchema = Schema.Struct({
  entryId: Schema.optional(Schema.String),
  cwd: Schema.optional(Schema.String),
  targetCwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

export const RuntimeForkSessionResponseSchema = Schema.Struct({
  sourceSessionId: Schema.String,
  id: Schema.String,
  file: Schema.optional(Schema.NullOr(Schema.String)),
  cwd: Schema.String,
  cancelled: Schema.Boolean
})

export const RuntimeUpdateContextRequestSchema = Schema.Struct({
  assembledContext: Schema.optional(RuntimeAssembledContextSchema)
})

export const RuntimeUpdateContextResponseSchema = Schema.Struct({
  updated: Schema.Boolean,
  activeTools: Schema.optional(Schema.Array(Schema.String)),
  activeCapabilities: Schema.optional(Schema.Array(Schema.String)),
  allowedCapabilities: Schema.optional(Schema.Array(Schema.String))
})

export const RuntimeExpandToolsRequestSchema = Schema.Struct({
  capabilities: Schema.Array(Schema.String),
  reason: Schema.optional(Schema.String)
})

export const RuntimeExpandToolsResponseSchema = Schema.Struct({
  expanded: Schema.Array(Schema.String),
  activeCapabilities: Schema.Array(Schema.String),
  allowedCapabilities: Schema.Array(Schema.String),
  activeTools: Schema.Array(Schema.String)
})

export const RuntimeRunRecordSchema = Schema.Struct({
  runId: Schema.String,
  sessionId: Schema.String,
  status: RuntimeRunStatusValueSchema,
  prompt: Schema.String,
  error: Schema.NullOr(Schema.String),
  startedAt: Schema.String,
  finishedAt: Schema.NullOr(Schema.String)
})
export type RuntimeRunRecord = typeof RuntimeRunRecordSchema.Type

export const RuntimeSubmitRunRequestSchema = Schema.Struct({
  prompt: Schema.String,
  streamingBehavior: Schema.optional(Schema.Literals(["steer", "followUp"])),
  wait: Schema.optional(Schema.Boolean)
})

export const RuntimeMessageRequestSchema = Schema.Struct({
  message: Schema.String
})

export const RuntimeDispositionResponseSchema = Schema.Struct({
  disposition: Schema.String
})

export const RuntimeAbortSessionResponseSchema = Schema.Struct({
  aborted: Schema.Boolean,
  sessionId: Schema.String
})

export const RuntimeCredentialSummarySchema = Schema.Struct({
  providerId: Schema.String,
  type: Schema.String,
  configured: Schema.Boolean,
  source: Schema.Literals(["auth.json", "env", "unconfigured"])
})
export type RuntimeCredentialSummary = typeof RuntimeCredentialSummarySchema.Type

export const RuntimeCredentialsListResponseSchema = Schema.Struct({
  sharedAgentDir: Schema.String,
  credentials: Schema.Array(RuntimeCredentialSummarySchema)
})
export type RuntimeCredentialsListResponse = typeof RuntimeCredentialsListResponseSchema.Type

export const RuntimeSetCredentialRequestSchema = Schema.Struct({
  apiKey: Schema.String,
  sharedAgentDir: Schema.optional(Schema.String)
})

export const RuntimeSetCredentialResponseSchema = Schema.Struct({
  sharedAgentDir: Schema.String,
  providerId: Schema.String,
  configured: Schema.Boolean
})

export const RuntimeRemoveCredentialResponseSchema = Schema.Struct({
  sharedAgentDir: Schema.String,
  providerId: Schema.String,
  removed: Schema.Boolean
})

// ---------------------------------------------------------------------------
// Typed RuntimeEvent & AG-UI 1.0 Event Contract
// ---------------------------------------------------------------------------

export const RuntimeEventSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("run_started"),
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("text_delta"),
    delta: Schema.String,
    messageId: Schema.optional(Schema.String),
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("tool_call_start"),
    toolCallId: Schema.String,
    toolName: Schema.String,
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("tool_call_result"),
    toolCallId: Schema.String,
    toolName: Schema.String,
    isError: Schema.Boolean,
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("run_finished"),
    reason: Schema.optional(Schema.String),
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("run_error"),
    message: Schema.String,
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("run_status"),
    sessionId: Schema.String,
    runId: Schema.String,
    assignmentId: Schema.optional(Schema.String),
    data: RuntimeRunRecordSchema,
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("approval_required"),
    interruptId: Schema.String,
    capability: Schema.String,
    action: Schema.String,
    subjectKind: Schema.String,
    subjectId: Schema.String,
    reason: Schema.optional(Schema.String),
    approvalId: Schema.optional(Schema.String),
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("run_resumed"),
    interruptId: Schema.optional(Schema.String),
    approvalId: Schema.String,
    decision: Schema.String,
    sessionId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String)
  })
])
export type RuntimeEvent = typeof RuntimeEventSchema.Type

export const AguiEventSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("RUN_STARTED"),
    runId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("TEXT_MESSAGE_CONTENT"),
    delta: Schema.String,
    messageId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("TOOL_CALL_START"),
    toolCallId: Schema.String,
    toolName: Schema.String,
    assignmentId: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("TOOL_CALL_RESULT"),
    toolCallId: Schema.String,
    toolName: Schema.String,
    isError: Schema.Boolean,
    assignmentId: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("INTERRUPT"),
    interruptId: Schema.String,
    reason: Schema.String,
    capability: Schema.optional(Schema.String),
    action: Schema.optional(Schema.String),
    subjectKind: Schema.optional(Schema.String),
    subjectId: Schema.optional(Schema.String),
    approvalId: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("RUN_RESUMED"),
    interruptId: Schema.optional(Schema.String),
    approvalId: Schema.String,
    decision: Schema.String,
    assignmentId: Schema.optional(Schema.String),
    runId: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("RUN_FINISHED"),
    reason: Schema.optional(Schema.String),
    assignmentId: Schema.optional(Schema.String)
  }),
  Schema.Struct({
    type: Schema.Literal("RUN_ERROR"),
    message: Schema.String,
    assignmentId: Schema.optional(Schema.String)
  })
])
export type AguiEvent = typeof AguiEventSchema.Type

export const RuntimeControlErrorBodySchema = Schema.Struct({
  ok: Schema.Literal(false),
  error: Schema.Struct({
    tag: Schema.String,
    reason: Schema.optional(Schema.String)
  })
})

export const makeRuntimeControlOkSchema = <S extends Schema.Top>(dataSchema: S) =>
  Schema.Struct({
    ok: Schema.Literal(true),
    data: dataSchema
  })
