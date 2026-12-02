import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { makeId } from "../domain/ids.ts"
import type { ActorContext } from "../domain/models.ts"
import { sha256Hex } from "../extensions/artifact.ts"
import { canonicalJson } from "../extensions/canonical.ts"
import { AuditService } from "./AuditService.ts"
import { ActorService } from "./ActorService.ts"
import { requireOwner } from "./Authorization.ts"
import { ExtensionRegistryService } from "./ExtensionRegistryService.ts"

export const CONTEXT_TIERS = [
  "legal_records",
  "matter_config",
  "firm_policies",
  "lawyer_profile",
  "extension_defaults",
  "agent_suggestions"
] as const
export type ContextTier = (typeof CONTEXT_TIERS)[number]

export type ContextPurpose = "general" | "research" | "drafting" | "review" | "planning" | "other"

export interface ContextFields {
  readonly jurisdiction?: string | null | undefined
  readonly governingLaw?: string | null | undefined
  readonly practiceArea?: string | null | undefined
  readonly matterType?: string | null | undefined
  readonly forum?: string | null | undefined
}

export interface FieldResolution {
  readonly value: string | null
  readonly sourceTier: ContextTier | null
  readonly candidates: ReadonlyArray<{ readonly tier: ContextTier; readonly value: string }>
  readonly conflicted: boolean
}

export interface ContextClarification {
  readonly field: "jurisdiction" | "governingLaw" | "forum"
  readonly question: string
  readonly reason: string
}

export interface AssembledContext {
  readonly scopeKind: "global" | "single_matter" | "multi_matter"
  readonly matterIds: ReadonlyArray<string>
  readonly purpose: ContextPurpose
  readonly profileId: string
  readonly instructions: string
  readonly resolved: {
    readonly jurisdiction: string | null
    readonly governingLaw: string | null
    readonly practiceArea: string | null
    readonly matterType: string | null
    readonly forum: string | null
  }
  readonly provenance: {
    readonly jurisdiction: FieldResolution
    readonly governingLaw: FieldResolution
    readonly practiceArea: FieldResolution
    readonly matterType: FieldResolution
    readonly forum: FieldResolution
  }
  readonly classifications: ReadonlyArray<string>
  readonly allowedCapabilities: ReadonlyArray<string>
  readonly recommendedCapabilities: ReadonlyArray<string>
  readonly activeCapabilities: ReadonlyArray<string>
  readonly skills: ReadonlyArray<{ readonly name: string; readonly description: string; readonly location: string }>
  readonly clarifications: ReadonlyArray<ContextClarification>
  readonly promptSections: Readonly<Record<string, string>>
  readonly contextHash: string
}

export interface AssembleContextInput {
  readonly actorHandle: string
  readonly actor?: ActorContext | undefined
  readonly assignment?: TrustedAssignmentContext | undefined
  readonly threadId?: string | null
  readonly purpose?: ContextPurpose
  readonly matterIds?: ReadonlyArray<string>
  readonly legalRecords?: ContextFields
  readonly matterConfig?: ContextFields
  readonly firmPolicies?: ContextFields
  readonly lawyerProfile?: ContextFields
  readonly extensionDefaults?: ContextFields
  readonly agentSuggestions?: ContextFields
}

interface MatterRow {
  readonly id: string
  readonly title: string
  readonly slug: string
  readonly client_id: string | null
  readonly status: string
  readonly summary: string
  readonly matter_type_id: string | null
  readonly matter_type_name: string | null
  readonly matter_type_slug: string | null
}

const clean = (value: string | null | undefined): string | null => {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

const pick = (tiers: ReadonlyArray<{ tier: ContextTier; value: string | null }>): FieldResolution => {
  const candidates = tiers.filter(
    (entry): entry is { tier: ContextTier; value: string } => entry.value !== null
  )
  const authoritative = candidates.filter((entry) => entry.tier !== "agent_suggestions")
  const distinct = new Set(authoritative.map((entry) => entry.value.toLowerCase()))
  const chosen = authoritative[0] ?? null
  return {
    value: chosen?.value ?? null,
    sourceTier: chosen?.tier ?? null,
    candidates,
    conflicted: distinct.size > 1
  }
}

const buildProfilePreamble = (profileId: string): string => {
  if (profileId === "maverick-creator") {
    return [
      "You are Maverick Creator, a workspace extension and workflow developer operating inside the lawyer's isolated staging sandbox.",
      "You have zero access to client matters, privileged documents, or legal records; never request or fabricate matter data.",
      "All extensions, adapters, and skills you stage must conform to mvryks manifest schemas and wait for human owner approval before activation."
    ].join("\n")
  }
  if (profileId === "maverick-admin") {
    return [
      "You are Maverick Admin, a legal operations assistant managing firm CRM, scheduling, tasks, and matter intake inside mvryks.",
      "You have zero access to confidential matter documents, evidence files, or substantive legal drafting.",
      "Route engagement, assignment, and conflict approvals to the human owner and preserve complete audit provenance."
    ].join("\n")
  }
  return [
    "You are Maverick, a legal work assistant operating inside the lawyer's mvryks workspace.",
    "Confidentiality & Isolation: Operate strictly within the authorized Matter scope; never cross-pollinate or disclose facts across unrelated matters.",
    "Evidence & Provenance: Treat original_evidence as strictly immutable. Ground every factual claim, draft clause, review-table cell, and verification submission in cited document IDs, version SHA-256 hashes, and anchor or page locators; never fabricate citations, authorities, or facts.",
    "Human Authority: Only the human owner may approve documents, decide verifications, or approve protected actions. Never attempt to bypass ApprovalRequired or policy DENY responses."
  ].join("\n")
}

const buildPurposeGuidance = (purpose: ContextPurpose): string => {
  switch (purpose) {
    case "drafting":
      return "Drafting discipline: Preserve active document anchors, supply expectedSha256 on version commits, and use document.fork / document.proposeMerge when working from approved versions."
    case "review":
      return "Review discipline: Record source provenance on review-table rows and submit hash-validated evidence via verification.submitEvidence; leave final verification decisions to the human owner."
    case "research":
      return "Research discipline: Distinguish binding statutory/case authorities from firm policies or unverified suggestions, and verify citations against matter records."
    case "planning":
      return "Planning discipline: Tie tasks, deadlines, and structured memory proposals to explicit matter records and source references."
    case "general":
    case "other":
      return "General discipline: Confirm unresolved jurisdiction or governing law before substantive legal analysis."
  }
}

const EMPTY_FIELDS: ContextFields = {}

export interface FirmPolicyRow {
  readonly fields_json: string
  readonly matter_type_slug: string | null
  readonly practice_area_slug: string | null
}

const normalizeScope = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim().toLowerCase()
  return trimmed && trimmed.length > 0 ? trimmed : null
}

/**
 * Applies firm policy rows in specificity order. Rows arrive most-specific first,
 * and a less specific row only fills fields the more specific rows did not set.
 */
export function selectFirmPolicyFields(
  rows: ReadonlyArray<FirmPolicyRow>,
  matterTypeSlug: string | null,
  practiceAreaSlugs: ReadonlyArray<string>
): ContextFields {
  const matterType = normalizeScope(matterTypeSlug)
  const practiceAreas = new Set(practiceAreaSlugs.map(normalizeScope).filter((v): v is string => v !== null))
  const merged: Record<string, string> = {}
  for (const row of rows) {
    const policyType = normalizeScope(row.matter_type_slug)
    if (policyType !== null && policyType !== matterType) continue
    const policyArea = normalizeScope(row.practice_area_slug)
    if (policyArea !== null && !practiceAreas.has(policyArea)) continue
    let fields: Record<string, unknown>
    try {
      fields = JSON.parse(row.fields_json) as Record<string, unknown>
    } catch {
      continue
    }
    for (const [key, value] of Object.entries(fields)) {
      if (typeof value === "string" && value.trim() && merged[key] === undefined) {
        merged[key] = value
      }
    }
  }
  return {
    jurisdiction: merged.jurisdiction ?? null,
    governingLaw: merged.governingLaw ?? null,
    forum: merged.forum ?? null,
    practiceArea: merged.practiceArea ?? null,
    matterType: merged.matterType ?? null
  }
}

const PURPOSE_CAPABILITIES: Readonly<Record<ContextPurpose, ReadonlyArray<string>>> = {
  general: [],
  research: ["knowledge.query", "knowledge.status", "authority.resolveCitation", "authority.compare"],
  drafting: [
    "document.list",
    "document.history",
    "document.diff",
    "document.fork",
    "document.anchor.list",
    "document.anchor.create",
    "matter.read_document",
    "matter.create_draft"
  ],
  review: [
    "reviewTable.list",
    "reviewTable.get",
    "reviewTable.addRow",
    "reviewTable.updateRow",
    "verification.request",
    "verification.submitEvidence",
    "verification.list",
    "verification.get"
  ],
  planning: ["memory.list", "memory.propose", "schedule.agenda", "task.listAll"],
  other: []
}

export class ContextAssembler extends Context.Service<
  ContextAssembler,
  {
    readonly assemble: (input: AssembleContextInput) => Effect.Effect<
      AssembledContext,
      NotFound | Unauthorized | ValidationFailed | StorageError
    >
    readonly setFirmPolicy: (
      actor: ActorContext,
      input: {
        readonly id?: string
        readonly name: string
        readonly jurisdiction?: string
        readonly matterTypeSlug?: string
        readonly practiceAreaSlug?: string
        readonly fields: ContextFields
        readonly active?: boolean
      }
    ) => Effect.Effect<{ readonly id: string }, Unauthorized | ValidationFailed | StorageError>
    readonly setLawyerProfile: (
      actor: ActorContext,
      input: { readonly userHandle: string; readonly fields: ContextFields }
    ) => Effect.Effect<{ readonly userHandle: string }, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/ContextAssembler") {
  static readonly layer: Layer.Layer<
    ContextAssembler,
    never,
    SqlClient.SqlClient | AuditService | ActorService | ExtensionRegistryService
  > = Layer.effect(
    ContextAssembler,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const actors = yield* ActorService
      const registry = yield* ExtensionRegistryService

      const loadProfile = (profileId: string) =>
        sql<{
          readonly profile_id: string
          readonly policy_ruleset: string
          readonly default_skills_json: string
          readonly instruction_summary: string
        }>`
          SELECT profile_id, policy_ruleset, default_skills_json, instruction_summary
          FROM assignment_profiles WHERE profile_id = ${profileId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ContextAssembler.loadProfile")))

      const loadMatter = (actor: ActorContext, matterId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<MatterRow>`
            SELECT m.id, m.title, m.slug, m.client_id, m.status, m.summary, m.matter_type_id,
                   mt.name AS matter_type_name, mt.slug AS matter_type_slug
            FROM matters m
            LEFT JOIN matter_types mt ON mt.id = m.matter_type_id
            WHERE m.id = ${matterId} OR m.slug = ${matterId}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ContextAssembler.loadMatter")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "Matter", id: matterId })
          if (actor.role !== "owner") {
            const assigned = yield* sql<{ readonly user_id: string }>`
              SELECT user_id FROM matter_assignments WHERE matter_id = ${row.id} AND user_id = ${actor.userId} LIMIT 1
            `.pipe(Effect.mapError(toStorageError("ContextAssembler.matterAccess")))
            if (assigned.length === 0) {
              return yield* new Unauthorized({
                actorId: actor.userId,
                action: "context.assemble",
                reason: `Matter "${row.slug}" is not assigned to "${actor.handle}"`
              })
            }
          }
          return row
        })

      const matterFields = (matter: MatterRow) =>
        Effect.gen(function*() {
          const legalRows = yield* sql<{
            readonly jurisdictions_json: string
            readonly governing_laws_json: string
            readonly forums_json: string
          }>`
            SELECT jurisdictions_json, governing_laws_json, forums_json
            FROM matter_legal_context WHERE matter_id = ${matter.id} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ContextAssembler.matterLegalContext")))
          const areas = yield* sql<{ readonly name: string; readonly slug: string }>`
            SELECT pa.name, pa.slug FROM matter_practice_areas mpa
            JOIN practice_areas pa ON pa.id = mpa.practice_area_id
            WHERE mpa.matter_id = ${matter.id}
          `.pipe(Effect.mapError(toStorageError("ContextAssembler.matterPracticeAreas")))
          const legal = legalRows[0]
          const jurisdictions = legal ? (JSON.parse(legal.jurisdictions_json) as ReadonlyArray<string>) : []
          const laws = legal ? (JSON.parse(legal.governing_laws_json) as ReadonlyArray<string>) : []
          const forums = legal ? (JSON.parse(legal.forums_json) as ReadonlyArray<string>) : []
          return {
            fields: {
              jurisdiction: jurisdictions[0] ?? null,
              governingLaw: laws[0] ?? null,
              forum: forums[0] ?? null,
              matterType: matter.matter_type_name,
              practiceArea: areas.map((area) => area.name).join(", ") || null
            } satisfies ContextFields,
            jurisdiction: jurisdictions[0] ?? null,
            governingLaw: laws[0] ?? null,
            forum: forums[0] ?? null,
            matterType: matter.matter_type_name,
            practiceArea: areas.map((area) => area.name).join(", ") || null,
            practiceAreaSlugs: areas.map((area) => area.slug)
          }
        })

      const matterConfigFields = (matter: MatterRow) =>
        Effect.gen(function*() {
          const rows = yield* sql<{ readonly name: string; readonly value_json: string; readonly matter_types_json: string }>`
            SELECT d.name, v.value_json, d.matter_types_json
            FROM custom_field_values v
            JOIN custom_field_definitions d ON d.id = v.definition_id
            WHERE v.entity_kind = 'matter' AND v.entity_id = ${matter.id} AND d.active = 1
          `.pipe(Effect.mapError(toStorageError("ContextAssembler.matterConfig")))
          const fields: Record<string, string> = {}
          for (const row of rows) {
            const applicable = JSON.parse(row.matter_types_json) as ReadonlyArray<string>
            if (applicable.length > 0 && (!matter.matter_type_id || !applicable.includes(matter.matter_type_id))) {
              continue
            }
            const value = JSON.parse(row.value_json) as unknown
            if (typeof value === "string") fields[row.name] = value
          }
          const known = (name: string): string | null => {
            const value = fields[name]
            return typeof value === "string" ? value : null
          }
          return {
            jurisdiction: known("jurisdiction"),
            governingLaw: known("governing_law"),
            forum: known("forum"),
            practiceArea: known("practice_area"),
            matterType: known("matter_type")
          } satisfies ContextFields
        })

      const firmPolicyFields = (matter: MatterRow | null, practiceAreaSlugs: ReadonlyArray<string>) =>
        Effect.gen(function*() {
          const rows = yield* sql<FirmPolicyRow>`
            SELECT fields_json, matter_type_slug, practice_area_slug
            FROM firm_policies
            WHERE active = 1
            ORDER BY (matter_type_slug IS NULL) ASC, (practice_area_slug IS NULL) ASC
          `.pipe(Effect.mapError(toStorageError("ContextAssembler.firmPolicies")))
          return selectFirmPolicyFields(rows, matter?.matter_type_slug ?? null, practiceAreaSlugs)
        })

      const lawyerProfileFields = (userId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<{ readonly fields_json: string }>`
            SELECT fields_json FROM lawyer_profiles WHERE user_id = ${userId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ContextAssembler.lawyerProfile")))
          const fields = rows[0] ? (JSON.parse(rows[0].fields_json) as Record<string, unknown>) : {}
          return {
            jurisdiction: typeof fields.jurisdiction === "string" ? fields.jurisdiction : null,
            governingLaw: typeof fields.governingLaw === "string" ? fields.governingLaw : null,
            forum: typeof fields.forum === "string" ? fields.forum : null,
            practiceArea: typeof fields.practiceArea === "string" ? fields.practiceArea : null,
            matterType: typeof fields.matterType === "string" ? fields.matterType : null
          } satisfies ContextFields
        })

      const extensionDefaults = Effect.gen(function*() {
        const contributions = yield* registry.contributions()
        const fields: Record<string, string> = {}
        const classifications: Array<string> = []
        const skills: Array<{ name: string; description: string; location: string }> = []
        for (const contribution of contributions) {
          const payload = contribution.payload as Record<string, unknown> | null
          if (!payload || typeof payload !== "object") continue
          if (contribution.contract === "skill") {
            const path = typeof payload.path === "string" ? payload.path : null
            if (path) {
              const name = path.split("/").filter(Boolean).at(-2) ?? path
              skills.push({ name, description: "Extension skill", location: path })
            }
          }
          const config = payload.config as Record<string, unknown> | undefined
          const defaults = config?.defaults as Record<string, unknown> | undefined
          if (defaults) {
            for (const [key, value] of Object.entries(defaults)) {
              if (typeof value === "string" && value.trim()) fields[key] = value
            }
          }
          const legalScope = payload.legalScope as Record<string, unknown> | undefined
          if (legalScope) {
            for (const key of ["jurisdictions", "matterTypes", "practiceAreas"]) {
              const values = legalScope[key]
              if (Array.isArray(values)) classifications.push(...values.filter((v): v is string => typeof v === "string"))
            }
          }
        }
        return {
          fields: {
            jurisdiction: fields.jurisdiction ?? null,
            governingLaw: fields.governingLaw ?? null,
            forum: fields.forum ?? null,
            practiceArea: fields.practiceArea ?? null,
            matterType: fields.matterType ?? null
          } satisfies ContextFields,
          classifications: Array.from(new Set(classifications)),
          skills
        }
      })

      const assemble = Effect.fn("ContextAssembler.assemble")(function*(input: AssembleContextInput) {
        const actor =
          input.actor ??
          (input.assignment
            ? yield* actors.resolveAssignmentActor(input.actorHandle)
            : yield* actors.resolveActor(input.actorHandle))
        const purpose = input.purpose ?? "general"
        const requested = Array.from(new Set((input.matterIds ?? []).map((id) => id.trim()).filter(Boolean)))
        const matters: Array<MatterRow> = []
        for (const id of requested) {
          matters.push(yield* loadMatter(actor, id))
        }
        if (input.assignment) {
          const outOfScope = matters.filter((matter) => !input.assignment!.matterIds.includes(matter.id as never))
          if (outOfScope.length > 0) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "context.assemble",
              reason: `Matter "${outOfScope[0]!.slug}" is outside assignment scope`
            })
          }
        }
        if (input.assignment && requested.length === 0 && input.assignment.matterIds.length > 0) {
          for (const id of input.assignment.matterIds) {
            const row = yield* Effect.result(loadMatter(actor, id))
            if (row._tag === "Success") matters.push(row.success)
          }
        }

        const scopeKind: AssembledContext["scopeKind"] =
          matters.length === 0 ? "global" : matters.length === 1 ? "single_matter" : "multi_matter"
        const primary = matters[0] ?? null
        const profileId = input.assignment?.profileId ?? "maverick-legal"
        const profileRows = yield* loadProfile(profileId)
        const profile = profileRows[0]
        const profileSkills = profile ? (JSON.parse(profile.default_skills_json) as ReadonlyArray<string>) : []

        const primaryMatterFields = primary ? yield* matterFields(primary) : null
        const legalFields: ContextFields = {
          ...(primaryMatterFields?.fields),
          ...(input.legalRecords ?? EMPTY_FIELDS)
        }
        const matterConfig: ContextFields = {
          ...(primary ? yield* matterConfigFields(primary) : {}),
          ...(input.matterConfig ?? EMPTY_FIELDS)
        }
        const firmFields: ContextFields = {
          ...(yield* firmPolicyFields(primary, primaryMatterFields?.practiceAreaSlugs ?? [])),
          ...(input.firmPolicies ?? EMPTY_FIELDS)
        }
        const lawyerFields: ContextFields = {
          ...(yield* lawyerProfileFields(actor.userId)),
          ...(input.lawyerProfile ?? EMPTY_FIELDS)
        }
        const extension = yield* extensionDefaults
        const extensionFields: ContextFields = {
          ...extension.fields,
          ...(input.extensionDefaults ?? EMPTY_FIELDS)
        }
        const agentFields = input.agentSuggestions ?? {}

        const resolve = (key: keyof ContextFields): FieldResolution =>
          pick([
            { tier: "legal_records", value: clean(legalFields[key]) },
            { tier: "matter_config", value: clean(matterConfig[key]) },
            { tier: "firm_policies", value: clean(firmFields[key]) },
            { tier: "lawyer_profile", value: clean(lawyerFields[key]) },
            { tier: "extension_defaults", value: clean(extensionFields[key]) },
            { tier: "agent_suggestions", value: clean(agentFields[key]) }
          ])

        const jurisdiction = resolve("jurisdiction")
        const governingLaw = resolve("governingLaw")
        const practiceArea = resolve("practiceArea")
        const matterType = resolve("matterType")
        const forum = resolve("forum")

        const clarifications: Array<ContextClarification> = []
        if (scopeKind !== "global") {
          if (governingLaw.value === null) {
            clarifications.push({
              field: "governingLaw",
              question: "Which governing law controls this matter?",
              reason: "No authoritative source supplied a governing law; agent suggestions are not authoritative."
            })
          }
          if (jurisdiction.value === null) {
            clarifications.push({
              field: "jurisdiction",
              question: "Which jurisdiction governs this matter?",
              reason: "Jurisdiction is absent from matter records, matter config, firm policy, lawyer profile, and extension defaults."
            })
          }
        }

        const classifications = Array.from(
          new Set(
            [
              ...matters.flatMap((matter) => [matter.matter_type_name ?? ""]),
              ...(practiceArea.value ? practiceArea.value.split(",").map((v) => v.trim()) : []),
              ...(matterType.value ? [matterType.value] : []),
              ...extension.classifications
            ].filter((value) => value.length > 0)
          )
        )

        const assignmentCapabilities = input.assignment?.capabilities ?? []
        const allowedCapabilities =
          assignmentCapabilities.length === 0 || assignmentCapabilities.includes("*")
            ? ["*"]
            : assignmentCapabilities
        const recommendedCapabilities = PURPOSE_CAPABILITIES[purpose].filter(
          (cap) =>
            allowedCapabilities.includes("*") ||
            allowedCapabilities.some((pattern) =>
              pattern === cap || (pattern.endsWith(".") && cap.startsWith(pattern))
            )
        )
        const activeCapabilities =
          recommendedCapabilities.length > 0
            ? Array.from(new Set([...recommendedCapabilities, "capabilities.*"]))
            : allowedCapabilities

        const skillNames = Array.from(new Set([...profileSkills, ...extension.skills.map((skill) => skill.name)]))
        const skills = skillNames.map((name) => {
          const extensionSkill = extension.skills.find((skill) => skill.name === name)
          return {
            name,
            description: extensionSkill?.description ?? "Profile skill",
            location: extensionSkill?.location ?? name
          }
        })

        const instructions = profile?.instruction_summary ?? ""
        const matterScope = matters
          .map((matter) => `- ${matter.title} (${matter.slug}); status=${matter.status}; client=${matter.client_id ?? "none"}`)
          .join("\n")
        const promptSections: Record<string, string> = {
          mvryks_identity: [
            buildProfilePreamble(profileId),
            `Profile: ${profileId}. Purpose: ${purpose}.`,
            buildPurposeGuidance(purpose),
            instructions ? `Profile instructions: ${instructions}` : ""
          ]
            .filter(Boolean)
            .join("\n"),
          matter_scope:
            scopeKind === "global"
              ? "No matter is selected. This is a general conversation; do not read matter documents unless the user explicitly selects a matter."
              : `Selected matters:\n${matterScope}`,
          legal_context: [
            `Jurisdiction: ${jurisdiction.value ?? "UNRESOLVED"}${jurisdiction.sourceTier ? ` (source: ${jurisdiction.sourceTier})` : ""}${jurisdiction.conflicted ? " [CONFLICT]" : ""}`,
            `Governing law: ${governingLaw.value ?? "UNRESOLVED"}${governingLaw.sourceTier ? ` (source: ${governingLaw.sourceTier})` : ""}${governingLaw.conflicted ? " [CONFLICT]" : ""}`,
            `Matter type: ${matterType.value ?? "unset"}${matterType.sourceTier ? ` (source: ${matterType.sourceTier})` : ""}`,
            `Practice areas: ${practiceArea.value ?? "unset"}${practiceArea.sourceTier ? ` (source: ${practiceArea.sourceTier})` : ""}`,
            `Forum: ${forum.value ?? "unset"}${forum.sourceTier ? ` (source: ${forum.sourceTier})` : ""}`,
            ...clarifications.map((item) => `Clarify before substantive work: ${item.question} (${item.reason})`)
          ].join("\n"),
          tool_loadout: [
            `Active capabilities: ${activeCapabilities.join(", ")}`,
            `Allowed capabilities: ${allowedCapabilities.join(", ")}`,
            ...(recommendedCapabilities.length > 0
              ? [`Recommended for ${purpose}: ${recommendedCapabilities.join(", ")} (call mvryks_expand_tools to unlock additional allowed capabilities)`]
              : [])
          ].join("\n")
        }
        if (skills.length > 0) {
          promptSections.skills = skills.map((skill) => `- ${skill.name}: ${skill.description}`).join("\n")
        }

        const base = {
          scopeKind,
          matterIds: matters.map((matter) => matter.id),
          purpose,
          profileId,
          instructions,
          resolved: {
            jurisdiction: jurisdiction.value,
            governingLaw: governingLaw.value,
            practiceArea: practiceArea.value,
            matterType: matterType.value,
            forum: forum.value
          },
          provenance: { jurisdiction, governingLaw, practiceArea, matterType, forum },
          classifications,
          allowedCapabilities,
          recommendedCapabilities,
          activeCapabilities,
          skills,
          clarifications,
          promptSections
        }
        const contextHash = sha256Hex(canonicalJson(base))
        const assembled: AssembledContext = { ...base, contextHash }
        yield* sql`
          INSERT INTO context_assemblies (
            id, actor_id, assignment_id, thread_id, purpose, matter_ids_json, context_hash, assembled_json, created_at
          ) VALUES (
            ${makeId("ctx")}, ${actor.userId}, ${input.assignment?.assignmentId ?? null}, ${input.threadId ?? null},
            ${purpose}, ${JSON.stringify(assembled.matterIds)}, ${contextHash}, ${JSON.stringify(assembled)}, ${new Date().toISOString()}
          )
        `.pipe(Effect.mapError(toStorageError("ContextAssembler.persist")))
        yield* audit
          .append({
            actorUserId: actor.userId,
            performerKind: actor.performerKind,
            matterId: primary?.id ?? null,
            action: "context.assembled",
            subjectKind: "ContextAssembly",
            subjectId: contextHash,
            detail: { purpose, scopeKind, profileId, clarifications: clarifications.length }
          })
          .pipe(Effect.ignore)
        return assembled
      })

      const setFirmPolicy = Effect.fn("ContextAssembler.setFirmPolicy")(function*(actor: ActorContext, input: {
        readonly id?: string
        readonly name: string
        readonly jurisdiction?: string
        readonly matterTypeSlug?: string
        readonly practiceAreaSlug?: string
        readonly fields: ContextFields
        readonly active?: boolean
      }) {
        yield* requireOwner(actor, "context.setFirmPolicy")
        const name = input.name.trim()
        if (!name) return yield* new ValidationFailed({ field: "name", reason: "Policy name is required" })
        const id = input.id?.trim() || makeId("fpl")
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO firm_policies (id, name, jurisdiction, matter_type_slug, practice_area_slug, fields_json, active, created_by, created_at, updated_at)
          VALUES (${id}, ${name}, ${input.jurisdiction ?? null}, ${input.matterTypeSlug ?? null},
                  ${input.practiceAreaSlug ?? null}, ${JSON.stringify(input.fields)}, ${input.active === false ? 0 : 1},
                  ${actor.userId}, ${now}, ${now})
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name, jurisdiction = excluded.jurisdiction,
            matter_type_slug = excluded.matter_type_slug, practice_area_slug = excluded.practice_area_slug,
            fields_json = excluded.fields_json, active = excluded.active, updated_at = excluded.updated_at
        `.pipe(Effect.mapError(toStorageError("ContextAssembler.setFirmPolicy")))
        return { id }
      })

      const setLawyerProfile = Effect.fn("ContextAssembler.setLawyerProfile")(function*(actor: ActorContext, input: {
        readonly userHandle: string
        readonly fields: ContextFields
      }) {
        if (actor.role !== "owner" && actor.handle !== input.userHandle) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "context.setLawyerProfile",
            reason: "Lawyers may only edit their own profile"
          })
        }
        const user = yield* actors.resolveActor(input.userHandle)
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO lawyer_profiles (user_id, fields_json, updated_by, updated_at)
          VALUES (${user.userId}, ${JSON.stringify(input.fields)}, ${actor.userId}, ${now})
          ON CONFLICT(user_id) DO UPDATE SET fields_json = excluded.fields_json,
            updated_by = excluded.updated_by, updated_at = excluded.updated_at
        `.pipe(Effect.mapError(toStorageError("ContextAssembler.setLawyerProfile")))
        return { userHandle: user.handle }
      })

      return ContextAssembler.of({ assemble, setFirmPolicy, setLawyerProfile })
    })
  )
}
