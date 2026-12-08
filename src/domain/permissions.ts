export const CAPABILITY_AUTHORITIES = [
  "public",
  "authenticated_actor",
  "matter_authority",
  "workspace_owner"
] as const

export type CapabilityAuthority = (typeof CAPABILITY_AUTHORITIES)[number]

export const CAPABILITY_DELEGATIONS = [
  "none",
  "human_delegate",
  "trusted_provider",
  "agent_assignment",
  "agent_with_approval"
] as const

export type CapabilityDelegation = (typeof CAPABILITY_DELEGATIONS)[number]

export interface CapabilityPermissions {
  readonly actorRequired: boolean
  readonly authority: CapabilityAuthority
  readonly delegation: CapabilityDelegation
  readonly approvalRequired: boolean
}

export const isDirectGovernancePermission = (permissions: CapabilityPermissions): boolean =>
  permissions.authority === "workspace_owner" && permissions.delegation === "none"

export const isAgentDelegablePermission = (permissions: CapabilityPermissions): boolean =>
  permissions.delegation === "agent_assignment" || permissions.delegation === "agent_with_approval"

export const isMcpSafePermission = (permissions: CapabilityPermissions): boolean =>
  (permissions.authority === "public" || permissions.authority === "authenticated_actor") &&
  isAgentDelegablePermission(permissions)

export const isStaffVisiblePermission = (permissions: CapabilityPermissions): boolean =>
  !isDirectGovernancePermission(permissions) &&
  !(permissions.authority === "workspace_owner" && permissions.delegation !== "human_delegate")
