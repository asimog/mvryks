import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../db/errors.ts"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import { NotFound, StorageError, Unauthorized } from "../domain/errors.ts"
import { ActorService } from "./ActorService.ts"

export const CONTEXT_PRECEDENCE_ORDER = [
  "legal_records",
  "matter_config",
  "firm_policies",
  "lawyer_profile",
  "extension_defaults",
  "agent_suggestions"
] as const

export type ContextSourceTier = (typeof CONTEXT_PRECEDENCE_ORDER)[number]

export interface LegalContextFieldsInput {
  readonly jurisdiction?: string | null | undefined
  readonly governingLaw?: string | null | undefined
  readonly practiceArea?: string | null | undefined
  readonly matterType?: string | null | undefined
  readonly forum?: string | null | undefined
  readonly skills?: ReadonlyArray<string> | undefined
  readonly toolPrefixes?: ReadonlyArray<string> | undefined
}

export interface ResolveLegalContextInput {
  readonly actorHandle: string
  readonly matterId?: string | null
  readonly assignment?: TrustedAssignmentContext | undefined
  readonly legalRecords?: LegalContextFieldsInput
  readonly matterConfig?: LegalContextFieldsInput
  readonly firmPolicies?: LegalContextFieldsInput
  readonly lawyerProfile?: LegalContextFieldsInput
  readonly extensionDefaults?: LegalContextFieldsInput
  readonly agentSuggestions?: LegalContextFieldsInput
}

export interface ResolvedFieldTrace {
  readonly value: string | null
  readonly sourceTier: ContextSourceTier | null
  readonly conflicted: boolean
  readonly candidates: ReadonlyArray<{ readonly tier: ContextSourceTier; readonly value: string }>
}

export interface MissingContextPrompt {
  readonly field: "governingLaw" | "jurisdiction" | "practiceArea" | "forum"
  readonly reason: string
  readonly question: string
  readonly candidateValues: ReadonlyArray<string>
}

export interface ResolvedLegalContext {
  readonly matterId: string | null
  readonly profileId: string
  readonly precedenceOrder: ReadonlyArray<ContextSourceTier>
  readonly resolved: {
    readonly jurisdiction: string | null
    readonly governingLaw: string | null
    readonly practiceArea: string | null
    readonly matterType: string | null
    readonly forum: string | null
  }
  readonly provenance: {
    readonly jurisdiction: ResolvedFieldTrace
    readonly governingLaw: ResolvedFieldTrace
    readonly practiceArea: ResolvedFieldTrace
    readonly matterType: ResolvedFieldTrace
    readonly forum: ResolvedFieldTrace
  }
  readonly requiresClarification: boolean
  readonly missingContextPrompts: ReadonlyArray<MissingContextPrompt>
  readonly allowedToolPrefixes: ReadonlyArray<string>
  readonly excludedToolPrefixes: ReadonlyArray<string>
  readonly recommendedSkills: ReadonlyArray<string>
  readonly progressiveDisclosureNotes: ReadonlyArray<string>
}

interface MatterDbRow {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly opened_by: string
}

interface DocTitleRow {
  readonly title: string
  readonly doc_type: string
  readonly lifecycle_state: string
}

const cleanStr = (v: string | null | undefined): string | null => {
  if (typeof v !== "string") return null
  const trimmed = v.trim()
  return trimmed.length > 0 ? trimmed : null
}

const resolveTieredField = (
  tiers: ReadonlyArray<{ readonly tier: ContextSourceTier; readonly value: string | null }>,
  options?: { readonly allowAgentSuggestionFallback?: boolean }
): ResolvedFieldTrace => {
  const present = tiers.filter((t): t is { readonly tier: ContextSourceTier; readonly value: string } => t.value !== null)
  const authoritative = present.filter((t) => t.tier !== "agent_suggestions")
  const pool = options?.allowAgentSuggestionFallback ? present : authoritative

  // Detect direct conflict across authoritative tiers when both legal_records and matter_config specify different normalized values
  const distinctAuthoritative = Array.from(new Set(authoritative.map((t) => t.value.toLowerCase())))
  const legalRecordVal = authoritative.find((t) => t.tier === "legal_records")
  const matterConfigVal = authoritative.find((t) => t.tier === "matter_config")
  const directConflict =
    legalRecordVal !== undefined &&
    matterConfigVal !== undefined &&
    legalRecordVal.value.toLowerCase() !== matterConfigVal.value.toLowerCase()

  const chosen = directConflict ? null : (pool[0] ?? null)

  return {
    value: chosen?.value ?? null,
    sourceTier: chosen?.tier ?? null,
    conflicted: directConflict || (chosen === null && distinctAuthoritative.length > 1),
    candidates: present
  }
}

const inferPracticeScopes = (params: {
  readonly profileId: string
  readonly jurisdiction: string | null
  readonly governingLaw: string | null
  readonly practiceArea: string | null
  readonly matterType: string | null
}): {
  readonly allowedToolPrefixes: ReadonlyArray<string>
  readonly excludedToolPrefixes: ReadonlyArray<string>
  readonly skills: ReadonlyArray<string>
} => {
  if (params.profileId === "maverick-creator") {
    return {
      allowedToolPrefixes: ["creator.", "extension.", "capabilities.", "workspace."],
      excludedToolPrefixes: ["matter.", "document.", "client.", "note.", "ontario.", "india."],
      skills: ["extension-authoring"]
    }
  }
  if (params.profileId === "maverick-admin") {
    return {
      allowedToolPrefixes: [
        "client.",
        "matter.open",
        "matter.list",
        "matter.get",
        "matter.assignments",
        "task.",
        "hearing.",
        "calendar.",
        "today.",
        "actor.",
        "workspace.",
        "capabilities.",
        "approval.request",
        "approval.list"
      ],
      excludedToolPrefixes: [
        "matter.read_evidence",
        "matter.read_document",
        "matter.extract_text",
        "matter.create_draft",
        "matter.edit_own_draft",
        "matter.propose_document_change",
        "document.",
        "note."
      ],
      skills: ["firm-crm-ops"]
    }
  }

  const jur = (params.jurisdiction ?? "").toLowerCase()
  const law = (params.governingLaw ?? "").toLowerCase()
  const area = (params.practiceArea ?? "").toLowerCase()
  const mType = (params.matterType ?? "").toLowerCase()
  const combined = `${jur} ${law} ${area} ${mType}`

  const isOntarioSaas =
    (combined.includes("ontario") || combined.includes("ca-on")) &&
    (combined.includes("saas") || combined.includes("contract") || combined.includes("commercial") || combined.includes("tech"))

  if (isOntarioSaas) {
    return {
      allowedToolPrefixes: [
        "matter.",
        "document.",
        "note.",
        "task.",
        "approval.",
        "jobs.",
        "capabilities.",
        "ontario.saas.",
        "contract."
      ],
      excludedToolPrefixes: ["india.criminal.", "bnss.", "crpc."],
      skills: ["matter-briefing", "ontario-saas-contracts"]
    }
  }

  const isIndiaCriminal =
    (combined.includes("india") || combined === "in" || combined.includes("bnss") || combined.includes("crpc")) &&
    (combined.includes("criminal") || combined.includes("bail") || combined.includes("fir") || combined.includes("prosecution"))

  if (isIndiaCriminal) {
    return {
      allowedToolPrefixes: [
        "matter.",
        "document.",
        "note.",
        "task.",
        "hearing.",
        "calendar.",
        "approval.",
        "jobs.",
        "capabilities.",
        "india.criminal.",
        "criminal."
      ],
      excludedToolPrefixes: ["ontario.saas."],
      skills: ["matter-briefing", "india-criminal-procedure"]
    }
  }

  return {
    allowedToolPrefixes: [
      "matter.",
      "document.",
      "note.",
      "task.",
      "hearing.",
      "calendar.",
      "approval.",
      "jobs.",
      "capabilities."
    ],
    excludedToolPrefixes: ["ontario.saas.", "india.criminal."],
    skills: ["matter-intake", "matter-briefing"]
  }
}

export class LegalContextResolver extends Context.Service<
  LegalContextResolver,
  {
    readonly resolveContext: (
      input: ResolveLegalContextInput
    ) => Effect.Effect<ResolvedLegalContext, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/LegalContextResolver") {
  static readonly layer: Layer.Layer<
    LegalContextResolver,
    never,
    SqlClient.SqlClient | ActorService
  > = Layer.effect(
    LegalContextResolver,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const actorService = yield* ActorService

      const resolveContext = Effect.fn("LegalContextResolver.resolveContext")(function*(
        input: ResolveLegalContextInput
      ) {
        yield* actorService.resolveActor(input.actorHandle, "human")
        const matterId = cleanStr(input.matterId ?? undefined)
        const profileId = input.assignment?.profileId ?? "maverick-legal"

        if (matterId && input.assignment && !input.assignment.matterIds.includes(matterId as never)) {
          if (profileId === "maverick-creator" || profileId === "maverick-legal") {
            return yield* new Unauthorized({
              actorId: input.assignment.actorId,
              action: "matter.resolveContext",
              reason: `Matter "${matterId}" is outside assignment "${input.assignment.assignmentId}" scope`
            })
          }
        }

        let dbRecordHints: LegalContextFieldsInput = {}
        if (matterId) {
          const matters = yield* sql<MatterDbRow>`
            SELECT id, title, summary, opened_by
            FROM matters
            WHERE id = ${matterId}
          `.pipe(Effect.mapError(toStorageError("LegalContextResolver.resolveContext.matter")))
          const matter = matters[0]
          if (!matter) {
            return yield* new NotFound({ entity: "Matter", id: matterId })
          }

          const docs = yield* sql<DocTitleRow>`
            SELECT title, doc_type, lifecycle_state
            FROM documents
            WHERE matter_id = ${matterId}
              AND (lifecycle_state IN ('original_evidence', 'lawyer_approved', 'approved_version') OR doc_type IN ('evidence', 'order'))
          `.pipe(Effect.mapError(toStorageError("LegalContextResolver.resolveContext.docs")))

          const corpus = `${matter.title} ${matter.summary} ${docs.map((d) => d.title).join(" ")}`.toLowerCase()
          const inferredPractice = corpus.includes("saas")
            ? "SaaS Commercial Contracts"
            : corpus.includes("criminal") || corpus.includes("bail") || corpus.includes("fir")
              ? "Criminal Litigation"
              : null
          const inferredJurisdiction =
            corpus.includes("ontario") || corpus.includes("toronto")
              ? "Ontario, Canada"
              : corpus.includes("delhi") || corpus.includes("mumbai") || corpus.includes("india")
                ? "India"
                : null

          dbRecordHints = {
            ...(inferredJurisdiction ? { jurisdiction: inferredJurisdiction } : {}),
            ...(inferredPractice ? { practiceArea: inferredPractice } : {})
          }
        }

        const legalRecords: LegalContextFieldsInput = {
          ...dbRecordHints,
          ...input.legalRecords
        }
        const matterConfig = input.matterConfig ?? {}
        const firmPolicies = input.firmPolicies ?? {}
        const lawyerProfile = input.lawyerProfile ?? {}
        const extensionDefaults = input.extensionDefaults ?? {}
        const agentSuggestions = input.agentSuggestions ?? {}

        const pickField = (
          key: "jurisdiction" | "governingLaw" | "practiceArea" | "matterType" | "forum",
          allowAgentFallback: boolean
        ) =>
          resolveTieredField(
            [
              { tier: "legal_records", value: cleanStr(legalRecords[key]) },
              { tier: "matter_config", value: cleanStr(matterConfig[key]) },
              { tier: "firm_policies", value: cleanStr(firmPolicies[key]) },
              { tier: "lawyer_profile", value: cleanStr(lawyerProfile[key]) },
              { tier: "extension_defaults", value: cleanStr(extensionDefaults[key]) },
              { tier: "agent_suggestions", value: cleanStr(agentSuggestions[key]) }
            ],
            { allowAgentSuggestionFallback: allowAgentFallback }
          )

        // Never allow agent_suggestions to silently supply governingLaw or jurisdiction
        const jurisdictionTrace = pickField("jurisdiction", false)
        const governingLawTrace = pickField("governingLaw", false)
        const practiceAreaTrace = pickField("practiceArea", true)
        const matterTypeTrace = pickField("matterType", true)
        const forumTrace = pickField("forum", true)

        const missingContextPrompts: Array<MissingContextPrompt> = []

        if (profileId === "maverick-legal" || matterId !== null) {
          if (governingLawTrace.conflicted) {
            missingContextPrompts.push({
              field: "governingLaw",
              reason: "Conflicting governing law across legal records and matter configuration",
              question: "Multiple conflicting governing laws were found; confirm which governing law controls this matter.",
              candidateValues: governingLawTrace.candidates.map((c) => `${c.tier}: ${c.value}`)
            })
          } else if (governingLawTrace.value === null) {
            missingContextPrompts.push({
              field: "governingLaw",
              reason: "Governing law is absent from legal records, matter config, firm policies, lawyer profile, and extension defaults (agent suggestions cannot fill governing law automatically)",
              question: "Please specify the governing law for this matter before substantive drafting or legal analysis.",
              candidateValues: governingLawTrace.candidates.map((c) => `${c.tier}: ${c.value}`)
            })
          }

          if (jurisdictionTrace.conflicted) {
            missingContextPrompts.push({
              field: "jurisdiction",
              reason: "Conflicting jurisdiction across authoritative sources",
              question: "Confirm the primary jurisdiction for this matter.",
              candidateValues: jurisdictionTrace.candidates.map((c) => `${c.tier}: ${c.value}`)
            })
          } else if (jurisdictionTrace.value === null) {
            missingContextPrompts.push({
              field: "jurisdiction",
              reason: "Jurisdiction not established in authoritative matter or firm context",
              question: "Please specify the applicable jurisdiction.",
              candidateValues: jurisdictionTrace.candidates.map((c) => `${c.tier}: ${c.value}`)
            })
          }
        }

        const scopes = inferPracticeScopes({
          profileId,
          jurisdiction: jurisdictionTrace.value,
          governingLaw: governingLawTrace.value,
          practiceArea: practiceAreaTrace.value,
          matterType: matterTypeTrace.value
        })

        const customSkills = [
          ...(legalRecords.skills ?? []),
          ...(matterConfig.skills ?? []),
          ...(firmPolicies.skills ?? []),
          ...(lawyerProfile.skills ?? [])
        ]
        const recommendedSkills = Array.from(new Set([...scopes.skills, ...customSkills]))

        const progressiveDisclosureNotes: Array<string> = [
          `Profile=${profileId}; precedence=${CONTEXT_PRECEDENCE_ORDER.join(" > ")}`,
          governingLawTrace.value
            ? `Governing law (${governingLawTrace.sourceTier}): ${governingLawTrace.value}`
            : `Governing law UNRESOLVED: prompt lawyer rather than guessing.`,
          `Discover additional capabilities via tool_search instead of loading full firm catalogue.`
        ]

        return {
          matterId,
          profileId,
          precedenceOrder: CONTEXT_PRECEDENCE_ORDER,
          resolved: {
            jurisdiction: jurisdictionTrace.value,
            governingLaw: governingLawTrace.value,
            practiceArea: practiceAreaTrace.value,
            matterType: matterTypeTrace.value,
            forum: forumTrace.value
          },
          provenance: {
            jurisdiction: jurisdictionTrace,
            governingLaw: governingLawTrace,
            practiceArea: practiceAreaTrace,
            matterType: matterTypeTrace,
            forum: forumTrace
          },
          requiresClarification: missingContextPrompts.length > 0,
          missingContextPrompts,
          allowedToolPrefixes: scopes.allowedToolPrefixes,
          excludedToolPrefixes: scopes.excludedToolPrefixes,
          recommendedSkills,
          progressiveDisclosureNotes
        }
      })

      return LegalContextResolver.of({ resolveContext })
    })
  )
}
