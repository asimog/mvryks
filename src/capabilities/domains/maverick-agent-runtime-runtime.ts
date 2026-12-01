/** Generated capability domain: Maverick Agent Runtime (Runtime). */
import { defineRuntime, defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { EmptyInputSchema, GenericRecordOutputSchema, AgentStartInputSchema, AgentRunInputSchema, AgentPromptInputSchema, AgentRunIdInputSchema, AgentMessageInputSchema, AgentSessionListInputSchema, GenericArrayOutputSchema, AgentSessionShowInputSchema, AgentSessionForkInputSchema, AgentSessionDisposeInputSchema, AgentProfileRegisterInputSchema, AgentAssignInputSchema, AgentAssignmentsListInputSchema, AgentWorkerStopInputSchema, ProviderCredentialsListInputSchema, ProviderCredentialSetInputSchema, ProviderCredentialRemoveInputSchema } from "../schemas.ts";
import { AssignmentProfileService } from "../../services/AssignmentProfileService.ts";
import * as Effect from "effect/Effect";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Maverick Agent Runtime (Runtime)
  // -------------------------------------------------------------------------
  defineRuntime({
    name: "agent.status",
    category: "agent",
    description: "Show Maverick supervisor and active RPC session status",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent status",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.start",
    category: "agent",
    description: "Start a supervised Maverick session under an explicit actor and optional Matter",
    inputSchema: AgentStartInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["Unauthorized", "ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent start",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.stop",
    category: "agent",
    description: "Stop the active Maverick runtime session",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent stop",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.newSession",
    category: "agent",
    description: "Reset the active Maverick runtime into a fresh session",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent new-session",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.run",
    category: "agent",
    description: "Submit a prompt to the supervised Maverick runtime",
    inputSchema: AgentRunInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliAlias: "mvryks agent run",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.prompt",
    category: "agent",
    description: "Send a prompt message to an already-started Maverick runtime session",
    inputSchema: AgentPromptInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.run.status",
    category: "agent",
    description: "Check the status of a Maverick agent run by run ID",
    inputSchema: AgentRunIdInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent run status",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.run.abort",
    category: "agent",
    description: "Abort a running Maverick agent run by run ID",
    inputSchema: AgentRunIdInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliAlias: "mvryks agent run abort",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.steer",
    category: "agent",
    description: "Send a steering message into an active Maverick session",
    inputSchema: AgentMessageInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent steer",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.followUp",
    category: "agent",
    description: "Queue a follow-up message in an active Maverick session",
    inputSchema: AgentMessageInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent follow-up",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.abort",
    category: "agent",
    description: "Abort the active Maverick turn",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliAlias: "mvryks agent abort",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.list",
    category: "agent",
    description: "List Maverick JSONL sessions for the workspace or all directories",
    inputSchema: AgentSessionListInputSchema,
    outputSchema: GenericArrayOutputSchema,
    errorTags: ["StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session list",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.show",
    category: "agent",
    description: "Show metadata and entries for a Maverick session by ID or path",
    inputSchema: AgentSessionShowInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session show",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.fork",
    category: "agent",
    description: "Fork an existing Maverick session into a new session file",
    inputSchema: AgentSessionForkInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session fork",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.dispose",
    category: "agent",
    description: "Dispose an active Maverick session in the supervised runtime",
    inputSchema: AgentSessionDisposeInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliAlias: "mvryks agent session dispose",
    mcpExposedByDefault: false
  }),
  defineExecutable(
    {
      name: "agent.profiles",
      category: "agent",
      description: "List built-in and registered extensible assignment profiles",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent profiles",
      desktopChannel: "mvryks:agent:profiles",
      mcpExposedByDefault: false
    },
    () => AssignmentProfileService.use((s) => s.listProfiles)
  ),
  defineExecutable(
    {
      name: "agent.profile.register",
      category: "agent",
      description: "Register a custom extensible assignment profile (owner only)",
      inputSchema: AgentProfileRegisterInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent profile register",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s
          .registerProfile({
            actorHandle: requireActor(actor, "agent.profile.register").handle,
            profileId: input.profileId,
            displayName: input.displayName,
            description: input.description,
            workspaceMode: input.workspaceMode,
            capabilityAllowlist: input.capabilityAllowlist,
            ...(input.policyRuleset !== undefined ? { policyRuleset: input.policyRuleset } : {}),
            ...(input.defaultSkills !== undefined ? { defaultSkills: input.defaultSkills } : {}),
            ...(input.instructionSummary !== undefined ? { instructionSummary: input.instructionSummary } : {})
          })
          .pipe(Effect.map((r) => ({ ...r })))
      )
  ),
  defineExecutable(
    {
      name: "agent.assign",
      category: "agent",
      description: "Create a TrustedAssignmentContext, provision workspace, and optionally start an isolated worker",
      inputSchema: AgentAssignInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent assign",
      desktopChannel: "mvryks:agent:assign",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s
          .assignWorker({
            actorHandle: requireActor(actor, "agent.assign").handle,
            profileId: input.profileId,
            ...(input.matterIds !== undefined ? { matterIds: input.matterIds } : {}),
            ...(input.capabilities !== undefined ? { capabilities: input.capabilities } : {}),
            ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {}),
            ...(input.startWorker !== undefined ? { startWorker: input.startWorker } : {}),
            ...(input.enforceOsIsolation !== undefined ? { enforceOsIsolation: input.enforceOsIsolation } : {}),
            ...(input.noExtensions !== undefined ? { noExtensions: input.noExtensions } : {})
          })
          .pipe(Effect.map((r) => ({ ...r })))
      )
  ),
  defineExecutable(
    {
      name: "agent.assignments",
      category: "agent",
      description: "List assignments and live isolated worker statuses",
      inputSchema: AgentAssignmentsListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent workers",
      desktopChannel: "mvryks:agent:assignments",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      AssignmentProfileService.use((s) =>
        s.listAssignments({
          ...(input.profileId !== undefined ? { profileId: input.profileId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "agent.worker.stop",
      category: "agent",
      description: "Stop/kill an isolated assignment worker process",
      inputSchema: AgentWorkerStopInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks agent worker stop",
      desktopChannel: "mvryks:agent:workerStop",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.stopAssignment({
          actorHandle: requireActor(actor, "agent.worker.stop").handle,
          assignmentId: input.assignmentId
        })
      )
  ),
  defineExecutable(
    {
      name: "provider.credentials.list",
      category: "agent",
      description: "List shared Pi SDK model provider credential status (no secret keys exposed)",
      inputSchema: ProviderCredentialsListInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks provider list",
      desktopChannel: "mvryks:provider:list",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      AssignmentProfileService.use((s) =>
        s.listProviderCredentials(
          input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : undefined
        )
      )
  ),
  defineExecutable(
    {
      name: "provider.credentials.set",
      category: "agent",
      description: "Save a shared model provider API key into Pi SDK AuthStorage (owner only)",
      inputSchema: ProviderCredentialSetInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks provider set",
      desktopChannel: "mvryks:provider:set",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.setProviderCredential({
          actorHandle: requireActor(actor, "provider.credentials.set").handle,
          providerId: input.providerId,
          apiKey: input.apiKey,
          ...(input.env !== undefined ? { env: input.env } : {}),
          ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "provider.credentials.remove",
      category: "agent",
      description: "Remove a shared model provider credential from Pi SDK AuthStorage (owner only)",
      inputSchema: ProviderCredentialRemoveInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks provider remove",
      desktopChannel: "mvryks:provider:remove",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.removeProviderCredential({
          actorHandle: requireActor(actor, "provider.credentials.remove").handle,
          providerId: input.providerId,
          ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {})
        })
      )
  ),





];
