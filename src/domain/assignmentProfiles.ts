import type { AssignmentProfileId, WorkerWorkspaceMode } from "./assignment.ts"
import { LEGAL_ALLOWED_PREFIXES } from "./policyRules.ts"

export interface BuiltinAssignmentProfile {
  readonly profileId: AssignmentProfileId
  readonly displayName: string
  readonly description: string
  readonly workspaceMode: WorkerWorkspaceMode
  readonly capabilityAllowlist: ReadonlyArray<string>
  readonly policyRuleset: string
  readonly defaultSkills: ReadonlyArray<string>
  readonly instructionSummary: string
  readonly builtin: true
}

export const BUILTIN_PROFILE_DEFINITIONS: ReadonlyArray<BuiltinAssignmentProfile> = [
  {
    profileId: "maverick-legal",
    displayName: "Maverick Legal",
    description:
      "Legal matter worker with brokered matter document access, research, drafting in agent_working, and Review Table capabilities.",
    workspaceMode: "matter",
    capabilityAllowlist: [...LEGAL_ALLOWED_PREFIXES],
    policyRuleset: "legal-default-v1",
    defaultSkills: ["matter-intake", "matter-briefing"],
    instructionSummary:
      "Operate only within assigned matter scope via brokered capabilities. Original evidence is strictly immutable; drafts belong in working-drafts/.",
    builtin: true
  },
  {
    profileId: "maverick-creator",
    displayName: "Maverick Creator",
    description:
      "Isolated extension, skill, and workflow engineering profile with staging workspace tools and zero client matter or production SQLite access.",
    workspaceMode: "creator-staging",
    capabilityAllowlist: [
      "extension.validate",
      "extension.stage",
      "codemode.run.start",
      "codemode.run.finish",
      "capabilities.list",
      "workspace.status"
    ],
    policyRuleset: "creator-staging-v1",
    defaultSkills: ["extension-authoring"],
    instructionSummary:
      "Build and test extensions/tools strictly inside your staging workspace. Client matters, legal documents, and production SQLite are inaccessible.",
    builtin: true
  },
  {
    profileId: "maverick-admin",
    displayName: "Maverick Admin",
    description:
      "Firm CRM, intake, task, hearing, and calendar operations profile without confidential matter document bytes or silent engagement/conflict approval authority.",
    workspaceMode: "firm-crm",
    capabilityAllowlist: [
      "client.create",
      "client.list",
      "client.get",
      "matter.open",
      "matter.list",
      "matter.get",
      "matter.assignments",
      "task.list",
      "task.today",
      "task.assign",
      "task.status",
      "task.reschedule",
      "hearing.upsert",
      "hearing.list",
      "calendar.upcoming",
      "today.queue",
      "actor.list",
      "workspace.status",
      "capabilities.list",
      "approval.request",
      "approval.list",
      "codemode.run.start",
      "codemode.run.finish"
    ],
    policyRuleset: "firm-crm-v1",
    defaultSkills: ["firm-crm-ops"],
    instructionSummary:
      "Manage clients, scheduling, tasks, and hearings. Do not access confidential matter document contents or bypass owner approval on assignments/conflicts.",
    builtin: true
  }
]