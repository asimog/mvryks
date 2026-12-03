import { defineExecutable, requireActor, defineRuntime  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { agentStatusContract, agentStartContract, agentStopContract, agentNewSessionContract, agentRunContract, agentPromptContract, agentRunStatusContract, agentRunAbortContract, agentSteerContract, agentFollowUpContract, agentAbortContract, agentSessionListContract, agentSessionShowContract, agentSessionForkContract, agentSessionDisposeContract, agentProfilesContract, agentProfileRegisterContract, agentAssignContract, agentAssignmentsContract, agentWorkerStopContract, providerCredentialsListContract, providerCredentialsSetContract, providerCredentialsRemoveContract } from "./contract.ts"
import { AssignmentProfileService } from "./service.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineRuntime(agentStatusContract),
  defineRuntime(agentStartContract),
  defineRuntime(agentStopContract),
  defineRuntime(agentNewSessionContract),
  defineRuntime(agentRunContract),
  defineRuntime(agentPromptContract),
  defineRuntime(agentRunStatusContract),
  defineRuntime(agentRunAbortContract),
  defineRuntime(agentSteerContract),
  defineRuntime(agentFollowUpContract),
  defineRuntime(agentAbortContract),
  defineRuntime(agentSessionListContract),
  defineRuntime(agentSessionShowContract),
  defineRuntime(agentSessionForkContract),
  defineRuntime(agentSessionDisposeContract),
  defineExecutable(agentProfilesContract, () => AssignmentProfileService.use((s) => s.listProfiles)),
  defineExecutable(agentProfileRegisterContract, ({ input, actor }) =>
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
      )),
  defineExecutable(agentAssignContract, ({ input, actor }) =>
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
      )),
  defineExecutable(agentAssignmentsContract, ({ input }) =>
      AssignmentProfileService.use((s) =>
        s.listAssignments({
          ...(input.profileId !== undefined ? { profileId: input.profileId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {})
        })
      )),
  defineExecutable(agentWorkerStopContract, ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.stopAssignment({
          actorHandle: requireActor(actor, "agent.worker.stop").handle,
          assignmentId: input.assignmentId
        })
      )),
  defineExecutable(providerCredentialsListContract, ({ input }) =>
      AssignmentProfileService.use((s) =>
        s.listProviderCredentials(
          input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : undefined
        )
      )),
  defineExecutable(providerCredentialsSetContract, ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.setProviderCredential({
          actorHandle: requireActor(actor, "provider.credentials.set").handle,
          providerId: input.providerId,
          apiKey: input.apiKey,
          ...(input.env !== undefined ? { env: input.env } : {}),
          ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {})
        })
      )),
  defineExecutable(providerCredentialsRemoveContract, ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.removeProviderCredential({
          actorHandle: requireActor(actor, "provider.credentials.remove").handle,
          providerId: input.providerId,
          ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {})
        })
      )),
]

