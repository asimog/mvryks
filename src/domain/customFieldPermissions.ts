/**
 * Custom-field permission rules. Agents are not staff: `owner_and_staff` means
 * human owner/staff only, while `agents_with_approval` requires a human approval
 * before an agent may write. Owner-only visibility is never available to an agent,
 * even when the assignment's human actor is the owner.
 */
export type CustomFieldVisibility = "all" | "owner" | "staff"
export type CustomFieldEditPermission = "owner" | "owner_and_staff" | "agents_with_approval"

export type CustomFieldEditDecision = "allow" | "deny" | "approval"

export interface CustomFieldPermissionActor {
  readonly role: "owner" | "staff"
  readonly performerKind: "human" | "agent" | "system"
}

export interface CustomFieldPermissionShape {
  readonly visibility: CustomFieldVisibility
  readonly editPermission: CustomFieldEditPermission
  readonly approvalRequired?: boolean | undefined
}

export function canViewCustomField(
  actor: CustomFieldPermissionActor,
  definition: CustomFieldPermissionShape
): boolean {
  if (definition.visibility === "all") return true
  if (definition.visibility === "staff") return actor.role === "staff"
  return actor.role === "owner" && actor.performerKind === "human"
}

export function customFieldEditDecision(
  actor: CustomFieldPermissionActor,
  definition: CustomFieldPermissionShape
): CustomFieldEditDecision {
  if (actor.performerKind === "agent") {
    if (definition.editPermission === "owner") return "deny"
    if (definition.editPermission === "agents_with_approval") return "approval"
    if (definition.editPermission === "owner_and_staff" && definition.approvalRequired === true) {
      return "approval"
    }
    return "deny"
  }
  if (actor.role === "owner") return "allow"
  return definition.editPermission === "owner" ? "deny" : "allow"
}
