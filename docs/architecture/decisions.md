# Maverick — Decisions

**Date:** 2026-12-08  
**Status:** Current. Required reading for any session implementing an FM item derived from these decisions.  
**Purpose:** Record the reasoning behind accepted decisions `D-01`–`D-67`: final answer, alternatives, trade-offs, evidence, consequences, and reopen conditions.  
**Normative architecture:** [`architecture.md`](architecture.md)  
**Execution order:** [`feature-map.md`](feature-map.md)  
**Deviations:** [`exceptions.md`](exceptions.md)  
**Evidence:** [`history/exploration-report.md`](history/exploration-report.md)

> The architecture is the only authority. A decision records why a rule exists; the architecture states the rule. A proposal that conflicts with an accepted decision is either wrong or requires an approved architecture exception.

---

## How to Use These Decisions

- **Before implementing an FM item, read every decision its spec lists.** The spec restates the binding rule; the decision explains why the rule exists, which alternatives were rejected, and what would justify reopening it. Implement the restated rule, and use the decision when the spec is silent or when a proposed change would contradict it.
- **Accepted** means the decision was adopted into the architecture.
- **Superseded** means a later accepted decision replaced it.
- **Reopen only if** states the concrete conditions that justify revisiting the decision.
- Do not reopen a decision merely because another pattern is fashionable.
- If a proposal needs to violate an invariant, use [`exceptions.md`](exceptions.md).
- If a decision's evidence has gone stale, the rule still holds through the architecture; the spec restates the fact the implementer needs.

---

# Core and Extensibility

## D-01 — What is the stable application core?

**Status:** Accepted

**Final answer.** The stable core has two layers:

1. **Authority kernel** — identity, auth, policy, approvals, audit, SQLite ownership, capability dispatch, runtime supervision, extension registry/lifecycle, workspace/path authority.
2. **Core legal/workbench features** — matters, clients, parties, documents, editor, verification, review tables, threads, workspace sessions, memory, context, knowledge, statutes, case law, workflows, procedures, review inbox, skills, agents, jobs, tasks, scheduling, practice, research, intake.

The kernel is non-replaceable. Core features are owned and composable but are not plugins.

**Reasoning.** Authority must be invariant so no UI, agent, workflow, or extension can bypass permissions, approval, evidence immutability, or audit. Making matters/documents/tasks plugins would split SQLite ownership and legal integrity. The two-layer distinction keeps authority small while allowing legal/workbench features to evolve.

**Alternatives and trade-offs.**

- **A. Pure microkernel — everything is a plugin.** Pros: maximum replaceability; tiny kernel. Cons: split authoritative state; every mandatory feature needs lifecycle/versioning/trust; legal invariants become optional. **Rejected.**
- **B. Monolithic core — one service layer for everything.** Pros: direct calls; fast early development. Cons: every jurisdiction/editor/provider edits the core; no replaceability. **Rejected.**
- **C. Three-ring core — authority kernel + core features + adapters/plugins.** Pros: non-bypassable authority, cohesive features, replaceable implementations. Cons: requires ownership/import discipline. **Accepted.**

**Trade-off accepted.** Boundary discipline and checks are paid once, instead of permanent hardcoding and authority erosion.

**Evidence.** `src/service/Server.ts`, `src/services/AppLayer.ts`, `src/capabilities/catalogue.ts`, `src/features/documents/`, `src/features/editor/`, `src/features/verification/`; `tools/check-arch.mjs`, `tools/check-features.mjs`.

**Consequences.** Slice 7 migrates remaining features; kernel stays small; no second backend/database/registry.

**Reopen only if.** A mandatory core responsibility cannot be implemented without violating an authority invariant, or a concrete product requirement proves a current core feature is not actually universal.

---

## D-02 — What belongs outside the core?

**Status:** Accepted

**Final answer.** Editor/viewer engines, OCR/document processors, knowledge retrieval, research providers/connectors, jurisdiction/court/statute/procedure content, practice-area packs, contributed skills/workflows/procedures/UI/schemas/profile defaults, external integrations, and extension runtime code.

**Reasoning.** These vary by lawyer, firm, jurisdiction, court, practice area, vendor, or deployment. The core should know contracts, not implementations or legal content.

**Alternatives and trade-offs.**

- **A. Keep everything in core.** Pros: no plugin mechanism. Cons: every new jurisdiction/editor changes core; vendor lock-in. **Rejected.**
- **B. Move matters/documents/approvals outside too.** Pros: theoretical flexibility. Cons: authority becomes optional; audit/permissions fragment. **Rejected.**
- **C. Move only variable implementations and legal content outside.** Pros: core coherence; variation isolated. Cons: provider contracts required. **Accepted.**

**Trade-off accepted.** Some theoretically replaceable things remain built-in because they protect authority or shared legal integrity.

**Evidence.** `src/extensions/sdk.ts`, `packages/extensions/*/extension.yaml`, `src/features/editor/adapters.ts`, `src/services/KnowledgeService.ts`.

**Consequences.** Extension platform becomes the variation seam; core features stay responsible for authority-bearing records.

**Reopen only if.** A component currently treated as core proves to be purely variable and can be replaced without touching authority, persistence, or legal invariants.

---

## D-03 — What should be replaceable?

**Status:** Accepted

**Final answer.** Replaceable: editors/viewers, OCR/document processors, knowledge retrieval, research providers, jurisdiction/court/statute/procedure content, practice packs, skills, workflows, UI contributions, external connectors, and agent execution **strategy** through workflow/profile composition.

Not replaceable: authority kernel, document byte authority, approval/audit authority, SQLite ownership, capability contract, one extension registry, one workflow engine.

**Reasoning.** Replaceability should protect independent decisions. Implementations can change without changing legal authority; approvals/audit/document identity cannot.

**Alternatives and trade-offs.**

- **A. Replace everything including kernel.** Pros: maximum flexibility. Cons: no invariant authority; security/audit pluggable. **Rejected.**
- **B. Replace nothing.** Pros: consistency. Cons: no jurisdiction/provider extensibility; lock-in. **Rejected.**
- **C. Replace implementations, not authority.** Pros: extensibility with enforceable invariants. Cons: adapter contracts/routing. **Accepted.**

**Trade-off accepted.** Pi remains the single low-level agent runtime; execution strategy is replaceable at workflow/profile level, not by adding a second runtime.

**Evidence.** `src/features/editor/adapters.ts`, `src/services/KnowledgeService.ts`, `src/extensions/sdk.ts`, `src/services/MaverickSupervisor.ts`.

**Consequences.** Provider contracts and owner routing become first-class; no second agent runtime.

**Reopen only if.** A required implementation cannot be expressed through a provider contract without compromising authority or isolation.

---

## D-04 — What is the appropriate extension model?

**Status:** Accepted

**Final answer.** One signed plugin bundle (`extension.yaml`/`plugin.yaml`) containing any combination of providers, skills, workflows, procedures, review schemas, custom fields/matter types/practice areas, UI contributions, profile defaults, and optional worker-only runtime. “Pack” is retired.

**Reasoning.** One bundle allows install/approve/version/disable/rollback consistently across adapters, content, skills, and workflows. It avoids separate mechanisms for “packs”, “plugins”, “adapters”, and “skills.”

**Alternatives and trade-offs.**

- **A. Arbitrary npm/code packages in the daemon.** Pros: powerful; familiar. Cons: arbitrary code in authority process; supply-chain risk. **Rejected.**
- **B. Declarative-only extensions.** Pros: safe. Cons: `entrypoints.runtime` never runs; providers are dead metadata. **Rejected as the only model.**
- **C. Signed bundles with declarative contributions and optional worker-only runtime.** Pros: safe default; executable when needed; owner approval. Cons: lifecycle machinery. **Accepted.**

**Trade-off accepted.** External executable plugins are deferred behind worker sandboxing; declarative/first-party/MCP/workflow/skill plugins work immediately.

**Evidence.** `src/extensions/manifest.ts`, `src/services/ExtensionRegistryService.ts`, `src/services/ExtensionLifecycleService.ts`, `packages/extensions/*`.

**Consequences.** One install path; one trust model; one provider vocabulary.

**Reopen only if.** A required extension type cannot be represented by manifest providers/skills/workflows/procedures/UI/optional worker runtime.

---

## D-05 — How should adapters, packs, and capabilities be discovered and composed?

**Status:** Accepted

**Final answer.** Through one registry plus feature contracts:

- `ExtensionRegistryService` for providers/plugins;
- manifest `provides` materialized as active contributions;
- `contributions` for skills, seeds, UI, schemas;
- feature `contract.ts`/`capabilities.ts` for core capabilities;
- generator for CLI/MCP/desktop/catalog/feature-map;
- owner routing when multiple providers compete.

**Reasoning.** Discovery must be deterministic at runtime and for coding agents. A provider must be visible to `selectProvider` after install; a capability must appear on all surfaces from one descriptor.

**Alternatives and trade-offs.**

- **A. Separate registries per contract type.** Pros: local ownership. Cons: registry sprawl, duplicate lifecycle, inconsistent routing. **Rejected.**
- **B. Hardcoded imports/static maps.** Pros: simple. Cons: replacement requires core edits. **Rejected.**
- **C. One registry + generated capability composition + explicit routing.** Pros: consistent/discoverable. Cons: generator/registry complexity. **Accepted.**

**Trade-off accepted.** One central seam replaces many ad-hoc maps.

**Evidence.** `src/services/ExtensionRegistryService.ts` (`selectProvider`, `contributions`), `src/extensions/manifest.ts`, `tools/generate-capabilities.mjs`.

**Consequences.** Provider materialization and generated surfaces become mandatory.

**Reopen only if.** One registry demonstrably cannot express provider lifecycle, routing, or contribution types without unacceptable coupling.

---

## D-06 — One extension registry or multiple ownership-specific registries?

**Status:** Accepted

**Final answer.** One registry. `ExtensionRegistryService` is the only registry. Feature-local built-in maps may exist but are not registries.

**Reasoning.** The product needs one install/approval/disable/rollback lifecycle and one provider-routing story. Multiple registries would fragment trust and version handling.

**Alternatives and trade-offs.**

- **A. One registry per contract type.** Pros: feature-local control. Cons: duplicated trust/signature/lifecycle; conflicting versions; no inventory. **Rejected.**
- **B. No registry; direct imports/configuration.** Pros: no indirection. Cons: no replaceability; core edits per provider. **Rejected.**
- **C. One global registry with feature-owned built-ins.** Pros: one lifecycle/trust/routing point. Cons: central dependency. **Accepted.**

**Trade-off accepted.** Centralization is justified because extension lifecycle and legal authority are cross-cutting.

**Evidence.** `src/services/ExtensionRegistryService.ts`; `src/services/ExtensionLifecycleService.ts`; no second registry exists.

**Consequences.** Provider routing and trust keys stay consistent.

**Reopen only if.** A separate registry is required by an external trust boundary that cannot be modeled as a contribution type under the existing registry.

---

# Domain Model

## D-07 — How should jurisdictions, courts, proceedings, matters, practice areas, and governing laws be represented?

**Status:** Accepted

**Final answer.**

- `Matter` — persistent engagement.
- `Proceeding` — optional child: case number, court/forum, jurisdiction, governing law, procedural stage, active procedure.
- `statutes` and `case-law` — independent statutory and judicial domain records and rule projections (`D-58`).
- `MatterType`/`PracticeArea` — classification data.
- Jurisdiction/court — provider records; no hardcoded hierarchy.
- Governing law — resolved label/source reference, not a core enum.

**Reasoning.** A matter can involve multiple forums. Flat arrays lose which forum/case/stage belongs to which proceeding. Simple matters must remain simple, so `Proceeding` is optional.

**Alternatives and trade-offs.**

- **A. Flat `matter_legal_context` only.** Pros: current code. Cons: cannot model multi-proceeding litigation; first-value resolution loses forums. **Rejected.**
- **B. Separate aggregate per jurisdiction/court.** Pros: strong typing. Cons: core grows per legal system. **Rejected.**
- **C. Matter + optional Proceeding + provider-backed rules.** Pros: simple and complex matters. Cons: one entity/resolver complexity. **Accepted.**

**Trade-off accepted.** `Proceeding` adds complexity only where litigation needs it.

**Evidence.** `src/db/migrations/0008_extensible_legal_domain.ts` (`matter_legal_context` arrays), `src/services/ContextAssembler.ts` (`jurisdictions[0]`), `src/features/matters/service.ts`.

**Consequences.** Resolver becomes per-matter/per-proceeding; simple matters use defaults.

**Reopen only if.** A concrete legal practice requires a different forum/case model that cannot be represented by optional proceedings.

---

## D-08 — How should advocate and firm profiles contribute to the legal environment?

**Status:** Accepted

**Final answer.** As lower-precedence defaults/preferences, never over law:

`legal_records > matter_config > firm_policies > lawyer_profile > extension_defaults > agent_suggestions`.

Profiles: `FirmPolicy`, `LawyerProfile`, `AssignmentProfile`. Provenance recorded per field.

**Reasoning.** Personalization is needed, but a profile must not silently override a statute or court rule.

**Alternatives and trade-offs.**

- **A. Profiles override matter/law.** Pros: maximum personalization. Cons: authority inversion; unsafe. **Rejected.**
- **B. Ignore profiles.** Pros: simple authority. Cons: poor usability; repeated config. **Rejected.**
- **C. Profiles as lower-precedence defaults with provenance.** Pros: personalization without authority loss. Cons: precedence implementation. **Accepted.**

**Trade-off accepted.** More provenance metadata.

**Evidence.** `src/services/ContextAssembler.ts` (`CONTEXT_TIERS`, `pick`, `provenance`), `src/features/matters/LegalContextResolver.ts`.

**Consequences.** Every resolved field has source tier/conflict info.

**Reopen only if.** A legal system explicitly requires a profile-level setting to have legal effect, and that authority can be recorded and approved.

---

## D-09 — How should client, contact, party, and matter relationships be modelled?

**Status:** Accepted

**Final answer.** `Contact` is identity root; `Client` and `Party` are role links; `Matter` links client/parties; conflict check queries contacts/clients/parties/matters.

**Reasoning.** One identity root prevents duplicates; roles are contextual; the same person can be client contact and opposing party.

**Alternatives and trade-offs.**

- **A. Client is the contact record.** Pros: fewer tables. Cons: duplicate people; can't model parties. **Rejected.**
- **B. Free-text party names.** Pros: simple intake. Cons: no dedupe/conflict check. **Rejected.**
- **C. Contact root + Client/Party role links.** Pros: identity integrity and conflict check. Cons: joins/contact merge later. **Accepted.**

**Trade-off accepted.** Contact merge is deferred but supported by the model.

**Evidence.** `src/db/migrations/0002_clients_matters_assignments.ts`, `0008_extensible_legal_domain.ts` (`parties`), `src/services/PartyService.ts`, `ClientService.ts`.

**Consequences.** Intake/conflict check can be deterministic.

**Reopen only if.** A required conflict/identity workflow cannot be represented with contact/role links.

---

## D-10 — How should original documents, versions, working copies, and approved artifacts be distinguished?

**Status:** Accepted

**Final answer.** One `Document` identity plus immutable `DocumentVersion`s, SHA-256, `artifactRole`, `reviewStatus`, origin/parent lineage, merge records, and hash-bound approvals. Legacy status/lifecycle become compatibility projections.

**Reasoning.** One identity preserves lineage. Orthogonal role/review status avoids ambiguous dual enums.

**Alternatives and trade-offs.**

- **A. Separate tables per stage.** Pros: explicit. Cons: duplicate identity/version/hash; hard lineage. **Rejected.**
- **B. One status enum only.** Pros: simple. Cons: conflates origin/review/approval. **Rejected.**
- **C. One identity + versions + role/review + lineage/approval.** Pros: clear, auditable. Cons: migration. **Accepted.**

**Trade-off accepted.** Compatibility migration from current dual enums.

**Evidence.** `src/db/migrations/0004_documents_and_versions.ts`, `0006_document_states_and_approvals.ts`, `src/features/documents/service.ts` (`registerDocument`, `commitNewVersion`, `approveDocument`, `forkDocument`, `applyMerge`).

**Consequences.** Evidence/approved/filed artifacts immutable; working drafts editable.

**Amended (2026-12-08 — refined by D-59, D-61, D-62).** `documents` is the sole owner of source document bytes, immutable versions, cryptographic hashes, document anchors and source locations, and document storage and retrieval across all scopes including `legal_source`. Document byte immutability (`artifactRole = "legal_source"`) is strictly separate from lawyer legal approval in `statutes` or `case-law` (`documents.review_status` is `NULL` for `legal_source` bytes), document registration must not impose circular identifier dependencies with `statutes` or `case-law`, and routine trusted-provider/delegated ingestion uses `documents.public` (`registerLegalSourceDocument`) without weakening `document.register`.

**Reopen only if.** A document lifecycle requirement cannot be expressed by role + review status + lineage.

---

## D-11 — How should legal authority and provenance be represented?

**Status:** Superseded by D-58, D-59 (historical text preserved below).

**Superseded note (2026-12-08).** Replaced because combining statutes and case law into a single `LegalSource` model obscured fundamentally different legal lifecycles, and requiring all legal content to be "signed" conflated provenance, authenticity evidence, cryptographic integrity, ingestion, and scoped lawyer approval. See [D-58](#d-58--independent-statutes-and-case-law-ownership-with-domain-history-and-granular-treatment) and [D-59](#d-59--source-integrity-and-legal-approval-principles-for-legal-content).

**Final answer.** Signed `LegalSource` + `LegalSourceSection` + `LegalRule` with effective dates, source hash, version, signer, categories, and canonical `CitationRef`. Case-law authority is a `LegalSource` kind, not a parallel registry.

**Reasoning.** Legal authority must be inspectable, signed, versioned, and effective-dated. A flat citation table cannot answer which rule applied on which date/court/source version.

**Alternatives and trade-offs.**

- **A. Flat `legal_authorities` only.** Pros: existing. Cons: no jurisdiction/sections/effective dates/versions. **Rejected.**
- **B. Free-text memory only.** Pros: flexible. Cons: no provenance/effective-date resolution. **Rejected.**
- **C. Source/section/rule model + citation.** Pros: auditable/multi-consumer. Cons: schema/sign-off. **Accepted.**

**Trade-off accepted.** More schema and sign-off workflow.

**Evidence.** `src/db/migrations/0008_extensible_legal_domain.ts` (`legal_authorities`), `src/services/LegalAuthorityService.ts`, `src/features/verification/service.ts` (hash-bound evidence), `src/services/ContextAssembler.ts`.

**Consequences.** Legal rules can be resolved and cited consistently.

**Reopen only if.** A legal authority type cannot be represented as a signed source/rule with effective dates and provenance.

---

# Legal Knowledge

## D-12 — What belongs in jurisdiction adapters?

**Status:** Accepted

**Final answer.** Territorial/subject/pecuniary framework, limitation, citation conventions, execution/notarization/e-sign formalities, terminology, source mappings.

**Reasoning.** These are jurisdiction-specific legal facts; the core must not hardcode them.

**Alternatives and trade-offs.**

- **A. Hardcode in core.** Pros: simple initially. Cons: every jurisdiction edits core. **Rejected.**
- **B. Court adapter owns all.** Pros: fewer providers. Cons: god-module/duplication. **Rejected.**
- **C. Jurisdiction provider data + typed rules.** Pros: reusable. Cons: contract. **Accepted.**

**Trade-off accepted.** One provider contract.

**Evidence.** `src/extensions/sdk.ts` (`jurisdiction.provider`), `packages/extensions/india-legal/extension.yaml`.

**Consequences.** New jurisdictions install content, not core code.

**Refined by D-60 (2026-12-08).** Neither `statutes` nor `case-law` may hardcode jurisdiction-specific legislative conventions, citation formats, or precedential rules into the core; those conventions live in `jurisdiction.provider` packs.

**Reopen only if.** Jurisdiction behavior cannot be represented as metadata/rules without code in the daemon.

---

## D-13 — What belongs in court adapters?

**Status:** Accepted

**Final answer.** Hierarchy/divisions, venues/channels, forms, fees, service, practice directions, presentation profiles, deadlines.

**Reasoning.** Court rules are local/specific and change independently; they must be data/rules, not core code.

**Alternatives and trade-offs.**

- **A. One court service owns filing/pleading/formatting.** Pros: central. Cons: god-module; duplicates drafting/editor. **Rejected.**
- **B. Prompt-only court knowledge.** Pros: easy. Cons: unreliable/uncited. **Rejected.**
- **C. Court adapter data + typed rules.** Pros: inspectable. Cons: schema/approval authoring. **Accepted.**

**Trade-off accepted.** More structure, but enforceable/auditable rules.

**Evidence.** `src/extensions/sdk.ts` (`court.adapter`, `CourtAdapter`), `packages/extensions/india-legal/src/index.ts`.

**Consequences.** Court rules can feed resolver/procedures/drafting/presentation.

**Refined by D-60 (2026-12-08).** Universal court hierarchies, `binding` classifications, and treatment interpretations must not be hardcoded into core `case-law` or `statutes`; court-hierarchy and jurisdiction-specific precedent rules are supplied via `court.adapter` and `jurisdiction.provider` packs.

**Reopen only if.** A court requirement cannot be represented as provider data + rule categories.

---

## D-14 — What belongs in practice-area packs?

**Status:** Accepted

**Final answer.** Matter types, custom fields, review schemas, skills, checklists, templates, workflows, risk calibration, UI defaults. Packs reference jurisdiction/court IDs; they do not duplicate law.

**Reasoning.** Practice knowledge is composable and variable; it should not become core code or a second authority.

**Alternatives and trade-offs.**

- **A. Hardcode practice areas in core.** Pros: simple. Cons: no extensibility. **Rejected.**
- **B. Packs carry their own law.** Pros: self-contained. Cons: authority drift/duplication. **Rejected.**
- **C. Packs reference + contribute skills/workflows/schemas.** Pros: reusable. Cons: dependency resolution. **Accepted.**

**Trade-off accepted.** Packs depend on jurisdiction/court providers.

**Evidence.** `packages/extensions/litigation-practice/extension.yaml`, `src/services/PracticeConfigService.ts`, `src/extensions/manifest.ts`.

**Consequences.** Practice packs are distribution bundles, not legal authorities.

**Reopen only if.** A practice capability requires executable logic that cannot be represented as skills/workflows/capabilities referenced by the pack.

---

## D-15 — What belongs in personal libraries?

**Status:** Accepted

**Final answer.** Owner-only personal precedents, research, notes, templates. Searchable privately; shareable to matter with `originKind=personal_precedent`, non-binding. Never authoritative law.

**Reasoning.** Personal know-how is valuable but confidential and non-authoritative; it needs its own scope.

**Alternatives and trade-offs.**

- **A. Global library.** Pros: simple. Cons: confidentiality leak/authority mix. **Rejected.**
- **B. Separate PersonalLibraryService.** Pros: explicit. Cons: duplicates document byte/index authority. **Rejected.**
- **C. Personal scope in documents/knowledge.** Pros: one byte/index authority; ACL. Cons: scope migration. **Accepted.**

**Trade-off accepted.** Scope migration complexity.

**Evidence.** `src/db/migrations/0004_documents_and_versions.ts`, `0007_extensions_and_packages.ts` (`matter_id NOT NULL`), `src/features/documents/service.ts`, `src/services/KnowledgeService.ts`.

**Consequences.** Personal library becomes an ACL/scope, not a duplicate storage system.

**Reopen only if.** Personal library requires a storage/retrieval model that cannot be expressed by document/knowledge scope.

---

## D-16 — What belongs in matter-specific knowledge?

**Status:** Accepted

**Final answer.** Matter documents/versions/anchors, extracted text, facts, chronology, issues, research, review tables, drafts, authorities, correspondence, derived summaries — matter-scoped and source-bound.

**Reasoning.** Matter knowledge is the working environment; it must be separate from firm/personal/legal-source knowledge and conversation history.

**Alternatives and trade-offs.**

- **A. Store in chat history.** Pros: easy. Cons: non-authoritative/unscoped. **Rejected.**
- **B. One global index.** Pros: simple retrieval. Cons: cross-matter leakage. **Rejected.**
- **C. Matter-scoped vault + version-bound index + provenance.** Pros: isolation. Cons: scope/index complexity. **Accepted.**

**Trade-off accepted.** More scoping logic.

**Evidence.** `src/services/KnowledgeService.ts`, `src/services/StructuredMemoryService.ts`, `src/features/review-tables/service.ts`, `src/features/documents/service.ts`.

**Consequences.** Matter knowledge can be searched/cited without cross-matter leakage.

**Reopen only if.** A required retrieval experience cannot be achieved with matter-scoped retrieval and explicit sharing.

---

## D-17 — How should one source contribute to multiple independent capabilities?

**Status:** Accepted

**Final answer.** One signed source/section produces typed `LegalRule` projections; consumers use `ruleId` + `sourceSha256`; no consumer copies rule text.

**Reasoning.** A rulebook legitimately affects jurisdiction, procedure, pleading, limitation, and presentation. Copying it creates drift; one source + projections preserves authority.

**Alternatives and trade-offs.**

- **A. Duplicate rules per consumer.** Pros: independent schemas. Cons: drift. **Rejected.**
- **B. One monolithic court-rules service.** Pros: one place. Cons: god-module; couples editor/drafting/procedure. **Rejected.**
- **C. Source + typed projections + rule IDs.** Pros: shared authority, independent consumers. Cons: projection schema. **Accepted.**

**Trade-off accepted.** Consumers reference rules rather than own text.

**Evidence.** `src/services/ContextAssembler.ts`, `src/services/LegalAuthorityService.ts`, `src/features/verification/service.ts`, `src/features/editor/service.ts`.

**Consequences.** Source updates propagate; consumers resolve current/pinned rule versions.

**Amended (2026-12-08 — refined by D-58, D-59, D-61).** Replaced generic signed `LegalSource`/`LegalRule` phrasing. `statutes` and `case-law` independently expose provenance-bound, hash-pinned projections and references through their own public contracts (statutory rules, effective dates, and diffs from `statutes`; judicial decisions, propositions, citations, and treatment from `case-law`). Consumers reference authoritative IDs and recorded document hashes rather than copying source text or querying internal tables.

**Reopen only if.** A consumer cannot use a typed projection and requires a genuinely different representation of the same authority.

---

## D-18 — How should legal rules be separated from procedural and presentation requirements?

**Status:** Accepted

**Final answer.** Rule categories: `jurisdiction`, `procedure`, `pleading`, `limitation`, `presentation`. Distinct consumers: resolver, procedures, drafting/verification, editor/export.

**Reasoning.** Legal validity, procedural steps, pleading substance, and document layout are different decisions. Mixing them makes a court adapter own the editor and formatting look like substantive law.

**Alternatives and trade-offs.**

- **A. One rule blob.** Pros: simple. Cons: mixed authority; impossible to evolve. **Rejected.**
- **B. Presentation inside legal rules.** Pros: one source. Cons: couples law to DOCX/PDF layout. **Rejected.**
- **C. Typed categories with owners.** Pros: separation. Cons: more metadata. **Accepted.**

**Trade-off accepted.** More rule categories, but clear owners/tests.

**Evidence.** `src/services/ContextAssembler.ts` (legal fields only), `src/features/editor/service.ts`, no current presentation model.

**Consequences.** Editor/export consumes presentation rules without owning legal validity.

**Reopen only if.** A legal system treats a presentation requirement as substantively legal in a way that cannot be categorized without losing meaning.

---

## D-19 — How should conflicting rules and sources be resolved?

**Status:** Accepted

**Final answer.** Precedence: signed statute/regulation in force on reference date > binding superior-court rule/judgment > specific practice direction > general procedural/territorial default > matter-level lawyer override (owner, rationale, audit) > firm/lawyer preference where permitted > personal precedent/commentary > agent suggestion. Apply specificity/effective dates/reference basis. Same-precedence conflict blocks automatic use.

**Reasoning.** “Last write wins” or LLM guessing is unsafe. Conflicts must be visible and human-resolvable.

**Alternatives and trade-offs.**

- **A. Hardcoded hierarchy.** Pros: predictable. Cons: not extensible. **Rejected.**
- **B. Newest/last-write-wins.** Pros: simple. Cons: wrong effective date/unsafe. **Rejected.**
- **C. Precedence + specificity + dates + conflict block.** Pros: auditable. Cons: resolver complexity. **Accepted.**

**Trade-off accepted.** More resolver logic, but legal correctness demands explicit conflict handling.

**Evidence.** `src/services/ContextAssembler.ts` (`pick`, conflicted), `src/features/matters/LegalContextResolver.ts`, `src/services/LegalAuthorityService.ts` (`hierarchyRank`).

**Consequences.** Conflicts become findings, not silent choices.

**Amended (2026-12-08 — refined by D-59, D-60, D-61).** Replaced `"signed statute/regulation"` and any implication of a hardcoded universal `binding` court ranking. Cross-source legal applicability and precedence belong to consumer-owned resolution (FM-04) informed by jurisdiction and court packs (`D-12`, `D-13`, `D-60`), statutory commencement and effective dates (`statutes`), judicial hierarchy, bench, issue, and subsequent treatment (`case-law`), and the Source, Integrity, and Legal Approval state of each item (`D-59`). Same-precedence or unresolved conflicts continue to block automatic choice and emit explicit conflict findings for human resolution.

**Reopen only if.** A legal system requires a conflict rule that cannot be expressed as precedence + specificity + dates without special-casing in core.

---

# Capabilities and Intelligence

## D-20 — What constitutes a capability?

**Status:** Accepted

**Final answer.** A schema-typed, policy-enforced, audited operation that reads/writes authoritative state. One descriptor, one handler, one execution path, projections to HTTP/CLI/MCP/desktop/agent.

**Reasoning.** The capability is the unit of authority; it ensures every surface uses the same validation, permissions, approval, and audit path.

**Alternatives and trade-offs.**

- **A. Any internal function.** Pros: easy. Cons: no contract/authority. **Rejected.**
- **B. Every operation a tool.** Pros: uniform. Cons: tool/context sprawl. **Rejected.**
- **C. Typed policy-enforced capability.** Pros: one authority path. Cons: descriptor overhead. **Accepted.**

**Trade-off accepted.** Boilerplate per operation, but removes duplicate surface logic.

**Evidence.** `src/capabilities/catalogue-core.ts` (`CapabilityContract`), `src/capabilities/catalogue.ts` (`executeCapability`).

**Consequences.** New operations require contract + handler + tests; no per-surface logic.

**Reopen only if.** A genuinely non-authoritative operation cannot be modeled as a capability without polluting the catalogue.

---

## D-21 — When should a capability be exposed as a tool?

**Status:** Accepted

**Final answer.** When an agent needs it during reasoning. Selective: generated MCP safe tools, `capability_search/describe/execute`, `mcpExposedByDefault`, assignment policy/loadout. Non-delegable workspace-owner governance, non-agent-delegable decision authorities, and runtime capabilities are excluded (`D-64`).

**Reasoning.** Exposing all capabilities overwhelms context and increases attack surface; exposing none makes agents blind.

**Alternatives and trade-offs.**

- **A. Expose everything.** Pros: simple. Cons: tool sprawl/authority risk. **Rejected.**
- **B. Expose nothing; prompt only.** Pros: safe. Cons: agents cannot act. **Rejected.**
- **C. Generated safe subset + search/describe/execute.** Pros: discoverable/bounded. Cons: projection logic. **Accepted.**

**Trade-off accepted.** Discoverability work, but far less than exposing hundreds of tools.

**Evidence.** `src/mcp/server.ts`, `tools/generate-capabilities.mjs` (`MCP_SAFE_TOOLS`), `src/domain/policyRules.ts`.

**Consequences.** Tool surface is policy-controlled and auditable.

**Reopen only if.** A required agent workflow cannot be served by search/describe/execute plus the safe tool subset.

---

## D-22 — When should a capability use an agent?

**Status:** Accepted

**Final answer.** When work requires iterative reasoning, specialized knowledge, ambiguous judgment, or independent execution. Deterministic work stays a capability.

**Reasoning.** Agents are expensive/stochastic/harder to audit; parsing, hashing, formatting, file operations should not depend on an LLM.

**Alternatives and trade-offs.**

- **A. Agents for everything.** Pros: flexible. Cons: slow/unreliable/expensive. **Rejected.**
- **B. No agents.** Pros: deterministic. Cons: no synthesis/ambiguity handling. **Rejected.**
- **C. Deterministic capabilities + agents for reasoning.** Pros: right tool per job. Cons: boundary judgment. **Accepted.**

**Trade-off accepted.** Requires explicit reasoning-vs-deterministic decision.

**Evidence.** `src/features/documents/DocumentExtraction.ts`, `src/services/JobService.ts`, `src/services/MaverickSupervisor.ts`.

**Consequences.** Deterministic operations stay testable; agents handle reasoning.

**Reopen only if.** A task currently treated as deterministic proves to require irreducible reasoning, or an agent task becomes reliably deterministic.

---

## D-23 — When is a specialized agent justified?

**Status:** Accepted

**Final answer.** Only for a distinct security/isolation boundary or context-isolated high-volume synthesis with a typed result contract. Otherwise workflow + skills + capabilities.

**Reasoning.** Multiple persona agents duplicate retrieval, fragment facts, and create inconsistent UX. One main agent with bounded child assignments is simpler.

**Alternatives and trade-offs.**

- **A. One agent per function.** Pros: conceptual clarity. Cons: duplication/conflicting facts/fragmented UX. **Rejected.**
- **B. One giant agent.** Pros: one context. Cons: overload/poor precision. **Rejected.**
- **C. Main agent + justified delegation.** Pros: bounded context/authority. Cons: delegation machinery. **Accepted.**

**Trade-off accepted.** Delegation complexity only where justified.

**Evidence.** `src/services/MaverickSupervisor.ts` (per-assignment worker), `src/domain/policyRules.ts` (profiles), no `agent.delegate` currently.

**Consequences.** Matter/procedure/drafting intelligence are compositions, not personas.

**Reopen only if.** A legal task needs a distinct security boundary or context isolation that cannot be expressed as a child assignment.

---

## D-24 — How should matter intelligence be organized?

**Status:** Accepted

**Final answer.** Composed: documents + knowledge + review tables + memory + verification + bounded delegation. No single “Matter Intelligence Agent.”

**Reasoning.** Matter intelligence is source-bound operations, not one persona. Deterministic extraction/retrieval/review stay capabilities; reasoning only where needed.

**Alternatives and trade-offs.**

- **A. One matter-intelligence agent.** Pros: simple UX. Cons: duplicates services; all work agentic. **Rejected.**
- **B. Purely deterministic pipeline.** Pros: reliable. Cons: cannot synthesize contradictions/narrative. **Rejected.**
- **C. Composed capability/workflow/intelligence layer.** Pros: right granularity. Cons: orchestration. **Accepted.**

**Trade-off accepted.** More composition, but each part remains testable.

**Evidence.** `src/services/KnowledgeService.ts`, `src/features/review-tables/service.ts`, `src/services/StructuredMemoryService.ts`, `src/features/verification/service.ts`.

**Consequences.** Matter intelligence becomes a workflow over owned features.

**Reopen only if.** A concrete matter-intelligence capability cannot be composed from existing feature contracts without duplication.

---

## D-25 — How should procedural intelligence be organized?

**Status:** Accepted

**Final answer.** Resolver + procedures + schedule; label authoritative rule vs advisory analysis.

**Reasoning.** Procedural advice must be grounded in owner-approved statutory and procedural rules; deadlines/filing steps need deterministic state.

**Alternatives and trade-offs.**

- **A. LLM-only procedural advice.** Pros: flexible. Cons: unsafe/unreliable. **Rejected.**
- **B. Hardcode procedures in core.** Pros: deterministic. Cons: not extensible. **Rejected.**
- **C. Approved rules + procedure engine + resolver.** Pros: grounded/extensible. Cons: content authoring. **Accepted.**

**Trade-off accepted.** Requires explicit rule/procedure authoring and approval.

**Evidence.** `src/features/matters/LegalContextResolver.ts`, `src/services/ScheduleService.ts`, `src/services/LegalAuthorityService.ts`, no procedure engine currently.

**Consequences.** Procedural outputs are cited and testable.

**Reopen only if.** A procedural requirement cannot be represented as owner-approved rules/procedure definitions.

---

## D-26 — How should drafting intelligence be organized?

**Status:** Accepted

**Final answer.** Drafting thread/workflow consuming accepted facts, verified authorities, pleading/procedure/presentation rules, documents, verification, editor/export, human approval.

**Reasoning.** Drafting is a multi-step legal process, not one prompt; needs grounded inputs and hash-bound output.

**Alternatives and trade-offs.**

- **A. Single drafting agent.** Pros: simple. Cons: context overload/no provenance. **Rejected.**
- **B. Template-only generation.** Pros: deterministic. Cons: no reasoning over facts/authorities. **Rejected.**
- **C. Composed drafting workflow.** Pros: grounded/auditable. Cons: orchestration. **Accepted.**

**Trade-off accepted.** Workflow setup, but correctness/audit require it.

**Evidence.** `src/features/documents/service.ts` (`forkDocument`), `src/services/ContextAssembler.ts`, `src/features/editor/service.ts`, `src/features/verification/service.ts`.

**Consequences.** Drafts are grounded and approval-bound.

**Reopen only if.** A drafting task cannot be expressed as a workflow over facts/authorities/rules/documents/verification/editor.

---

## D-27 — How should skills, workflows, and legal procedures relate?

**Status:** Accepted

**Final answer.** Skill = `SKILL.md` know-how, no state/authority. Workflow = editable typed state machine with durable instance. Procedure = owner-approved, effective-dated, locked definition executed by the same engine.

**Reasoning.** Skills guide reasoning; workflows coordinate work; procedures enforce legal steps. Different authority levels; one engine avoids parallel orchestration.

**Alternatives and trade-offs.**

- **A. Skills as workflows.** Pros: one concept. Cons: skills have no state; workflows become prompt scripts. **Rejected.**
- **B. Separate procedure engine.** Pros: strong lock semantics. Cons: duplicate engine/state/approvals. **Rejected.**
- **C. Layered skills/workflow/procedure with one engine.** Pros: clear authority/reuse. Cons: engine complexity. **Accepted.**

**Trade-off accepted.** One richer engine is better than two overlapping engines.

**Evidence.** `src/extensions/manifest.ts` (workflow providers), `packages/maverick-runtime/src/extensions/mvryks-skills.ts` (`skill_read`), no procedure engine currently.

**Consequences.** Procedures are definitions, not a second runtime.

**Reopen only if.** A legal procedure requires execution semantics that cannot be represented as a locked workflow definition.

---

# State and Context

## D-28 — Who owns authoritative application state?

**Status:** Accepted

**Final answer.** The `mvryks` daemon and its features. Only capabilities write it. Workers/extensions/desktop never write SQLite directly.

**Reasoning.** One authority process preserves ACLs, approvals, audit, and transactions.

**Alternatives and trade-offs.**

- **A. Workers/extensions own state.** Pros: local autonomy. Cons: no central authority/security holes. **Rejected.**
- **B. Per-feature databases.** Pros: isolation. Cons: distributed joins/split truth. **Rejected.**
- **C. Daemon-owned state.** Pros: one authority. Cons: daemon responsibility grows. **Accepted.**

**Trade-off accepted.** Central daemon is required for legal authority.

**Evidence.** `src/services/AppLayer.ts`, `tools/check-db-owner.mjs`, `src/service/Server.ts`.

**Consequences.** All writes go through capabilities/services.

**Reopen only if.** A requirement cannot be satisfied without a second authoritative store; this is an architecture exception.

---

## D-29 — Who owns agent execution state?

**Status:** Accepted

**Final answer.** `agents` feature + runtime; sessions/runs via typed runtime contract; `threads.session_id`/`agent_sessions` bind. Pi transcripts not authoritative legal state.

**Reasoning.** Agent execution is operational state, not legal fact; it needs durability but must not become the record.

**Alternatives and trade-offs.**

- **A. Pi runtime owns everything.** Pros: simple. Cons: no audit/legal authority. **Rejected.**
- **B. Daemon owns all runtime internals.** Pros: central. Cons: couples to Pi internals. **Rejected.**
- **C. Typed runtime contract + daemon coordination.** Pros: isolation/control. Cons: contract maintenance. **Accepted.**

**Trade-off accepted.** More contract work, but runtime remains replaceable.

**Evidence.** `src/runtime/contract.ts`, `src/services/MaverickSupervisor.ts`, `src/db/migrations/0017_agent_sessions.ts`.

**Consequences.** Execution state is auditable but not legal truth.

**Reopen only if.** A runtime requirement cannot be represented through the typed contract without exposing runtime internals.

---

## D-30 — How should private agent state work?

**Status:** Accepted

**Final answer.** Per-assignment scratch + private session; only structured, cited results cross back; child cannot approve/write authoritative facts.

**Reasoning.** Large tasks need intermediate noise without polluting main context or matter record.

**Alternatives and trade-offs.**

- **A. Shared scratch.** Pros: easy handoff. Cons: leakage/races. **Rejected.**
- **B. Return full transcript.** Pros: no summarization loss. Cons: context blowup/privacy. **Rejected.**
- **C. Private scratch + structured result.** Pros: isolation/bounded context. Cons: schema design. **Accepted.**

**Trade-off accepted.** Result-shaping work, necessary for large matters.

**Evidence.** `src/services/WorkerIsolationProvider.ts`, `src/services/MaverickSupervisor.ts`, `packages/maverick-runtime/src/sdk-host.ts`.

**Consequences.** Fan-out is possible without context pollution.

**Reopen only if.** A task needs shared intermediate state between agents that cannot be expressed as structured artifacts.

---

## D-31 — How should matter memory differ from conversation memory?

**Status:** Accepted

**Final answer.** Matter memory = explicit, typed, provenance-bound, supersedable, human-promoted. Conversation memory = private thread history, non-authoritative, never injected as fact.

**Reasoning.** Conversation is noisy/context-dependent; legal facts need explicit states/sources.

**Alternatives and trade-offs.**

- **A. Transcript as memory.** Pros: no extra model. Cons: unreliable/unverifiable. **Rejected.**
- **B. One global memory.** Pros: simple. Cons: cross-matter leakage. **Rejected.**
- **C. Typed memory tiers + private conversation.** Pros: authoritative/scoped. Cons: promotion workflow. **Accepted.**

**Trade-off accepted.** Human promotion friction, but legal accuracy requires it.

**Evidence.** `src/services/StructuredMemoryService.ts`, `src/db/migrations/0011_structured_memory.ts`, `src/services/ThreadService.ts`.

**Consequences.** Memory becomes reviewable/auditable.

**Reopen only if.** A required memory behavior cannot be represented by typed memory with promotion/supersession.

---

## D-32 — How should a long-running case manager maintain continuity?

**Status:** Accepted

**Final answer.** One primary `planning` thread per matter (`matter_case_manager`), controlled summary, accepted facts/open issues/tasks/procedures in context, thread-bound runtime session.

**Reasoning.** Continuity should come from durable matter state, not an ever-growing transcript.

**Alternatives and trade-offs.**

- **A. Chat history as continuity.** Pros: simple. Cons: unbounded/non-authoritative. **Rejected.**
- **B. No continuity.** Pros: isolation. Cons: poor UX/repeated context. **Rejected.**
- **C. Primary thread + summary + matter snapshot.** Pros: durable/bounded. Cons: summary maintenance. **Accepted.**

**Trade-off accepted.** Summary maintenance, but prevents context explosion.

**Evidence.** `src/services/ThreadService.ts`, `apps/desktop/src/client/chatKey.ts`, `src/services/WorkspaceSessionService.ts`, `src/services/StructuredMemoryService.ts`.

**Consequences.** Case manager has durable identity and bounded context.

**Reopen only if.** A case-manager workflow requires continuity that cannot be expressed by a primary thread + matter state.

---

## D-33 — How should research and drafting sessions share information?

**Status:** Accepted

**Final answer.** Through matter state: legal authorities, accepted facts, review tables, documents, verification, procedures/rules. Not shared chat history.

**Reasoning.** Research findings/draft inputs need provenance and human acceptance; chat is private/unstructured.

**Alternatives and trade-offs.**

- **A. Share chat history.** Pros: easy. Cons: context leak/no authority. **Rejected.**
- **B. Copy everything into each session.** Pros: self-contained. Cons: duplication/staleness. **Rejected.**
- **C. Share through authoritative matter state.** Pros: provenance. Cons: state design. **Accepted.**

**Trade-off accepted.** More explicit handoff, but correct legal collaboration.

**Evidence.** `src/services/ThreadService.ts`, `src/services/StructuredMemoryService.ts`, `src/services/LegalAuthorityService.ts`, `src/features/review-tables/service.ts`.

**Consequences.** Research/drafting remain independent but share verified matter state.

**Reopen only if.** A required handoff cannot be represented through matter state without duplicating authority.

---

## D-34 — Should `LegalContextResolver` be separate from `ContextAssembler`?

**Status:** Accepted

**Final answer.** Yes.

- Resolver: applicability, provenance, conflicts, clarifications, rule IDs.
- Assembler: retrieval, token budget, citations, skills, capabilities, context hash.

**Reasoning.** They answer different questions. Combining them creates a shallow/fat service mixing legal interpretation with prompt engineering.

**Alternatives and trade-offs.**

- **A. One combined context service.** Pros: one call. Cons: mixed responsibility/hard to test. **Rejected.**
- **B. Resolver only.** Pros: simple. Cons: no retrieval/budget/citations. **Rejected.**
- **C. Split resolver/assembler.** Pros: deep modules. Cons: two contracts. **Accepted.**

**Trade-off accepted.** Two services, but focused/testable.

**Evidence.** `src/features/context/LegalContextResolver.ts`, `src/features/context/service.ts`.

**Clarified (2026-12-08 — `D-65`).** At baseline the resolver is still an inverted facade over `ContextAssembler.assemble`. That is an implementation defect, not the intended shape: `ContextAssembler` must depend on the resolver, and the facade is what `D-42` removes.

**Consequences.** Resolver can be used by workflows/procedures/UI without prompt baggage.

**Reopen only if.** A concrete use case requires a single atomic legal-context-plus-prompt operation that cannot compose the two services.

---

## D-35 — How should large document collections be processed without overwhelming the main agent?

**Status:** Accepted

**Final answer.** Process/index with processors/retrieval; top-K cited snippets; budget context; `agent.delegate` for high-volume synthesis; child writes structured rows/findings with `CitationRef[]`; parent sees concise cited summary.

**Reasoning.** Full-corpus prompts are expensive/unreliable/unauditable. Retrieval + fan-out preserves precision/provenance.

**Alternatives and trade-offs.**

- **A. Load full corpus.** Pros: no retrieval engineering. Cons: context overflow/cost. **Rejected.**
- **B. One lexical search only.** Pros: simple. Cons: poor recall/semantics. **Rejected.**
- **C. Retrieval + budget + delegation.** Pros: scalable/cited. Cons: infrastructure. **Accepted.**

**Trade-off accepted.** More machinery, necessary for real matters.

**Evidence.** `src/services/KnowledgeService.ts` (lexical chunker), `src/services/JobService.ts` (generic effect jobs), `src/services/HeavyWorkerService.ts` (echo/crash/sleep), no `agent.delegate`.

**Consequences.** Large matters become bounded workflows, not giant prompts.

**Reopen only if.** A retrieval/synthesis task cannot be bounded by top-K + delegation without losing legally required evidence.

---

# Application and Document Architecture

## D-36 — How should the local desktop application interact with the agent runtime?

**Status:** Accepted

**Final answer.** Renderer → typed client → Electron main/preload → daemon HTTP/SSE → typed runtime contract → OS-isolated worker. No renderer DB/Node; no direct renderer-worker channel.

**Reasoning.** Preserves sandboxing, one persistence owner, one capability authority.

**Alternatives and trade-offs.**

- **A. Renderer direct to SQLite/worker.** Pros: fewer hops. Cons: security breach/split authority. **Rejected.**
- **B. Electron main owns agent runtime.** Pros: local. Cons: couples UI process to runtime; no daemon authority. **Rejected.**
- **C. Daemon-mediated typed boundary.** Pros: secure/auditable. Cons: more layers. **Accepted.**

**Trade-off accepted.** Extra transport, required for security.

**Evidence.** `apps/desktop/electron/main.ts`, `src/transport/Client.ts`, `src/runtime/contract.ts`, `apps/desktop/src/client/commands.ts`.

**Consequences.** Desktop remains a thin typed client.

**Reopen only if.** A capability cannot be delivered through the daemon without violating local security or performance constraints.

---

## D-37 — How should editors be replaceable?

**Status:** Accepted

**Final answer.** Dynamic `EditorAdapterRegistry` with descriptors (`formats`, `modes`, `host`, `rendererKind`, `hostProtocol`, `availability`), built-ins + plugins, dispatch by descriptor, fallback to viewer/fork.

**Reasoning.** Static maps and hardcoded adapter IDs prevent replacement.

**Alternatives and trade-offs.**

- **A. Static adapter map.** Pros: simple. Cons: plugin editors fail. **Rejected.**
- **B. One editor for all.** Pros: consistent. Cons: lock-in. **Rejected.**
- **C. Dynamic registry + descriptors.** Pros: replaceable. Cons: registry/UI complexity. **Accepted.**

**Trade-off accepted.** More adapter metadata, real replaceability.

**Evidence.** `src/features/editor/service.ts` (`makeBuiltinEditorAdapters`), `src/features/editor/adapters.ts`, `apps/desktop/electron/editor-host.ts`, `apps/desktop/src/features/editor/EditorPane.tsx`.

**Consequences.** Editor implementation can change without document model changes.

**Reopen only if.** A required editor cannot be expressed by the descriptor/session contract.

---

## D-38 — How should document lifecycle and editor sessions remain separate?

**Status:** Accepted

**Final answer.** `documents` owns identity/scope/bytes/versions/hashes/anchors/approvals; `editor` owns sessions/dirty state/adapter buffers/read-only; save calls documents with `expectedSha256` and commits an immutable version.

**Reasoning.** Editor vendors change; document authority must not. A session must never own the legal record.

**Alternatives and trade-offs.**

- **A. Editor owns document state.** Pros: simpler editor. Cons: vendor lock-in/inconsistent history. **Rejected.**
- **B. Documents own editor sessions.** Pros: one service. Cons: couples document model to editor internals. **Rejected.**
- **C. Two features with save contract.** Pros: separation. Cons: session-token handling. **Accepted.**

**Trade-off accepted.** More contract work, documents remain authoritative.

**Evidence.** `src/features/documents/service.ts` (`openEditorSession`, `saveEditorVersion`), `src/features/editor/service.ts` (`openSession`, `saveSessionBytes`).

**Consequences.** Editor replacement does not alter document identity/approval.

**Reopen only if.** A document requirement cannot be satisfied by the save contract without exposing editor internals.

---

## D-39 — How should different interfaces use the same application capabilities?

**Status:** Accepted

**Final answer.** One capability contract projected to HTTP, CLI, MCP, desktop, agent. No per-surface business logic.

**Reasoning.** Duplicate surface implementations drift and bypass approvals/audit.

**Alternatives and trade-offs.**

- **A. Separate implementation per surface.** Pros: tailored. Cons: drift/security gaps. **Rejected.**
- **B. Shared services but separate DTOs/logic.** Pros: partial reuse. Cons: divergence. **Rejected.**
- **C. One contract, generated projections.** Pros: parity/audit. Cons: generator work. **Accepted.**

**Trade-off accepted.** Generator investment, but eliminates duplicate authority paths.

**Evidence.** `src/capabilities/catalogue.ts` (`executeCapability`), `src/transport/ApiContract.ts`, `src/mcp/server.ts`, `tools/generate-capabilities.mjs`, `apps/desktop/src/client/commands.ts`.

**Consequences.** Surface parity becomes checkable.

**Reopen only if.** A surface needs a genuinely different operation not expressible as a projection of the capability.

---

# General Architecture, Simplification and Enforcement

## D-40 — Which modules are too large or shallow?

**Status:** Accepted

**Final answer.** Too large/mixed: `Server.ts`, `MaverickSupervisor.ts`, `cli/main.ts`, `capabilities/schemas.ts`, desktop `session.ts`, `RightPane.tsx`, `ConversationCardHost.tsx`. `documents/service.ts` is large but cohesive; keep deep. Too shallow: `LegalContextResolver` facade, `FileBrokerService` duplicate, `KnowledgeService.providerId` metadata.

**Reasoning.** Size alone is not the defect; mixed decisions and duplicated authority are. A deep document service can be large if it hides one coherent responsibility.

**Alternatives and trade-offs.**

- **A. Leave as-is.** Pros: no short-term work. Cons: agent navigation/change coupling worsens. **Rejected.**
- **B. Big-bang rewrite.** Pros: clean target. Cons: high risk/loss of working behavior. **Rejected.**
- **C. Targeted splits/merges with tests.** Pros: controlled. Cons: migration effort. **Accepted.**

**Trade-off accepted.** Incremental refactoring takes longer but preserves the working baseline.

**Evidence.** `src/service/Server.ts` (1,842 lines), `src/services/MaverickSupervisor.ts` (1,461), `src/cli/main.ts` (2,300+), `src/capabilities/schemas.ts` (1,000+), `apps/desktop/src/client/session.ts` (687), `apps/desktop/src/shell/RightPane.tsx` (167).

**Consequences.** Slice 7/8 targeted refactors, not rewrites.

**Reopen only if.** A module proves to have one coherent responsibility and splitting would add shallow layers.

---

## D-41 — Which responsibilities are duplicated?

**Status:** Accepted

**Final answer.** FileBroker vs DocumentService; built-in editor adapters vs registry built-ins; `makeExtraRoutes` vs typed API; `legal_authorities` vs future legal-sources; desktop chat key vs ThreadService; ContextAssembler vs LegalContextResolver facade; static provider lists vs registry; document status vs lifecycle.

**Reasoning.** Duplicate responsibility means two updates and two truths.

**Alternatives and trade-offs.**

- **A. Keep duplicates.** Pros: no migration. Cons: drift/security gaps. **Rejected.**
- **B. Rewrite all at once.** Pros: clean. Cons: risk. **Rejected.**
- **C. Consolidate one duplicate at a time with tests.** Pros: safe. Cons: temporary coexistence. **Accepted.**

**Trade-off accepted.** Temporary duplication during migration, but old path deleted per slice.

**Evidence.** `src/features/documents/FileBrokerService.ts`, `src/features/documents/service.ts`, `src/services/ExtensionRegistryService.ts` (`BUILTIN_CONTRIBUTIONS`), `src/features/editor/adapters.ts`, `src/service/Server.ts` (`makeExtraRoutes`), `apps/desktop/src/client/chatKey.ts`.

**Consequences.** Each slice must remove the duplicate, not just add the new path.

**Note (2026-12-08).** The `legal_authorities` vs `legal-sources` duplication is resolved by retiring both into independent `statutes` and `case-law` features (`D-58`).

**Reopen only if.** A duplicate proves to represent a genuinely independent decision, not the same responsibility.

---

## D-42 — Which abstractions should be removed?

**Status:** Accepted

**Final answer.** `LegalContextResolver` facade; `AppServices` as every handler’s R; “pack” terminology; static adapter maps; dead provider metadata; unused caller legal fields; per-surface DTOs; legacy route aliases; proposed separate personal-library/procedure/OCR services.

**Clarified (2026-12-08 — `D-65`).** The `LegalContextResolver` named here is the *legacy inverted facade* that delegated to `ContextAssembler.assemble`. The real resolver required by `D-34` is retained and becomes the service `ContextAssembler` depends on. Removing a thin facade and retaining a real resolver are different claims; read this entry with `D-34` and `D-65`.

**Reasoning.** Removing indirection reduces navigation and prevents agents from copying shallow patterns.

**Alternatives and trade-offs.**

- **A. Add more abstractions to hide them.** Pros: superficial. Cons: more layers. **Rejected.**
- **B. Remove all boundaries.** Pros: simple. Cons: authority/security loss. **Rejected.**
- **C. Remove only complexity without authority value.** Pros: simpler/safe. Cons: judgment. **Accepted.**

**Trade-off accepted.** Some abstractions remain because they protect authority/replaceability.

**Evidence.** `src/features/matters/LegalContextResolver.ts`, `src/capabilities/catalogue-core.ts` (`AppServices` requirement), `src/services/KnowledgeService.ts` (`providerId`), `src/features/editor/adapters.ts`.

**Consequences.** Simplification is targeted, not iconoclastic.

**Reopen only if.** A removed abstraction is needed to protect a newly discovered independent decision.

---

## D-43 — Which boundaries need to be introduced or strengthened?

**Status:** Accepted

**Final answer.** Kernel/features/adapters; matter/personal/firm/legal-source scope; Proceeding vs matter defaults; resolver vs assembler; document roles vs editor sessions; `provides` vs contributions; thread/case-manager vs conversation; row acceptance vs agent proposal; feature UI vs shell; generated surfaces vs manual roots.

**Reasoning.** These protect authority, confidentiality, legal applicability, document identity, extension lifecycle, UI composition.

**Alternatives and trade-offs.**

- **A. No new boundaries.** Pros: fewer concepts. Cons: leaks/duplication. **Rejected.**
- **B. Boundaries everywhere.** Pros: theoretical purity. Cons: overengineering. **Rejected.**
- **C. Only boundaries protecting an independent decision.** Pros: justified complexity. Cons: discipline. **Accepted.**

**Trade-off accepted.** Every boundary must earn its complexity.

**Evidence.** Current `documents`/`knowledge` `matter_id NOT NULL`; `LegalContextResolver` facade; static editor map; `ThreadService` vs chat key; `provides` not materialized.

**Consequences.** Slice 7/8 migration introduces only justified boundaries.

**Refined by D-58, D-59, D-61 (2026-12-08).** Strengthens three legal-domain boundaries: independent `statutes` vs `case-law` ownership (`D-58`), `documents` byte authority vs legal-domain records (`D-10`, `D-61`), and source ingestion/integrity checks vs attributable lawyer approval (`D-59`).

**Reopen only if.** A boundary has no independent decision/owner or creates more coordination than it removes.

---

## D-44 — Which architectural rules should be enforced automatically?

**Status:** Accepted

**Final answer.** `check:db-owner`, `check:arch`, `check:features`, `check:renderer`, `check:contracts`, `check:generated`, `check:feature-map`, `check:policy`, `test:e2e`, `npm test`.

**Reasoning.** Coding agents follow executable constraints, not prose. Forbidden dependencies must fail mechanically.

**Alternatives and trade-offs.**

- **A. Documentation only.** Pros: cheap. Cons: drift. **Rejected.**
- **B. Enforce everything with custom tooling.** Pros: control. Cons: friction/overengineering. **Rejected.**
- **C. Target high-value invariants with checks.** Pros: consistent. Cons: tooling investment. **Accepted.**

**Trade-off accepted.** Each check has maintenance cost, but prevents repeated drift.

**Evidence.** `package.json` scripts; `tools/check-arch.mjs`, `check-features.mjs`, `check-renderer.mjs`, `check-contracts.mjs`, `generate-capabilities.mjs`.

**Consequences.** Architecture violations fail CI, not review.

**Reopen only if.** A check produces false positives or enforces a rule that no longer protects an independent decision.

---

## D-45 — What is the smallest set of changes required before Slice 7 and full feature implementation?

**Status:** Accepted

**Final answer.** Before Slice 7:

1. Authority hardening: agent legal-context write; agent review-row acceptance; approved-doc edit open.
2. Integrity hardening: merge source pinning; atomic review-table create; knowledge status ACL.
3. Extension correctness: canonical provider keys; `provides` materialization; skill roots; built-in registration.
4. Thread and approval-interrupt depth: `thread:<id>` chat; `matter_case_manager`; approval interrupt/resume coordinator out of `Server.ts`.
5. Slice 7 platform: all-feature checks; feature map; generated desktop contributions/commands; E2E skeleton.
6. Then migrate 127 capabilities; retire duplicate surfaces; proceed to scope/legal-source/context.

**Reasoning.** Starting Slice 7 before these fixes codifies defects into 127 capabilities and the desktop shell.

**Alternatives and trade-offs.**

- **A. Start Slice 7 immediately.** Pros: faster visible migration. Cons: migrates defects/rework. **Rejected.**
- **B. Full architectural rewrite first.** Pros: clean slate. Cons: pauses product/high risk. **Rejected.**
- **C. Boundary hardening then Slice 7.** Pros: safe/incremental. Cons: one extra hardening phase. **Accepted.**

**Trade-off accepted.** Short delay before Slice 7 to avoid amplifying defects.

**Evidence.** `src/domain/policyRules.ts` (`matter.setLegalContext`, `reviewTable.*`), `src/features/review-tables/service.ts`, `src/features/documents/service.ts` (`openEditorSession`, `applyMerge`), `src/services/ExtensionRegistryService.ts` (`provides`), `src/services/KnowledgeService.ts` (`status`), `src/services/MaverickSupervisor.ts` (bundled skill roots), `apps/desktop/src/client/chatKey.ts`.

**Consequences.** Slice 7 starts from a hardened baseline.

**Reopen only if.** A hardening fix is proven unnecessary by new repository evidence, or a blocking dependency makes the order impossible.

---

# Additional Decisions from Effect and Dune Audits

These decisions were added after the read-only Effect audit and Dune ownership audit. They refine the 45 decisions above; they do not replace the numbered questions. Each is a normal architecture decision, not an exception.

## D-46 — Feature handlers declare their own requirements

**Status:** Accepted — refines D-20, D-28, D-39.

**Final answer.** A capability handler’s Effect requirement is its feature’s actual services, not `AppServices`. `AppServices` belongs at the composition root and outer dispatch boundary only.

**Reasoning.** The global `R = AppServices` erased feature dependencies and made feature-level testing impossible. Dune requires a feature to be independently understandable and testable through its public contract.

**Alternatives and trade-offs.**

- **A. Keep global `AppServices`.** Pros: no type changes. Cons: every feature depends on every service; tests need the full layer. **Rejected.**
- **B. Remove Effect services entirely.** Pros: simple types. Cons: loses transactions, typed errors, lifecycle, cancellation. **Rejected.**
- **C. Feature-specific `R`, composed at the root.** Pros: explicit dependencies, testability, no framework rewrite. Cons: migration work. **Accepted.**

**Evidence.** `src/capabilities/catalogue-core.ts:126-131`, `:300-316`; `src/capabilities/catalogue.ts:56-61`; `src/services/AppLayer.ts:46-86`.

**Consequences.** Feature contracts do not import `AppServices`; the generated registry/composition root provides the union. Tests provide only their feature services.

**Reopen only if.** Effect v4 cannot express heterogeneous handler requirements without a service locator that is worse than the global union.

## D-47 — Feature DTOs belong to the owning feature

**Status:** Accepted — refines D-20.

**Final answer.** Feature input/output schemas live in the feature’s `contract.ts`. `src/capabilities/schemas.ts` keeps only shared envelopes genuinely common to all capabilities.

**Reasoning.** A feature must own its models and validation schemas. The central 185-schema file is why five feature contracts import their own DTOs from a central location.

**Alternatives and trade-offs.**

- **A. Keep central schemas.** Pros: one import. Cons: central ownership, drift, feature contract not self-contained. **Rejected.**
- **B. Move every schema to domain models.** Pros: one domain model. Cons: DTOs and domain entities are different concerns. **Rejected.**
- **C. Feature-owned DTOs + shared envelopes.** Pros: ownership and reuse. Cons: migration of imports. **Accepted.**

**Evidence.** `src/capabilities/schemas.ts` (185 exported `*Schema` names); five feature contracts import from it; `schemas.ts:652` re-exports `VerificationRecord`; `verification/contract.ts:9-12` imports it from `schemas.ts`.

**Consequences.** Feature contracts become self-contained; `schemas.ts` shrinks to shared envelopes.

**Reopen only if.** A schema is genuinely cross-feature protocol, not a feature-owned DTO.

## D-48 — Output schemas are enforced or labelled as metadata

**Status:** Accepted — refines D-20, D-39.

**Final answer.** An output schema must be validated on at least one authoritative execution path, or explicitly labelled metadata. It is not a universal runtime promise merely because it is declared.

**Reasoning.** 100 of 183 capabilities declare generic outputs; `executeCapability` does not encode/decode output; the generic HTTP endpoint returns `Schema.Unknown`. MCP safe tools declare output schemas, so the status differs by path.

**Alternatives and trade-offs.**

- **A. Claim universal validation.** Pros: none. Cons: false contract. **Rejected.**
- **B. Remove output schemas.** Pros: honest. Cons: loses descriptors/tool schemas. **Rejected.**
- **C. Validate on one path or label.** Pros: accurate and useful. Cons: some capabilities remain unvalidated until fixed. **Accepted.**

**Evidence.** `schemas.ts:803-804`; `ApiContract.ts:311`; `executeCapability` (no output encode); `mcp/server.ts` safe-tool `success: definition.outputSchema`.

**Consequences.** `outputSchema` is a real promise only where enforced; otherwise documentation/tool metadata.

**Reopen only if.** A universal validation boundary is added and proven for all surfaces.

## D-49 — `contacts` owns Contact identity

**Status:** Accepted — refines D-09.

**Final answer.** `Contact` is a distinct identity resource owned by a `contacts` feature. `clients` owns Client role links; `parties` owns Party role links. Both call `contacts.public` for identity resolution/creation.

**Reasoning.** `ClientService` and `PartyService` both write `contacts`, violating one-writer. Contact identity is reused across both roles.

**Alternatives and trade-offs.**

- **A. `clients` owns contacts.** Pros: no new feature. Cons: parties depend on clients; roles muddled. **Rejected.**
- **B. `parties` owns contacts.** Pros: no new feature. Cons: clients depend on parties; roles muddled. **Rejected.**
- **C. `contacts` owns identity; clients/parties own roles.** Pros: one writer, clear responsibility. Cons: one more feature. **Accepted.**

**Evidence.** `src/services/ClientService.ts:86-90`; `src/services/PartyService.ts:120-124`.

**Consequences.** Contact merge/dedupe belongs to `contacts`; clients/parties only hold role links.

**Reopen only if.** Contact identity cannot be separated from client/party role behavior without breaking legal semantics.

## D-50 — `actors` owns users; `workspace` owns the workspace record

**Status:** Accepted — refines D-01, D-28.

**Final answer.** `actors` owns `users` (owner and staff identity/role/active state). `workspace` owns the `workspace` row and root. Workspace initialization delegates owner-user creation to `actors.public`.

**Reasoning.** `WorkspaceService` and `ActorService` both write `users`. One writer must own identity.

**Alternatives and trade-offs.**

- **A. `workspace` owns users.** Pros: initialization simple. Cons: staff management belongs elsewhere; workspace becomes identity feature. **Rejected.**
- **B. Split owner vs staff writers.** Pros: no move. Cons: two writers on one table. **Rejected.**
- **C. `actors` owns users; workspace delegates.** Pros: one writer. Cons: init dependency. **Accepted.**

**Evidence.** `WorkspaceService.ts:139-140`; `ActorService.ts:146-147`, `:213-214`.

**Consequences.** `workspace.init` uses an actor public operation; `users` has one writer.

**Reopen only if.** A legal/workspace requirement makes owner identity inseparable from workspace initialization.

## D-51 — `matters` owns matter-type and practice-area taxonomy; extensions seed through public operations

**Status:** Accepted — refines D-07, D-08.

**Final answer.** `matters` owns `matter_types` and `practice_areas` classification data. `ExtensionLifecycleService` seeds them through `matters.public` operations, not direct SQL.

**Reasoning.** Current CRUD services and extension lifecycle both write the taxonomy tables. Classification is matter-domain data; extension content is an input, not an owner.

**Alternatives and trade-offs.**

- **A. `extensions` owns taxonomy.** Pros: one seed path. Cons: legal classification becomes plugin metadata. **Rejected.**
- **B. Separate `legal-taxonomy` feature.** Pros: explicit. Cons: new boundary without clear independent behavior. **Rejected for now; document if taxonomy grows beyond matters.**
- **C. `matters` owns; extensions seed via public.** Pros: one writer, clear domain. Cons: seed path needs public API. **Accepted.**

**Evidence.** `MatterTypeService.ts`, `PracticeAreaService.ts`; `ExtensionLifecycleService.ts:468-475`.

**Consequences.** Extension install calls a matter public seed operation; direct SQL removed.

**Reopen only if.** Taxonomy becomes a shared legal-knowledge resource with independent lifecycle/permissions.

## D-52 — `extensions` owns `extension_records`; `practice` writes through it

**Status:** Accepted — refines D-04, D-05.

**Final answer.** `ExtensionRegistryService` owns `extension_records`. `PracticeConfigService` records installations through the extension public operation; no direct SQL.

**Reasoning.** Two services write the same table; the registry owns extension metadata and routing.

**Alternatives and trade-offs.**

- **A. Shared table, two writers.** Pros: no change. Cons: split ownership. **Rejected.**
- **B. Split table by owner.** Pros: isolation. Cons: duplicated extension metadata. **Rejected.**
- **C. Registry owns; practice calls public.** Pros: one writer. Cons: API addition. **Accepted.**

**Evidence.** `ExtensionRegistryService.ts:811-814`; `PracticeConfigService.ts:310-314`.

**Consequences.** Extension records gain one writer; practice install history remains queryable through registry.

**Reopen only if.** Practice installation records are proven independent of extension metadata.

## D-53 — `context` owns context configuration and assemblies; profiles are inputs

**Status:** Accepted — refines D-08, D-28, D-34.

**Final answer.** `context` owns `context_assemblies`, `firm_policies`, `lawyer_profiles`, and the resolver/assembler. It reads matter/proceeding classification through `matters.public` and custom fields through `custom-fields.public`; it does not query their tables directly.

**Reasoning.** Context assembly currently owns profile configuration and reads multiple feature tables. Context is the cohesive capability; profiles are inputs, not separate owners yet.

**Alternatives and trade-offs.**

- **A. Separate `profiles` feature.** Pros: explicit. Cons: new boundary without clear independent behavior. **Deferred; document if profiles gain their own lifecycle/permissions.**
- **B. Keep central service.** Pros: no move. Cons: cross-feature persistence. **Rejected.**
- **C. `context` owns context state; reads via public.** Pros: one owner, explicit inputs. Cons: ports needed. **Accepted.**

**Evidence.** `ContextAssembler.ts:290-400`, `:650`, `:686-712`.

**Consequences.** `context` becomes a feature with public context providers; no direct cross-feature SQL.

**Reopen only if.** Firm/lawyer profiles become a first-class configuration domain with separate ownership.

## D-54 — Read-only projections must be explicit contracts

**Status:** Accepted — refines D-28, D-43.

**Final answer.** `dashboard`, `scheduling`/agenda, and any cross-feature read model may read projections only through an explicit public read contract or a documented projection table. Hidden cross-feature SQL is not allowed.

**Reasoning.** Dune permits read-only projections where ownership/consistency survive; it does not permit arbitrary cross-feature persistence access.

**Alternatives and trade-offs.**

- **A. Allow direct SQL reads.** Pros: simple. Cons: hidden coupling. **Rejected.**
- **B. Duplicate data into projections.** Pros: isolation. Cons: staleness. **Rejected unless performance requires it.**
- **C. Public read contract/projection.** Pros: explicit, consistent. Cons: interface work. **Accepted.**

**Evidence.** `DashboardService.ts` reads matters/tasks; `ScheduleService.ts` reads hearings/tasks; `HearingService.ts` reads tasks.

**Consequences.** Each cross-feature read is documented and owned.

**Refined by D-61 (2026-12-08).** Applies explicitly to legal knowledge consumers: FM-04 (`matters`/`context`), FM-05 (`context`), FM-13 (`research`), FM-16 (`review-inbox`/horizon scanning), and drafting consume `statutes`, `case-law`, and `documents` exclusively through public contracts and consumer-owned composition, never direct cross-feature SQL.

**Reopen only if.** A projection cannot meet performance/consistency without a materialized read model.

## D-55 — Effect is allowed in transport client adapters; no Effect type crosses the wire

**Status:** Accepted — refines D-36, D-39.

**Final answer.** Effect may be used by the daemon and by client-side adapters such as `src/transport/Client.ts`. No Effect type may appear in serialized payloads, renderer contracts, or `packages/client-framework`.

**Reasoning.** The prompt’s claim that `Client.ts` is “plain TypeScript” is false; it uses Effect HttpClient. That is acceptable adapter usage, not wire coupling.

**Alternatives and trade-offs.**

- **A. Ban Effect outside daemon.** Pros: strict. Cons: unnecessary rewrite of client adapter. **Rejected.**
- **B. Allow Effect everywhere.** Pros: no rule. Cons: renderer/wire coupling. **Rejected.**
- **C. Allow adapter-local Effect; forbid wire/renderer types.** Pros: pragmatic boundary. Cons: requires review. **Accepted.**

**Evidence.** `src/transport/Client.ts:1-7`; `packages/client-framework/package.json`; `apps/desktop/src` has no Effect library imports.

**Consequences.** Effect remains an implementation detail; wire stays JSON.

**Reopen only if.** A serialized contract requires an Effect type.

## D-56 — Feature-platform completion and the archived baseline are explicit migration steps

**Status:** Accepted — refines D-45.

**Final answer.** Slice 7 is not complete until: all features live under `src/features/*`; `check:features` covers all features; `docs/architecture/feature-map.md` and `feature-map.json` exist; generated desktop composition exists; E2E exists. `AGENTS.md` points to `docs/architecture/README.md`; the archived baseline is historical, not authority.

**Reasoning.** Keeping an archived audit authoritative regenerates stale conclusions. Slice 7 is incomplete by design, not contradictory.

**Alternatives and trade-offs.**

- **A. Keep the archived audit authoritative.** Pros: no doc change. Cons: stale baseline remains canonical. **Rejected.**
- **B. Archive the baseline immediately.** Pros: clean. Cons: loses the baseline before the current architecture is adopted. **Rejected.**
- **C. Adopt the current architecture, then archive the baseline.** Pros: continuity. Cons: one adoption step. **Accepted.**

**Evidence.** 127 capabilities in 22 legacy files; no feature map/E2E; the archived baseline audit embeds commit `13b5874`.

**Consequences.** Slice 7 includes platform + migration + verification; the archived baseline stays historical.

**Reopen only if.** The current architecture is not adopted, in which case the archived baseline would remain the only baseline.

## D-57 — Central files are reduced only where ownership is mixed

**Status:** Accepted — refines D-40, D-41, D-42.

**Final answer.** Split `Server.ts` (interrupt/legacy routes), `schemas.ts` (DTO ownership), `MaverickSupervisor` (process/session/credentials), desktop `session.ts` (feature state), and `ContextAssembler` (resolver/assembler). Keep `DocumentService` large but deep; keep `AppLayer` as composition-only.

**Reasoning.** Size is not the sin; incoherence/duplicated ownership is. `DocumentService` is cohesive; `Server.ts`/`schemas.ts`/`session.ts` are accumulation zones.

**Alternatives and trade-offs.**

- **A. Rewrite all large files.** Pros: clean. Cons: high risk. **Rejected.**
- **B. Leave them.** Pros: no work. Cons: ownership drift. **Rejected.**
- **C. Targeted extraction with tests.** Pros: safe. Cons: incremental effort. **Accepted.**

**Evidence.** Raw line counts: `main.ts` 2,482; `Server.ts` 1,843; `schemas.ts` 1,329; `MaverickSupervisor` 1,551; `DocumentService` ~2,018 but cohesive.

**Consequences.** Migration plan targets mixed modules only; deep modules stay.

**Reopen only if.** A targeted extraction makes the module shallower without removing ownership complexity.

# Legal Knowledge Architecture Reconciliation

These decisions establish the durable foundation for independent `statutes` and `case-law` features, the Source/Integrity/Legal Approval principles, pack-driven jurisdiction neutrality, and consumer-owned cross-feature composition.

## D-58 — Independent `statutes` and `case-law` ownership with domain history and granular treatment

**Status:** Accepted — supersedes `D-11`; refines `D-01`, `D-07`, `D-41`, `D-43`.

**Final answer.** Model primary law as two independent features with separate domain models, persistence, migrations, and public contracts:

- **`statutes`** owns legislation, statutory instruments, provisions, amendments, commencement, repeal, legislative history, and statutory rule projections. It preserves the distinction between original legislation, amending legislation, and consolidated statutory text, supports full and partial commencement, savings/transitional provisions, retrospective operation, and territorial applicability, and supports point-in-time statutory text reconstruction.
- **`case-law`** owns judicial decisions, opinions (majority, plurality, concurring, dissenting), published representations (original/corrected court copies, official reporters, parallel/neutral citations, unofficial reproductions), paragraphs, issues, candidate/verified propositions, recorded citations (kept distinct from later resolved references), and subsequent judicial treatment. Subsequent treatment is tracked at the issue/proposition level so overruling one proposition does not automatically invalidate an entire judgment, and corrections to a published representation do not silently mutate the judicial decision.

Do not combine statutes and judgments into a generic `LegalSource` or `LegalAuthority` domain model, do not use a discriminator such as `type: statute | judgment`, and do not introduce a third `legal-authorities` feature or shared legal-authority domain module.

**Reasoning.** Legislation and judicial decisions obey fundamentally different legal lifecycles, evidence structures, and change semantics. Statutes change through targeted amendments, partial commencement, savings clauses, and repeal; judgments change in effect through subsequent judicial treatment of specific issues or propositions while their historical text remains intact. Forcing both into one generic model erases essential legal distinctions or creates artificial shared abstractions.

**Alternatives and trade-offs.**

- **A. Single generic `LegalSource` / `LegalAuthority` model with a `kind` discriminator.** Pros: one table/service surface. Cons: conflates statutory amendment/commencement with judicial representation/treatment; couples independent lifecycles. **Rejected.**
- **B. Two features sharing a third `legal-authorities` registry or shared domain module.** Pros: centralized lookup. Cons: recreates the generic coupling and shared-writer/abstraction risk prohibited by Dune. **Rejected.**
- **C. Two independent features (`statutes` and `case-law`) with consumer-owned composition.** Pros: preserves domain fidelity, separate evolution, and clean boundaries. Cons: consumers compose two public contracts when combining legislation and precedent. **Accepted.**

**Trade-off accepted.** Cross-source queries require consumer-owned composition (FM-04, FM-05) instead of a single generic authority table, preserving legal accuracy and Dune isolation.

**Consequences and constraints.** Neither `statutes` nor `case-law` may query the other's tables, import the other's internals, or share a legal-authority module. Extension provider contracts mirror this split (`statute.source` and `caseLaw.source` replace generic `legal.source`). Legacy `legal_authorities` and generic `authority.*` are retired in FM-03.0.

**Reopen only if.** A legally coherent domain requirement proves impossible to express without a shared domain model across legislation and case law.

---

## D-59 — Source, Integrity, and Legal Approval principles for legal content

**Status:** Accepted — supersedes the "signed legal content" rule in `D-11`; refines `D-10`, `D-17`, `D-19`, `D-25`, `D-27`.

**Final answer.** Replace the ambiguous requirement that legal content be "signed" with three distinct principles:

1. **Source:** Record the origin of legal content and available evidence of its authenticity (provenance and authenticity evidence belong here).
2. **Integrity:** Use cryptographic hashes to verify that stored documents and versions have not changed.
3. **Legal approval:** Authorised lawyers may approve legal sources, extracted legal content, or their applicability, recording who approved what and when.

Enforce strict boundaries between these concepts:

- Automated ingestion, source registration, provider verification/attestation, and cryptographic hash checks do not constitute legal approval.
- A cryptographic hash proves integrity against a recorded hash only; it does not establish source authenticity or legal authority.
- Source registration (`documents` or domain registration) does not mean lawyer approval.
- Legal approval is attributable and scoped; approving a source does not automatically approve every extracted proposition or its application to a matter.
- Lawyer approval is not a universal prerequisite for ingesting or registering legal content.
- Version, jurisdiction, publication date, commencement date, and effective dates are properties of legal content, not additional trust categories.

**Reasoning.** The word "signed" conflated cryptographic hashes, issuing-authority signatures, provider attestations, verification checks, owner assertions, and substantive lawyer approval. Separating Source, Integrity, and Legal Approval allows Maverick to ingest and track official or third-party sources without falsely representing unreviewed content or automated extractions as lawyer-approved law.

**Alternatives and trade-offs.**

- **A. Retain a single "signed" gate blocking ingestion until lawyer sign-off.** Pros: simple state flag. Cons: blocks automated ingestion/horizon scanning and conflates storage integrity with legal judgment. **Rejected.**
- **B. Treat provider attestation or hash verification as equivalent to lawyer approval.** Pros: fewer review steps. Cons: violates human legal authority and misleads downstream drafting/advisory consumers. **Rejected.**
- **C. Separate Source, Integrity, and Legal Approval with scoped, attributable lawyer approval.** Pros: accurate epistemic/legal boundaries and safe ingestion separation. Cons: consumers must distinguish ingested/verified/approved states explicitly. **Accepted.**

**Trade-off accepted.** Downstream consumers and UI surfaces must preserve the distinction between recorded provenance, intact bytes, extracted candidate propositions, and lawyer-approved legal analysis.

**Consequences and constraints.** Neither `documents` artifact roles (`legal_source`), ingestion pipelines, nor provider attestations may set or imply lawyer legal approval. Detailed ingestion, verification, and review mechanisms belong in the owning feature specifications rather than a monolithic trust framework in `architecture.md`.

**Reopen only if.** A regulatory or domain constraint requires collapsing two of these three distinct properties into a single legal act.

---

## D-60 — Jurisdiction-neutral core legal features with pack-supplied legal rules

**Status:** Accepted — refines `D-12`, `D-13`, `D-19`.

**Final answer.** `statutes` and `case-law` core features must remain jurisdiction-neutral. Legislative conventions (enactment/commencement conventions, citation styles, amendment semantics) and judicial authority rules (court hierarchies, bench weight, `binding` classifications, and subsequent-treatment semantics) must be supplied through existing `jurisdiction.provider` and `court.adapter` packs rather than hardcoded into core features.

**Reasoning.** Whether a decision binds, how a dissent or plurality operates, how treatment categories affect authority, and how commencement or retrospective statutes take effect vary by jurisdiction and court system. Hardcoding one jurisdiction's hierarchy or a universal `binding` boolean into core features breaks multi-jurisdiction correctness.

**Alternatives and trade-offs.**

- **A. Hardcode universal hierarchy ranks, `binding` flags, and treatment effects in core.** Pros: simpler core logic. Cons: legally incorrect across jurisdictions and requires core edits per legal system. **Rejected.**
- **B. Supply jurisdiction/court rules via existing extension packs.** Pros: jurisdiction-neutral core and extensible legal semantics. Cons: core resolution depends on pack contracts and explicit missing-rule surfacing. **Accepted.**

**Trade-off accepted.** Core features store jurisdiction/court identifiers and source/treatment facts without inventing universal precedential outcomes when pack rules are absent.

**Consequences and constraints.** Precedence and treatment effects must be evaluated in a jurisdiction-aware manner using installed packs; unresolved or conflicting rules surface as explicit findings rather than silent defaults.

**Reopen only if.** A core invariant proves impossible to enforce without encoding a universal legal-system rule in the daemon core.

---

## D-61 — Cross-feature integration through public contracts, consumer-owned composition, and `documents` byte authority

**Status:** Accepted — refines `D-10`, `D-17`, `D-28`, `D-34`, `D-43`, `D-54`.

**Final answer.** Maintain strict single-writer ownership across document storage, legal knowledge, and downstream consumers:

- **`documents`** is the sole owner of source document bytes, immutable document versions, cryptographic hashes, document anchors and source locations, and document storage and retrieval. `statutes` and `case-law` reference stored documents through `documents.public` and must not duplicate document management or create circular identifier dependencies at registration time.
- **`statutes`** and **`case-law`** are independent writers with separate models, tables, migrations, and public contracts; neither directly accesses the other's persistence.
- **Consumer-owned composition** integrates legal sources via public contracts: FM-04 (`matters`/`context`) owns cross-source legal applicability; FM-05 (`context`) owns combined legal-context assembly; FM-07 (`documents`/`knowledge`) owns document processing and retrieval; FM-13 (`research`) owns research orchestration; FM-16 (`review-inbox`/operational workflows) owns source-change monitoring and operational workflows without duplicating `statutes` or `case-law` domain ownership; drafting and verification consume public contracts without accessing internals.

**Reasoning.** Independent domain ownership fails if every cross-cutting use case either merges writers or allows direct SQL across features. Public-contract composition keeps each writer small and testable while enabling unified context resolution, research, horizon scanning, and drafting.

**Alternatives and trade-offs.**

- **A. Allow `statutes`, `case-law`, `context`, or `FM-16` to query each other's tables directly.** Pros: direct SQL joins. Cons: violates Dune single-writer/isolation invariants and creates hidden coupling. **Rejected.**
- **B. Let `statutes` and `case-law` manage their own document bytes and versions.** Pros: self-contained legal storage. Cons: duplicates `documents` hashing, anchors, and immutability authority. **Rejected.**
- **C. `documents` owns bytes/hashes/anchors; `statutes` and `case-law` own legal records; consumers compose via public contracts.** Pros: clean ownership, non-circular registration, reusable integration. Cons: explicit public contracts required at boundaries. **Accepted.**

**Trade-off accepted.** Cross-feature queries go through typed public contracts and consumer composition rather than shared tables.

**Consequences and constraints.** FM-04, FM-05, FM-13, FM-16, and drafting features may not access `statutes`, `case-law`, or `documents` internals directly. Document registration in `documents` must remain independent of whether domain metadata in `statutes` or `case-law` is registered before or alongside the domain record.

**Reopen only if.** Performance or atomicity constraints demonstrably cannot be satisfied through public-contract composition and require an explicit architecture exception.

---

## D-62 — Owner-governed trust framework, scoped provider ingestion, delegated human review, and `documents` ingestion boundary

**Status:** Accepted — refines `D-10`, `D-20`, `D-28`, `D-59`, `D-61`.

**Final answer.**

1. **Six distinct trust/epistemic dimensions:** Keep source provenance, byte integrity, authenticity evidence, source status (official, reported, unofficial, user-supplied), human legal review, and legal applicability separate rather than collapsing them into a single `trust` enum.
2. **Owner controls the trust framework, not every routine update:** The workspace owner installs/routes extensions (`provider.route`), configures firm legal-source policy, and grants or revokes scoped ingestion grants (`statute.source` / `caseLaw.source` grants bounded by extension/provider identity, jurisdiction/court scope, permitted source kinds, approved hosts, and operations). Approved providers may ingest and update official material within their grant without an interactive owner click per item.
3. **Delegated human legal review:** Routine human operations (manual registration, metadata correction, proposition/ratio review, treatment recording) are controlled by explicit firm delegation policy (`delegation: "human_delegate"`) rather than blanket direct workspace-owner restriction.
4. **Agent boundaries:** Agents may search, read, and propose candidate registrations, citations, propositions, ratio/obiter classifications, or treatment relationships with source anchors under `agent_assignment` delegation, but cannot change trust policy/grants, certify authenticity, promote unverified material, or mark analysis as lawyer-verified.
5. **Documents ingestion boundary:** Keep public `document.register` restricted to direct `workspace_owner` authority for `legal_source` scope and keep all post-registration byte mutations denied (`documents.review_status = NULL`). Provide `DocumentService.registerLegalSourceDocument` on `documents/public.ts` accepting explicit host-validated `LegalSourceIngestionAuthorization` (`owner_or_delegated_human` or `trusted_provider_grant`), never an arbitrary provider-supplied `ActorContext`.

**Reasoning.** Blanket direct workspace-owner checks on every write block automated horizon scanning and delegated lawyer review, while weakening `document.register` would expose firm/legal-source scopes to arbitrary writes. Separating trust-policy governance (`workspace_owner`, `delegation: "none"`) from scoped execution (`delegation: "human_delegate"` / `"trusted_provider"`) preserves ultimate human authority without operational bottlenecks.

**Alternatives and trade-offs.**

- **A. Blanket direct workspace-owner restriction on all `statutes`/`case-law`/`legal_source` writes.** Pros: simple check. Cons: blocks automated official ingestion and delegated staff review. **Rejected.**
- **B. Remove owner check from `document.register`.** Pros: easy ingestion. Cons: weakens scope authorization boundary. **Rejected.**
- **C. Direct workspace-owner trust governance + scoped provider grants + delegated human review + scoped `documents.public` ingestion contract.** Pros: fine-grained authority without weakening `document.register`. Cons: explicit grant validation in `statutes`, `case-law`, and `documents`. **Accepted.**

**Trade-off accepted.** Requires explicit grant records and separate Authority/Delegation checks instead of a single boolean gate.

**Consequences and constraints.** No extension or agent can bypass provider grants or `documents` immutability; every ingestion, grant change, and review action is audited.

**Reopen only if.** An ingestion or review workflow proves unworkable without changing the `documents` capability boundary.

---

## D-63 — Pre-release schema transition for `legal_authorities` retirement

**Status:** Accepted — refines `D-58`.

**Final answer.** Because Maverick is pre-release with no existing user, seed, or test data requiring preservation in `legal_authorities`, retire `legal_authorities` cleanly (`DROP TABLE IF EXISTS legal_authorities`) and establish the new `statutes` and `case-law` schemas without record-by-record migration, backfill, archival tables, or compatibility views/layers. Preserve unrelated tables and seeds created by `0008_extensible_legal_domain.ts` (`matter_types`, `practice_areas`, `parties`, `matter_practice_areas`, `matter_legal_context`) and verify fresh database initialization and `PRAGMA foreign_key_check`.

**Reasoning.** Building backfill, archival tables, and compatibility views for an empty pre-release table adds dead complexity and risks carrying forward the retired generic `LegalAuthority` abstraction.

**Alternatives and trade-offs.**

- **A. Record-by-record backfill, archive table, and read-only compatibility view.** Pros: preserves legacy data if present. Cons: unnecessary pre-release complexity and compatibility debt. **Rejected.**
- **B. Clean schema drop of `legal_authorities` alongside fresh `statutes` and `case-law` schemas (keeping `0008`'s unrelated tables intact).** Pros: clean baseline, zero legacy debt, fresh DB init verified. Cons: assumes pre-release state without production `legal_authorities` rows. **Accepted.**

**Trade-off accepted.** Pre-release clean break; if any future released installation ever requires data migration, forward migrations must handle it explicitly.

**Consequences and constraints.** Do not edit or renumber historical migration `0008`; perform the drop cleanly in the FM-03.0 schema migration while keeping all unrelated `0008` tables and seeds intact.

**Reopen only if.** A released deployment constraint requires preserving existing `legal_authorities` rows before upgrading.

---

## D-64 — Separation of Ownership, Authority, and Delegation

**Status:** Accepted — refines `D-20`, `D-21`, `D-28`, and `D-62`.

**Final answer.** Do not use `ownerOnly` / `"owner-only"` as a general permission convention across Maverick. Every capability, service boundary, and policy rule separates three orthogonal concepts:

1. **Ownership:** Which Dune feature (and data scope such as `matter`, `personal`, `firm`, or `legal_source`) owns the durable state and lifecycle (`D-04`, `D-28`). Ownership governs persistence and public contracts, not runtime executor identity.
2. **Authority (`authority`):** Who is entitled to hold or make the decision (`public` | `authenticated_actor` | `matter_authority` | `workspace_owner`).
   - `workspace_owner` is reserved for ultimate firm governance, identity/staff management, trust/extension/provider configuration, approval decisions/revocations, taxonomy/custom-field schema definitions, and personal-scope governance.
   - `matter_authority` covers formal matter/legal product decisions (e.g., `document.approve`, `verification.decide`, `reviewTable.approve`, `matter.assign`, `matter.unassign`, `matter.close`, `matter.archive`, `matter.setLegalContext`).
   - `authenticated_actor` covers operational reads, drafting, extraction, analysis, proposals, and evidence submission within matter/scope boundaries.
   - `public` covers unauthenticated bootstrap and public discovery metadata (`actorRequired: false`).
3. **Delegation (`delegation`):** Who is permitted to execute an operation on behalf of an authority (`none` | `human_delegate` | `trusted_provider` | `agent_assignment` | `agent_with_approval`).
   - `none`: non-delegable; must be executed directly by the holding authority.
   - `human_delegate`: delegable by the authority to an authorized human staff delegate under explicit firm/matter/review delegation grants (`statutes`/`case-law` human review, delegated matter/legal actions); falls back to direct authority when no delegation grant is active.
   - `trusted_provider`: delegable to an owner-routed/granted extension provider strictly within provider grant scope (e.g., `statutes`/`case-law` ingestion via `DocumentService.registerLegalSourceDocument`).
   - `agent_assignment`: delegable to an agent worker operating under a host-issued `TrustedAssignmentContext` (capability allowlist, matter isolation, and policy evaluation) so agents perform substantial legal work—research, drafting, working edits, review-table authoring, evidence assembly, proposals, and workflows—rather than only passive suggestions.
   - `agent_with_approval`: delegable to an agent or automation when bound to a hash-bound human `Approval`.

**Reasoning.** Conflating Ownership, Authority, and Delegation behind a boolean `ownerOnly` convention either makes the workspace owner an operational bottleneck for routine legal work or forces ad-hoc workarounds around overly blunt permission flags. Separating what entity owns the state, who holds final decision authority, and how execution is delegated enables autonomous agent legal work and delegated human review while preserving ultimate owner governance.

**Alternatives and trade-offs.**

- **A. Retain `permissions.ownerOnly: boolean` as the primary capability contract permission flag.** Pros: simple binary gate. Cons: conflates ultimate owner governance, matter-level human decisions, delegated human review, and substantial agent execution. **Rejected.**
- **B. Allow unconstrained agent execution on decision-authority capabilities.** Pros: maximum autonomy. Cons: violates human legal authority and approval invariants (`D-10`, `D-28`). **Rejected.**
- **C. Explicit `authority` + `delegation` alongside structural feature `ownership`.** Pros: expresses direct governance, delegated human legal work, scoped provider ingestion, and substantial agent execution cleanly without owner bottlenecks. **Accepted.**

**Trade-off accepted.** Replaces a single `ownerOnly` boolean across `CapabilityContract`, parity checks, docs, and authorization helpers with explicit `authority` and `delegation` fields.

**Consequences and constraints.** All `CapabilityPermissions` declarations, `Authorization` guards, `PolicyService` checks, parity rules, MCP safe-tool filters, and FM specs must express Ownership, Authority, and Delegation explicitly instead of defaulting to `ownerOnly`. When `authority` is `matter_authority` or `workspace_owner` with `delegation: "human_delegate"`, direct calls without an active delegation context continue to require the holding authority (`actor.role === "owner" && actor.performerKind === "human"`) unless a host-verified delegation grant is presented.

**Amended (2026-12-08 — `D-65`).** The `human_delegate` grant referenced above is now specified: per-matter `matter_assignments.authority_level` and the global `users.legal_source_reviewer` flag. A *matter-bound* approval is decided or revoked by that matter's authority holder, not by the workspace owner exclusively; firm-level and non-matter-bound governance approvals remain workspace-owner only, with `delegation: "none"`.

**Reopen only if.** A future multi-firm or multi-partner role hierarchy requires additional authority levels beyond `public`, `authenticated_actor`, `matter_authority`, and `workspace_owner`.

---

## D-65 — Kernel-verified delegation grants, durable execution state, and resolver-direction correction

**Status:** Accepted — refines `D-29`, `D-34`, `D-42`, `D-64`. Resolves Prompt 1 findings `G-01`, `G-08`, `G-10`, `G-11` at the architecture level.

**Final answer.**

1. **Delegation grants are host-resolved, not caller-asserted.** `human_delegate` resolves through `matter_assignments.authority_level` (`contributor` | `matter_authority`, owner-promoted) for matter-scoped decisions and through `users.legal_source_reviewer` (owner-toggled) for global legal-source review. `trusted_provider` resolves through an owner-routed provider grant bounded by provider identity, jurisdiction/court scope, permitted source kinds, approved hosts, and operations. No capability handler, service, or public contract accepts a boolean, role string, or grant identifier from a caller as proof of delegation.
2. **`ApprovalService.decideApproval` follows the same grant model.** A staff member holding `matter_authority` on a matter may decide that matter's approvals. Workspace-owner-only decisions stay `workspace_owner` + `none`.
3. **`D-42` is clarified, not reversed.** The abstraction removed is the legacy inverted `LegalContextResolver` facade that delegated to `ContextAssembler`. The real resolver in `D-34` is retained and is consumed *by* the assembler.
4. **Durable execution state is persisted.** `jobs` and worker run tracking keep their authoritative state in SQLite; in-memory maps are caches. Terminal-state persistence failures are surfaced, and restart recovery reconciles persisted state.
5. **Delegation is a persisted parent/child graph with enforced limits.** Depth, fan-out, turn/token/wall-clock budgets are enforced at child creation; cancellation cascades to children; orphaned children are cancelled with partial results recorded as partial.
6. **`JobService` does not hold work closures as the record.** A job definition/handler is registered and its invocation state persisted, so a restart can resume or fail explicitly rather than silently forgetting work.

**Reasoning.** `D-64` separated ownership, authority, and delegation, but the baseline kernel never resolved a delegation grant. Every `human_delegate` capability therefore collapsed to owner-only or relied on ad-hoc string checks, while `PolicyService` and `JobService` retained fail-open and volatile-state behavior. These are implementation defects, but they needed an explicit architecture statement because three of them (`human_delegate`, durable runs, resolver direction) had competing readings in the documents.

**Alternatives and trade-offs.**

- **A. Add a general `delegation_grants` table with per-capability ACLs.** Pros: maximally expressive. Cons: new authority table, per-capability grant rows, and a second permission matrix alongside `authority`/`delegation`. **Rejected** — `D-64` Variant C1 (per-matter `authority_level` + `users.legal_source_reviewer`) covers the approved scope with no new tables.
- **B. Treat a caller-supplied `policyGrantId` as sufficient delegation.** Pros: least code change. Cons: any caller can assert a grant; defeats `D-64`. **Rejected.**
- **C. Keep the resolver as a thin facade over the assembler.** Pros: no migration. Cons: inverted dependency, resolver cannot be used by procedures/workflows without prompt baggage, `D-34` becomes false. **Rejected.**
- **D. Adopt `effect/workflow` for durability.** Pros: library engine. Cons: only `layerMemory` ships out of the box, marked `@stability unstable`, and the durable engine requires cluster sharding and message storage; `Workflow.make` replays compiled TypeScript rather than declarative pack data. **Rejected** (see §12.4.2 and the audit's Part E).

**Trade-off accepted.** Two small schema additions (`matter_assignments.authority_level`, `users.legal_source_reviewer`) plus persisted delegation edges, instead of a general grant system or caller-trusted strings.

**Evidence.** `src/services/Authorization.ts` (`requireCapabilityAuthority` omits `delegatedHuman`), `src/services/ApprovalService.ts:302` (`actor.role !== "owner"`), `src/services/PolicyService.ts:229-244` (allow without assignment), `src/features/jobs/service.ts` (`activeFibers`), `packages/maverick-runtime/src/control-server.ts` (in-memory run `Map`), `src/features/context/LegalContextResolver.ts` (calls `ContextAssembler.assemble`), `src/features/context/service.ts` (`[0]` truncation, hardcoded `purpose: "general"`), `src/db/migrations/0002_clients_matters_assignments.ts`, `0001_workspace_and_staff.ts`.

**Consequences.** `D-64` becomes executable rather than declarative; `constrainedCapabilityHandler`-style fixes and the architecture agree; `FM-03.0` can rely on `human_delegate` review; `FM-09.0`/`FM-12.0` build one SQLite state machine instead of wrapping `effect/workflow`.

**Reopen only if.** A delegation requirement appears that cannot be expressed as per-matter `authority_level`, the global `legal_source_reviewer` flag, or a bounded provider grant; or SQLite-backed recovery demonstrably cannot meet a required durability guarantee.

---

## D-66 — Desktop frontend boundaries, feature UI ownership, and UI delivery milestones

**Status:** Accepted — refines `D-36`, `D-39`, `D-43`, `D-44`, and `D-63`. Resolves Prompt 1 finding `G-12` at the architecture level.

**Final answer.**

1. **Process boundaries are fixed as in §24.1.** Renderer is presentation only; preload is a narrow typed bridge; Electron main is lifecycle/native/daemon supervision; the daemon is the single backend authority; the runtime owns agent execution; extension providers own nothing but provider contracts.
2. **Shell vs feature UI ownership is explicit (§24.3).** The shell owns layout, navigation composition, the Agent Workspace container, the Context Workspace container, one tab manager, panel resizing, Focused Work Mode, and the shared design system. Features own screens, components, data loading through capability contracts, local presentation state, generative UI components, and UI acceptance.
3. **The target workspace is planned, not implemented.** Three areas (collapsible Global Navigation, Agent Workspace, Context Workspace) with one tab manager and two scopes (persistent global tabs, matter-scoped tabs with stable `matter:{matterId}:*` ids), Focused Work Mode, embedded editor/browser as tabs, and a separate Home dashboard (§24.3).
4. **Milestones follow the feature map, not a parallel UI roadmap (§24.4).** Architecture/governance now; backend FMs with minimal usable UI; UX design and validation gates; a shared UI foundation proven with `FM-11.0` Review Inbox or a designated equivalent; then feature-owned UI for every applicable FM. There is no post-hoc all-features UI phase.
5. **Reuse the existing stack.** React, Tailwind, Radix, selective shadcn/ui, `react-resizable-panels`, `packages/client-framework`. No Zustand, no second state/component architecture, no arbitrary agent-generated React, no A2UI/MCP Apps at this stage.

**Reasoning.** The baseline desktop is a usable prototype with no written boundary between shell and features, no stated relationship between UI work and the 35-item feature map, and no authoritative description of the intended workspace. Without that, feature UI drifts into shared roots, and UI work is repeatedly re-planned as a competing milestone set.

**Alternatives and trade-offs.**

- **A. Leave UI architecture implicit and let each feature invent layout.** Pros: no upfront decision. Cons: shared-root branching, duplicated shells, no coherent navigation. **Rejected.**
- **B. Define a fixed visual specification now for all screens.** Pros: apparent certainty. Cons: premature design without legal-workflow validation, and it would describe unimplemented UI as decided. **Rejected.**
- **C. Document boundaries, ownership, the planned target, and milestone framing now, and defer visual specification to UX gates.** Pros: stable boundaries, honest current/planned split, design work sequenced against real features. **Cons:** the planned target may change at UX gates. **Accepted.**
- **D. Adopt Zustand plus CopilotKit now.** Pros: familiar libraries. Cons: second state authority and a second agent-interaction path without a demonstrated need. **Rejected.**

**Trade-off accepted.** The target layout is described but not built, and UX gates may refine it; in exchange, no feature is blocked on final visual design and no shell work pretends to be done.

**Evidence.** `apps/desktop/src/shell/AppShell.tsx` (chat-only center + `RightPane`), `apps/desktop/src/shell/GlobalRail.tsx`, `apps/desktop/src/shell/RightPane.tsx`, `apps/desktop/src/generated/desktop-features.generated.ts` (duplicate `overview`/`settings` ids), `apps/desktop/src/features/browser/BrowserWorkbenchTab.tsx` (raw `<iframe>`), `apps/desktop/electron/main.ts` (`mvryks:browser:fetchUrlBytes`), `apps/desktop/package.json` (no Zustand/CopilotKit), `packages/client-framework/src/contributions.ts`, `packages/client-framework/src/store.ts`.

**Consequences.** Feature UI work is required inside each applicable FM; shell work is centralized; renderer/main boundaries are checkable; the Matter Context Selector and two-scope tab manager become shared-foundation deliverables rather than per-feature inventions.

**Reopen only if.** A UX gate produces evidence that the three-area model, the two-scope tab manager, or the shell/feature split cannot support real legal workflows, or a demonstrated requirement justifies an additional frontend state/component library.

---

## D-67 — Rejected and deferred Prompt 1 recommendations

**Status:** Accepted — records the disposition of recommendations that were audited but not adopted.

**Final answer.**

1. **Rejected — a generic `delegation_grants` table and per-capability ACL matrix (`G-01` Variant without C1).** Covered by `D-65` Variant C1 instead; a second permission matrix alongside `authority`/`delegation` contradicts `D-64`.
2. **Rejected — adopting `effect/workflow` / `ClusterWorkflowEngine` for `FM-09.0`.** Only the unstable in-memory engine ships standalone, the durable engine requires cluster sharding/message storage, and replay of compiled generators does not fit declarative pack/procedure definitions (`D-27`, `D-65`).
3. **Rejected — treating a caller-supplied `policyGrantId` as delegation proof.** Caller-asserted grants bypass authority (`D-64`, `D-65`).
4. **Rejected — converting `legal_authorities` with backfill, archive table, or compatibility views.** `D-63` already establishes a clean pre-release drop.
5. **Rejected — reintroducing "signed" or "attested" legal content states.** `D-59` already separates Source, Integrity, and Legal Approval; ambiguous trust vocabulary stays retired.
6. **Rejected — a second resolver or a merged resolver/assembler service.** `D-34` and `D-65` keep the resolver independent and consumed by the assembler.
7. **Rejected — a mandatory workflow for every Pi interaction.** Ad hoc assignment-bound work is a first-class form (§12.4.1).
8. **Rejected — prescribing a visual workflow builder.** Definition editing through capability contracts is sufficient; a builder would be a UI decision under `D-66`.
9. **Rejected — adopting Zustand, CopilotKit runtime, A2UI, or MCP Apps now.** No demonstrated requirement; each would add a second state or agent path (`D-66`, §21).
10. **Deferred — `check:sql-owners`, `check:policy`, `check:comments`, `check:timers`, `check:hooks`.** They are declared target checks (§18.7). `check:features` remains import-based until `check:sql-owners` lands.
11. **Deferred — hardening `agent.*` session/run permissions (`G-03`) and the `R = AppServices` refactor (`G-05`).** Accepted as defects with an owner stage, not architectural changes.
12. **Deferred — `FM-14.0` reclassification.** Corrected from `Architectural conflict` to `Requires extension` because `FM-02.0` already removed the blocking schema assumption.

**Reasoning.** An audit produces more recommendations than approvals. Recording the rejected and deferred items prevents a later session from "rediscovering" a rejected option as if it were approved, and keeps the accepted scope auditable.

**Alternatives and trade-offs.** The alternative — silently omitting rejected items — makes the decision record look unanimous and lets a rejected idea return as an unapproved change.

**Trade-off accepted.** A longer decision record in exchange for explicit intent.

**Evidence.** Prompt 1 findings in `history/prompt-1-audit-report.md` (Parts B, E, F); `repos/effect/packages/effect/src/workflow/WorkflowEngine.ts` and `cluster/ClusterWorkflowEngine.ts` (`@stability unstable`, cluster layer requirement); `package.json` dependency graph; `docs/architecture/feature-map.source.json` (`FM-14.0` readiness).

**Consequences.** Rejected options stay rejected unless the reopen condition of the relevant decision is met; deferred defects remain visible in §24.4.

**Reopen only if.** A rejected item's underlying constraint changes (for example, `effect/workflow` ships a stable standalone durable engine that accepts declarative definitions), in which case reopen the specific decision named above rather than this record as a whole.

---

---

# Decision Consistency Rules

These decisions are mutually consistent:

- One authority core (D-01, D-02, D-28) and one capability contract (D-20, D-39).
- One registry (D-05, D-06) and one provider vocabulary (D-12–D-14, D-17).
- One document byte authority (D-10, D-38) and one editor-session layer (D-37, D-38).
- One workflow engine (D-27) and procedures as locked definitions (D-23, D-27).
- One agent runtime (D-03, D-23, D-36) and delegation for context isolation (D-23, D-30, D-35).
- Conversation is not authority (D-31–D-33); memory is typed/provenance-bound (D-11, D-31).
- Legal content follows Source, Integrity, and Legal Approval across independent `statutes` and `case-law` features with owner-governed provider grants and delegated human review (`D-12`–`D-19`, `D-58`–`D-63`); personal/firm libraries are non-binding (`D-15`, `D-16`).
- Human authority and explicit delegation govern approval, verification, legal context, and substantial agent/staff execution (`D-08`, `D-10`, `D-19`, `D-28`, `D-45`, `D-64`).
- Replaceability applies to implementations, not authority (D-03, D-06, D-37, D-42).
- Feature handlers declare their own requirements; `AppServices` is composition-root only (D-46).
- Feature DTOs and schemas belong to their feature; central schemas are shared envelopes (D-47).
- Contact identity, user identity, taxonomy, extension records, and context configuration each have one owner (D-49–D-53).
- Cross-feature read models are explicit projections, not hidden SQL (D-54).
- Effect may be used in client adapters, but no Effect type crosses the wire or renderer (D-55).
- Feature-platform completion precedes treating the archived baseline as historical (D-56).
- Central files are split only where ownership is mixed (D-57).
- Delegation is host-resolved and durable execution state is persisted; the legal-context resolver is independent and consumed by the assembler (D-34, D-65).
- Desktop process boundaries, shell/feature UI ownership, and UI delivery milestones are stated once; the planned workspace is not described as implemented (D-36, D-43, D-66).
- Rejected and deferred audit recommendations stay rejected or deferred with reasons (D-67).

Any proposal that adds a second registry, workflow engine, agent runtime, SQLite owner, document byte authority, or hardcoded legal taxonomy contradicts these decisions and requires an approved exception under [`exceptions.md`](exceptions.md).
