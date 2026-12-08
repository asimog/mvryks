# Maverick Feature Map

**Status:** Normative for execution order, ownership index, readiness, prerequisites, surfaces, and verification.
**Architecture:** [`architecture.md`](architecture.md) — the only architecture authority.
**Machine index:** [`feature-map.json`](feature-map.json).
**Spec packs:** [`../specs/`](../specs/) — one self-contained pack per FM item, written when the item is next to implement.
**Decisions (required for cited IDs):** [`decisions.md`](decisions.md) · **History (optional):** [`history/exploration-report.md`](history/exploration-report.md)

> Execute in order. Do not start an item until its prerequisites are complete and its spec pack exists. Every item ends with `npm run check` green and the relevant E2E or contract test passing. The architecture owns invariants and contracts; this map owns order and ownership index; the spec pack owns implementation detail; the decision record owns reasoning for cited decisions; history owns evidence.

## 0. Using This Map

**Readiness labels (exactly five):** `Implemented` · `Partially implemented` · `Architecture supported` · `Requires extension` · `Architectural conflict`.

`Implemented` includes implemented-with-defect items (`FM-00.1`, `FM-00.2`); the card verification is the correction, not a claim that the baseline is green. `Architectural conflict` means a current schema blocks the feature until the named prerequisite lands; the label remains valid but no item currently uses it (`FM-14.0` was reclassified to `Requires extension` once `FM-02.0` removed the `matter_id NOT NULL` assumption).

**Status labels (three):** `current` (exists in the repository, with or without defects) · `target` (planned, not yet complete) · `deferred` (planned after the first release).

Ordering rules:

1. Hardening before feature work.
2. Platform before migration of the remaining 127 capabilities.
3. Document/knowledge scope before personal, firm, and legal-source libraries.
4. Statutes and case law before procedures and intelligence.
5. Context before drafting intelligence.
6. Workflow engine before procedures and intelligence workflows.
7. Delegation after retrieval and skills.
8. Review Inbox after the sources it projects.
9. No shared-root edits: a new capability is a feature folder plus the generator.
10. Every item ends green.

**UI delivery.** UI work is part of each applicable item, not a separate item or a single later phase. Architecture/UI governance is current; backend items build only the minimal usable UI they need; UX design and validation gates precede the shared UI foundation; the shared foundation (shell, global navigation, Agent Workspace, unified Context Workspace with two-scope tabs, Matter Context Selector, Focused Work Mode) is delivered with `FM-11.0` Review Inbox or a decision-designated equivalent; every applicable item after that ships its own feature UI. This map does not add UI milestone numbers; see [architecture §24](architecture.md#24-desktop-frontend-architecture-and-ui-delivery) and `D-66`.

Spec link convention: every card links to `../specs/FM-XX.Y.md`. A missing spec file means the item is not ready to implement; author the pack first. Sub-spec sections (for example `FM-17.1`) live inside the parent spec file.

<!-- BEGIN GENERATED FEATURE MAP -->

## 1. Sequence Summary

| # | FM | Name | Tier | Readiness | Status | Prerequisites |
|---|---|---|---|---|---|---|
| 1 | FM-00.1 | Authority hardening | Foundational correction | Implemented | current | none |
| 2 | FM-00.2 | Integrity hardening | Foundational correction | Implemented | current | FM-00.1 |
| 3 | FM-00.3 | Extension provider correctness | Foundational correction | Implemented | current | FM-00.1, FM-00.2 |
| 4 | FM-00.4 | Thread binding, case manager, approval coordinator | Foundational correction | Implemented | current | FM-00.1, FM-00.2 |
| 5 | FM-01.1 | Feature platform, generator, feature map, generated UI | Slice 7A | Implemented | current | FM-00.1, FM-00.2, FM-00.3, FM-00.4 |
| 6 | FM-01.2 | Migrate remaining capabilities into features | Slice 7B | Implemented | current | FM-01.1 |
| 7 | FM-01.3 | Retire duplicate composition and surfaces | Slice 7C | Implemented | current | FM-01.2 |
| 8 | FM-02.0 | Document/knowledge scope and artifact roles | Legal foundation | Implemented | current | FM-01.2 |
| 9 | FM-03.0 | Statutes and case law | Legal foundation | Requires extension | target | FM-02.0 |
| 10 | FM-04.0 | Proceedings and legal-context resolution | Legal foundation | Requires extension | target | FM-02.0, FM-03.0 |
| 11 | FM-05.0 | Context assembler and CitationRef bundle | Context foundation | Requires extension | target | FM-03.0, FM-04.0 |
| 12 | FM-06.0 | Structured memory completion | Context foundation | Partially implemented | target | FM-05.0 |
| 13 | FM-07.0 | Document processing, OCR, knowledge retrieval | Knowledge foundation | Partially implemented | target | FM-02.0, FM-05.0 |
| 14 | FM-08.0 | Skills catalogue and extension skill roots | Extension foundation | Partially implemented | target | FM-01.1 |
| 15 | FM-09.0 | Workflow engine | Orchestration foundation | Requires extension | target | FM-01.2, FM-08.0 |
| 16 | FM-10.0 | Procedures and presentation profiles | Legal orchestration | Requires extension | target | FM-03.0, FM-04.0, FM-09.0 |
| 17 | FM-11.0 | Review Inbox | Workbench | Requires extension | target | FM-00.4, FM-09.0 |
| 18 | FM-12.0 | Agent delegation and durable jobs | Intelligence | Requires extension | target | FM-07.0, FM-08.0, FM-09.0 |
| 19 | FM-13.0 | Research providers and connectors | Knowledge | Requires extension | target | FM-03.0, FM-05.0 |
| 20 | FM-14.0 | Personal library | Knowledge | Requires extension | target | FM-02.0, FM-07.0 |
| 21 | FM-15.0 | Firm library | Knowledge | Requires extension | target | FM-02.0, FM-07.0 |
| 22 | FM-16.0 | Horizon scanning | Legal knowledge | Requires extension | target | FM-03.0, FM-11.0 |
| 23 | FM-17.0 | Matter, procedural, and drafting intelligence workflows | Intelligence | Requires extension | target | FM-05.0, FM-06.0, FM-07.0, FM-08.0, FM-09.0, FM-10.0, FM-11.0, FM-12.0 |
| 24 | FM-17.4 | Contract intelligence workflow | Intelligence | Requires extension | target | FM-10.0, FM-17.0 |
| 25 | FM-18.0 | Review Tables v2 | Workbench | Partially implemented | target | FM-07.0, FM-12.0 |
| 26 | FM-19.0 | Dynamic editor adapter registry and external editors | Extensibility | Partially implemented | target | FM-01.1, FM-02.0 |
| 27 | FM-20.0 | Intake, conflict check, routing | Workbench | Architecture supported | target | FM-02.0, FM-09.0, FM-11.0 |
| 28 | FM-21.0 | Browser capture and authority ingestion | Knowledge | Partially implemented | target | FM-02.0, FM-05.0 |
| 29 | FM-22.0 | MCP/CLI/tool-loadout completion | Surfaces | Partially implemented | target | FM-01.2 |
| 30 | FM-23.0 | Evals | Quality | Requires extension | deferred | FM-17.0, FM-17.4 |
| 31 | FM-24.0 | Packaging and installer | Release | Requires extension | deferred | FM-23.0 |
| 32 | FM-25.0 | LAN/SMB multi-PC acceptance | Release | Requires extension | deferred | FM-24.0 |
| 33 | FM-26.0 | External office editors/add-ins | Extensibility | Requires extension | deferred | FM-19.0 |
| 34 | FM-27.0 | Release/CI gate | Release | Requires extension | target | FM-24.0, FM-25.0, FM-26.0 |
| 35 | FM-28.0 | Shared Spaces and Collaboration | Deferred integration | Requires extension | deferred | FM-02.0, FM-11.0, FM-15.0 |

# Foundational Corrections

## FM-00.1 — Authority hardening

**Sequence:** 1 · **Tier:** Foundational correction · **Readiness:** Implemented · **Status:** current
**Prerequisites:** None
**Owner:** matters, review-tables, documents
**Public contract:** matter.setLegalContext (matter_authority + human_delegate); matter.proposeLegalContext (agent proposal); reviewTable.create/updateRow status rules; editor.open read-only enforcement
**State ownership:** matters owns legal context; review-tables owns rows and status; documents owns document lifecycle; editor owns sessions only
**Surfaces:** CLI, MCP, desktop, agent denial paths
**Verification:** agent legal-context write denied; human owner legal-context write succeeds and audits; agent review-row acceptance denied; approved document opens read-only without approval; human staff with matter access may accept/reject rows; npm run check green
**Decisions:** D-10, D-20, D-28, D-45, D-65, D-66, D-46, D-47
**Architecture:** [§2 invariants](architecture.md#2-invariants) · [§71 capability](architecture.md#71-capability) · [§102 document](architecture.md#102-document) · [§104 review tables](architecture.md#104-review-tables) · [§14 documents and editor](architecture.md#14-documents-and-editor) · [§16 security and authority](architecture.md#16-security-and-authority) · [§18 dune enforcement](architecture.md#18-dune-enforcement)
**Spec:** [FM-00.1](../specs/FM-00.1.md)
**Intent:** Close the three authority inversions before any other feature work.
**Harvey signal:** Agents / Facts & Chronologies - human authority over legal classification and fact acceptance.

## FM-00.2 — Integrity hardening

**Sequence:** 2 · **Tier:** Foundational correction · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-00.1
**Owner:** documents, review-tables, knowledge
**Public contract:** document.applyMerge with pinned source version/hash; reviewTable.create atomic; knowledge.status actor-scoped; context.assemble input without authoritative caller legal fields
**State ownership:** documents owns merge records and versions; review-tables owns table and rows atomically; knowledge owns index and status
**Surfaces:** tests, CLI, MCP, desktop
**Verification:** pinned merge applies v1 bytes after source advances; drift fails FileConflict; staff status count excludes unassigned matters; integration tests and npm run check green
**Decisions:** D-10, D-16, D-28, D-38, D-41, D-45, D-54
**Architecture:** [§2 invariants](architecture.md#2-invariants) · [§102 document](architecture.md#102-document) · [§104 review tables](architecture.md#104-review-tables) · [§132 knowledgeretrieval](architecture.md#132-knowledgeretrieval) · [§16 security and authority](architecture.md#16-security-and-authority) · [§17 persistence and migrations](architecture.md#17-persistence-and-migrations)
**Spec:** [FM-00.2](../specs/FM-00.2.md)
**Intent:** Make merge, table creation, and knowledge counts reproducible before scope migration.
**Harvey signal:** Vault / Review Tables - reproducible artifacts instead of opaque latest-write behavior.

## FM-00.3 — Extension provider correctness

**Sequence:** 3 · **Tier:** Foundational correction · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-00.1, FM-00.2
**Owner:** extensions, practice
**Public contract:** provider.list and provider.route (workspace_owner authority, delegation none); canonical provider keys (statute.source and caseLaw.source replace legal.source); ExtensionRegistryService.selectProvider; install materializes manifest.provides
**State ownership:** extensions owns registry and extension records; practice owns provider routing
**Surfaces:** CLI, MCP, desktop, owner route
**Verification:** india-legal court.adapter and citation.resolver selectable after install; knowledge-rag knowledge.retrieval selectable; plugin editor route fails cleanly without a runtime adapter; practice plan recognizes a new jurisdiction from manifest metadata; check:contracts and check:generated green
**Decisions:** D-04, D-05, D-06, D-12, D-13, D-14, D-45, D-52
**Architecture:** [§8 extension model](architecture.md#8-extension-model) · [§94 consumers](architecture.md#94-consumers) · [§129 target capability catalogue for new features](architecture.md#129-target-capability-catalogue-for-new-features) · [§18 dune enforcement](architecture.md#18-dune-enforcement)
**Spec:** [FM-00.3](../specs/FM-00.3.md)
**Intent:** Make installed providers real before the feature platform exposes them.
**Harvey signal:** Ecosystem / Knowledge - open provider routing instead of closed vendor integrations.

## FM-00.4 — Thread binding, case manager, approval coordinator

**Sequence:** 4 · **Tier:** Foundational correction · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-00.1, FM-00.2
**Owner:** threads, workspace-sessions, agents, ApprovalService, Server.ts, desktop session.ts
**Public contract:** thread.*; matter.caseManager; agent.start/run with threadId
**State ownership:** threads owns threads and matter_case_manager; workspace-sessions owns activeThreadId; agents owns sessions and runs; kernel owns approvals and interrupts
**Surfaces:** desktop, agent
**Verification:** matter opens with a case-manager thread; chat stays on thread:<threadId> across reload; agent resume after approval returns to same thread/session; approval interrupt/resume restart recovery passes with coordinator; npm run check and thread E2E green
**Decisions:** D-29, D-32, D-36, D-39, D-43, D-45
**Architecture:** [§31 processes](architecture.md#31-processes) · [§74 approval](architecture.md#74-approval) · [§106 threads](architecture.md#106-threads) · [§121 agent](architecture.md#121-agent) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-00.4](../specs/FM-00.4.md)
**Intent:** Bind conversation to durable matter continuity and move interrupt orchestration out of transport.
**Harvey signal:** Memory / Agents - durable matter continuity without making chat transcript authoritative.

# Slice 7

## FM-01.1 — Feature platform, generator, feature map, generated UI

**Sequence:** 5 · **Tier:** Slice 7A · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-00.1, FM-00.2, FM-00.3, FM-00.4
**Owner:** tools/generate-capabilities.mjs, tools/check-features.mjs, tools/check-renderer.mjs, src/features/*, apps/desktop/src/features/*, packages/client-framework
**Public contract:** feature manifest for desktop contributions; generated commands.ts and contribution registry; generated feature map; test:e2e harness
**State ownership:** composition only; no feature state
**Surfaces:** desktop shell, generated CLI/MCP/desktop projections
**Verification:** synthetic procedures feature adds CLI/MCP/desktop/feature-map without shared-root edits; check:features catches cross-feature internal import and missing anatomy; test:e2e boots and screenshots; npm run check green
**Decisions:** D-20, D-39, D-40, D-44, D-46, D-47, D-56, D-57
**Architecture:** [§6 feature conventions](architecture.md#6-feature-conventions) · [§187 checks](architecture.md#187-checks) · [§188 generated desktop composition](architecture.md#188-generated-desktop-composition) · [§19 testing strategy](architecture.md#19-testing-strategy)
**Spec:** [FM-01.1](../specs/FM-01.1.md)
**Intent:** Make a new feature additive: folder plus generator, never a shared-root branch.
**Harvey signal:** Ecosystem / developer simplicity - coding agents add isolated features safely.

## FM-01.2 — Migrate remaining capabilities into features

**Sequence:** 6 · **Tier:** Slice 7B · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-01.1
**Owner:** src/features/*
**Public contract:** preserve all 187 capability names, schemas, permissions, aliases, MCP exposure; each feature exposes public.ts
**State ownership:** migrate 129 legacy capabilities from 22 files into owning features; no feature imports another feature internal
**Surfaces:** all surfaces unchanged
**Verification:** contract fingerprint unchanged; src/capabilities/domains empty; check:features covers every feature; npm run check green
**Decisions:** D-01, D-20, D-28, D-46, D-47, D-49, D-50, D-51, D-52, D-53, D-54, D-56, D-57
**Architecture:** [§4 dune doctrine](architecture.md#4-dune-doctrine) · [§5 ownership map](architecture.md#5-ownership-map) · [§6 feature conventions](architecture.md#6-feature-conventions) · [§71 capability](architecture.md#71-capability) · [§1010 actors workspace taxonomy extension records](architecture.md#1010-actors-workspace-taxonomy-extension-records) · [§18 dune enforcement](architecture.md#18-dune-enforcement)
**Spec:** [FM-01.2](../specs/FM-01.2.md)
**Intent:** Finish the half-migration so ownership is structural.
**Harvey signal:** Overview / Spaces - one coherent workspace ownership model.

## FM-01.3 — Retire duplicate composition and surfaces

**Sequence:** 7 · **Tier:** Slice 7C · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-01.2
**Owner:** src/service/Server.ts, src/cli, src/transport, desktop client, documents, agents
**Public contract:** one typed MvryksApi plus /events; remove legacy /capability and /agent/* aliases; preserve matter.* capability names after FileBroker fold; split MaverickSupervisor into process manager, session coordinator, credential bridge
**State ownership:** composition and transport only; documents owns file-broker behavior; agents and runtime own supervision
**Surfaces:** CLI, MCP, desktop one API
**Verification:** no duplicate route in Server.ts; FileBroker capability behavior unchanged; supervisor restart/reconnect tests pass; npm run check green
**Decisions:** D-37, D-38, D-39, D-40, D-41, D-42, D-55, D-57
**Architecture:** [§33 dependency direction](architecture.md#33-dependency-direction) · [§6 feature conventions](architecture.md#6-feature-conventions) · [§14 documents and editor](architecture.md#14-documents-and-editor) · [§18 dune enforcement](architecture.md#18-dune-enforcement)
**Spec:** [FM-01.3](../specs/FM-01.3.md)
**Intent:** Delete duplicate authority paths instead of leaving both alive.
**Harvey signal:** Overview - one transparent surface instead of duplicated APIs.

# Legal and Scope Foundations

## FM-02.0 — Document/knowledge scope and artifact roles

**Sequence:** 8 · **Tier:** Legal foundation · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-01.2
**Owner:** documents, knowledge, review-tables, matters
**Public contract:** document.* scoped operations; DocumentService.registerLegalSourceDocument (trusted core ingestion); knowledge.* scoped operations; reviewTable.* scoped operations
**State ownership:** documents owns scope, bytes, versions (reviewStatus = null for legal_source); knowledge index mirrors scope; review-tables scope matter or firm; verification remains matter-only; approvals matter optional
**Surfaces:** UI, CLI, MCP, agent read
**Verification:** personal document register/read/search (workspace_owner authority, delegation none); firm document readable by staff, not cross-firm; legal source readable, byte-immutable, reviewStatus null, and supports scoped trusted ingestion; existing matter rows migrate; no cross-scope query; npm run check green
**Decisions:** D-10, D-15, D-16, D-28, D-43, D-54, D-59, D-62
**Architecture:** [§102 document](architecture.md#102-document) · [§103 scope rules](architecture.md#103-scope-rules) · [§104 review tables](architecture.md#104-review-tables) · [§16 security and authority](architecture.md#16-security-and-authority) · [§17 persistence and migrations](architecture.md#17-persistence-and-migrations)
**Spec:** [FM-02.0](../specs/FM-02.0.md)
**Intent:** Remove the matter_id NOT NULL assumption blocking personal, firm, and legal-source libraries.
**Harvey signal:** Vault / Spaces / Knowledge - local libraries with explicit provenance.

## FM-03.0 — Statutes and case law

**Sequence:** 9 · **Tier:** Legal foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-02.0
**Owner:** statutes, case-law
**Public contract:** statute.grant.create/revoke/list; statute.register; statute.ingestOfficial; statute.review; statute.correctMetadata; statute.supersede; statute.list/get; statute.rules; statute.checkPins; statute.diff; statute.impact; caseAuthority.grant.create/revoke/list; caseAuthority.register; caseAuthority.ingestOfficial; caseAuthority.review; caseAuthority.correctMetadata; caseAuthority.recordTreatment; caseAuthority.supersede; caseAuthority.list/get; caseAuthority.resolve; caseAuthority.citations; caseAuthority.checkPins; caseAuthority.diff; caseAuthority.impact
**State ownership:** statutes owns acts, regulations, court rules, provisions, amendments, commencement/repeal history, rules, versions, source/integrity/review records, provider grants, diffs, and impact; case-law owns judicial decisions, published representations, opinions, paragraphs, citations, propositions, granular treatment, source/integrity/review records, provider grants, diffs, and impact; documents owns legal-source bytes, hashes, and anchors (reviewStatus = null; trusted ingestion via DocumentService.registerLegalSourceDocument); no module, type, or table is shared between the two legal features
**Surfaces:** UI statutes library, UI case law library, CLI, MCP, agent read/propose, workspace_owner trust policy/grants (delegation none); delegated human legal review; trusted-provider scoped ingestion
**Verification:** legal_authorities is dropped cleanly in pre-release schema redesign with no backfill or compatibility view; migration 0008 keeps its unrelated tables and seeds; statutes models separate enactment, publication, commencement, partial commencement, amendment, transitional, and retrospective dates for point-in-time resolution; case-law separates decision, multiple published representations, opinions, paragraphs, verbatim-vs-resolved citations, candidate-vs-verified propositions, and proposition/opinion/issue-scoped treatment; six trust dimensions (provenance, byte integrity, authenticity evidence, source status, legal review, legal applicability) remain distinct; owner-governed provider grants allow scoped official ingestion via documents.registerLegalSourceDocument while ordinary legal_source mutation remains denied; jurisdiction-neutral core consumes jurisdiction.provider, court.adapter, statute.source, caseLaw.source, and citation.resolver packs; neither legal feature imports or reads the other; consumers compose via public contracts; npm run check green
**Decisions:** D-10, D-12, D-13, D-17, D-18, D-19, D-20, D-28, D-54, D-58, D-59, D-60, D-61, D-62, D-63, D-65, D-66
**Architecture:** [§9 legal knowledge model](architecture.md#9-legal-knowledge-model) · [§91 independent legal knowledge features statutes and case law](architecture.md#91-independent-legal-knowledge-features-statutes-and-case-law) · [§92 legal content source integrity and legal approval](architecture.md#92-legal-content-source-integrity-and-legal-approval) · [§93 integration boundary and consumer composition](architecture.md#93-integration-boundary-and-consumer-composition) · [§95 precedence](architecture.md#95-precedence) · [§96 versioning and horizon scanning](architecture.md#96-versioning-and-horizon-scanning) · [§108 citationref](architecture.md#108-citationref) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-03.0](../specs/FM-03.0.md)
**Intent:** Two independent legal knowledge features: statutes (legislation, amendments, commencement, point-in-time rules, diffs, impact) and case-law (decisions, representations, opinions, propositions, citations, granular treatment), governed by Source, Integrity, and Legal Approval.
**Harvey signal:** Knowledge / Horizon Scanning - versioned statutes and diffs; Legal Work - proposition-scoped judicial treatment and provenance.

## FM-04.0 — Proceedings and legal-context resolution

**Sequence:** 10 · **Tier:** Legal foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-02.0, FM-03.0
**Owner:** matters, context
**Public contract:** proceeding.create/update/list; matter.resolveContext; matter.setLegalContext (matter_authority + human_delegate); matter.proposeLegalContext (agent)
**State ownership:** matters owns proceedings and matter legal context; context owns cross-source legal applicability resolution and assemblies; consumes statutes (statute.*) and case-law (caseAuthority.*) public contracts
**Surfaces:** UI proceeding tabs/selector, CLI, MCP, agent read
**Verification:** writ scenario with two proceedings and different courts/rules; unresolved fields produce clarification prompts; agent cannot set legal context, human can; matter.resolveContext returns rule IDs, not prompt text; npm run check green
**Decisions:** D-07, D-08, D-19, D-34, D-51, D-58, D-60, D-61, D-65
**Architecture:** [§93 integration boundary and consumer composition](architecture.md#93-integration-boundary-and-consumer-composition) · [§95 precedence](architecture.md#95-precedence) · [§101 matter and proceeding](architecture.md#101-matter-and-proceeding) · [§111 legalcontextresolver](architecture.md#111-legalcontextresolver) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-04.0](../specs/FM-04.0.md)
**Intent:** Model multi-forum matters without hardcoding a court hierarchy.
**Harvey signal:** Knowledge / Legal Work - per-proceeding resolution for real litigation.

## FM-05.0 — Context assembler and CitationRef bundle

**Sequence:** 11 · **Tier:** Context foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-04.0
**Owner:** context
**Public contract:** context.assemble; context.explain; context.citations
**State ownership:** context owns context assemblies and profile configuration; context reads statutes, case-law, documents, memory, and knowledge through public contracts
**Surfaces:** UI, CLI, MCP, agent runtime
**Verification:** drafting prompt includes accepted facts and citations; full corpus not loaded; source refs survive into review/memory; context hash reproducible; npm run check green
**Decisions:** D-31, D-33, D-34, D-35, D-53, D-59, D-61, D-65
**Architecture:** [§93 integration boundary and consumer composition](architecture.md#93-integration-boundary-and-consumer-composition) · [§108 citationref](architecture.md#108-citationref) · [§11 context and memory architecture](architecture.md#11-context-and-memory-architecture) · [§128 intelligence composition](architecture.md#128-intelligence-composition)
**Spec:** [FM-05.0](../specs/FM-05.0.md)
**Intent:** Make context bounded, cited, reproducible, and provider-composed.
**Harvey signal:** Vault / Memory - bounded cited context instead of an opaque long prompt.

## FM-06.0 — Structured memory completion

**Sequence:** 12 · **Tier:** Context foundation · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-05.0
**Owner:** memory
**Public contract:** memory.propose; memory.list; memory.promote; memory.supersede
**State ownership:** memory owns entries, promotion, supersession
**Surfaces:** UI memory review/promote/supersede, CLI, MCP, agent
**Verification:** corrected fact supersedes old and old remains auditable; unverified suggestion not injected as fact; agent promotion requires approval; npm run check green
**Decisions:** D-31, D-32, D-33, D-35
**Architecture:** [§107 memory](architecture.md#107-memory) · [§113 state tiers](architecture.md#113-state-tiers)
**Spec:** [FM-06.0](../specs/FM-06.0.md)
**Intent:** Make memory epistemic state explicit, not implicit model recall.
**Harvey signal:** Memory / Facts - explicit tiers, supersession, and provenance.

## FM-07.0 — Document processing, OCR, knowledge retrieval

**Sequence:** 13 · **Tier:** Knowledge foundation · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-02.0, FM-05.0
**Owner:** documents, knowledge
**Public contract:** document.processor port; knowledge.retrieval adapter; knowledge.index/query/status/remove
**State ownership:** documents owns processors and index hooks; knowledge owns index and chunks
**Surfaces:** UI knowledge search, CLI, MCP, agent
**Verification:** index 300 docs and query returns cited top-K; OCR provider replaceable; unsupported format fails explicitly; unavailable provider falls back or fails visibly; scope isolation holds; npm run check and search E2E green
**Decisions:** D-02, D-03, D-16, D-35, D-54
**Architecture:** [§131 documentprocessor](architecture.md#131-documentprocessor) · [§132 knowledgeretrieval](architecture.md#132-knowledgeretrieval) · [§103 scope rules](architecture.md#103-scope-rules) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-07.0](../specs/FM-07.0.md)
**Intent:** Make indexing rebuildable, scoped, and provider-backed.
**Harvey signal:** Vault / Knowledge - rebuildable local indexes and replaceable OCR/retrieval.

## FM-08.0 — Skills catalogue and extension skill roots

**Sequence:** 14 · **Tier:** Extension foundation · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-01.1
**Owner:** skills, runtime
**Public contract:** skill.list; skill.describe; skill.read; skill.audit
**State ownership:** skills owns catalogue metadata/path/hash/permissions; skills hold no business state
**Surfaces:** UI skill browser, CLI, MCP, agent
**Verification:** installed plugin SKILL.md readable; path escape blocked; profile skills resolve; agent cannot read outside validated roots; npm run check green
**Decisions:** D-02, D-03, D-21, D-22, D-27
**Architecture:** [§125 skills](architecture.md#125-skills) · [§8 extension model](architecture.md#8-extension-model) · [§181 process isolation](architecture.md#181-process-isolation)
**Spec:** [FM-08.0](../specs/FM-08.0.md)
**Intent:** Make portable skills real without giving them authority or state.
**Harvey signal:** Ecosystem / Agents - portable skills, not vendor prompt packs.

# Orchestration

## FM-09.0 — Workflow engine

**Sequence:** 15 · **Tier:** Orchestration foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-01.2, FM-08.0
**Owner:** workflows
**Public contract:** workflow.define; workflow.publish; workflow.start; workflow.advance; workflow.complete; workflow.cancel; workflow.get; workflow.list
**State ownership:** workflows owns definitions, instances, events, transitions
**Surfaces:** UI start/status/actions, CLI, MCP, agent step execution
**Verification:** intake workflow end-to-end; restart resumes; illegal transition rejected; approval and verification steps create authoritative records; npm run check and E2E green
**Decisions:** D-22, D-23, D-27, D-39, D-65
**Architecture:** [§126 workflow](architecture.md#126-workflow) · [§74 approval](architecture.md#74-approval) · [§105 verification](architecture.md#105-verification)
**Spec:** [FM-09.0](../specs/FM-09.0.md)
**Intent:** Provide one durable engine for editable workflows and locked procedures.
**Harvey signal:** Legal Work Orchestration - durable execution and audit.

## FM-10.0 — Procedures and presentation profiles

**Sequence:** 16 · **Tier:** Legal orchestration · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-04.0, FM-09.0
**Owner:** procedures, editor
**Public contract:** procedure.define; procedure.import; procedure.list; procedure.get; presentation.get; presentation.apply
**State ownership:** procedures owns locked definitions, sign-off, version; workflows owns instance state; editor applies presentation
**Surfaces:** UI checklist/deadlines and formatting preview, CLI, MCP, agent
**Verification:** SLP counter-affidavit procedure includes filing, deadline, annexure, verification requirements; presentation applies paper/margins/font/spacing; locked definition cannot be edited; rule version pinned; npm run check green
**Decisions:** D-18, D-19, D-25, D-27, D-59, D-60, D-66
**Architecture:** [§91 independent legal knowledge features statutes and case law](architecture.md#91-independent-legal-knowledge-features-statutes-and-case-law) · [§94 consumers](architecture.md#94-consumers) · [§95 precedence](architecture.md#95-precedence) · [§127 procedure](architecture.md#127-procedure) · [§14 documents and editor](architecture.md#14-documents-and-editor)
**Spec:** [FM-10.0](../specs/FM-10.0.md)
**Intent:** Compile approved statutory and procedural rules into locked procedural definitions instead of a second engine.
**Harvey signal:** Legal Work Orchestration / Contract Intelligence - locked, owner-approved procedure.

## FM-11.0 — Review Inbox

**Sequence:** 17 · **Tier:** Workbench · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-00.4, FM-09.0
**Owner:** review-inbox
**Public contract:** inbox.list; inbox.count; inbox.dismiss; inbox.snooze
**State ownership:** per-user readAt, dismissedAt, snoozedUntil only; no record copies
**Surfaces:** UI inbox with deep links, CLI, MCP, agent
**Verification:** items dedupe across providers; ACL correct for staff/owner; one provider failure does not blank inbox; dismiss/snooze persists; npm run check and E2E green
**Decisions:** D-28, D-43, D-54, D-66
**Architecture:** [§15 review inbox](architecture.md#15-review-inbox) · [§16 security and authority](architecture.md#16-security-and-authority) · [§113 state tiers](architecture.md#113-state-tiers) · [§244 delivery milestones and known defects](architecture.md#244-delivery-milestones-and-known-defects)
**Spec:** [FM-11.0](../specs/FM-11.0.md)
**Intent:** One human triage surface that projects source records without copying them. This item also proves the shared UI foundation (design tokens, shell, global navigation, Agent Workspace, unified Context Workspace with two-scope tabs, Matter Context Selector, Focused Work Mode) rather than a separate UI milestone.
**Harvey signal:** Legal Work Orchestration / Overview - unified human triage.

# Intelligence and Extensibility

## FM-12.0 — Agent delegation and durable jobs

**Sequence:** 18 · **Tier:** Intelligence · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-07.0, FM-08.0, FM-09.0
**Owner:** agents, jobs
**Public contract:** agent.delegate; delegation state; durable job kind
**State ownership:** agents owns assignments, delegations, sessions; jobs owns durable work definitions and results
**Surfaces:** UI delegation cards, agent, MCP
**Verification:** 300-document chronology fan-out returns structured rows; child cannot approve or write evidence; restart recovery works; parent context remains bounded; npm run check and E2E green
**Decisions:** D-22, D-23, D-29, D-30, D-35, D-65
**Architecture:** [§121 agent](architecture.md#121-agent) · [§124 delegation](architecture.md#124-delegation) · [§113 state tiers](architecture.md#113-state-tiers) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-12.0](../specs/FM-12.0.md)
**Intent:** Context-isolated fan-out with structured cited results, not a second runtime.
**Harvey signal:** Agents / Vault - source-cited structured delegation.

## FM-13.0 — Research providers and connectors

**Sequence:** 19 · **Tier:** Knowledge · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-05.0
**Owner:** research, connectors, plugin-host
**Public contract:** research.search; research.fetch; provider.list; provider.route
**State ownership:** research owns provider orchestration and result routing; memory stores research findings; extensions owns provider records; consumes statutes, case-law, and documents via public contracts without owning legal-domain records
**Surfaces:** UI research pane/provider status, CLI, MCP, agent
**Verification:** swap provider without changing consumers; offline fallback works; egress outside allowlist blocked; citations retained; npm run check green
**Decisions:** D-02, D-03, D-12, D-13, D-33, D-59, D-61
**Architecture:** [§8 extension model](architecture.md#8-extension-model) · [§133 researchprovider](architecture.md#133-researchprovider) · [§9 legal knowledge model](architecture.md#9-legal-knowledge-model) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-13.0](../specs/FM-13.0.md)
**Intent:** Bring any legal database or offline corpus without vendor lock-in.
**Harvey signal:** Partnerships / Knowledge - replaceable research connectors.

## FM-14.0 — Personal library

**Sequence:** 20 · **Tier:** Knowledge · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-02.0, FM-07.0
**Owner:** documents, knowledge
**Public contract:** personal-scope document operations; personal-scope knowledge operations; share-to-matter
**State ownership:** documents owns personal bytes and scope; knowledge owns personal index; matters owns any matter copy/reference
**Surfaces:** UI personal library browser/share, CLI, MCP, agent
**Verification:** another user cannot read personal items; share creates matter copy/reference with provenance; drafting cites personal material but does not treat it as authority; npm run check green
**Decisions:** D-15, D-16, D-43
**Architecture:** [§102 document](architecture.md#102-document) · [§103 scope rules](architecture.md#103-scope-rules) · [§97 personalfirmmatter libraries](architecture.md#97-personalfirmmatter-libraries) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-14.0](../specs/FM-14.0.md)
**Intent:** Lawyer-owned know-how without confidentiality leakage or a second storage system.
**Harvey signal:** Knowledge / Memory - private personal know-how with non-binding provenance.

## FM-15.0 — Firm library

**Sequence:** 21 · **Tier:** Knowledge · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-02.0, FM-07.0
**Owner:** documents, knowledge, context
**Public contract:** firm-scope document operations; firm-scope knowledge operations
**State ownership:** documents owns firm bytes and scope; knowledge owns firm index; context owns firm policy records
**Surfaces:** UI firm library, CLI, MCP, agent
**Verification:** staff access follows policy and owner curation; matter copy retains firm provenance; version history visible; npm run check green
**Decisions:** D-15, D-16, D-43
**Architecture:** [§103 scope rules](architecture.md#103-scope-rules) · [§97 personalfirmmatter libraries](architecture.md#97-personalfirmmatter-libraries) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-15.0](../specs/FM-15.0.md)
**Intent:** A firm-owned local precedent bank with provenance.
**Harvey signal:** Knowledge / Spaces - firm-owned local precedent with versioning.

## FM-16.0 — Horizon scanning

**Sequence:** 22 · **Tier:** Legal knowledge · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-11.0
**Owner:** review-inbox, workflows
**Public contract:** horizon.scan/sync (FM-16 orchestration); statute.diff and statute.impact (consumed from statutes); caseAuthority.diff and caseAuthority.impact (consumed from case-law); inbox.*
**State ownership:** workflows and review-inbox own source-change polling/synchronization orchestration, matter matching, notifications, and per-user inbox triage; statutes and case-law retain sole ownership of statutory/judicial versions, diffs, and legal impact evidence; running instances pin old versions
**Surfaces:** UI change feed/affected matters, CLI, MCP, agent
**Verification:** statute or judgment update affects matching matter; inbox item created and owner signs off; running instance pinned to old version; audit records change; npm run check green
**Decisions:** D-17, D-19, D-43, D-58, D-61
**Architecture:** [§93 integration boundary and consumer composition](architecture.md#93-integration-boundary-and-consumer-composition) · [§96 versioning and horizon scanning](architecture.md#96-versioning-and-horizon-scanning) · [§95 precedence](architecture.md#95-precedence) · [§15 review inbox](architecture.md#15-review-inbox)
**Spec:** [FM-16.0](../specs/FM-16.0.md)
**Intent:** Source-verified, versioned impact instead of opaque alerts.
**Harvey signal:** Horizon Scanning - source diff, rule impact, inbox, owner sign-off.

## FM-17.0 — Matter, procedural, and drafting intelligence workflows

**Sequence:** 23 · **Tier:** Intelligence · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-05.0, FM-06.0, FM-07.0, FM-08.0, FM-09.0, FM-10.0, FM-11.0, FM-12.0
**Owner:** workflows, memory, review-tables, documents, procedures, verification
**Public contract:** workflow capabilities; no new engine; owned feature contracts per step
**State ownership:** each owner keeps its state; workflow instance state is durable in workflows
**Surfaces:** UI, agent
**Verification:** scenario I end-to-end; all artifacts cited and pinned; restart/recovery works; npm run check and E2E green
**Decisions:** D-23, D-24, D-25, D-26, D-30, D-35
**Architecture:** [§128 intelligence composition](architecture.md#128-intelligence-composition) · [§94 consumers](architecture.md#94-consumers) · [§104 review tables](architecture.md#104-review-tables) · [§105 verification](architecture.md#105-verification) · [§14 documents and editor](architecture.md#14-documents-and-editor)
**Spec:** [FM-17.0](../specs/FM-17.0.md)
**Intent:** Compose intelligence from owned features, not a god agent or new engine.
**Harvey signal:** Facts & Chronologies / Agents / Legal Work Orchestration - source-pinned truth.

## FM-17.4 — Contract intelligence workflow

**Sequence:** 24 · **Tier:** Intelligence · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-10.0, FM-17.0
**Owner:** workflows, review-tables, documents, practice
**Public contract:** contract review/drafting capabilities; reviewTable.schema; practiceArea.config; document fork/merge
**State ownership:** review-tables owns rows; documents owns forks, merges, versions; workflows owns instance; practice contributes pack metadata
**Surfaces:** UI, agent
**Verification:** review contract against playbook produces cited rows; draft/redline with approved clauses; verification/approval; export; npm run check and contract-workflow E2E green
**Decisions:** D-14, D-24, D-26, D-27
**Architecture:** [§128 intelligence composition](architecture.md#128-intelligence-composition) · [§82 provides vs contributions](architecture.md#82-provides-vs-contributions) · [§104 review tables](architecture.md#104-review-tables) · [§14 documents and editor](architecture.md#14-documents-and-editor)
**Spec:** [FM-17.4](../specs/FM-17.4.md)
**Intent:** Prove the practice-pack model on contract review without a proprietary agent builder.
**Harvey signal:** Contract Intelligence - open practice pack + local review table + document authority.

## FM-18.0 — Review Tables v2

**Sequence:** 25 · **Tier:** Workbench · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-07.0, FM-12.0
**Owner:** review-tables
**Public contract:** reviewTable.*; reviewTable.schema
**State ownership:** review-tables owns tables, rows, provenance, row status
**Surfaces:** UI table builder/bulk review/provenance, CLI, MCP, agent
**Verification:** 300-document table generated by delegation; agent rows stay unreviewed; human accepts rows; firm/portfolio table works; npm run check and E2E green
**Decisions:** D-10, D-28, D-35, D-43
**Architecture:** [§104 review tables](architecture.md#104-review-tables) · [§124 delegation](architecture.md#124-delegation) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-18.0](../specs/FM-18.0.md)
**Intent:** Open schema, per-row provenance, human acceptance at scale.
**Harvey signal:** Review Tables / Contract Intelligence - per-row provenance and human acceptance.

## FM-19.0 — Dynamic editor adapter registry and external editors

**Sequence:** 26 · **Tier:** Extensibility · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-01.1, FM-02.0
**Owner:** editor, documents, Electron host
**Public contract:** editor.*; EditorAdapterRegistry; rendererKind/hostProtocol/availability
**State ownership:** editor owns sessions/adapters/read-only; documents owns bytes/versions
**Surfaces:** UI adapter picker/status, CLI, MCP, agent
**Verification:** plugin editor works; missing Euro-Office degrades to viewer/fork; no document/editor coupling; npm run check and E2E green
**Decisions:** D-02, D-03, D-37, D-38
**Architecture:** [§14 documents and editor](architecture.md#14-documents-and-editor) · [§85 built ins](architecture.md#85-built-ins) · [§181 process isolation](architecture.md#181-process-isolation)
**Spec:** [FM-19.0](../specs/FM-19.0.md)
**Intent:** Replaceable local editors without format lock-in or document mutation.
**Harvey signal:** Partnerships / Ecosystem - user-chosen editors with document authority preserved.

## FM-20.0 — Intake, conflict check, routing

**Sequence:** 27 · **Tier:** Workbench · **Readiness:** Architecture supported · **Status:** target
**Prerequisites:** FM-02.0, FM-09.0, FM-11.0
**Owner:** intake, clients, parties, matters, review-inbox
**Public contract:** intake.*; conflict-check read contract
**State ownership:** intake owns workflow/projection; contacts owns identity; clients and parties own role links; matters owns matter/assignment; review-inbox owns per-user state
**Surfaces:** UI intake form/conflict results/approval, CLI, MCP, agent
**Verification:** conflict detected and blocked until owner decision; matter created with classification/proceeding; audit records decision; npm run check and E2E green
**Decisions:** D-09, D-24, D-49
**Architecture:** [§109 contact client party](architecture.md#109-contact-client-party) · [§95 precedence](architecture.md#95-precedence) · [§126 workflow](architecture.md#126-workflow) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-20.0](../specs/FM-20.0.md)
**Intent:** Local CRM/conflict check with auditable owner approval.
**Harvey signal:** Intake - guided intake + conflict check + owner approval.

## FM-21.0 — Browser capture and authority ingestion

**Sequence:** 28 · **Tier:** Knowledge · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-02.0, FM-05.0
**Owner:** research, documents, desktop browser
**Public contract:** document.register; citation capture; CitationRef
**State ownership:** documents owns captured bytes/hash; research owns capture orchestration; browser session scope is explicit
**Surfaces:** UI capture action, CLI, agent
**Verification:** capture court order into matter evidence with hash; URL citation works; no cross-matter browser leakage; npm run check green
**Decisions:** D-16, D-36, D-43, D-59, D-61, D-66
**Architecture:** [§134 browser research](architecture.md#134-browser-research) · [§102 document](architecture.md#102-document) · [§108 citationref](architecture.md#108-citationref) · [§16 security and authority](architecture.md#16-security-and-authority)
**Spec:** [FM-21.0](../specs/FM-21.0.md)
**Intent:** Capture research into hash-bound records without making the browser an authority.
**Harvey signal:** Vault / Knowledge - seamless local capture into hash-bound records.

## FM-22.0 — MCP/CLI/tool-loadout completion

**Sequence:** 29 · **Tier:** Surfaces · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-01.2
**Owner:** src/mcp, src/cli, src/transport, desktop client
**Public contract:** generated MCP safe tools; capability_search/describe/execute; CLI aliases or mvryks call; expandTools loadout audit
**State ownership:** none; projections only
**Surfaces:** MCP, CLI, desktop, agent
**Verification:** contract parity holds; agent denied outside allowlist; CLI/MCP/desktop invoke same capability; npm run check green
**Decisions:** D-20, D-21, D-39, D-48, D-55
**Architecture:** [§71 capability](architecture.md#71-capability) · [§123 tool loadout](architecture.md#123-tool-loadout) · [§187 checks](architecture.md#187-checks)
**Spec:** [FM-22.0](../specs/FM-22.0.md)
**Intent:** Make the capability surface transparent and bounded on every interface.
**Harvey signal:** Agents / Ecosystem - transparent capability surface, no bypass tools.

# Quality and Release

## FM-23.0 — Evals

**Sequence:** 30 · **Tier:** Quality · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-17.0, FM-17.4
**Owner:** evals
**Public contract:** eval.* (target); datasets and scoring
**State ownership:** no authoritative product state; eval artifacts only
**Surfaces:** CLI, CI
**Verification:** eval suite runs and records baseline; regressions block release
**Decisions:** D-44, D-48
**Architecture:** [§19 testing strategy](architecture.md#19-testing-strategy) · [§187 checks](architecture.md#187-checks)
**Spec:** [FM-23.0](../specs/FM-23.0.md)
**Intent:** Local, inspectable evaluation of legal-work quality.
**Harvey signal:** Agents / Contract Intelligence - inspectable quality gate.

## FM-24.0 — Packaging and installer

**Sequence:** 31 · **Tier:** Release · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-23.0
**Owner:** release/packaging
**Public contract:** packaging/install and upgrade commands
**State ownership:** release artifacts only; workspace/DB remain user-owned
**Surfaces:** CLI
**Verification:** packaged app runs on clean machine; upgrade preserves workspace/DB; npm run check and packaged smoke green
**Decisions:** D-01, D-36, D-44
**Architecture:** [§31 processes](architecture.md#31-processes) · [§17 persistence and migrations](architecture.md#17-persistence-and-migrations) · [§19 testing strategy](architecture.md#19-testing-strategy)
**Spec:** [FM-24.0](../specs/FM-24.0.md)
**Intent:** Local install without a cloud dependency.
**Harvey signal:** Overview - local install, no cloud tenant.

## FM-25.0 — LAN/SMB multi-PC acceptance

**Sequence:** 32 · **Tier:** Release · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-24.0
**Owner:** release/transport
**Public contract:** LAN access and SMB document access configuration
**State ownership:** SQLite stays owner-local; transport configuration is release-owned
**Surfaces:** UI, CLI
**Verification:** staff PC reads matter records and SMB docs; SQLite remains owner-local; auth/ACL tests pass
**Decisions:** D-01, D-28, D-36, D-43
**Architecture:** [§2 invariants](architecture.md#2-invariants) · [§31 processes](architecture.md#31-processes) · [§16 security and authority](architecture.md#16-security-and-authority) · [§17 persistence and migrations](architecture.md#17-persistence-and-migrations)
**Spec:** [FM-25.0](../specs/FM-25.0.md)
**Intent:** Firm LAN access without cloud hosting or a second database.
**Harvey signal:** Spaces - firm LAN access with local SQLite locality.

## FM-26.0 — External office editors/add-ins

**Sequence:** 33 · **Tier:** Extensibility · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-19.0
**Owner:** editor
**Public contract:** external adapter contract; consent and save-back with hash/approval
**State ownership:** editor owns sessions; documents owns versions/hashes
**Surfaces:** UI, CLI
**Verification:** round-trip edit produces version/hash; approved document stays read-only without approval; npm run check green
**Decisions:** D-04, D-37, D-38, D-55
**Architecture:** [§14 documents and editor](architecture.md#14-documents-and-editor) · [§84 runtime isolation](architecture.md#84-runtime-isolation)
**Spec:** [FM-26.0](../specs/FM-26.0.md)
**Intent:** User-chosen office tools with document authority preserved.
**Harvey signal:** Partnerships - external editors without format lock-in.

## FM-27.0 — Release/CI gate

**Sequence:** 34 · **Tier:** Release · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-24.0, FM-25.0, FM-26.0
**Owner:** CI/release
**Public contract:** npm run check; npm run test:e2e; packaged run
**State ownership:** none; release evidence only
**Surfaces:** CI
**Verification:** CI green from clean checkout; E2E artifacts attached; release blocked on failure
**Decisions:** D-44, D-48, D-56
**Architecture:** [§187 checks](architecture.md#187-checks) · [§19 testing strategy](architecture.md#19-testing-strategy)
**Spec:** [FM-27.0](../specs/FM-27.0.md)
**Intent:** Make quality a gate, not a review opinion.
**Harvey signal:** Overview / Ecosystem - executable quality gate for agent-written code.

## FM-28.0 — Shared Spaces and Collaboration

**Sequence:** 35 · **Tier:** Deferred integration · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-02.0, FM-11.0, FM-15.0
**Owner:** spaces
**Public contract:** space.create/list/get/addMember/removeMember (when built); reads documents/threads/review-tables through public contracts
**State ownership:** spaces owns space records/memberships; never copies matter records
**Surfaces:** UI, CLI, MCP, agent (future)
**Verification:** firm space shares precedent/template with staff; matter space cannot leak into another matter/firm space; membership changes audited; npm run check and space E2E green when built
**Decisions:** D-15, D-16, D-43
**Architecture:** [§231 shared spaces and collaboration very end](architecture.md#231-shared-spaces-and-collaboration-very-end) · [§103 scope rules](architecture.md#103-scope-rules)
**Spec:** [FM-28.0](../specs/FM-28.0.md)
**Intent:** Reserve the boundary without adding a network model now.
**Harvey signal:** Spaces - explicit local shared workspace with scoped membership.

# Runtime Feature Index

| Feature | Capabilities | Tabs | Cards | Nav items | Commands |
|---|---|---|---|---|---|
| actors | actor.createStaff, actor.list, actor.setUserActive | — | — | — | — |
| agents | agent.abort, agent.assign, agent.assignments, agent.followUp, agent.newSession, agent.profile.register, agent.profiles, agent.prompt, agent.run, agent.run.abort, agent.run.status, agent.session.dispose, agent.session.fork, agent.session.list, agent.session.show, agent.start, agent.status, agent.steer, agent.stop, agent.worker.stop, provider.credentials.list, provider.credentials.remove, provider.credentials.set | — | — | — | — |
| approvals | approval.decide, approval.list, approval.request, approval.revoke | — | approval | — | — |
| audit | audit.listRecent | — | — | — | — |
| auth | auth.token.create, auth.token.list, auth.token.revoke | — | — | — | — |
| capabilities | capabilities.describe, capabilities.list, capabilities.search | — | — | — | — |
| clients | client.create, client.get, client.list | — | — | — | — |
| codemode | codemode.run.finish, codemode.run.start | — | — | — | — |
| context | context.assemble, context.setFirmPolicy, context.setLawyerProfile | — | — | — | — |
| custom-fields | customField.acceptSuggestion, customField.define, customField.getValues, customField.list, customField.setValue, customField.suggestDefinition, customField.suggestions, customField.updateDefinition | — | — | — | — |
| dashboard | dashboard.summary, today.queue | — | — | — | — |
| documents | document.anchor.create, document.anchor.list, document.anchor.reply, document.anchor.resolve, document.applyMerge, document.approve, document.diff, document.exportPdf, document.fork, document.history, document.list, document.merge.list, document.merge.reject, document.proposeMerge, document.register, document.resolvePath, document.saveBytes, document.sync | documents, firmLibrary, personalLibrary | document-preview | personal | document.history, document.list |
| editor | editor.adapters, editor.close, editor.getInfo, editor.open, editor.saveBytes | editor, viewer | — | — | — |
| extensions | extension.candidate.create, extension.contributions, extension.disable, extension.enable, extension.inspect, extension.install, extension.list, extension.propose, extension.rollback, extension.stage, extension.validate | — | — | — | — |
| jobs | jobs.cancel, jobs.get, jobs.list, jobs.result, jobs.submit, jobs.submitWorker | — | — | — | — |
| knowledge | knowledge.indexDocument, knowledge.query, knowledge.removeDocument, knowledge.status | — | — | — | — |
| legal-sources | authority.compare, authority.list, authority.record, authority.resolveCitation | — | — | — | — |
| matters | matter.archive, matter.assign, matter.assignments, matter.caseManager, matter.close, matter.context, matter.create_draft, matter.edit_own_draft, matter.extract_text, matter.folder, matter.get, matter.legalContext.get, matter.list, matter.list_assigned_files, matter.open, matter.propose_document_change, matter.proposeLegalContext, matter.read_document, matter.read_evidence, matter.resolveContext, matter.setLegalContext, matter.submit_for_approval, matter.summarize, matter.unassign, matterType.create, matterType.list, matterType.update, practiceArea.create, practiceArea.list, practiceArea.update | knowledge, overview, settings | — | — | — |
| memory | memory.list, memory.promote, memory.propose | — | — | — | — |
| notes | note.add, note.list | — | — | — | — |
| parties | party.create, party.linkToMatter, party.list | — | — | — | — |
| practice | practice.install, practice.plan, provider.list, provider.route | — | — | — | — |
| review-tables | reviewTable.addRow, reviewTable.approve, reviewTable.create, reviewTable.get, reviewTable.list, reviewTable.updateRow | reviewTables | — | — | — |
| scheduling | calendar.upcoming, hearing.list, hearing.recordOutcome, hearing.upsert, schedule.agenda, schedule.cancel, schedule.create, schedule.list | — | — | — | — |
| system | service.start, service.status, service.stop, system.status | — | — | — | — |
| tasks | task.assign, task.list, task.listAll, task.reschedule, task.status, task.today | tasks | — | tasks | — |
| threads | thread.close, thread.create, thread.get, thread.linkMatter, thread.list, thread.updateSummary | threads | — | threads | — |
| verification | verification.decide, verification.get, verification.list, verification.request, verification.submitEvidence | verification | verification | — | — |
| workspace | workspace.init, workspace.status | — | — | — | — |
| workspace-sessions | workspaceSession.close, workspaceSession.create, workspaceSession.get, workspaceSession.list, workspaceSession.update | — | — | — | — |

<!-- END GENERATED FEATURE MAP -->
