import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import {
  ApprovalRequired,
  StorageError,
  Unauthorized
} from "../domain/errors.ts"
import {
  asAssignmentId,
  asMatterId,
  asUserId,
  asWorkerId,
  asWorkspaceId
} from "../domain/ids.ts"
import type {
  ActorContext,
  DocumentLifecycleState,
  ExecutionChannel,
  PolicyDecision,
  Role
} from "../domain/models.ts"
import { ApprovalService } from "./ApprovalService.ts"
import { AuditService } from "./AuditService.ts"

export const DEFAULT_POLICY_VERSION = "v1"

export interface PolicyResource {
  readonly kind: string
  readonly id?: string | null
  readonly matterId?: string | null
  readonly relativePath?: string | null
  readonly docState?: DocumentLifecycleState | null
  readonly docStatus?: string | null
}

export interface PolicyOwnership {
  readonly createdBy?: string | null
  readonly ownerAssignmentId?: string | null
}

export interface PolicyEvaluationInput {
  readonly assignment?: TrustedAssignmentContext | undefined
  readonly actor: ActorContext
  readonly capability: string
  readonly action: string
  readonly resource?: PolicyResource | undefined
  readonly ownership?: PolicyOwnership | undefined
  readonly channel?: ExecutionChannel | undefined
}

export interface PolicyDecisionResult {
  readonly decision: PolicyDecision
  readonly reason: string
  readonly policyVersion: string
  readonly ruleId: string
}

export interface PolicyEnforcementApproval {
  readonly approvalId?: string | undefined
  readonly targetDocId?: string | null | undefined
  readonly targetVersion?: number | null | undefined
  readonly contentHash?: string | undefined
  readonly consume?: boolean | undefined
}

const LEGAL_ALLOWED_PREFIXES = [
  "matter.list_assigned_files",
  "matter.read_evidence",
  "matter.read_document",
  "matter.extract_text",
  "matter.create_draft",
  "matter.edit_own_draft",
  "matter.propose_document_change",
  "matter.submit_for_approval",
  "matter.get",
  "matter.list",
  "matter.context",
  "matter.resolveContext",
  "matter.summarize",
  "matter.folder",
  "note.add",
  "note.list",
  "task.list",
  "task.today",
  "hearing.list",
  "calendar.upcoming",
  "document.list",
  "document.history",
  "document.register",
  "document.commitVersion",
  "document.saveBytes",
  "document.exportPdf",
  "jobs.submit",
  "jobs.list",
  "jobs.get",
  "jobs.result",
  "approval.request",
  "approval.list",
  "capabilities.",
  "customField.",
  "party.",
  "context.",
  "matterType.",
  "practiceArea.",
  "knowledge.",
  "authority.",
  "extension.list",
  "extension.inspect",
  "extension.contributions",
  "practice.plan",
  "codemode.run.",
  "dashboard.",
  "schedule.",
  "memory.",
  "reviewTable.",
  "thread.",
  "workspaceSession.",
  "task.listAll",
  "jobs.submitWorker",
  "matter.setLegalContext",
  "matter.practiceAreas.set",
  "today.queue",
  "workspace.status"
] as const

const LEGAL_APPROVAL_ACTIONS = new Set([
  "document.modify_approved",
  "document.delete",
  "document.approve",
  "document.apply_proposed_change",
  "fact.update_accepted",
  "position.update_accepted",
  "comms.send_external",
  "court.file_document"
])

const CODEMODE_READ_ALLOWED_PREFIXES = [
  "matter.list_assigned_files",
  "matter.read_evidence",
  "matter.read_document",
  "matter.extract_text",
  "matter.get",
  "matter.list",
  "matter.context",
  "matter.resolveContext",
  "matter.summarize",
  "matter.folder",
  "note.list",
  "task.list",
  "task.today",
  "hearing.list",
  "calendar.upcoming",
  "document.list",
  "document.history",
  "document.resolvePath",
  "approval.request",
  "approval.list",
  "jobs.list",
  "jobs.get",
  "jobs.result",
  "capabilities.",
  "codemode.run.start",
  "codemode.run.finish",
  "customField.list",
  "customField.getValues",
  "knowledge.query",
  "knowledge.status",
  "knowledge.indexDocument",
  "knowledge.removeDocument",
  "authority.",
  "party.list",
  "matterType.list",
  "practiceArea.list",
  "extension.list",
  "extension.inspect",
  "extension.contributions",
  "dashboard.",
  "schedule.list",
  "schedule.agenda",
  "memory.list",
  "reviewTable.list",
  "reviewTable.get",
  "thread.list",
  "thread.get",
  "workspaceSession.list",
  "workspaceSession.get",
  "task.listAll",
  "today.queue",
  "workspace.status"
] as const

const ALWAYS_DENIED_FOR_AGENTS = new Set([
  "actor.createStaff",
  "actor.setUserActive",
  "matter.assign",
  "matter.unassign",
  "matter.close",
  "matter.archive",
  "extension.modify_trusted",
  "extension.activate",
  "extension.install",
  "extension.enable",
  "extension.disable",
  "extension.rollback",
  "extension.approve",
  "customField.define",
  "customField.updateDefinition",
  "customField.deactivate",
  "customField.acceptSuggestion",
  "reviewTable.approve",
  "matterType.create",
  "matterType.update",
  "matterType.deactivate",
  "practiceArea.create",
  "practiceArea.update",
  "practiceArea.deactivate",
  "practice.install",
  "policy.modify",
  "approval.decide",
  "approval.revoke",
  "evidence.modify",
  "provider.credentials.set",
  "provider.credentials.remove",
  "agent.profile.register"
])

const CREATOR_ALLOWED_PREFIXES = [
  "creator.",
  "extension.validate",
  "extension.stage",
  "extension.test",
  "extension.candidate",
  "extension.inspect",
  "extension.propose",
  "extension.contributions",
  "codemode.run.",
  "capabilities.",
  "workspace.status"
] as const

const ADMIN_ALLOWED_PREFIXES = [
  "client.",
  "matter.open",
  "matter.list",
  "matter.get",
  "matter.assignments",
  "task.",
  "hearing.",
  "calendar.upcoming",
  "today.queue",
  "actor.list",
  "workspace.status",
  "capabilities.",
  "approval.request",
  "approval.list",
  "codemode.run.",
  "dashboard.",
  "schedule.",
  "thread.",
  "workspaceSession.",
  "task.listAll"
] as const

const ADMIN_APPROVAL_ACTIONS = new Set([
  "matter.assign",
  "matter.unassign",
  "engagement.approve",
  "conflict.approve"
])

const ADMIN_CONFIDENTIAL_MATTER_ACTIONS = new Set([
  "matter.read_evidence",
  "matter.read_document",
  "matter.extract_text",
  "matter.create_draft",
  "matter.edit_own_draft",
  "matter.propose_document_change",
  "document.readBytes",
  "document.register",
  "document.commitVersion",
  "document.sync",
  "document.saveBytes",
  "note.add",
  "note.list"
])

const matchesPrefix = (value: string, prefixes: ReadonlyArray<string>): boolean =>
  prefixes.some((p) => (p.endsWith(".") ? value.startsWith(p) : value === p))

export const evaluatePolicyDecision = (input: PolicyEvaluationInput): PolicyDecisionResult => {
  const { assignment, actor, capability, action, resource, ownership } = input
  const policyVersion = assignment?.policyVersion ?? DEFAULT_POLICY_VERSION
  const op = action || capability

  // 1. Original evidence is strictly immutable for ALL performers (human & agent)
  if (
    resource?.docState === "original_evidence" &&
    (op.includes("modify") ||
      op.includes("commit") ||
      op.includes("write") ||
      op.includes("edit") ||
      op.includes("delete") ||
      op.includes("save") ||
      op.includes("sync"))
  ) {
    return {
      decision: "DENY",
      reason: "Original evidence documents are immutable after ingestion",
      policyVersion,
      ruleId: "doc.original_evidence_immutable"
    }
  }

  // 2. Agents can never approve or revoke approvals or modify policy/permissions
  if (
    (actor.performerKind === "agent" || assignment !== undefined) &&
    (op === "approval.decide" ||
      op === "approval.revoke" ||
      op === "policy.modify" ||
      op === "extension.modify_trusted" ||
      op === "extension.activate")
  ) {
    return {
      decision: "DENY",
      reason: `Agent/worker "${assignment?.profileId ?? actor.handle}" cannot perform protected authority operation "${op}"`,
      policyVersion,
      ruleId: "agent.no_authority_escalation"
    }
  }

  // 2b. Agents cannot directly register documents as original_evidence or lawyer_approved/approved_version
  if (
    (actor.performerKind === "agent" || assignment !== undefined) &&
    op === "document.register" &&
    (resource?.docState === "original_evidence" ||
      resource?.docState === "lawyer_approved" ||
      resource?.docState === "approved_version")
  ) {
    return {
      decision: "DENY",
      reason: `Agent cannot register document directly in protected state "${resource.docState}"`,
      policyVersion,
      ruleId: "doc.agent_cannot_forge_protected_state"
    }
  }

  // 3. Lawyer-approved / approved-version documents require explicit hash-bound approval to modify/replace/delete
  if (
    (resource?.docState === "lawyer_approved" ||
      resource?.docState === "approved_version" ||
      resource?.docStatus === "approved") &&
    (op.includes("modify") ||
      op.includes("commit") ||
      op.includes("write") ||
      op.includes("edit") ||
      op.includes("delete") ||
      op.includes("save") ||
      op.includes("replace"))
  ) {
    return {
      decision: "REQUIRE_APPROVAL",
      reason: "Modifying or replacing a lawyer-approved document requires a hash-bound human Approval",
      policyVersion,
      ruleId: "doc.approved_requires_approval"
    }
  }

  // 4. Direct human call (no assignment context) -> defer to service-level owner/staff ACLs + approval rules above
  if (!assignment) {
    if (LEGAL_APPROVAL_ACTIONS.has(op) && actor.performerKind === "agent") {
      return {
        decision: "REQUIRE_APPROVAL",
        reason: `Operation "${op}" requires human Approval`,
        policyVersion,
        ruleId: "human.approval_required"
      }
    }
    return {
      decision: "ALLOW",
      reason: "Direct human actor invocation permitted subject to service authorization",
      policyVersion,
      ruleId: "human.default_allow"
    }
  }

  // 5. Assignment-scoped worker evaluation
  const profileId = assignment.profileId
  const ruleset = assignment.policyVersion.toLowerCase()
  const isCreatorPolicy = ruleset.startsWith("creator")
  const isAdminPolicy = ruleset.startsWith("firm-crm") || ruleset.startsWith("admin")

  // Enforce TrustedAssignmentContext capability allowlist if non-empty
  if (
    assignment.capabilities.length > 0 &&
    !assignment.capabilities.includes("*") &&
    !assignment.capabilities.includes(capability) &&
    !assignment.capabilities.includes(op)
  ) {
    return {
      decision: "DENY",
      reason: `Capability "${capability}" is outside assignment "${assignment.assignmentId}" (${profileId}) allowlist`,
      policyVersion,
      ruleId: "assignment.capability_not_granted"
    }
  }

  // Cross-matter isolation check
  if (resource?.matterId) {
    if (!assignment.matterIds.includes(resource.matterId as never)) {
      return {
        decision: "DENY",
        reason: `Cross-matter access denied: matter "${resource.matterId}" is not in assignment "${assignment.assignmentId}" scope`,
        policyVersion,
        ruleId: "assignment.cross_matter_denied"
      }
    }
  }

  // CodeMode starts read-only. Writes require the host-issued "codemode:write" grant.
  if (
    input.channel === "codemode" &&
    !matchesPrefix(capability, CODEMODE_READ_ALLOWED_PREFIXES) &&
    !matchesPrefix(op, CODEMODE_READ_ALLOWED_PREFIXES) &&
    !assignment.capabilities.includes("codemode:write")
  ) {
    return {
      decision: "DENY",
      reason: `CodeMode is read-only for assignment "${assignment.assignmentId}"; capability "${capability}" requires the "codemode:write" grant`,
      policyVersion,
      ruleId: "codemode.read_only"
    }
  }

  // Profile-specific rules
  if (isCreatorPolicy) {
    if (
      resource?.matterId ||
      capability.startsWith("matter.") ||
      capability.startsWith("client.") ||
      capability.startsWith("document.") ||
      capability.startsWith("note.") ||
      capability.startsWith("task.") ||
      capability.startsWith("hearing.") ||
      capability.startsWith("actor.")
    ) {
      return {
        decision: "DENY",
        reason: `Profile "maverick-creator" has zero access to client matters or firm legal records ("${capability}")`,
        policyVersion,
        ruleId: "creator.no_matter_access"
      }
    }
    if (op === "extension.install_trusted" || op === "extension.activate") {
      return {
        decision: "REQUIRE_APPROVAL",
        reason: "Trusted extension installation/activation requires human owner approval",
        policyVersion,
        ruleId: "creator.install_requires_approval"
      }
    }
    if (matchesPrefix(capability, CREATOR_ALLOWED_PREFIXES) || matchesPrefix(op, CREATOR_ALLOWED_PREFIXES)) {
      return {
        decision: "ALLOW",
        reason: `Creator profile permitted dev/staging operation "${capability}"`,
        policyVersion,
        ruleId: "creator.dev_allow"
      }
    }
    return {
      decision: "DENY",
      reason: `Operation "${capability}" is not allowed for maverick-creator`,
      policyVersion,
      ruleId: "creator.default_deny"
    }
  }

  if (isAdminPolicy) {
    if (ADMIN_CONFIDENTIAL_MATTER_ACTIONS.has(capability) || ADMIN_CONFIDENTIAL_MATTER_ACTIONS.has(op)) {
      return {
        decision: "DENY",
        reason: `Profile "maverick-admin" cannot access confidential matter documents or legal drafting ("${capability}")`,
        policyVersion,
        ruleId: "admin.no_confidential_docs"
      }
    }
    if (ADMIN_APPROVAL_ACTIONS.has(capability) || ADMIN_APPROVAL_ACTIONS.has(op)) {
      return {
        decision: "REQUIRE_APPROVAL",
        reason: `Administrative action "${capability}" requires human owner approval`,
        policyVersion,
        ruleId: "admin.approval_required"
      }
    }
    if (matchesPrefix(capability, ADMIN_ALLOWED_PREFIXES) || matchesPrefix(op, ADMIN_ALLOWED_PREFIXES)) {
      return {
        decision: "ALLOW",
        reason: `Admin CRM operation "${capability}" permitted`,
        policyVersion,
        ruleId: "admin.crm_allow"
      }
    }
    return {
      decision: "DENY",
      reason: `Operation "${capability}" is not permitted for maverick-admin`,
      policyVersion,
      ruleId: "admin.default_deny"
    }
  }

  // Default Legal / matter-scoped profile ("maverick-legal" and extensible legal profiles)
  if (ALWAYS_DENIED_FOR_AGENTS.has(capability) || ALWAYS_DENIED_FOR_AGENTS.has(op)) {
    return {
      decision: "DENY",
      reason: `Operation "${capability}" is denied for agent assignment "${assignment.assignmentId}"`,
      policyVersion,
      ruleId: "legal.explicit_deny"
    }
  }

  if (LEGAL_APPROVAL_ACTIONS.has(capability) || LEGAL_APPROVAL_ACTIONS.has(op)) {
    return {
      decision: "REQUIRE_APPROVAL",
      reason: `Protected legal action "${capability}" requires human Approval`,
      policyVersion,
      ruleId: "legal.approval_required"
    }
  }

  // Working draft ownership check for edit_own_draft / document commit
  if (
    (capability === "matter.edit_own_draft" || op === "matter.edit_own_draft") &&
    ownership?.ownerAssignmentId &&
    ownership.ownerAssignmentId !== assignment.assignmentId
  ) {
    return {
      decision: "DENY",
      reason: `Assignment "${assignment.assignmentId}" cannot edit working draft owned by "${ownership.ownerAssignmentId}"`,
      policyVersion,
      ruleId: "legal.own_draft_only"
    }
  }

  if (
    (capability === "document.commitVersion" || capability === "document.saveBytes") &&
    resource?.docState === "agent_working" &&
    ownership?.ownerAssignmentId &&
    ownership.ownerAssignmentId !== assignment.assignmentId
  ) {
    return {
      decision: "REQUIRE_APPROVAL",
      reason: "Editing another assignment's working document requires Approval",
      policyVersion,
      ruleId: "legal.other_draft_requires_approval"
    }
  }

  if (matchesPrefix(capability, LEGAL_ALLOWED_PREFIXES) || matchesPrefix(op, LEGAL_ALLOWED_PREFIXES)) {
    return {
      decision: "ALLOW",
      reason: `Legal assignment "${assignment.assignmentId}" allowed "${capability}"`,
      policyVersion,
      ruleId: "legal.default_allow"
    }
  }

  return {
    decision: "DENY",
    reason: `Capability "${capability}" is not in Legal policy allowlist`,
    policyVersion,
    ruleId: "legal.default_deny"
  }
}

export class PolicyService extends Context.Service<
  PolicyService,
  {
    readonly evaluate: (input: PolicyEvaluationInput) => PolicyDecisionResult
    readonly enforce: (
      input: PolicyEvaluationInput,
      approval?: PolicyEnforcementApproval
    ) => Effect.Effect<PolicyDecisionResult, Unauthorized | ApprovalRequired | StorageError>
    readonly resolveTrustedAssignment: (
      assignmentId: string
    ) => Effect.Effect<TrustedAssignmentContext, Unauthorized | StorageError>
  }
>()("mvryks/PolicyService") {
  static readonly layer: Layer.Layer<
    PolicyService,
    never,
    SqlClient.SqlClient | AuditService | ApprovalService
  > = Layer.effect(
    PolicyService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const approvals = yield* ApprovalService

      const resolveTrustedAssignment = Effect.fn("PolicyService.resolveTrustedAssignment")(function*(
        assignmentId: string
      ) {
        const rows = yield* sql<{
          readonly assignment_id: string
          readonly worker_id: string
          readonly profile_id: string
          readonly actor_id: string
          readonly actor_handle: string
          readonly actor_role: Role
          readonly workspace_id: string
          readonly matter_ids_json: string
          readonly capabilities_json: string
          readonly policy_version: string
          readonly correlation_id: string
          readonly issued_at: string
        }>`
          SELECT assignment_id, worker_id, profile_id, actor_id, actor_handle, actor_role,
                 workspace_id, matter_ids_json, capabilities_json, policy_version, correlation_id, issued_at
          FROM assignments
          WHERE assignment_id = ${assignmentId}
          LIMIT 1
        `.pipe(
          Effect.mapError(
            (err) =>
              new StorageError({
                operation: "PolicyService.resolveTrustedAssignment",
                detail: String(err)
              })
          )
        )
        const row = rows[0]
        if (!row) {
          return yield* new Unauthorized({
            actorId: "unknown",
            action: "assignment.resolve",
            reason: `Unknown assignment "${assignmentId}"`
          })
        }
        return {
          actorId: asUserId(row.actor_id),
          actorHandle: row.actor_handle,
          actorRole: row.actor_role,
          assignmentId: asAssignmentId(row.assignment_id),
          workerId: asWorkerId(row.worker_id),
          profileId: row.profile_id,
          workspaceId: asWorkspaceId(row.workspace_id),
          matterIds: (JSON.parse(row.matter_ids_json) as ReadonlyArray<string>).map(asMatterId),
          capabilities: JSON.parse(row.capabilities_json) as ReadonlyArray<string>,
          policyVersion: row.policy_version,
          correlationId: row.correlation_id,
          issuedAt: row.issued_at
        } satisfies TrustedAssignmentContext
      })

      const evaluate = (input: PolicyEvaluationInput): PolicyDecisionResult =>
        evaluatePolicyDecision(input)

      const enforce = Effect.fn("PolicyService.enforce")(function*(
        input: PolicyEvaluationInput,
        approval?: PolicyEnforcementApproval
      ) {
        const result = evaluatePolicyDecision(input)
        const correlationId = input.assignment?.correlationId ?? null
        const assignmentId = input.assignment?.assignmentId ?? null
        const workerId = input.assignment?.workerId ?? null

        if (result.decision === "DENY") {
          yield* Effect.ignore(
            audit.append({
              actorUserId: input.actor.userId,
              performerKind: input.actor.performerKind,
              matterId: input.resource?.matterId ?? null,
              action: "policy.denied",
              subjectKind: input.resource?.kind ?? "Capability",
              subjectId: input.resource?.id ?? input.capability,
              correlationId,
              assignmentId,
              workerId,
              policyVersion: result.policyVersion,
              detail: {
                capability: input.capability,
                action: input.action,
                ruleId: result.ruleId,
                reason: result.reason
              }
            })
          )
          return yield* new Unauthorized({
            actorId: input.actor.userId,
            action: input.action || input.capability,
            reason: result.reason
          })
        }

        if (result.decision === "REQUIRE_APPROVAL") {
          if (approval?.approvalId && approval.contentHash) {
            yield* approvals.verifyAndConsume({
              approvalId: approval.approvalId,
              actorId: input.actor.userId,
              ...(assignmentId !== null ? { assignmentId } : {}),
              matterId: input.resource?.matterId ?? null,
              resource: input.resource?.kind ?? "Document",
              operation: input.action || input.capability,
              targetDocId: approval.targetDocId ?? input.resource?.id ?? null,
              targetVersion: approval.targetVersion ?? null,
              contentHash: approval.contentHash,
              policyVersion: result.policyVersion,
              ...(approval.consume !== undefined ? { consume: approval.consume } : {}),
              correlationId
            })
            yield* Effect.ignore(
              audit.append({
                actorUserId: input.actor.userId,
                performerKind: input.actor.performerKind,
                matterId: input.resource?.matterId ?? null,
                action: "policy.approved_via_binding",
                subjectKind: input.resource?.kind ?? "Capability",
                subjectId: input.resource?.id ?? input.capability,
                correlationId,
                assignmentId,
                workerId,
                policyVersion: result.policyVersion,
                detail: {
                  capability: input.capability,
                  action: input.action,
                  ruleId: result.ruleId,
                  approvalId: approval.approvalId
                }
              })
            )
            return result
          }

          yield* Effect.ignore(
            audit.append({
              actorUserId: input.actor.userId,
              performerKind: input.actor.performerKind,
              matterId: input.resource?.matterId ?? null,
              action: "policy.approval_required",
              subjectKind: input.resource?.kind ?? "Capability",
              subjectId: input.resource?.id ?? input.capability,
              correlationId,
              assignmentId,
              workerId,
              policyVersion: result.policyVersion,
              detail: {
                capability: input.capability,
                action: input.action,
                ruleId: result.ruleId,
                reason: result.reason
              }
            })
          )
          return yield* new ApprovalRequired({
            subjectKind: input.resource?.kind ?? "Capability",
            subjectId: input.resource?.id ?? input.capability,
            action: input.action || input.capability
          })
        }

        return result
      })

      return PolicyService.of({ evaluate, enforce, resolveTrustedAssignment })
    })
  )
}
