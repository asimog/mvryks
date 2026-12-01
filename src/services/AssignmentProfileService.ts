import { randomBytes } from "node:crypto"
import * as fs from "node:fs"
import * as nodePath from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as SqlClient from "effect/sql/SqlClient"
import { AuthStorage } from "maverick"
import { toStorageError } from "../domain/storageErrors.ts"
import type {
  AssignmentProfileId,
  AssignmentStatus,
  TrustedAssignmentContext,
  WorkerWorkspaceLayout,
  WorkerWorkspaceMode
} from "../domain/assignment.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { resolveEnforceOsIsolation } from "../domain/assignmentPolicy.ts"
import {
  asAssignmentId,
  asMatterId,
  asUserId,
  asWorkerId,
  asWorkspaceId,
  makeId
} from "../domain/ids.ts"
import type { Role } from "../domain/models.ts"
import { ActorService } from "./ActorService.ts"
import { AuditService } from "./AuditService.ts"
import { requireMatterAccess, requireOwner } from "./Authorization.ts"
import { ContextAssembler } from "./ContextAssembler.ts"
import { type ManagedWorkerSnapshot, MaverickSupervisor } from "./MaverickSupervisor.ts"
import { resolveAppRoot, resolveMaverickPackageRoot, resolveMaverickRuntimeRoot } from "./RuntimePaths.ts"
import { WorkerWorkspaceService } from "./WorkerWorkspaceService.ts"
import { WorkspaceService } from "./WorkspaceService.ts"

export interface AssignmentProfileDefinition {
  readonly profileId: AssignmentProfileId
  readonly displayName: string
  readonly description: string
  readonly workspaceMode: WorkerWorkspaceMode
  readonly capabilityAllowlist: ReadonlyArray<string>
  readonly policyRuleset: string
  readonly defaultSkills: ReadonlyArray<string>
  readonly instructionSummary: string
  readonly builtin: boolean
}

export interface AssignmentRecord {
  readonly assignmentId: string
  readonly workerId: string
  readonly profileId: string
  readonly actorId: string
  readonly actorHandle: string
  readonly actorRole: Role
  readonly workspaceId: string
  readonly matterIds: ReadonlyArray<string>
  readonly capabilities: ReadonlyArray<string>
  readonly policyVersion: string
  readonly correlationId: string
  readonly workspaceRoot: string
  readonly status: AssignmentStatus
  readonly issuedAt: string
  readonly updatedAt: string
  readonly worker: ManagedWorkerSnapshot | null
}

export interface AssignWorkerInput {
  readonly actorHandle: string
  readonly profileId: string
  readonly matterIds?: ReadonlyArray<string>
  readonly capabilities?: ReadonlyArray<string>
  readonly purpose?: "general" | "research" | "drafting" | "review" | "planning" | "other"
  readonly threadId?: string
  readonly dbPath?: string
  readonly maverickDataRoot?: string
  readonly sharedAgentDir?: string
  readonly mcpServerUrl?: string
  readonly mcpServerHeaders?: Record<string, string>
  readonly allowedEgressHosts?: ReadonlyArray<string>
  readonly enforceOsIsolation?: boolean
  readonly startWorker?: boolean
  readonly noExtensions?: boolean
}

export interface AssignWorkerResult {
  readonly context: TrustedAssignmentContext
  readonly layout: WorkerWorkspaceLayout
  readonly profile: AssignmentProfileDefinition
  readonly worker: ManagedWorkerSnapshot | null
  readonly sharedAgentDir: string
}

export interface ProviderCredentialSummary {
  readonly providerId: string
  readonly type: "api_key" | "oauth"
  readonly configured: boolean
  readonly source: "auth.json" | "env" | "unconfigured"
}

const KNOWN_PROVIDERS: ReadonlyArray<{ readonly providerId: string; readonly envVars: ReadonlyArray<string> }> = [
  { providerId: "anthropic", envVars: ["ANTHROPIC_API_KEY"] },
  { providerId: "openai", envVars: ["OPENAI_API_KEY"] },
  { providerId: "google", envVars: ["GEMINI_API_KEY", "GOOGLE_API_KEY"] },
  { providerId: "openrouter", envVars: ["OPENROUTER_API_KEY"] },
  { providerId: "groq", envVars: ["GROQ_API_KEY"] },
  { providerId: "mistral", envVars: ["MISTRAL_API_KEY"] },
  { providerId: "xai", envVars: ["XAI_API_KEY"] }
]

const BUILTIN_PROFILE_DEFINITIONS: ReadonlyArray<AssignmentProfileDefinition> = [
  {
    profileId: "maverick-legal",
    displayName: "Maverick Legal",
    description:
      "Legal matter worker with brokered matter document access, research, drafting in agent_working, and Review Table capabilities.",
    workspaceMode: "matter",
    capabilityAllowlist: [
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
      "codemode.run.start",
      "codemode.run.finish",
      "capabilities.list",
      "today.queue",
      "workspace.status"
    ],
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

interface AssignmentDbRow {
  readonly assignment_id: string
  readonly worker_id: string
  readonly profile_id: string
  readonly actor_id: string
  readonly actor_handle: string
  readonly actor_role: string
  readonly workspace_id: string
  readonly matter_ids_json: string
  readonly capabilities_json: string
  readonly policy_version: string
  readonly correlation_id: string
  readonly workspace_root: string
  readonly status: string
  readonly issued_at: string
  readonly updated_at: string
}

const parseStringArray = (raw: string): ReadonlyArray<string> => {
  const parsed = JSON.parse(raw) as unknown
  return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []
}

const collectMatterDenyPaths = (maverickDataRoot: string, allowedMatterIds: ReadonlyArray<string>): ReadonlyArray<string> => {
  if (!fs.existsSync(maverickDataRoot)) return []
  const allowedFolderNames = new Set(allowedMatterIds.map((id) => `Matter${id}`.toLowerCase()))
  const entries = fs.readdirSync(maverickDataRoot, { withFileTypes: true })
  const deny: Array<string> = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (!entry.name.toLowerCase().startsWith("matter")) continue
    if (!allowedFolderNames.has(entry.name.toLowerCase())) {
      deny.push(nodePath.join(maverickDataRoot, entry.name))
    }
  }
  return deny
}

const ensureSharedAgentFiles = (sharedAgentDir: string): string => {
  const resolved = nodePath.resolve(sharedAgentDir)
  fs.mkdirSync(resolved, { recursive: true })
  const authPath = nodePath.join(resolved, "auth.json")
  const modelsPath = nodePath.join(resolved, "models.json")
  if (!fs.existsSync(authPath)) {
    fs.writeFileSync(authPath, "{}\n", "utf8")
  }
  if (!fs.existsSync(modelsPath)) {
    fs.writeFileSync(modelsPath, JSON.stringify({ providers: {} }, null, 2), "utf8")
  }
  return resolved
}

export class AssignmentProfileService extends Context.Service<
  AssignmentProfileService,
  {
    readonly listProfiles: Effect.Effect<ReadonlyArray<AssignmentProfileDefinition>>
    readonly getProfile: (profileId: string) => Effect.Effect<AssignmentProfileDefinition, NotFound>
    readonly registerProfile: (input: {
      readonly actorHandle: string
      readonly profileId: string
      readonly displayName: string
      readonly description: string
      readonly workspaceMode: WorkerWorkspaceMode
      readonly capabilityAllowlist: ReadonlyArray<string>
      readonly policyRuleset?: string
      readonly defaultSkills?: ReadonlyArray<string>
      readonly instructionSummary?: string
    }) => Effect.Effect<AssignmentProfileDefinition, ValidationFailed | NotFound | Unauthorized | StorageError>
    readonly assignWorker: (
      input: AssignWorkerInput
    ) => Effect.Effect<AssignWorkerResult, ValidationFailed | NotFound | Unauthorized | StorageError>
    readonly listAssignments: (filter?: {
      readonly profileId?: string
      readonly status?: AssignmentStatus
    }) => Effect.Effect<ReadonlyArray<AssignmentRecord>, StorageError>
    readonly getAssignment: (assignmentId: string) => Effect.Effect<AssignmentRecord, NotFound | StorageError>
    readonly assembleContextForAssignment: (
      assignmentId: string
    ) => Effect.Effect<
      import("./ContextAssembler.ts").AssembledContext,
      NotFound | Unauthorized | ValidationFailed | StorageError
    >
    readonly stopAssignment: (input: {
      readonly actorHandle: string
      readonly assignmentId: string
    }) => Effect.Effect<{ readonly assignmentId: string; readonly stopped: boolean }, NotFound | Unauthorized | StorageError>
    readonly resolveSharedAgentDir: (overrideDir?: string) => Effect.Effect<string, StorageError>
    readonly listProviderCredentials: (input?: {
      readonly sharedAgentDir?: string
    }) => Effect.Effect<{
      readonly sharedAgentDir: string
      readonly credentials: ReadonlyArray<ProviderCredentialSummary>
    }, StorageError>
    readonly setProviderCredential: (input: {
      readonly actorHandle: string
      readonly providerId: string
      readonly apiKey: string
      readonly env?: string
      readonly sharedAgentDir?: string
    }) => Effect.Effect<{
      readonly sharedAgentDir: string
      readonly providerId: string
      readonly configured: boolean
    }, ValidationFailed | NotFound | Unauthorized | StorageError>
    readonly removeProviderCredential: (input: {
      readonly actorHandle: string
      readonly providerId: string
      readonly sharedAgentDir?: string
    }) => Effect.Effect<{
      readonly sharedAgentDir: string
      readonly providerId: string
      readonly removed: boolean
    }, ValidationFailed | NotFound | Unauthorized | StorageError>
  }
>()("mvryks/AssignmentProfileService") {
  static readonly layer: Layer.Layer<
    AssignmentProfileService,
    never,
    SqlClient.SqlClient | WorkspaceService | ActorService | WorkerWorkspaceService | AuditService | ContextAssembler
  > = Layer.effect(
    AssignmentProfileService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const workspaceService = yield* WorkspaceService
      const actorService = yield* ActorService
      const workerWorkspace = yield* WorkerWorkspaceService
      const audit = yield* AuditService
      const assembler = yield* ContextAssembler
      const supervisorOpt = yield* Effect.serviceOption(MaverickSupervisor)

      const profiles = new Map<string, AssignmentProfileDefinition>(
        BUILTIN_PROFILE_DEFINITIONS.map((p) => [p.profileId, p])
      )

      const persistedProfiles = yield* sql<{
        readonly profile_id: string
        readonly display_name: string
        readonly description: string
        readonly workspace_mode: WorkerWorkspaceMode
        readonly capability_allowlist_json: string
        readonly policy_ruleset: string
        readonly default_skills_json: string
        readonly instruction_summary: string
        readonly builtin: number
      }>`
        SELECT profile_id, display_name, description, workspace_mode, capability_allowlist_json,
               policy_ruleset, default_skills_json, instruction_summary, builtin
        FROM assignment_profiles
      `.pipe(Effect.mapError(toStorageError("AssignmentProfileService.loadProfiles")))
      for (const row of persistedProfiles) {
        if (profiles.has(row.profile_id)) continue
        profiles.set(row.profile_id, {
          profileId: row.profile_id,
          displayName: row.display_name,
          description: row.description,
          workspaceMode: row.workspace_mode,
          capabilityAllowlist: JSON.parse(row.capability_allowlist_json) as ReadonlyArray<string>,
          policyRuleset: row.policy_ruleset,
          defaultSkills: JSON.parse(row.default_skills_json) as ReadonlyArray<string>,
          instructionSummary: row.instruction_summary,
          builtin: row.builtin === 1
        })
      }

      const listProfiles = Effect.sync(() => Array.from(profiles.values()))

      const getProfile = Effect.fn("AssignmentProfileService.getProfile")(function*(profileId: string) {
        const found = profiles.get(profileId.trim())
        if (!found) {
          return yield* new NotFound({ entity: "AssignmentProfile", id: profileId })
        }
        return found
      })

      const registerProfile = Effect.fn("AssignmentProfileService.registerProfile")(function*(input: {
        readonly actorHandle: string
        readonly profileId: string
        readonly displayName: string
        readonly description: string
        readonly workspaceMode: WorkerWorkspaceMode
        readonly capabilityAllowlist: ReadonlyArray<string>
        readonly policyRuleset?: string
        readonly defaultSkills?: ReadonlyArray<string>
        readonly instructionSummary?: string
      }) {
        const actor = yield* actorService.resolveActor(input.actorHandle, "human")
        yield* requireOwner(actor, "assignment.profile.register")
        const profileId = input.profileId.trim().toLowerCase()
        if (!/^[a-z0-9][a-z0-9-_]{1,63}$/.test(profileId)) {
          return yield* new ValidationFailed({
            field: "profileId",
            reason: "profileId must match /^[a-z0-9][a-z0-9-_]{1,63}$/"
          })
        }
        if (profiles.has(profileId)) {
          return yield* new ValidationFailed({
            field: "profileId",
            reason: `Profile "${profileId}" already exists`
          })
        }
        const def: AssignmentProfileDefinition = {
          profileId,
          displayName: input.displayName.trim() || profileId,
          description: input.description.trim() || `Custom assignment profile ${profileId}`,
          workspaceMode: input.workspaceMode,
          capabilityAllowlist: [...input.capabilityAllowlist],
          policyRuleset: input.policyRuleset?.trim() || `${profileId}-v1`,
          defaultSkills: [...(input.defaultSkills ?? [])],
          instructionSummary: input.instructionSummary?.trim() || "",
          builtin: false
        }
        profiles.set(profileId, def)
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO assignment_profiles (
            profile_id, display_name, description, workspace_mode, capability_allowlist_json,
            policy_ruleset, default_skills_json, instruction_summary, builtin, created_by, created_at, updated_at
          ) VALUES (
            ${def.profileId}, ${def.displayName}, ${def.description}, ${def.workspaceMode},
            ${JSON.stringify(def.capabilityAllowlist)}, ${def.policyRuleset},
            ${JSON.stringify(def.defaultSkills)}, ${def.instructionSummary}, 0, ${actor.userId}, ${now}, ${now}
          )
          ON CONFLICT(profile_id) DO UPDATE SET
            display_name = excluded.display_name, description = excluded.description,
            workspace_mode = excluded.workspace_mode, capability_allowlist_json = excluded.capability_allowlist_json,
            policy_ruleset = excluded.policy_ruleset, default_skills_json = excluded.default_skills_json,
            instruction_summary = excluded.instruction_summary, updated_at = excluded.updated_at
        `.pipe(Effect.mapError(toStorageError("AssignmentProfileService.registerProfile.persist")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: "human",
          action: "assignment.profile.register",
          subjectKind: "assignment_profile",
          subjectId: profileId,
          detail: {
            workspaceMode: def.workspaceMode,
            capabilityCount: def.capabilityAllowlist.length
          }
        })
        return def
      })

      const resolveSharedAgentDir = Effect.fn("AssignmentProfileService.resolveSharedAgentDir")(function*(
        overrideDir?: string
      ) {
        if (overrideDir?.trim()) {
          return ensureSharedAgentFiles(overrideDir.trim())
        }
        if (process.env.MVRYKS_SHARED_AGENT_DIR?.trim()) {
          return ensureSharedAgentFiles(process.env.MVRYKS_SHARED_AGENT_DIR.trim())
        }
        const maverickRoot = yield* workerWorkspace.getMaverickDataRoot()
        const sharedDir = nodePath.join(nodePath.dirname(maverickRoot), ".maverick-shared-agent")
        return ensureSharedAgentFiles(sharedDir)
      })

      const assignWorker = Effect.fn("AssignmentProfileService.assignWorker")(function*(input: AssignWorkerInput) {
        const actor = yield* actorService.resolveActor(input.actorHandle, "human")
        const profile = yield* getProfile(input.profileId)
        const rawMatterIds = (input.matterIds ?? []).map((id) => id.trim()).filter(Boolean)

        if (profile.profileId === "maverick-creator" && rawMatterIds.length > 0) {
          return yield* new ValidationFailed({
            field: "matterIds",
            reason: "maverick-creator assignments cannot bind client matters"
          })
        }

        const verifiedMatterIds: Array<string> = []
        for (const mId of rawMatterIds) {
          const matter = yield* requireMatterAccess(sql, actor, mId, "agent.assign")
          verifiedMatterIds.push(matter.id)
        }

        const requestedCaps = input.capabilities?.length
          ? input.capabilities.filter((cap) =>
              profile.capabilityAllowlist.includes("*") || profile.capabilityAllowlist.includes(cap)
            )
          : [...profile.capabilityAllowlist]

        const wsRow = yield* workspaceService.getWorkspace.pipe(Effect.option)
        const workspaceId = Option.isSome(wsRow) ? asWorkspaceId(`wsp_${wsRow.value.id}`) : asWorkspaceId("wsp_1")

        const assignmentId = asAssignmentId(makeId("asg"))
        const workerId = asWorkerId(makeId("wrk"))
        const correlationId = `cor_${randomBytes(8).toString("hex")}`
        const issuedAt = new Date().toISOString()
        const matterIds = verifiedMatterIds.map(asMatterId)

        const context: TrustedAssignmentContext = {
          actorId: asUserId(actor.userId),
          actorHandle: actor.handle,
          actorRole: actor.role,
          assignmentId,
          workerId,
          profileId: profile.profileId,
          workspaceId,
          matterIds,
          capabilities: requestedCaps,
          policyVersion: profile.policyRuleset,
          correlationId,
          issuedAt
        }

        const provisioned = yield* workerWorkspace.provisionAssignmentWorkspace({
          context,
          mode: profile.workspaceMode,
          ...(input.maverickDataRoot !== undefined ? { maverickDataRoot: input.maverickDataRoot } : {})
        })

        const assembledContext = yield* assembler.assemble({
          actorHandle: actor.handle,
          assignment: context,
          purpose: input.purpose ?? "general",
          ...(input.threadId !== undefined ? { threadId: input.threadId } : {}),
          matterIds: matterIds
        })

        yield* sql`
          INSERT INTO assignments (
            assignment_id, worker_id, profile_id, actor_id, actor_handle, actor_role,
            workspace_id, matter_ids_json, capabilities_json, policy_version,
            correlation_id, workspace_root, status, issued_at, updated_at
          ) VALUES (
            ${assignmentId}, ${workerId}, ${profile.profileId}, ${actor.userId}, ${actor.handle}, ${actor.role},
            ${workspaceId}, ${JSON.stringify(matterIds)}, ${JSON.stringify(requestedCaps)}, ${profile.policyRuleset},
            ${correlationId}, ${provisioned.layout.workspaceRoot}, ${input.startWorker === false ? "pending" : "running"}, ${issuedAt}, ${issuedAt}
          )
        `.pipe(Effect.mapError(toStorageError("AssignmentProfileService.assignWorker.insert")))

        const sharedAgentDir = yield* resolveSharedAgentDir(input.sharedAgentDir)

        let worker: ManagedWorkerSnapshot | null = null
        if (input.startWorker !== false && Option.isSome(supervisorOpt)) {
          const maverickDataRoot = provisioned.layout.maverickDataRoot
          const forbiddenMatterDirs =
            profile.workspaceMode === "matter"
              ? collectMatterDenyPaths(maverickDataRoot, matterIds)
              : collectMatterDenyPaths(maverickDataRoot, [])
          const appRoot = resolveAppRoot()
          const maverickRuntimeRoot = resolveMaverickRuntimeRoot()
          const maverickPkgRoot = resolveMaverickPackageRoot()
          const profileDenyPaths: Array<string> = [
            ...forbiddenMatterDirs,
            nodePath.join(appRoot, "src"),
            nodePath.join(appRoot, "apps"),
            ...(profile.workspaceMode === "matter" || profile.workspaceMode === "firm-crm"
              ? [nodePath.join(maverickRuntimeRoot, "src"), nodePath.join(maverickPkgRoot, "src")]
              : [])
          ]
          const dbPath = input.dbPath ?? nodePath.join(nodePath.dirname(maverickDataRoot), "mvryks.sqlite")
          const startRes = yield* supervisorOpt.value.startWorker({
            actorHandle: actor.handle,
            actorRole: actor.role,
            dbPath,
            workspaceCwd: provisioned.layout.workspaceRoot,
            ...(matterIds[0] !== undefined ? { matterId: matterIds[0] } : {}),
            agentDir: provisioned.layout.agentDir,
            sharedAgentDir,
            context,
            layout: provisioned.layout,
            denyPaths: profileDenyPaths,
            assembledContext,
            ...(profile.workspaceMode === "creator-staging"
              ? { sdkDocsDir: nodePath.join(provisioned.layout.workspaceRoot, "sdk") }
              : {}),
            enforceOsIsolation: resolveEnforceOsIsolation({
              requested: input.enforceOsIsolation,
              allowUnsandboxed: process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS === "1"
            }),
            ...(input.mcpServerUrl !== undefined ? { mcpServerUrl: input.mcpServerUrl } : {}),
            ...(input.mcpServerHeaders !== undefined ? { mcpServerHeaders: input.mcpServerHeaders } : {}),
            ...(input.allowedEgressHosts !== undefined ? { allowedEgressHosts: input.allowedEgressHosts } : {}),
            ...(input.noExtensions !== undefined ? { noExtensions: input.noExtensions } : {})
          })
          worker = startRes
        }

        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: "human",
          action: "agent.assign",
          subjectKind: "assignment",
          subjectId: assignmentId,
          correlationId,
          assignmentId,
          workerId,
          policyVersion: profile.policyRuleset,
          detail: {
            profileId: profile.profileId,
            workspaceMode: profile.workspaceMode,
            matterIds,
            startedWorker: worker !== null
          }
        })

        return {
          context,
          layout: provisioned.layout,
          profile,
          worker,
          sharedAgentDir
        }
      })

      const mapDbRow = (
        row: AssignmentDbRow,
        workerMap: ReadonlyMap<string, ManagedWorkerSnapshot>
      ): AssignmentRecord => ({
        assignmentId: row.assignment_id,
        workerId: row.worker_id,
        profileId: row.profile_id,
        actorId: row.actor_id,
        actorHandle: row.actor_handle,
        actorRole: row.actor_role as Role,
        workspaceId: row.workspace_id,
        matterIds: parseStringArray(row.matter_ids_json),
        capabilities: parseStringArray(row.capabilities_json),
        policyVersion: row.policy_version,
        correlationId: row.correlation_id,
        workspaceRoot: row.workspace_root,
        status: row.status as AssignmentStatus,
        issuedAt: row.issued_at,
        updatedAt: row.updated_at,
        worker: workerMap.get(row.assignment_id) ?? null
      })

      const listAssignments = Effect.fn("AssignmentProfileService.listAssignments")(function*(filter?: {
        readonly profileId?: string
        readonly status?: AssignmentStatus
      }) {
        const rows = yield* sql<AssignmentDbRow>`
          SELECT assignment_id, worker_id, profile_id, actor_id, actor_handle, actor_role,
                 workspace_id, matter_ids_json, capabilities_json, policy_version,
                 correlation_id, workspace_root, status, issued_at, updated_at
          FROM assignments
          ORDER BY issued_at DESC
        `.pipe(Effect.mapError(toStorageError("AssignmentProfileService.listAssignments")))

        const liveWorkers = Option.isSome(supervisorOpt)
          ? yield* supervisorOpt.value.listWorkers
          : ([] as ReadonlyArray<ManagedWorkerSnapshot>)
        const workerMap = new Map(liveWorkers.map((w) => [w.assignmentId, w]))

        return rows
          .filter((r) => (filter?.profileId ? r.profile_id === filter.profileId : true))
          .filter((r) => (filter?.status ? r.status === filter.status : true))
          .map((r) => mapDbRow(r, workerMap))
      })

      const getAssignment = Effect.fn("AssignmentProfileService.getAssignment")(function*(assignmentId: string) {
        const rows = yield* sql<AssignmentDbRow>`
          SELECT assignment_id, worker_id, profile_id, actor_id, actor_handle, actor_role,
                 workspace_id, matter_ids_json, capabilities_json, policy_version,
                 correlation_id, workspace_root, status, issued_at, updated_at
          FROM assignments
          WHERE assignment_id = ${assignmentId}
        `.pipe(Effect.mapError(toStorageError("AssignmentProfileService.getAssignment")))

        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "Assignment", id: assignmentId })
        }

        const liveWorkers = Option.isSome(supervisorOpt)
          ? yield* supervisorOpt.value.listWorkers
          : ([] as ReadonlyArray<ManagedWorkerSnapshot>)
        const workerMap = new Map(liveWorkers.map((w) => [w.assignmentId, w]))
        return mapDbRow(row, workerMap)
      })

      const assembleContextForAssignment = Effect.fn("AssignmentProfileService.assembleContextForAssignment")(
        function*(assignmentId: string) {
          const assignment = yield* getAssignment(assignmentId)
          const context: TrustedAssignmentContext = {
            actorId: asUserId(assignment.actorId),
            actorHandle: assignment.actorHandle,
            actorRole: assignment.actorRole,
            assignmentId: asAssignmentId(assignment.assignmentId),
            workerId: asWorkerId(assignment.workerId),
            profileId: assignment.profileId,
            workspaceId: asWorkspaceId(assignment.workspaceId),
            matterIds: assignment.matterIds.map(asMatterId),
            capabilities: assignment.capabilities,
            policyVersion: assignment.policyVersion,
            correlationId: assignment.correlationId,
            issuedAt: assignment.issuedAt
          }
          return yield* assembler.assemble({
            actorHandle: assignment.actorHandle,
            assignment: context,
            purpose: "general"
          })
        }
      )

      const stopAssignment = Effect.fn("AssignmentProfileService.stopAssignment")(function*(input: {
        readonly actorHandle: string
        readonly assignmentId: string
      }) {
        const actor = yield* actorService.resolveActor(input.actorHandle, "human")
        const existing = yield* getAssignment(input.assignmentId)
        if (actor.role !== "owner" && existing.actorId !== actor.userId) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "agent.worker.stop",
            reason: "Staff may only stop their own worker assignments"
          })
        }

        let stopped = false
        if (Option.isSome(supervisorOpt)) {
          const stopResult = yield* supervisorOpt.value
            .stopWorker(input.assignmentId)
            .pipe(Effect.result)
          if (Result.isSuccess(stopResult)) {
            stopped = stopResult.success.stopped
          } else if (stopResult.failure._tag !== "NotFound") {
            return yield* stopResult.failure
          }
        }

        const now = new Date().toISOString()
        yield* sql`
          UPDATE assignments
          SET status = 'stopped', updated_at = ${now}
          WHERE assignment_id = ${input.assignmentId}
        `.pipe(Effect.mapError(toStorageError("AssignmentProfileService.stopAssignment")))

        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: "human",
          action: "agent.worker.stop",
          subjectKind: "assignment",
          subjectId: input.assignmentId,
          correlationId: existing.correlationId,
          assignmentId: input.assignmentId,
          workerId: existing.workerId,
          detail: { stopped }
        })

        return { assignmentId: input.assignmentId, stopped }
      })

      const listProviderCredentials = Effect.fn("AssignmentProfileService.listProviderCredentials")(function*(input?: {
        readonly sharedAgentDir?: string
      }) {
        const sharedAgentDir = yield* resolveSharedAgentDir(input?.sharedAgentDir)
        const authPath = nodePath.join(sharedAgentDir, "auth.json")
        const stored = yield* Effect.tryPromise({
          try: () => AuthStorage.create(authPath).list(),
          catch: (err) =>
            new StorageError({
              operation: "AssignmentProfileService.listProviderCredentials",
              detail: err instanceof Error ? err.message : String(err)
            })
        })

        const storedById = new Map(stored.map((entry) => [entry.providerId, entry]))
        const seen = new Set<string>()
        const credentials: Array<ProviderCredentialSummary> = []

        for (const known of KNOWN_PROVIDERS) {
          seen.add(known.providerId)
          const fileEntry = storedById.get(known.providerId)
          if (fileEntry) {
            credentials.push({
              providerId: known.providerId,
              type: fileEntry.type,
              configured: true,
              source: "auth.json"
            })
          } else {
            const envHit = known.envVars.some((name) => Boolean(process.env[name]?.trim()))
            credentials.push({
              providerId: known.providerId,
              type: "api_key",
              configured: envHit,
              source: envHit ? "env" : "unconfigured"
            })
          }
        }

        for (const extra of stored) {
          if (seen.has(extra.providerId)) continue
          credentials.push({
            providerId: extra.providerId,
            type: extra.type,
            configured: true,
            source: "auth.json"
          })
        }

        return { sharedAgentDir, credentials }
      })

      const setProviderCredential = Effect.fn("AssignmentProfileService.setProviderCredential")(function*(input: {
        readonly actorHandle: string
        readonly providerId: string
        readonly apiKey: string
        readonly env?: string
        readonly sharedAgentDir?: string
      }) {
        const actor = yield* actorService.resolveActor(input.actorHandle, "human")
        yield* requireOwner(actor, "provider.credentials.set")
        const providerId = input.providerId.trim().toLowerCase()
        const apiKey = input.apiKey.trim()
        if (!providerId) {
          return yield* new ValidationFailed({ field: "providerId", reason: "providerId is required" })
        }
        if (!apiKey) {
          return yield* new ValidationFailed({ field: "apiKey", reason: "apiKey is required" })
        }

        const sharedAgentDir = yield* resolveSharedAgentDir(input.sharedAgentDir)
        const authPath = nodePath.join(sharedAgentDir, "auth.json")
        const authStorage = AuthStorage.create(authPath)

        yield* Effect.tryPromise({
          try: () =>
            authStorage.modify(providerId, async () => ({
              type: "api_key" as const,
              key: apiKey
            })),
          catch: (err) =>
            new StorageError({
              operation: "AssignmentProfileService.setProviderCredential",
              detail: err instanceof Error ? err.message : String(err)
            })
        })

        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: "human",
          action: "provider.credential.set",
          subjectKind: "provider",
          subjectId: providerId,
          detail: { sharedAgentDir, type: "api_key", ...(input.env ? { envHint: input.env } : {}) }
        })

        return {
          sharedAgentDir,
          providerId,
          configured: true
        }
      })

      const removeProviderCredential = Effect.fn("AssignmentProfileService.removeProviderCredential")(function*(input: {
        readonly actorHandle: string
        readonly providerId: string
        readonly sharedAgentDir?: string
      }) {
        const actor = yield* actorService.resolveActor(input.actorHandle, "human")
        yield* requireOwner(actor, "provider.credentials.remove")
        const providerId = input.providerId.trim().toLowerCase()
        if (!providerId) {
          return yield* new ValidationFailed({ field: "providerId", reason: "providerId is required" })
        }

        const sharedAgentDir = yield* resolveSharedAgentDir(input.sharedAgentDir)
        const authPath = nodePath.join(sharedAgentDir, "auth.json")
        const authStorage = AuthStorage.create(authPath)

        yield* Effect.tryPromise({
          try: () => authStorage.delete(providerId),
          catch: (err) =>
            new StorageError({
              operation: "AssignmentProfileService.removeProviderCredential",
              detail: err instanceof Error ? err.message : String(err)
            })
        })

        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: "human",
          action: "provider.credential.remove",
          subjectKind: "provider",
          subjectId: providerId,
          detail: { sharedAgentDir }
        })

        return {
          sharedAgentDir,
          providerId,
          removed: true
        }
      })

      return AssignmentProfileService.of({
        listProfiles,
        getProfile,
        registerProfile,
        assignWorker,
        listAssignments,
        getAssignment,
        assembleContextForAssignment,
        stopAssignment,
        resolveSharedAgentDir,
        listProviderCredentials,
        setProviderCredential,
        removeProviderCredential
      })
    })
  ).pipe(Layer.orDie)
}
