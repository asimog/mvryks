import { Schema } from "effect"

export const AgentStartInputSchema = Schema.Struct({
  actor: Schema.String,
  workspaceCwd: Schema.String,
  matterId: Schema.optional(Schema.String),
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  profileId: Schema.optional(Schema.String),
  purpose: Schema.optional(Schema.Literals(["general", "research", "drafting", "review", "planning", "other"])),
  threadId: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String),
  enforceOsIsolation: Schema.optional(Schema.Boolean),
  dbPath: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  noExtensions: Schema.optional(Schema.Boolean),
  noSession: Schema.optional(Schema.Boolean)
})

export const AgentProfileRegisterInputSchema = Schema.Struct({
  profileId: Schema.String,
  displayName: Schema.String,
  description: Schema.String,
  workspaceMode: Schema.Literals(["matter", "creator-staging", "firm-crm"]),
  capabilityAllowlist: Schema.Array(Schema.String),
  policyRuleset: Schema.optional(Schema.String),
  defaultSkills: Schema.optional(Schema.Array(Schema.String)),
  instructionSummary: Schema.optional(Schema.String)
})

export const AgentAssignInputSchema = Schema.Struct({
  profileId: Schema.String,
  matterIds: Schema.optional(Schema.Array(Schema.String)),
  capabilities: Schema.optional(Schema.Array(Schema.String)),
  sharedAgentDir: Schema.optional(Schema.String),
  startWorker: Schema.optional(Schema.Boolean),
  enforceOsIsolation: Schema.optional(Schema.Boolean),
  noExtensions: Schema.optional(Schema.Boolean)
})

export const AgentAssignmentsListInputSchema = Schema.Struct({
  profileId: Schema.optional(Schema.String),
  status: Schema.optional(Schema.Literals(["pending", "running", "stopped", "failed", "terminated"]))
})

export const AgentWorkerStopInputSchema = Schema.Struct({
  assignmentId: Schema.String
})

export const ProviderCredentialsListInputSchema = Schema.Struct({
  sharedAgentDir: Schema.optional(Schema.String)
})

export const ProviderCredentialSetInputSchema = Schema.Struct({
  providerId: Schema.String,
  apiKey: Schema.String,
  env: Schema.optional(Schema.String),
  sharedAgentDir: Schema.optional(Schema.String)
})

export const ProviderCredentialRemoveInputSchema = Schema.Struct({
  providerId: Schema.String,
  sharedAgentDir: Schema.optional(Schema.String)
})

export const AgentPromptInputSchema = Schema.Struct({
  message: Schema.String
})

export const AgentRunInputSchema = Schema.Struct({
  prompt: Schema.String,
  assignmentId: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String),
  threadId: Schema.optional(Schema.String),
  streamingBehavior: Schema.optional(Schema.Literals(["steer", "followUp"])),
  wait: Schema.optional(Schema.Boolean),
  matterId: Schema.optional(Schema.String),
  workspaceCwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

export const AgentRunIdInputSchema = Schema.Struct({
  runId: Schema.String
})

export const AgentMessageInputSchema = Schema.Struct({
  message: Schema.String,
  sessionId: Schema.optional(Schema.String)
})

export const AgentSessionDisposeInputSchema = Schema.Struct({
  sessionId: Schema.String
})

export const AgentSessionListInputSchema = Schema.Struct({
  cwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String),
  all: Schema.optional(Schema.Boolean)
})

export const AgentSessionShowInputSchema = Schema.Struct({
  sessionId: Schema.String,
  cwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})

export const AgentSessionForkInputSchema = Schema.Struct({
  sessionId: Schema.String,
  cwd: Schema.optional(Schema.String),
  targetCwd: Schema.optional(Schema.String),
  agentDir: Schema.optional(Schema.String)
})
