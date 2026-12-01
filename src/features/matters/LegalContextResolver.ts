import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type { TrustedAssignmentContext } from "../../domain/assignment.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { ContextAssembler, CONTEXT_TIERS, type ContextFields } from "../../services/ContextAssembler.ts"

/**
 * Backwards-compatible resolver facade over ContextAssembler. No jurisdiction or practice-area
 * heuristics live here; classification comes from matter records, firm/lawyer context, and
 * extension contributions.
 */
export const CONTEXT_PRECEDENCE_ORDER = CONTEXT_TIERS

export type ContextSourceTier = (typeof CONTEXT_PRECEDENCE_ORDER)[number]

export interface LegalContextFieldsInput extends ContextFields {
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
  readonly field: "governingLaw" | "jurisdiction" | "forum"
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
  readonly classifications: ReadonlyArray<string>
  readonly requiresClarification: boolean
  readonly missingContextPrompts: ReadonlyArray<MissingContextPrompt>
  readonly allowedToolPrefixes: ReadonlyArray<string>
  readonly excludedToolPrefixes: ReadonlyArray<string>
  readonly recommendedSkills: ReadonlyArray<string>
  readonly progressiveDisclosureNotes: ReadonlyArray<string>
}

export class LegalContextResolver extends Context.Service<
  LegalContextResolver,
  {
    readonly resolveContext: (
      input: ResolveLegalContextInput
    ) => Effect.Effect<ResolvedLegalContext, NotFound | Unauthorized | ValidationFailed | StorageError>
  }
>()("mvryks/LegalContextResolver") {
  static readonly layer: Layer.Layer<LegalContextResolver, never, ContextAssembler> = Layer.effect(
    LegalContextResolver,
    Effect.gen(function*() {
      const assembler = yield* ContextAssembler

      const resolveContext = Effect.fn("LegalContextResolver.resolveContext")(function*(
        input: ResolveLegalContextInput
      ) {
        const assembled = yield* assembler.assemble({
          actorHandle: input.actorHandle,
          ...(input.assignment !== undefined ? { assignment: input.assignment } : {}),
          purpose: "general",
          ...(input.matterId ? { matterIds: [input.matterId] } : {}),
          ...(input.legalRecords !== undefined ? { legalRecords: input.legalRecords } : {}),
          ...(input.matterConfig !== undefined ? { matterConfig: input.matterConfig } : {}),
          ...(input.firmPolicies !== undefined ? { firmPolicies: input.firmPolicies } : {}),
          ...(input.lawyerProfile !== undefined ? { lawyerProfile: input.lawyerProfile } : {}),
          ...(input.extensionDefaults !== undefined ? { extensionDefaults: input.extensionDefaults } : {}),
          ...(input.agentSuggestions !== undefined ? { agentSuggestions: input.agentSuggestions } : {})
        })
        const missing: Array<MissingContextPrompt> = assembled.clarifications.map((entry) => ({
          field: entry.field,
          reason: entry.reason,
          question: entry.question,
          candidateValues: []
        }))
        return {
          matterId: assembled.matterIds[0] ?? null,
          profileId: assembled.profileId,
          precedenceOrder: CONTEXT_PRECEDENCE_ORDER,
          resolved: assembled.resolved,
          provenance: assembled.provenance,
          classifications: assembled.classifications,
          requiresClarification: assembled.clarifications.length > 0,
          missingContextPrompts: missing,
          allowedToolPrefixes: [],
          excludedToolPrefixes: [],
          recommendedSkills: assembled.skills.map((skill) => skill.name),
          progressiveDisclosureNotes: [
            `Profile=${assembled.profileId}; precedence=${CONTEXT_PRECEDENCE_ORDER.join(" > ")}`,
            assembled.resolved.governingLaw
              ? `Governing law (${assembled.provenance.governingLaw.sourceTier}): ${assembled.resolved.governingLaw}`
              : "Governing law UNRESOLVED: ask the lawyer instead of guessing.",
            "Use tool_search, skill_read, and context_doc_read for on-demand capabilities and context."
          ]
        } satisfies ResolvedLegalContext
      })

      return LegalContextResolver.of({ resolveContext })
    })
  )
}
