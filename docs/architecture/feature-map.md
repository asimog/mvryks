# Maverick Feature Map

**Status:** Normative for execution order, ownership index, readiness, prerequisites, surfaces, and verification.
**Architecture:** [`architecture.md`](architecture.md) — the only architecture authority.
**Machine index:** [`feature-map.json`](feature-map.json).
**Spec packs:** [`../specs/`](../specs/) — one self-contained pack per FM item, written when the item is next to implement.
**History (optional):** [`history/exploration-report.md`](history/exploration-report.md) · [`history/decisions.md`](history/decisions.md)

> Execute in order. Do not start an item until its prerequisites are complete and its spec pack exists. Every item ends with `npm run check` green and the relevant E2E or contract test passing. The architecture owns invariants and contracts; this map owns order and ownership index; the spec pack owns implementation detail; history owns evidence.

## 0. Using This Map

**Readiness labels (exactly five):** `Implemented` · `Partially implemented` · `Architecture supported` · `Requires extension` · `Architectural conflict`.

`Implemented` includes implemented-with-defect items (`FM-00.1`, `FM-00.2`); the card verification is the correction, not a claim that the baseline is green. `Architectural conflict` means a current schema blocks the feature until the named prerequisite lands.

**Status labels (three):** `current` (exists in the repository, with or without defects) · `target` (planned, not yet complete) · `deferred` (planned after the first release).

Ordering rules:

1. Hardening before feature work.
2. Platform before migration of the remaining 127 capabilities.
3. Document/knowledge scope before personal, firm, and legal-source libraries.
4. Signed legal sources before procedures and intelligence.
5. Context before drafting intelligence.
6. Workflow engine before procedures and intelligence workflows.
7. Delegation after retrieval and skills.
8. Review Inbox after the sources it projects.
9. No shared-root edits: a new capability is a feature folder plus the generator.
10. Every item ends green.

Spec link convention: every card links to `../specs/FM-XX.Y.md`. A missing spec file means the item is not ready to implement; author the pack first. Sub-spec sections (for example `FM-17.1`) live inside the parent spec file.

## 1. Sequence Summary

| # | FM | Name | Tier | Readiness | Status | Prerequisites |
|---|---|---|---|---|---|---|
| 1 | FM-00.1 | Authority hardening | Foundational correction | Implemented | current | none |
| 2 | FM-00.2 | Integrity hardening | Foundational correction | Implemented | current | FM-00.1 |
| 3 | FM-00.3 | Extension provider correctness | Foundational correction | Partially implemented | current | FM-00.1, FM-00.2 |
| 4 | FM-00.4 | Thread binding, case manager, approval coordinator | Foundational correction | Partially implemented | current | FM-00.1, FM-00.2 |
| 5 | FM-01.1 | Feature platform, generator, feature map, generated UI | Slice 7A | Requires extension | target | FM-00.1–00.4 |
| 6 | FM-01.2 | Migrate remaining capabilities into features | Slice 7B | Requires extension | target | FM-01.1 |
| 7 | FM-01.3 | Retire duplicate composition and surfaces | Slice 7C | Requires extension | target | FM-01.2 |
| 8 | FM-02.0 | Document/knowledge scope and artifact roles | Legal foundation | Architectural conflict | target | FM-01.2 |
| 9 | FM-03.0 | Legal sources, sections, rules | Legal foundation | Requires extension | target | FM-02.0 |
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
| 20 | FM-14.0 | Personal library | Knowledge | Architectural conflict | target | FM-02.0, FM-07.0 |
| 21 | FM-15.0 | Firm library | Knowledge | Requires extension | target | FM-02.0, FM-07.0 |
| 22 | FM-16.0 | Horizon scanning | Legal knowledge | Requires extension | target | FM-03.0, FM-11.0 |
| 23 | FM-17.0 | Matter, procedural, and drafting intelligence workflows | Intelligence | Requires extension | target | FM-05.0–FM-12.0 |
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

---

# Foundational Corrections

## FM-00.1 — Authority Hardening

**Sequence:** 1 · **Tier:** Foundational correction · **Readiness:** Implemented · **Status:** current
**Prerequisites:** none
**Owner:** `matters`, `review-tables`, `documents` (the `editor` surface consumes the read-only rule).
**Public contract:** `matter.setLegalContext` (owner-only); `matter.proposeLegalContext` (agent proposal); `reviewTable.create`/`reviewTable.updateRow` status rules; `editor.open` read-only enforcement with a valid `document.modify_approved` approval.
**State ownership:** `matters` owns legal context; `review-tables` owns rows/status; `documents` owns document lifecycle; `editor` owns sessions only.
**Surfaces:** CLI, MCP, desktop, agent denial paths.
**Verification:** agent call to `matter.setLegalContext` is denied; human owner write succeeds and audits; agent call to `reviewTable.updateRow(status=accepted)` is denied; approved document opens read-only unless a valid `approvalId` is presented; human staff with matter access can accept/reject rows; `npm run check` green.
**Decisions:** D-10, D-20, D-28, D-45. D-46/D-47 only if handler or schema contracts change.
**Architecture:** [§2 invariants](architecture.md#2-invariants) · [§7.1 capability](architecture.md#71-capability) · [§10.2 document](architecture.md#102-document) · [§10.4 review tables](architecture.md#104-review-tables) · [§14 documents and editor](architecture.md#14-documents-and-editor) · [§16 security](architecture.md#16-security-and-authority) · [§18 enforcement](architecture.md#18-dune-enforcement)
**Spec:** [`FM-00.1`](../specs/FM-00.1.md)
**Intent:** Close the three authority inversions before any other feature work so they are not copied into 127 migrated capabilities.
**Harvey signal:** Agents / Facts & Chronologies — human authority over legal classification and fact acceptance, not silent agent writes.

## FM-00.2 — Integrity Hardening

**Sequence:** 2 · **Tier:** Foundational correction · **Readiness:** Implemented · **Status:** current
**Prerequisites:** FM-00.1
**Owner:** `documents`, `review-tables`, `knowledge`.
**Public contract:** `document.applyMerge` (pinned source version/hash); `reviewTable.create` (atomic); `knowledge.status` (actor-scoped); `context.assemble` input (no caller-supplied authoritative legal fields).
**State ownership:** `documents` owns merge records and versions; `review-tables` owns table + rows atomically; `knowledge` owns index/status.
**Surfaces:** tests, CLI, MCP, desktop (behavior unchanged except correct results).
**Verification:** merge proposal at v1 succeeds with pinned bytes after source advances to v2; apply with drift fails `FileConflict`; agent row missing provenance leaves no table; staff status count excludes unassigned matters; integration tests + `npm run check`.
**Decisions:** D-10, D-16, D-28, D-38, D-41, D-45, D-54.
**Architecture:** [§2 invariants](architecture.md#2-invariants) · [§10.2 document](architecture.md#102-document) · [§10.4 review tables](architecture.md#104-review-tables) · [§13.2 knowledge retrieval](architecture.md#132-knowledgeretrieval) · [§16 security](architecture.md#16-security-and-authority) · [§17 persistence](architecture.md#17-persistence-and-migrations)
**Spec:** [`FM-00.2`](../specs/FM-00.2.md)
**Intent:** Make merge, table creation, and knowledge counts reproducible before the document/scope migration.
**Harvey signal:** Vault / Review Tables — reproducible artifacts instead of opaque latest-write behavior.

## FM-00.3 — Extension Provider Correctness

**Sequence:** 3 · **Tier:** Foundational correction · **Readiness:** Partially implemented · **Status:** current
**Prerequisites:** FM-00.1, FM-00.2
**Owner:** `extensions`, `practice`; manifest, registry, lifecycle, and the editor/knowledge consumers.
**Public contract:** `provider.list` / `provider.route` (owner-only route); canonical provider keys; `selectProvider`; install materializes `provides`.
**State ownership:** `extensions` owns registry and extension records; `practice` owns provider routing.
**Surfaces:** CLI, MCP, desktop; owner route.
**Verification:** `india-legal` `court.adapter` and `citation.resolver` become selectable after install; `knowledge-rag` `knowledge.retrieval` becomes selectable; plugin editor route fails cleanly when no runtime adapter exists; practice plan recognizes a new jurisdiction from manifest metadata; `check:contracts` + `check:generated` green.
**Decisions:** D-04, D-05, D-06, D-12, D-13, D-14, D-45, D-52.
**Architecture:** [§8 extension model](architecture.md#8-extension-model) · [§9.4 consumers](architecture.md#94-consumers) · [§12.9 capability catalogue](architecture.md#129-target-capability-catalogue-for-new-features) · [§18 enforcement](architecture.md#18-dune-enforcement)
**Spec:** [`FM-00.3`](../specs/FM-00.3.md)
**Intent:** Make installed providers real before the feature platform exposes them on every surface.
**Harvey signal:** Ecosystem / Knowledge — open provider routing instead of closed vendor integrations.

## FM-00.4 — Thread binding, case manager, approval coordinator

**Sequence:** 4 · **Tier:** Foundational correction · **Readiness:** Partially implemented · **Status:** current
**Prerequisites:** FM-00.1, FM-00.2
**Owner:** `threads`, `workspace-sessions`, `agents`, `ApprovalService`, `Server.ts`, desktop `session.ts`.
**Public contract:** `thread.*`, `matter.caseManager`, agent start/run with `threadId`.
**State ownership:** `threads` owns threads and `matter_case_manager`; `workspace-sessions` owns `activeThreadId`; `agents` owns sessions/runs; kernel owns approvals/interrupts.
**Surfaces:** desktop and agent paths.
**Verification:** matter opens with a case-manager thread; chat stays on `thread:<threadId>` across reload; agent resume after approval returns to the same thread/session; approval interrupt/resume restart recovery passes with the coordinator; `npm run check` + thread E2E.
**Decisions:** D-29, D-32, D-36, D-39, D-43, D-45.
**Architecture:** [§3.1 processes](architecture.md#31-processes) · [§7.4 approval](architecture.md#74-approval) · [§10.6 threads](architecture.md#106-threads) · [§12.1 agent](architecture.md#121-agent) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-00.4`](../specs/FM-00.4.md)
**Intent:** Bind conversation to durable matter continuity and move interrupt orchestration out of the transport file.
**Harvey signal:** Memory / Agents — durable matter continuity without making chat transcript authoritative.

---

# Slice 7

## FM-01.1 — Feature Platform, Generator, Feature Map, Generated UI

**Sequence:** 5 · **Tier:** Slice 7A · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-00.1, FM-00.2, FM-00.3, FM-00.4
**Owner:** `tools/generate-capabilities.mjs`, `tools/check-features.mjs`, `tools/check-renderer.mjs`, `src/features/*`, `apps/desktop/src/features/*`, `packages/client-framework`.
**Public contract:** feature manifest for desktop contributions (`tabs`, `cards`, `navItems`, `commands`); generated `commands.ts` and contribution registry; generated feature map; E2E harness.
**State ownership:** composition only; no feature state.
**Surfaces:** desktop shell, generated CLI/MCP/desktop projections.
**Verification:** adding a synthetic `procedures` feature folder produces CLI/MCP/desktop/feature-map entries without editing `RightPane`, the card host, or `commands.ts`; `check:features` catches a cross-feature internal import and missing anatomy; `test:e2e` boots and screenshots; `npm run check` green.
**Decisions:** D-20, D-39, D-40, D-44, D-46, D-47, D-56, D-57.
**Architecture:** [§6 feature conventions](architecture.md#6-feature-conventions) · [§18.7 checks](architecture.md#187-checks) · [§18.8 generated desktop](architecture.md#188-generated-desktop-composition) · [§19 testing](architecture.md#19-testing-strategy)
**Spec:** [`FM-01.1`](../specs/FM-01.1.md)
**Intent:** Make a new feature additive: folder plus generator, never a shared-root branch.
**Harvey signal:** Ecosystem / developer simplicity — coding agents add isolated features safely.

## FM-01.2 — Migrate Remaining Capabilities Into Features

**Sequence:** 6 · **Tier:** Slice 7B · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-01.1
**Owner:** `src/features/*`; retire `src/capabilities/domains/*`.
**Public contract:** preserve all 183 capability names, schemas, permissions, aliases, and MCP exposure; each feature exposes `public.ts`.
**State ownership:** moves the remaining 127 legacy capabilities (22 files) into their owning features: `workspace`/`auth`/`actors`/`audit`/`system`/`service`; `clients`/`contacts`/`parties`/matter-types/practice-areas/custom-fields; `tasks`/`scheduling`/`hearings`/dashboard; `threads`/`workspace-sessions`; `memory`/`knowledge`/`context`/`practice`; approvals/verification remainder; `agents`/`jobs`/codemode; `extensions`/`practice`; capability discovery/notes/today.
**Surfaces:** all surfaces unchanged.
**Verification:** contract fingerprint unchanged (names/schemas/permissions); `src/capabilities/domains` empty; `check:features` covers every feature; `npm run check` green.
**Decisions:** D-01, D-20, D-28, D-46, D-47, D-49, D-50, D-51, D-52, D-53, D-54, D-56, D-57.
**Architecture:** [§4 Dune doctrine](architecture.md#4-dune-doctrine) · [§5 ownership](architecture.md#5-ownership-map) · [§6 conventions](architecture.md#6-feature-conventions) · [§7.1 capability](architecture.md#71-capability) · [§10.10 identity owners](architecture.md#1010-actors-workspace-taxonomy-extension-records) · [§18 enforcement](architecture.md#18-dune-enforcement)
**Spec:** [`FM-01.2`](../specs/FM-01.2.md)
**Intent:** Finish the half-migration so ownership is structural, not aspirational.
**Harvey signal:** Overview / Spaces — one coherent workspace ownership model instead of stage-named bundles.

## FM-01.3 — Retire Duplicate Composition and Surfaces

**Sequence:** 7 · **Tier:** Slice 7C · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-01.2
**Owner:** `src/service/Server.ts`, `src/cli`, `src/transport`, desktop client, `documents`, `agents`/runtime.
**Public contract:** one typed `MvryksApi` + `/events`; remove legacy `/capability` and `/agent/*` aliases; preserve `matter.*` capability names after folding `FileBrokerService` internals into `DocumentService`; split `MaverickSupervisor` into process manager, session coordinator, credential bridge.
**State ownership:** composition/transport only; `documents` owns file-broker behavior; `agents`/runtime owns supervision.
**Surfaces:** CLI, MCP, desktop use one API.
**Verification:** no duplicate route in `Server.ts`; FileBroker capability behavior unchanged; supervisor restart/reconnect tests pass; `npm run check` green.
**Decisions:** D-37, D-38, D-39, D-40, D-41, D-42, D-55, D-57.
**Architecture:** [§3.3 dependency direction](architecture.md#33-dependency-direction) · [§6 conventions](architecture.md#6-feature-conventions) · [§14 documents and editor](architecture.md#14-documents-and-editor) · [§18 enforcement](architecture.md#18-dune-enforcement)
**Spec:** [`FM-01.3`](../specs/FM-01.3.md)
**Intent:** Delete duplicate authority paths instead of leaving both old and new alive.
**Harvey signal:** Overview — one transparent surface instead of closed or duplicated APIs.

---

# Legal and Scope Foundations

## FM-02.0 — Document/Knowledge Scope and Artifact Roles

**Sequence:** 8 · **Tier:** Legal foundation · **Readiness:** Architectural conflict · **Status:** target
**Prerequisites:** FM-01.2
**Owner:** `documents`, `knowledge`, `review-tables`, `matters`, `documents.public`.
**Public contract:** `document.*`, `knowledge.*`, `reviewTable.*` scoped operations.
**State ownership:** `documents` owns scope, bytes, versions; `knowledge` index mirrors scope; `review-tables` scope `matter | firm`; `verification` remains matter-only; `approvals` matter optional.
**Surfaces:** UI, CLI, MCP, agent read.
**Verification:** personal document register/read/search is owner-only; firm document readable by staff, not cross-firm; legal source readable and immutable; existing matter rows migrate; no cross-scope query; `npm run check` green.
**Decisions:** D-10, D-15, D-16, D-28, D-43, D-54.
**Architecture:** [§10.2 document](architecture.md#102-document) · [§10.3 scope rules](architecture.md#103-scope-rules) · [§10.4 review tables](architecture.md#104-review-tables) · [§16 security](architecture.md#16-security-and-authority) · [§17 persistence](architecture.md#17-persistence-and-migrations)
**Spec:** [`FM-02.0`](../specs/FM-02.0.md)
**Intent:** Remove the `matter_id NOT NULL` assumption that blocks personal, firm, and legal-source libraries.
**Harvey signal:** Vault / Spaces / Knowledge — local personal and firm libraries with explicit provenance.

## FM-03.0 — Legal Sources, Sections, Rules

**Sequence:** 9 · **Tier:** Legal foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-02.0
**Owner:** `legal-sources`; extension contracts `legal.source`, `citation.resolver`.
**Public contract:** `legalSource.register`, `legalSource.sign`, `legalSource.list/get`, `legalSource.rules`, `legalSource.diff`, `legalSource.resolve`.
**State ownership:** `legal-sources` owns sources/sections/rules/versions/diffs; `documents` owns legal-source bytes.
**Surfaces:** UI source library/rule inspection/sign-off; CLI, MCP, agent read; owner-only write/sign.
**Verification:** one court rulebook yields jurisdiction, procedure, pleading, presentation, and limitation rules; two consumers use the same `ruleId`/`sourceSha256`; effective-date filtering and conflict finding work; source update diff retains the old version; `npm run check` green.
**Decisions:** D-11, D-12, D-13, D-17, D-18, D-19.
**Architecture:** [§9 legal knowledge](architecture.md#9-legal-knowledge-model) · [§10.8 CitationRef](architecture.md#108-citationref) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-03.0`](../specs/FM-03.0.md)
**Intent:** Replace flat `legal_authorities` with signed, effective-dated, multi-consumer sources.
**Harvey signal:** Knowledge / Horizon Scanning — inspectable signed law instead of opaque retrieval.

## FM-04.0 — Proceedings and Legal-Context Resolution

**Sequence:** 10 · **Tier:** Legal foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-02.0, FM-03.0
**Owner:** `matters`, `context` (resolver).
**Public contract:** proceeding create/update/list; `matter.resolveContext`; `matter.setLegalContext` (owner-only); `matter.proposeLegalContext` (agent).
**State ownership:** `matters` owns proceedings and matter legal context; `context` owns resolution and assemblies.
**Surfaces:** UI proceeding tabs/selector; CLI, MCP, agent read.
**Verification:** writ scenario with two proceedings in different courts/rules; unresolved fields produce clarification prompts; agent cannot set legal context, human can; `matter.resolveContext` returns rule IDs, not prompt text; `npm run check` green.
**Decisions:** D-07, D-08, D-19, D-34, D-51.
**Architecture:** [§10.1 matter and proceeding](architecture.md#101-matter-and-proceeding) · [§11.1 LegalContextResolver](architecture.md#111-legalcontextresolver) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-04.0`](../specs/FM-04.0.md)
**Intent:** Model multi-forum matters without hardcoding a court hierarchy.
**Harvey signal:** Knowledge / Legal Work — per-proceeding resolution for real litigation.

## FM-05.0 — Context Assembler and CitationRef Bundle

**Sequence:** 11 · **Tier:** Context foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-04.0
**Owner:** `context`; feature context providers.
**Public contract:** `context.assemble`, `context.explain`, `context.citations`.
**State ownership:** `context` owns context assemblies and profile configuration; reads providers through public contracts.
**Surfaces:** UI, CLI, MCP, agent runtime.
**Verification:** drafting prompt includes accepted facts and citations; full corpus is not loaded; source refs survive into review/memory; context hash is reproducible; `npm run check` green.
**Decisions:** D-11, D-31, D-33, D-34, D-35, D-53.
**Architecture:** [§10.8 CitationRef](architecture.md#108-citationref) · [§11 context and memory](architecture.md#11-context-and-memory-architecture) · [§12.8 intelligence composition](architecture.md#128-intelligence-composition)
**Spec:** [`FM-05.0`](../specs/FM-05.0.md)
**Intent:** Make context bounded, cited, reproducible, and provider-composed.
**Harvey signal:** Vault / Memory — bounded cited context instead of an opaque long prompt.

## FM-06.0 — Structured Memory Completion

**Sequence:** 12 · **Tier:** Context foundation · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-05.0
**Owner:** `memory`.
**Public contract:** `memory.propose`, `memory.list`, `memory.promote`, `memory.supersede`.
**State ownership:** `memory` owns entries, promotion, supersession.
**Surfaces:** UI memory review/promote/supersede; CLI, MCP, agent.
**Verification:** corrected fact replaces the old one and old remains auditable; unverified suggestion is not injected as fact; agent promotion requires approval; `npm run check` green.
**Decisions:** D-31, D-32, D-33, D-35.
**Architecture:** [§10.7 memory](architecture.md#107-memory) · [§11.3 state tiers](architecture.md#113-state-tiers)
**Spec:** [`FM-06.0`](../specs/FM-06.0.md)
**Intent:** Make memory epistemic state explicit, not implicit model recall.
**Harvey signal:** Memory / Facts — explicit tiers, supersession, and provenance.

## FM-07.0 — Document Processing, OCR, Knowledge Retrieval

**Sequence:** 13 · **Tier:** Knowledge foundation · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-02.0, FM-05.0
**Owner:** `documents` (processors), `knowledge` (retrieval/index).
**Public contract:** `document.processor` port; `knowledge.retrieval` adapter; `knowledge.index/query/status/remove`.
**State ownership:** `documents` owns processors and index hooks; `knowledge` owns index/chunks.
**Surfaces:** UI knowledge search with citations; CLI, MCP, agent.
**Verification:** index 300 docs and query returns cited top-K; OCR provider can be replaced; unsupported format fails explicitly; unavailable provider falls back or fails visibly; scope isolation holds; `npm run check` + search E2E.
**Decisions:** D-02, D-03, D-16, D-35, D-54.
**Architecture:** [§13.1 document.processor](architecture.md#131-documentprocessor) · [§13.2 knowledge.retrieval](architecture.md#132-knowledgeretrieval) · [§10.3 scope rules](architecture.md#103-scope-rules) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-07.0`](../specs/FM-07.0.md)
**Intent:** Make indexing rebuildable, scoped, and provider-backed.
**Harvey signal:** Vault / Knowledge — rebuildable local indexes and replaceable OCR/retrieval.

## FM-08.0 — Skills Catalogue and Extension Skill Roots

**Sequence:** 14 · **Tier:** Extension foundation · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-01.1
**Owner:** `skills` + runtime.
**Public contract:** `skill.list`, `skill.describe`, `skill.read` (runtime), `skill.audit`.
**State ownership:** `skills` owns catalogue metadata/path/hash/permissions; skills hold no business state.
**Surfaces:** UI skill browser/install visibility; CLI, MCP, agent.
**Verification:** installed plugin `SKILL.md` is readable; path escape is blocked; profile skills resolve; agent cannot read outside validated roots; `npm run check` green.
**Decisions:** D-02, D-03, D-21, D-22, D-27.
**Architecture:** [§12.5 skills](architecture.md#125-skills) · [§8 extension model](architecture.md#8-extension-model) · [§18.1 process isolation](architecture.md#181-process-isolation)
**Spec:** [`FM-08.0`](../specs/FM-08.0.md)
**Intent:** Make portable skills real without giving them authority or state.
**Harvey signal:** Ecosystem / Agents — portable skills, not vendor prompt packs.

---

# Orchestration

## FM-09.0 — Workflow Engine

**Sequence:** 15 · **Tier:** Orchestration foundation · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-01.2, FM-08.0
**Owner:** `workflows`.
**Public contract:** `workflow.define/publish/start/advance/complete/cancel/get/list`.
**State ownership:** `workflows` owns definitions/instances/events/transitions.
**Surfaces:** UI start/status/actions; CLI, MCP, agent step execution.
**Verification:** intake workflow runs end-to-end; restart resumes; illegal transition is rejected; approval and verification steps create authoritative records; `npm run check` + E2E.
**Decisions:** D-22, D-23, D-27, D-39.
**Architecture:** [§12.6 workflow](architecture.md#126-workflow) · [§7.4 approval](architecture.md#74-approval) · [§10.5 verification](architecture.md#105-verification)
**Spec:** [`FM-09.0`](../specs/FM-09.0.md)
**Intent:** Provide one durable engine for editable workflows and locked procedures.
**Harvey signal:** Legal Work Orchestration — durable execution and audit, not prompt-only chains.

## FM-10.0 — Procedures and Presentation Profiles

**Sequence:** 16 · **Tier:** Legal orchestration · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-04.0, FM-09.0
**Owner:** `procedures`; `editor`/export for presentation.
**Public contract:** `procedure.define/import/list/get`; presentation get/apply; `procedure.provider`.
**State ownership:** `procedures` owns locked definitions/sign-off/version; `workflows` owns instance state; `editor` applies presentation.
**Surfaces:** UI procedure checklist/deadlines and formatting preview; CLI, MCP, agent.
**Verification:** SLP counter-affidavit procedure includes filing/deadline/annexure/verification requirements; presentation applies paper/margins/font/spacing; locked definition cannot be edited; rule version is pinned; `npm run check` green.
**Decisions:** D-18, D-19, D-25, D-27.
**Architecture:** [§9.3 LegalRule](architecture.md#93-legalrule) · [§9.5 precedence](architecture.md#95-precedence) · [§12.7 procedure](architecture.md#127-procedure) · [§14 documents and editor](architecture.md#14-documents-and-editor)
**Spec:** [`FM-10.0`](../specs/FM-10.0.md)
**Intent:** Compile signed rules into locked procedural definitions instead of a second engine.
**Harvey signal:** Legal Work Orchestration / Contract Intelligence — signed procedure, not an editable prompt.

## FM-11.0 — Review Inbox

**Sequence:** 17 · **Tier:** Workbench · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-00.4, FM-09.0
**Owner:** `review-inbox`.
**Public contract:** `inbox.list`, `inbox.count`, `inbox.dismiss`, `inbox.snooze`.
**State ownership:** only per-user `readAt`, `dismissedAt`, `snoozedUntil`; no record copies.
**Surfaces:** UI inbox with deep links; CLI, MCP, agent.
**Verification:** items dedupe across providers; ACL is correct for staff/owner; one provider failure does not blank the inbox; dismiss/snooze persists; `npm run check` + E2E.
**Decisions:** D-28, D-43, D-54.
**Architecture:** [§15 Review Inbox](architecture.md#15-review-inbox) · [§16 security](architecture.md#16-security-and-authority) · [§11.3 state tiers](architecture.md#113-state-tiers)
**Spec:** [`FM-11.0`](../specs/FM-11.0.md)
**Intent:** One human triage surface that projects source records without copying them.
**Harvey signal:** Legal Work Orchestration / Overview — unified human triage across obligations.

---

# Intelligence and Extensibility

## FM-12.0 — Agent Delegation and Durable Jobs

**Sequence:** 18 · **Tier:** Intelligence · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-07.0, FM-08.0, FM-09.0
**Owner:** `agents`, `jobs`.
**Public contract:** `agent.delegate`; delegation state; one durable job kind for delegation.
**State ownership:** `agents` owns assignments/delegations/sessions; `jobs` owns durable work definitions/results.
**Surfaces:** UI delegation status/result cards; agent and MCP.
**Verification:** 300-document chronology fan-out returns structured rows; child cannot approve or write evidence; restart recovery works; parent context remains bounded; `npm run check` + E2E.
**Decisions:** D-22, D-23, D-29, D-30, D-35.
**Architecture:** [§12.1 agent](architecture.md#121-agent) · [§12.4 delegation](architecture.md#124-delegation) · [§11.3 state tiers](architecture.md#113-state-tiers) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-12.0`](../specs/FM-12.0.md)
**Intent:** Context-isolated fan-out with structured cited results, not a second runtime.
**Harvey signal:** Agents / Vault — source-cited structured delegation, not a black-box agent.

## FM-13.0 — Research Providers and Connectors

**Sequence:** 19 · **Tier:** Knowledge · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-05.0
**Owner:** `research`, `connectors`, `plugin-host`.
**Public contract:** `research.search`, `research.fetch`, provider list/route; `research.provider`.
**State ownership:** `research` owns provider orchestration and result routing; `memory` stores research findings; `extensions` owns provider records.
**Surfaces:** UI research pane/provider status; CLI, MCP, agent.
**Verification:** swap provider without changing consumers; offline fallback works; egress outside allowlist is blocked; citations retained; `npm run check` green.
**Decisions:** D-02, D-03, D-11, D-12, D-13, D-33.
**Architecture:** [§8 extension model](architecture.md#8-extension-model) · [§13.3 research.provider](architecture.md#133-researchprovider) · [§9 legal knowledge](architecture.md#9-legal-knowledge-model) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-13.0`](../specs/FM-13.0.md)
**Intent:** Bring any legal database or offline corpus without vendor lock-in.
**Harvey signal:** Partnerships / Knowledge — replaceable research connectors with offline fallback.

## FM-14.0 — Personal Library

**Sequence:** 20 · **Tier:** Knowledge · **Readiness:** Architectural conflict · **Status:** target
**Prerequisites:** FM-02.0, FM-07.0
**Owner:** `documents` personal scope, `knowledge` personal index.
**Public contract:** personal-scope document/knowledge operations; share-to-matter copy/reference.
**State ownership:** `documents` owns personal bytes/scope; `knowledge` owns personal index; `matters` owns any matter copy/reference.
**Surfaces:** UI personal library browser/share; CLI, MCP, agent.
**Verification:** another user cannot read personal items; share creates a matter copy/reference with provenance; drafting cites personal material but does not treat it as authority; `npm run check` green.
**Decisions:** D-15, D-16, D-43.
**Architecture:** [§10.2 document](architecture.md#102-document) · [§10.3 scope rules](architecture.md#103-scope-rules) · [§9.7 libraries](architecture.md#97-personalfirmmatter-libraries) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-14.0`](../specs/FM-14.0.md)
**Intent:** Lawyer-owned know-how without confidentiality leakage or a second storage system.
**Harvey signal:** Knowledge / Memory — private personal know-how with explicit non-binding provenance.

## FM-15.0 — Firm Library

**Sequence:** 21 · **Tier:** Knowledge · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-02.0, FM-07.0
**Owner:** `documents` firm scope, `knowledge`, firm policy.
**Public contract:** firm-scope document/knowledge operations.
**State ownership:** `documents` owns firm bytes/scope; `knowledge` owns firm index; `context` owns firm policy records.
**Surfaces:** UI firm library; CLI, MCP, agent.
**Verification:** staff access follows policy and owner curation; matter copy retains firm provenance; version history is visible; `npm run check` green.
**Decisions:** D-15, D-16, D-43.
**Architecture:** [§10.3 scope rules](architecture.md#103-scope-rules) · [§9.7 libraries](architecture.md#97-personalfirmmatter-libraries) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-15.0`](../specs/FM-15.0.md)
**Intent:** A firm-owned local precedent bank with provenance, not a cloud bucket.
**Harvey signal:** Knowledge / Spaces — firm-owned local precedent with versioning and provenance.

## FM-16.0 — Horizon Scanning

**Sequence:** 22 · **Tier:** Legal knowledge · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-03.0, FM-11.0
**Owner:** `legal-sources`, `review-inbox`.
**Public contract:** source sync/list diffs/impact/sign-off; `inbox.*`.
**State ownership:** `legal-sources` owns versions/diffs/impact; `review-inbox` owns per-user state; running instances pin old versions.
**Surfaces:** UI change feed/affected matters; CLI, MCP, agent.
**Verification:** a rule update affects a matching matter; an inbox item is created and the owner signs off; a running instance stays pinned to the old version; audit records the change; `npm run check` green.
**Decisions:** D-17, D-19, D-43.
**Architecture:** [§9.6 versioning](architecture.md#96-versioning-and-horizon-scanning) · [§9.5 precedence](architecture.md#95-precedence) · [§15 Review Inbox](architecture.md#15-review-inbox)
**Spec:** [`FM-16.0`](../specs/FM-16.0.md)
**Intent:** Source-verified, versioned impact instead of opaque alerts.
**Harvey signal:** Horizon Scanning — source diff, rule impact, inbox, owner sign-off.

## FM-17.0 — Matter, Procedural, and Drafting Intelligence Workflows

**Sequence:** 23 · **Tier:** Intelligence · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-05.0, FM-06.0, FM-07.0, FM-08.0, FM-09.0, FM-10.0, FM-11.0, FM-12.0
**Owner:** `workflows` + `memory` + `review-tables` + `documents` + `procedures` + `verification`.
**Public contract:** workflow capabilities; no new engine. Each step uses an owned feature contract.
**State ownership:** each owner keeps its state; workflow instance state is durable in `workflows`.
**Surfaces:** UI and agent.
**Verification:** scenario I end-to-end (SLP proceeding, fact extraction, authority research, counter-affidavit draft, verification, owner approval, PDF export); all artifacts cited/pinned; restart/recovery works; `npm run check` + E2E.
**Decisions:** D-23, D-24, D-25, D-26, D-30, D-35.
**Architecture:** [§12.8 intelligence composition](architecture.md#128-intelligence-composition) · [§9.4 consumers](architecture.md#94-consumers) · [§10.4 review tables](architecture.md#104-review-tables) · [§10.5 verification](architecture.md#105-verification) · [§14 documents and editor](architecture.md#14-documents-and-editor)
**Spec:** [`FM-17.0`](../specs/FM-17.0.md)
**Spec sections:** FM-17.1 Matter intelligence · FM-17.2 Procedural intelligence · FM-17.3 Drafting intelligence.
**Intent:** Compose intelligence from owned features, not a god agent or a new engine.
**Harvey signal:** Facts & Chronologies / Agents / Legal Work Orchestration — source-pinned, human-accepted truth.

## FM-17.4 — Contract Intelligence Workflow

**Sequence:** 24 · **Tier:** Intelligence · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-10.0, FM-17.0
**Owner:** `workflows` + `review-tables` + `documents` + `practice`; a contract-type pack contributes schemas/skills.
**Public contract:** reuses contract review/drafting capabilities; `reviewTable.schema`; `practiceArea.config`; document fork/merge.
**State ownership:** `review-tables` owns rows; `documents` owns forks/merges/versions; `workflows` owns instance; `practice` contributes pack metadata.
**Surfaces:** UI and agent.
**Verification:** review a contract against a playbook and produce cited rows; draft/redline with approved clauses; verification/approval; export; `npm run check` + contract-workflow E2E.
**Decisions:** D-14, D-24, D-26, D-27.
**Architecture:** [§12.8 intelligence composition](architecture.md#128-intelligence-composition) · [§8.2 provides and contributions](architecture.md#82-provides-vs-contributions) · [§10.4 review tables](architecture.md#104-review-tables) · [§14 documents and editor](architecture.md#14-documents-and-editor)
**Spec:** [`FM-17.4`](../specs/FM-17.4.md)
**Intent:** Prove the practice-pack model on contract review without a proprietary agent builder.
**Harvey signal:** Contract Intelligence — open practice pack + local review table + document authority.

## FM-18.0 — Review Tables v2

**Sequence:** 25 · **Tier:** Workbench · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-07.0, FM-12.0
**Owner:** `review-tables`.
**Public contract:** `reviewTable.*`; `reviewTable.schema` contribution.
**State ownership:** `review-tables` owns tables, rows, provenance, row status.
**Surfaces:** UI table builder/bulk review/provenance; CLI, MCP, agent.
**Verification:** a 300-document table is generated by delegation; agent rows stay `unreviewed`; a human accepts rows; firm/portfolio table works; `npm run check` + E2E.
**Decisions:** D-10, D-28, D-35, D-43.
**Architecture:** [§10.4 review tables](architecture.md#104-review-tables) · [§12.4 delegation](architecture.md#124-delegation) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-18.0`](../specs/FM-18.0.md)
**Intent:** Open schema, per-row provenance, human acceptance at scale.
**Harvey signal:** Review Tables / Contract Intelligence — per-row provenance and human acceptance.

## FM-19.0 — Dynamic Editor Adapter Registry and External Editors

**Sequence:** 26 · **Tier:** Extensibility · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-01.1, FM-02.0
**Owner:** `editor`, `documents`, Electron host.
**Public contract:** `editor.*`; `EditorAdapterRegistry`; descriptor-based `rendererKind`/`hostProtocol`/`availability`.
**State ownership:** `editor` owns sessions/adapters/read-only; `documents` owns bytes/versions.
**Surfaces:** UI adapter picker/status; CLI, MCP, agent.
**Verification:** a plugin editor works; missing Euro-Office degrades to viewer/fork; no document/editor coupling; `npm run check` + E2E.
**Decisions:** D-02, D-03, D-37, D-38.
**Architecture:** [§14 documents and editor](architecture.md#14-documents-and-editor) · [§8.5 built-ins](architecture.md#85-built-ins) · [§18.1 process isolation](architecture.md#181-process-isolation)
**Spec:** [`FM-19.0`](../specs/FM-19.0.md)
**Intent:** Replaceable local editors without format lock-in or document mutation.
**Harvey signal:** Partnerships / Ecosystem — user-chosen editors with document authority preserved.

## FM-20.0 — Intake, Conflict Check, Routing

**Sequence:** 27 · **Tier:** Workbench · **Readiness:** Architecture supported · **Status:** target
**Prerequisites:** FM-02.0, FM-09.0, FM-11.0
**Owner:** `intake` workflow, `clients`, `parties`, `matters`, `review-inbox`.
**Public contract:** `intake.*`; conflict-check read contract.
**State ownership:** `intake` owns workflow/projection; `contacts` owns identity; `clients`/`parties` own role links; `matters` owns matter/assignment; `review-inbox` owns per-user state.
**Surfaces:** UI intake form/conflict results/approval; CLI, MCP, agent.
**Verification:** conflict is detected and blocked until owner decision; matter is created with classification/proceeding; audit records the decision; `npm run check` + E2E.
**Decisions:** D-09, D-24, D-49.
**Architecture:** [§10.9 contact/client/party](architecture.md#109-contact-client-party) · [§9.5 precedence](architecture.md#95-precedence) · [§12.6 workflow](architecture.md#126-workflow) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-20.0`](../specs/FM-20.0.md)
**Intent:** Local CRM/conflict check with auditable owner approval.
**Harvey signal:** Intake — guided intake + conflict check + owner approval.

## FM-21.0 — Browser Capture and Authority Ingestion

**Sequence:** 28 · **Tier:** Knowledge · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-02.0, FM-05.0
**Owner:** `research`, `documents`, desktop browser.
**Public contract:** `document.register`; citation capture; `CitationRef`.
**State ownership:** `documents` owns captured bytes/hash; `research` owns capture orchestration; browser session scope is explicit.
**Surfaces:** UI capture action; CLI, agent.
**Verification:** capture a court order into matter evidence with hash; URL citation works; no cross-matter browser leakage; `npm run check` green.
**Decisions:** D-11, D-16, D-36, D-43.
**Architecture:** [§13.4 browser research](architecture.md#134-browser-research) · [§10.2 document](architecture.md#102-document) · [§10.8 CitationRef](architecture.md#108-citationref) · [§16 security](architecture.md#16-security-and-authority)
**Spec:** [`FM-21.0`](../specs/FM-21.0.md)
**Intent:** Capture research into hash-bound records without making the browser an authority.
**Harvey signal:** Vault / Knowledge — seamless local capture into hash-bound records.

## FM-22.0 — MCP/CLI/Tool-Loadout Completion

**Sequence:** 29 · **Tier:** Surfaces · **Readiness:** Partially implemented · **Status:** target
**Prerequisites:** FM-01.2
**Owner:** `src/mcp`, `src/cli`, `src/transport`, desktop client.
**Public contract:** generated MCP safe tools + `capability_search`/`capability_describe`/`capability_execute`; CLI aliases or generic `mvryks call`; `expandTools` loadout audit.
**State ownership:** none; projections only.
**Surfaces:** MCP, CLI, desktop, agent.
**Verification:** contract parity holds; agent is denied outside its allowlist; CLI/MCP/desktop invoke the same capability; `npm run check` green.
**Decisions:** D-20, D-21, D-39, D-48, D-55.
**Architecture:** [§7.1 capability](architecture.md#71-capability) · [§12.3 tool loadout](architecture.md#123-tool-loadout) · [§18.7 checks](architecture.md#187-checks)
**Spec:** [`FM-22.0`](../specs/FM-22.0.md)
**Spec sections:** FM-22.1 MCP projection · FM-22.2 CLI projection · FM-22.3 tool-loadout visibility.
**Intent:** Make the capability surface transparent and bounded on every interface.
**Harvey signal:** Agents / Ecosystem — transparent capability surface, no bypass tools.

---

# Quality and Release

## FM-23.0 — Evals

**Sequence:** 30 · **Tier:** Quality · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-17.0, FM-17.4
**Owner:** `evals` (target).
**Public contract:** `eval.*` (target); datasets and scoring.
**State ownership:** no authoritative product state; eval artifacts only.
**Surfaces:** CLI, CI.
**Verification:** eval suite runs and records a baseline; regressions block release.
**Decisions:** D-44, D-48.
**Architecture:** [§19 testing](architecture.md#19-testing-strategy) · [§18.7 checks](architecture.md#187-checks)
**Spec:** [`FM-23.0`](../specs/FM-23.0.md)
**Intent:** Local, inspectable evaluation of legal-work quality without a black-box vendor.
**Harvey signal:** Agents / Contract Intelligence — inspectable quality gate.

## FM-24.0 — Packaging and Installer

**Sequence:** 31 · **Tier:** Release · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-23.0
**Owner:** release/packaging.
**Public contract:** packaging/install and upgrade commands.
**State ownership:** release artifacts only; workspace/DB remain user-owned.
**Surfaces:** CLI.
**Verification:** packaged app runs on a clean machine; upgrade preserves workspace/DB; `npm run check` + packaged smoke.
**Decisions:** D-01, D-36, D-44.
**Architecture:** [§3.1 processes](architecture.md#31-processes) · [§17 persistence](architecture.md#17-persistence-and-migrations) · [§19 testing](architecture.md#19-testing-strategy)
**Spec:** [`FM-24.0`](../specs/FM-24.0.md)
**Intent:** Local install without a cloud dependency.
**Harvey signal:** Overview — local install, no cloud tenant.

## FM-25.0 — LAN/SMB Multi-PC Acceptance

**Sequence:** 32 · **Tier:** Release · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-24.0
**Owner:** release/transport.
**Public contract:** LAN access and SMB document access configuration.
**State ownership:** SQLite stays owner-local; transport configuration is release-owned.
**Surfaces:** UI, CLI.
**Verification:** staff PC reads matter records and SMB docs; SQLite remains owner-local; auth/ACL tests pass.
**Decisions:** D-01, D-28, D-36, D-43.
**Architecture:** [§2 invariants](architecture.md#2-invariants) · [§3.1 processes](architecture.md#31-processes) · [§16 security](architecture.md#16-security-and-authority) · [§17 persistence](architecture.md#17-persistence-and-migrations)
**Spec:** [`FM-25.0`](../specs/FM-25.0.md)
**Intent:** Firm LAN access without cloud hosting or a second database.
**Harvey signal:** Spaces — firm LAN access with local SQLite locality.

## FM-26.0 — External Office Editors/Add-ins

**Sequence:** 33 · **Tier:** Extensibility · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-19.0
**Owner:** `editor`.
**Public contract:** external adapter contract; consent and save-back with hash/approval.
**State ownership:** `editor` owns sessions; `documents` owns versions/hashes.
**Surfaces:** UI, CLI.
**Verification:** round-trip edit produces a version/hash; approved document stays read-only without approval; `npm run check` green.
**Decisions:** D-04, D-37, D-38, D-55.
**Architecture:** [§14 documents and editor](architecture.md#14-documents-and-editor) · [§8.4 runtime isolation](architecture.md#84-runtime-isolation)
**Spec:** [`FM-26.0`](../specs/FM-26.0.md)
**Intent:** User-chosen office tools with document authority preserved.
**Harvey signal:** Partnerships — external editors without format lock-in.

## FM-27.0 — Release/CI Gate

**Sequence:** 34 · **Tier:** Release · **Readiness:** Requires extension · **Status:** target
**Prerequisites:** FM-24.0, FM-25.0, FM-26.0
**Owner:** CI/release.
**Public contract:** `npm run check` + `npm run test:e2e` + packaged run.
**State ownership:** none; release evidence only.
**Surfaces:** CI.
**Verification:** CI is green from a clean checkout; E2E artifacts are attached; release is blocked on failure.
**Decisions:** D-44, D-48, D-56.
**Architecture:** [§18.7 checks](architecture.md#187-checks) · [§19 testing](architecture.md#19-testing-strategy)
**Spec:** [`FM-27.0`](../specs/FM-27.0.md)
**Spec sections:** FM-27.1 CI gates · FM-27.2 release evidence.
**Intent:** Make quality a gate, not a review opinion.
**Harvey signal:** Overview / Ecosystem — executable quality gate for agent-written code.

## FM-28.0 — Shared Spaces and Collaboration

**Sequence:** 35 · **Tier:** Deferred integration · **Readiness:** Requires extension · **Status:** deferred
**Prerequisites:** FM-02.0, FM-11.0, FM-15.0
**Owner:** future `spaces` feature; integration points only in the current architecture.
**Public contract:** `space.create/list/get/addMember/removeMember` (when built); reads `documents`/`threads`/`review-tables` through public contracts.
**State ownership:** `spaces` owns space records/memberships; it never copies matter records.
**Surfaces:** UI, CLI, MCP, agent (future).
**Verification:** when built — a firm space shares a precedent/template with staff; a matter space cannot leak into another matter/firm space; membership changes are audited; `npm run check` + space E2E.
**Decisions:** D-15, D-16, D-43.
**Architecture:** [§23.1 Shared Spaces](architecture.md#231-shared-spaces-and-collaboration-very-end) · [§10.3 scope rules](architecture.md#103-scope-rules)
**Spec:** [`FM-28.0`](../specs/FM-28.0.md)
**Intent:** Reserve the boundary without adding a network model now.
**Harvey signal:** Spaces — explicit local shared workspace with scoped membership, integrated later.

---

## 2. Dependency Graph

```text
FM-00.1 Authority
  -> FM-00.2 Integrity
  -> FM-00.3 Extension providers
  -> FM-00.4 Threads/approval interrupts

FM-00.1..00.4
  -> FM-01.1 Feature platform
  -> FM-01.2 Migrate capabilities
  -> FM-01.3 Retire duplicates

FM-01.2
  -> FM-02.0 Scope/artifact
       -> FM-03.0 Legal sources
            -> FM-04.0 Proceedings/resolver
                 -> FM-05.0 Context/citations
                      -> FM-06.0 Memory
                      -> FM-07.0 Knowledge/retrieval
                           -> FM-12.0 Delegation
                           -> FM-14.0 Personal library
                           -> FM-15.0 Firm library
                      -> FM-13.0 Research providers
            -> FM-10.0 Procedures/presentation
                 -> FM-17.0 Intelligence workflows
       -> FM-19.0 Editor registry
  -> FM-08.0 Skills
       -> FM-09.0 Workflow engine
            -> FM-10.0 Procedures
            -> FM-11.0 Review Inbox
            -> FM-12.0 Delegation
            -> FM-20.0 Intake
  -> FM-22.0 Surfaces

FM-03.0 + FM-11.0 -> FM-16.0 Horizon
FM-07.0 + FM-12.0 -> FM-18.0 Review Tables v2
FM-10.0 + FM-17.0 -> FM-17.4 Contract intelligence (FM-18.0 enriches it)
FM-17.0 -> FM-23.0 Evals -> FM-24.0 Packaging -> FM-25.0 LAN/SMB
FM-19.0 -> FM-26.0 External editors
FM-24.0 + FM-25.0 + FM-26.0 -> FM-27.0 Release gate
FM-27.0 -> FM-28.0 Shared spaces (deferred)
```

## 3. Release Gates

### Gate A — Hardening complete

FM-00.1–00.4 exit criteria pass; authority tests, approval interrupt/resume coordinator, thread binding; `npm run check` green.

### Gate B — Slice 7 complete

FM-01.1–01.3 complete; no `src/capabilities/domains`; feature map generated; generated desktop composition; E2E skeleton; `npm run check` + `test:e2e` green.

### Gate C — Legal foundation complete

FM-02.0–05.0 complete; scope, legal sources, proceedings, context/citations; personal/firm/legal-source isolation tests pass.

### Gate D — Orchestration complete

FM-08.0–11.0 complete; skills, workflow, procedures, inbox; intake/procedure E2E passes.

### Gate E — Intelligence complete

FM-12.0–18.0 complete; delegation, research, libraries, horizon, intelligence workflows, review tables; counter-affidavit E2E passes.

### Gate F — Extensibility complete

FM-19.0–22.0 complete; dynamic editors, intake, browser capture, surfaces.

### Gate G — Release

FM-23.0–27.0 complete; evals, packaging, LAN/SMB, external editors, CI; FM-28.0 remains deferred.

## 4. Definition of Done for Every Item

1. Capability contract + handler + schema.
2. One owner; no duplicate service.
3. Transaction + audit where state changes.
4. Policy/approval behavior tested.
5. Generated CLI/MCP/desktop projections.
6. Feature-local integration tests.
7. Feature map entry and spec updated.
8. Relevant E2E flow or contract test.
9. `npm run check` green.
10. No unrelated module edits.

## 5. Deferred Scope

Not part of Step 7 acceptance and not claimed as implemented:

- multi-window desktop;
- RPC as a selectable transport;
- voice interaction;
- MCP Apps;
- real-time multi-user co-editing;
- shared spaces/collaboration (FM-28);
- external Word/LibreOffice add-ins beyond FM-26;
- agent-operated Word automation;
- external executable plugin sandbox beyond the current worker boundary;
- formal verification (TLA+/Lean);
- full evals/packaging/LAN acceptance before FM-23–FM-27.

If a deferred item is pulled into scope, it enters this map as a new sequence item with readiness, prerequisites, owner, contract, state, surfaces, and verification.

## 6. Harvey Coverage

Every Harvey capability has an owning FM and a differentiation signal on its card. Overview is delivered by the generated desktop shell/projection in FM-01.1/FM-01.3, not as a separate domain feature; it owns no legal state. Shared spaces/collaboration is FM-28 and is deferred; contract review/drafting is FM-17.4.
