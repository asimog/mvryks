import { Schema } from "effect"
import { AssignmentId, MatterId, UserId, WorkerId, WorkspaceId } from "./ids.ts"
import { Role } from "./models.ts"

export const BUILTIN_ASSIGNMENT_PROFILES = [
  "maverick-legal",
  "maverick-creator",
  "maverick-admin"
] as const

export type BuiltinAssignmentProfileId = (typeof BUILTIN_ASSIGNMENT_PROFILES)[number]

/**
 * Extensible assignment profile identifier.
 * Built-in profiles: "maverick-legal" | "maverick-creator" | "maverick-admin".
 * Future profiles (e.g. "research", "drafting", "review") share the same schema.
 */
export type AssignmentProfileId = BuiltinAssignmentProfileId | (string & {})

export const AssignmentProfileIdSchema = Schema.NonEmptyString

export const AssignmentStatusSchema = Schema.Literals([
  "pending",
  "running",
  "stopped",
  "failed",
  "terminated"
])
export type AssignmentStatus = typeof AssignmentStatusSchema.Type

/**
 * Host-created trusted assignment identity.
 * Never accepted from model/tool arguments or untrusted agent payloads.
 */
export const TrustedAssignmentContext = Schema.Struct({
  actorId: UserId,
  actorHandle: Schema.NonEmptyString,
  actorRole: Role,
  assignmentId: AssignmentId,
  workerId: WorkerId,
  profileId: AssignmentProfileIdSchema,
  workspaceId: WorkspaceId,
  matterIds: Schema.Array(MatterId),
  threadId: Schema.optional(Schema.String),
  capabilities: Schema.Array(Schema.NonEmptyString),
  policyVersion: Schema.NonEmptyString,
  correlationId: Schema.NonEmptyString,
  issuedAt: Schema.String
})
export type TrustedAssignmentContext = typeof TrustedAssignmentContext.Type

export const WorkerWorkspaceModeSchema = Schema.Literals([
  "matter",
  "creator-staging",
  "firm-crm"
])
export type WorkerWorkspaceMode = typeof WorkerWorkspaceModeSchema.Type

export const WorkerWorkspaceLayout = Schema.Struct({
  workspaceId: WorkspaceId,
  assignmentId: AssignmentId,
  workerId: WorkerId,
  profileId: AssignmentProfileIdSchema,
  mode: WorkerWorkspaceModeSchema,
  maverickDataRoot: Schema.NonEmptyString,
  /** Assignment working root (e.g. MaverickData/Matter<ID> or MaverickData/creator/<assignmentId>). */
  workspaceRoot: Schema.NonEmptyString,
  /** Matter-scoped subdirectories (present for "matter" mode; null otherwise). */
  evidenceDir: Schema.NullOr(Schema.NonEmptyString),
  approvedContextDir: Schema.NullOr(Schema.NonEmptyString),
  workingDraftsDir: Schema.NullOr(Schema.NonEmptyString),
  proposedChangesDir: Schema.NullOr(Schema.NonEmptyString),
  scratchDir: Schema.NonEmptyString,
  /** Separate per-worker mutable runtime state outside any Matter folder. */
  workerStateDir: Schema.NonEmptyString,
  sessionsDir: Schema.NonEmptyString,
  logsDir: Schema.NonEmptyString,
  compactionDir: Schema.NonEmptyString,
  agentDir: Schema.NonEmptyString
})
export type WorkerWorkspaceLayout = typeof WorkerWorkspaceLayout.Type
