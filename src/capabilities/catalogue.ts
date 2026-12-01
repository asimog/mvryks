/**
 * Capability catalogue composer. Domain entries live in ./domains/*.ts.
 */
import { requireActor } from "./catalogue-core.ts";
import type {
  CapabilityEntry,
  CapabilityDefinition,
  CapabilitySchema,
  CapabilityExecutionOptions
} from "./catalogue-core.ts";
import { setCapabilityCatalogue } from "./capability-registry.ts";
export type {
  CapabilityEntry,
  CapabilityDefinition,
  CapabilitySchema,
  CapabilitySummary,
  CapabilityDescriptor,
  CapabilityJsonSchemaPair
} from "./catalogue-core.ts";
import { Schema } from "effect";
import { PerformerKind, ActorContext } from "../domain/models.ts";
import * as Effect from "effect/Effect";
import { ValidationFailed } from "../domain/errors.ts";
import type { DomainError } from "../domain/errors.ts";
import type { AppServices } from "../services/AppLayer.ts";
import { PolicyService } from "../services/PolicyService.ts";
import { TrustedAssignmentContext } from "../domain/assignment.ts";
import { ActorService } from "../services/ActorService.ts";
import { requireOwner } from "../services/Authorization.ts";
import { entries as systemTodayEntries } from "./domains/system-today.ts";
import { entries as serviceDaemonLifecycleRuntimeEntries } from "./domains/service-daemon-lifecycle-runtime.ts";
import { entries as workspaceEntries } from "./domains/workspace.ts";
import { entries as actorStaffEntries } from "./domains/actor-staff.ts";
import { entries as clientEntries } from "./domains/client.ts";
import { entries as matterEntries } from "./domains/matter.ts";
import { entries as noteEntries } from "./domains/note.ts";
import { entries as taskEntries } from "./domains/task.ts";
import { entries as hearingCalendarEntries } from "./domains/hearing-calendar.ts";
import { entries as documentEntries } from "./domains/document.ts";
import { entries as approvalsEntries } from "./domains/approvals.ts";
import { entries as auditEntries } from "./domains/audit.ts";
import { entries as jobsEntries } from "./domains/jobs.ts";
import { entries as editorSessionsEntries } from "./domains/editor-sessions.ts";
import { entries as maverickAgentRuntimeRuntimeEntries } from "./domains/maverick-agent-runtime-runtime.ts";
import { entries as capabilityDiscoveryEntries } from "./domains/capability-discovery.ts";
import { entries as controlledCodeModeStage11Entries } from "./domains/controlled-code-mode-stage-11.ts";
import { entries as extensionPlatformStage12Entries } from "./domains/extension-platform-stage-12.ts";
import { entries as practiceConfigurationKnowledgeStage13Entries } from "./domains/practice-configuration-knowledge-stage-13.ts";
import { entries as extensibleLegalDomainStage14Entries } from "./domains/extensible-legal-domain-stage-14.ts";
import { entries as homeDashboardUnifiedTasksSchedulingStages1517Entries } from "./domains/home-dashboard-unified-tasks-scheduling-stages-15-17.ts";
import { entries as structuredMemoryStage15Entries } from "./domains/structured-memory-stage-15.ts";
import { entries as sharedReviewTablesStage17Entries } from "./domains/shared-review-tables-stage-17.ts";
import { entries as threadsWorkspaceSessionsStage17Entries } from "./domains/threads-workspace-sessions-stage-17.ts";
import { entries as contextAssemblyStage1015Entries } from "./domains/context-assembly-stage-10-15.ts";
import { entries as supervisedHeavyWorkerJobsStage16Entries } from "./domains/supervised-heavy-worker-jobs-stage-16.ts";

const CAPABILITY_ENTRIES: ReadonlyArray<CapabilityEntry> = [
  ...systemTodayEntries,
  ...serviceDaemonLifecycleRuntimeEntries,
  ...workspaceEntries,
  ...actorStaffEntries,
  ...clientEntries,
  ...matterEntries,
  ...noteEntries,
  ...taskEntries,
  ...hearingCalendarEntries,
  ...documentEntries,
  ...approvalsEntries,
  ...auditEntries,
  ...jobsEntries,
  ...editorSessionsEntries,
  ...maverickAgentRuntimeRuntimeEntries,
  ...capabilityDiscoveryEntries,
  ...controlledCodeModeStage11Entries,
  ...extensionPlatformStage12Entries,
  ...practiceConfigurationKnowledgeStage13Entries,
  ...extensibleLegalDomainStage14Entries,
  ...homeDashboardUnifiedTasksSchedulingStages1517Entries,
  ...structuredMemoryStage15Entries,
  ...sharedReviewTablesStage17Entries,
  ...threadsWorkspaceSessionsStage17Entries,
  ...contextAssemblyStage1015Entries,
  ...supervisedHeavyWorkerJobsStage16Entries
];
const ENTRY_BY_NAME = new Map<string, CapabilityEntry>(
  CAPABILITY_ENTRIES.map((entry) => [entry.definition.name, entry])
)

export const CAPABILITY_CATALOGUE: ReadonlyArray<CapabilityDefinition> = CAPABILITY_ENTRIES.map(
  (entry) => entry.definition
)
setCapabilityCatalogue(CAPABILITY_CATALOGUE)

export {
  findCapabilityDefinition,
  listCapabilities,
  searchCapabilities,
  describeCapability,
  describeCapabilityEffect,
  toCapabilityJsonSchemas
} from "./capability-registry.ts"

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
  const entry = ENTRY_BY_NAME.get(name)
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

  if (definition.permissions.ownerOnly) {
    yield* requireOwner(requireActor(actor, name), definition.name)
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
        ...(options?.channel !== undefined ? { channel: options.channel } : {}),
        resource: {
          kind: definition.category,
          ...(targetDocVal !== undefined ? { id: targetDocVal } : {}),
          ...(matterIdVal !== undefined ? { matterId: matterIdVal } : {})
        }
      },
      approvalIdVal !== undefined ? { approvalId: approvalIdVal } : undefined
    )
  }

  return yield* handler(decodedInput, actor, assignment)
})
