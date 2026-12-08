import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema, GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { AgentAssignInputSchema, AgentAssignmentsListInputSchema, AgentMessageInputSchema, AgentProfileRegisterInputSchema, AgentPromptInputSchema, AgentRunIdInputSchema, AgentRunInputSchema, AgentSessionDisposeInputSchema, AgentSessionForkInputSchema, AgentSessionListInputSchema, AgentSessionShowInputSchema, AgentStartInputSchema, AgentWorkerStopInputSchema, ProviderCredentialRemoveInputSchema, ProviderCredentialSetInputSchema, ProviderCredentialsListInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["agent","provider.credentials"] as const

export const agentStatusContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.status",
    category: "agent",
    description: "Show Maverick supervisor and active RPC session status",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent status",
    mcpExposedByDefault: false
  }

export const agentStartContract: CapabilityContract<typeof AgentStartInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.start",
    category: "agent",
    description: "Start a supervised Maverick session under an explicit actor and optional Matter",
    inputSchema: AgentStartInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["Unauthorized", "ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "human_delegate", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent start",
    mcpExposedByDefault: false
  }

export const agentStopContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.stop",
    category: "agent",
    description: "Stop the active Maverick runtime session",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent stop",
    mcpExposedByDefault: false
  }

export const agentNewSessionContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.newSession",
    category: "agent",
    description: "Reset the active Maverick runtime into a fresh session",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent new-session",
    mcpExposedByDefault: false
  }

export const agentRunContract: CapabilityContract<typeof AgentRunInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.run",
    category: "agent",
    description: "Submit a prompt to the supervised Maverick runtime",
    inputSchema: AgentRunInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliAlias: "mvryks agent run",
    mcpExposedByDefault: false
  }

export const agentPromptContract: CapabilityContract<typeof AgentPromptInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.prompt",
    category: "agent",
    description: "Send a prompt message to an already-started Maverick runtime session",
    inputSchema: AgentPromptInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    mcpExposedByDefault: false
  }

export const agentRunStatusContract: CapabilityContract<typeof AgentRunIdInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.run.status",
    category: "agent",
    description: "Check the status of a Maverick agent run by run ID",
    inputSchema: AgentRunIdInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent run status",
    mcpExposedByDefault: false
  }

export const agentRunAbortContract: CapabilityContract<typeof AgentRunIdInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.run.abort",
    category: "agent",
    description: "Abort a running Maverick agent run by run ID",
    inputSchema: AgentRunIdInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliAlias: "mvryks agent run abort",
    mcpExposedByDefault: false
  }

export const agentSteerContract: CapabilityContract<typeof AgentMessageInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.steer",
    category: "agent",
    description: "Send a steering message into an active Maverick session",
    inputSchema: AgentMessageInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent steer",
    mcpExposedByDefault: false
  }

export const agentFollowUpContract: CapabilityContract<typeof AgentMessageInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.followUp",
    category: "agent",
    description: "Queue a follow-up message in an active Maverick session",
    inputSchema: AgentMessageInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent follow-up",
    mcpExposedByDefault: false
  }

export const agentAbortContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.abort",
    category: "agent",
    description: "Abort the active Maverick turn",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliAlias: "mvryks agent abort",
    mcpExposedByDefault: false
  }

export const agentSessionListContract: CapabilityContract<typeof AgentSessionListInputSchema, typeof GenericArrayOutputSchema> = {
    name: "agent.session.list",
    category: "agent",
    description: "List Maverick JSONL sessions for the workspace or all directories",
    inputSchema: AgentSessionListInputSchema,
    outputSchema: GenericArrayOutputSchema,
    errorTags: ["StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session list",
    mcpExposedByDefault: false
  }

export const agentSessionShowContract: CapabilityContract<typeof AgentSessionShowInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.session.show",
    category: "agent",
    description: "Show metadata and entries for a Maverick session by ID or path",
    inputSchema: AgentSessionShowInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session show",
    mcpExposedByDefault: false
  }

export const agentSessionForkContract: CapabilityContract<typeof AgentSessionForkInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.session.fork",
    category: "agent",
    description: "Fork an existing Maverick session into a new session file",
    inputSchema: AgentSessionForkInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session fork",
    mcpExposedByDefault: false
  }

export const agentSessionDisposeContract: CapabilityContract<typeof AgentSessionDisposeInputSchema, typeof GenericRecordOutputSchema> = {
    name: "agent.session.dispose",
    category: "agent",
    description: "Dispose an active Maverick session in the supervised runtime",
    inputSchema: AgentSessionDisposeInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session dispose",
    mcpExposedByDefault: false
  }

export const agentProfilesContract: CapabilityContract<typeof EmptyInputSchema, typeof GenericArrayOutputSchema> = {
      name: "agent.profiles",
      category: "agent",
      description: "List built-in and registered extensible assignment profiles",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent profiles",
      desktopChannel: "mvryks:agent:profiles",
      mcpExposedByDefault: false
    }

export const agentProfileRegisterContract: CapabilityContract<typeof AgentProfileRegisterInputSchema, typeof GenericRecordOutputSchema> = {
      name: "agent.profile.register",
      category: "agent",
      description: "Register a custom extensible assignment profile (workspace owner authority)",
      inputSchema: AgentProfileRegisterInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent profile register",
      mcpExposedByDefault: false
    }

export const agentAssignContract: CapabilityContract<typeof AgentAssignInputSchema, typeof GenericRecordOutputSchema> = {
      name: "agent.assign",
      category: "agent",
      description: "Create a TrustedAssignmentContext, provision workspace, and optionally start an isolated worker",
      inputSchema: AgentAssignInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "human_delegate", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent assign",
      desktopChannel: "mvryks:agent:assign",
      mcpExposedByDefault: false
    }

export const agentAssignmentsContract: CapabilityContract<typeof AgentAssignmentsListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "agent.assignments",
      category: "agent",
      description: "List assignments and live isolated worker statuses",
      inputSchema: AgentAssignmentsListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent workers",
      desktopChannel: "mvryks:agent:assignments",
      mcpExposedByDefault: false
    }

export const agentWorkerStopContract: CapabilityContract<typeof AgentWorkerStopInputSchema, typeof GenericRecordOutputSchema> = {
      name: "agent.worker.stop",
      category: "agent",
      description: "Stop/kill an isolated assignment worker process",
      inputSchema: AgentWorkerStopInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "human_delegate", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent worker stop",
      desktopChannel: "mvryks:agent:workerStop",
      mcpExposedByDefault: false
    }

export const providerCredentialsListContract: CapabilityContract<typeof ProviderCredentialsListInputSchema, typeof GenericRecordOutputSchema> = {
      name: "provider.credentials.list",
      category: "agent",
      description: "List shared Pi SDK model provider credential status (no secret keys exposed)",
      inputSchema: ProviderCredentialsListInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks provider list",
      desktopChannel: "mvryks:provider:list",
      mcpExposedByDefault: false
    }

export const providerCredentialsSetContract: CapabilityContract<typeof ProviderCredentialSetInputSchema, typeof GenericRecordOutputSchema> = {
      name: "provider.credentials.set",
      category: "agent",
      description: "Save a shared model provider API key into Pi SDK AuthStorage (workspace owner authority)",
      inputSchema: ProviderCredentialSetInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks provider set",
      desktopChannel: "mvryks:provider:set",
      mcpExposedByDefault: false
    }

export const providerCredentialsRemoveContract: CapabilityContract<typeof ProviderCredentialRemoveInputSchema, typeof GenericRecordOutputSchema> = {
      name: "provider.credentials.remove",
      category: "agent",
      description: "Remove a shared model provider credential from Pi SDK AuthStorage (workspace owner authority)",
      inputSchema: ProviderCredentialRemoveInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks provider remove",
      desktopChannel: "mvryks:provider:remove",
      mcpExposedByDefault: false
    }

