# Maverick — Canonical Sequential Feature Map

**Date:** 2026-12-02  
**Status:** Phase D execution roadmap — adoption pending owner approval  
**Architecture:** `docs/architecture/phase-d-canonical-architecture.md`  
**Decision register:** `docs/architecture/phase-d-decision-register.md`  
**Exception policy:** `docs/architecture/architecture-exceptions.md`  
**Reasoning:** `docs/architecture/phase-d-exploration-report.md`

> This is the single ordered roadmap for Slice 7 and the remaining intended product. Each item is written to become an implementation spec. Execute in order; do not start an item until its prerequisites and exit criteria are met.

---

## 0. Rules for Using This Map

### 0.1 Ordering rules

1. **Hardening before feature work.** Authority and integrity corrections land before any workflow/editor/agent feature depends on them.
2. **Platform before migration.** The feature platform and generator land before moving the remaining `127` capabilities.
3. **Scope before libraries and legal sources.** Documents/knowledge scope must exist before personal/firm/legal-source libraries.
4. **Legal sources before procedures and intelligence.** Signed rules are the input to procedures, drafting, and horizon scanning.
5. **Context before drafting intelligence.** Drafting must consume accepted facts, authorities, and procedures through the assembler.
6. **Workflow engine before procedures and intelligence workflows.** Procedures are locked definitions in the same engine.
7. **Delegation after retrieval and skills.** Fan-out needs knowledge, skills, and structured result contracts.
8. **Inbox after the sources it projects.** Do not build Inbox before approvals, verification, workflows, tasks, and legal-source changes exist.
9. **No shared-root edits.** New capability = feature folder + generator.
10. **Every item ends green.** `npm run check` and the relevant E2E flow must pass.

### 0.2 Spec card format

Every item below specifies:

- sequence and name;
- tier and readiness;
- prerequisites;
- owner and boundary;
- capabilities/contracts/state;
- surfaces and UI;
- verification/exit criteria;
- Harvey benchmark and Maverick differentiation.

### 0.3 Readiness labels

`Implemented` · `Partially implemented` · `Architecture supported` · `Requires extension` · `Architectural conflict`

---

## 1. Sequence Summary

| # | Feature | Tier | Readiness | Prerequisites |
|---|---|---|---|---|
| FM-00.1 | Authority hardening | Foundational correction | Implemented + defect | None |
| FM-00.2 | Integrity hardening | Foundational correction | Implemented + defect | FM-00.1 |
| FM-00.3 | Extension provider correctness | Foundational correction | Partially implemented | FM-00.1/00.2 |
| FM-00.4 | Thread binding, case manager, D11 coordinator | Foundational correction | Partially implemented | FM-00.1/00.2 |
| FM-01.1 | Feature platform, generator, feature map, generated UI | Slice 7A | Requires extension | FM-00.1–00.4 |
| FM-01.2 | Migrate remaining capabilities into features | Slice 7B | Requires extension | FM-01.1 |
| FM-01.3 | Retire duplicate composition/surfaces | Slice 7C | Requires extension | FM-01.2 |
| FM-02.0 | Document/knowledge scope and artifact roles | Legal foundation | Architectural conflict | FM-01.2 |
| FM-03.0 | Legal sources, sections, rules | Legal foundation | Requires extension | FM-02.0 |
| FM-04.0 | Proceedings and legal-context resolution | Legal foundation | Requires extension | FM-02.0, FM-03.0 |
| FM-05.0 | Context assembler and CitationRef bundle | Context foundation | Requires extension | FM-03.0, FM-04.0 |
| FM-06.0 | Structured memory completion | Context foundation | Partially implemented | FM-05.0 |
| FM-07.0 | Document processing, OCR, knowledge retrieval | Knowledge foundation | Partially implemented | FM-02.0, FM-05.0 |
| FM-08.0 | Skills catalogue and extension skill roots | Extension foundation | Partially implemented | FM-01.1 |
| FM-09.0 | Workflow engine | Orchestration foundation | Requires extension | FM-01.2, FM-08.0 |
| FM-10.0 | Procedures and presentation profiles | Legal orchestration | Requires extension | FM-03.0, FM-04.0, FM-09.0 |
| FM-11.0 | Review Inbox | Workbench | Requires extension | FM-00.4, FM-09.0 |
| FM-12.0 | Agent delegation and durable jobs | Intelligence | Requires extension | FM-07.0, FM-08.0, FM-09.0 |
| FM-13.0 | Research providers and connectors | Knowledge | Requires extension | FM-03.0, FM-05.0 |
| FM-14.0 | Personal library | Knowledge | Architectural conflict | FM-02.0, FM-07.0 |
| FM-15.0 | Firm library | Knowledge | Requires extension | FM-02.0, FM-07.0 |
| FM-16.0 | Horizon scanning | Legal knowledge | Requires extension | FM-03.0, FM-11.0 |
| FM-17.0 | Matter/procedural/drafting intelligence workflows | Intelligence | Requires extension | FM-05.0-FM-12.0 |
| FM-17.4 | Contract intelligence workflow | Intelligence | Requires extension | FM-10.0, FM-17.0 |
| FM-18.0 | Review Tables v2 | Workbench | Partially implemented | FM-07.0, FM-12.0 |
| FM-19.0 | Dynamic editor adapter registry and external editors | Extensibility | Partially implemented | FM-01.1, FM-02.0 |
| FM-20.0 | Intake, conflict check, routing | Workbench | Architecture supported | FM-02.0, FM-09.0, FM-11.0 |
| FM-21.0 | Browser capture and authority ingestion | Knowledge | Partially implemented | FM-02.0, FM-05.0 |
| FM-22.0 | MCP/CLI/tool-loadout completion | Surfaces | Partially implemented | FM-01.2 |
| FM-23.0 | Evals | Quality | Requires extension | FM-17.0, FM-17.4; deferred timing |
| FM-24.0 | Packaging and installer | Release | Requires extension | FM-23.0; deferred timing |
| FM-25.0 | LAN/SMB multi-PC acceptance | Release | Requires extension | FM-24.0; deferred timing |
| FM-26.0 | External office editors/add-ins | Extensibility | Requires extension | FM-19.0; deferred timing |
| FM-27.0 | Release/CI gate | Release | Requires extension | FM-24.0, FM-25.0, FM-26.0 |
| FM-28.0 | Shared Spaces and Collaboration | Deferred integration | Requires extension | FM-02.0, FM-11.0, FM-15.0; deferred after release |

**Readiness note:** the sequence table uses implementation labels for readability. The canonical five-state readiness is normalized in Appendix C; `Deferred` is a timing note, not a sixth readiness state.

**Field coverage:** every item's exact owner/extension point is in Appendix B; every item's capabilities/contracts, state ownership, surfaces, and verification is in Appendix A. The cards define sequence intent and exit criteria.

---

# Foundational Corrections

## FM-00.1 — Authority Hardening

**Tier:** Foundational correction  
**Readiness:** Implemented + verified defects  
**Prerequisites:** None

**Owner/boundary:** `matters`, `review-tables`, `documents`, `PolicyService`, `MatterService`, `ReviewTableService`, `DocumentService`.

**Problem:** Agents can write legal context, accept/reject review rows, and open approved documents for edit without approval.

**Capabilities/contracts/state:**

- Remove `matter.setLegalContext` from `LEGAL_ALLOWED_PREFIXES`.
- Add `matter.proposeLegalContext` for agents, with `unverified_suggestion`/approval path and no legal-context write.
- `MatterService.setLegalContext` is human-owner-only (`ownerOnly: true`) and records per-field provenance.
- `ReviewTableService.create`/`updateRow`: agents may write only `unreviewed | in_review | flagged`; `accepted | rejected` require a human with matter access; table approval remains owner-only.
- `DocumentService.openEditorSession`: approved/evidence/legal-source artifacts force `readOnly=true` unless a valid `approvalId` is presented; otherwise offer fork.
- Policy tests for all three denials.

**Surfaces:**

- CLI/MCP/desktop: `matter.proposeLegalContext`; updated `reviewTable` status rules; editor open behavior.

**Verification:**

- Agent call to `matter.setLegalContext` → `DENY`.
- Agent call to `reviewTable.updateRow(status=accepted)` → `ValidationFailed`/`DENY`.
- Approved document `editor.open(mode=edit)` → read-only.
- Human owner legal-context write succeeds and audits; human staff row acceptance succeeds; agent paths fail.
- `npm run check` green.

**Harvey benchmark:** Agents / Facts & Chronologies. Maverick keeps human authority over legal classification and fact acceptance instead of letting an agent silently set the record.

---

## FM-00.2 — Integrity Hardening

**Tier:** Foundational correction  
**Readiness:** Implemented + verified defects  
**Prerequisites:** FM-00.1

**Owner/boundary:** `documents`, `review-tables`, `knowledge`.

**Changes:**

- `DocumentService.applyMerge` applies the exact `source_version_no`/`source_sha256`; drift fails with `FileConflict`.
- `ReviewTableService.create` validates all rows first and wraps table + rows in one transaction.
- `KnowledgeService.status` filters by actor-visible scope; no cross-matter counts.
- Remove unused caller-supplied legal-context fields from `ContextAssembler` input or document them as owner-approved overrides.

**Verification:**

- Merge proposal points at v1; source advances to v2; apply v1 succeeds with pinned bytes / apply with drift fails.
- Agent row missing provenance leaves no table.
- Staff status count excludes unassigned matters.
- Integration tests + `npm run check`.

**Harvey benchmark:** Vault / Review Tables. Maverick’s table and merge artifacts are reproducible, not opaque.

---

## FM-00.3 — Extension Provider Correctness

**Tier:** Foundational correction  
**Readiness:** Partially implemented  
**Prerequisites:** FM-00.1, FM-00.2

**Owner/boundary:** `src/extensions/manifest.ts`, `ExtensionRegistryService`, `ExtensionLifecycleService`, `EditorSessionService`, `KnowledgeService`, `PracticeConfigService`.

**Changes:**

- Lock canonical provider keys:
  `jurisdiction.provider`, `court.adapter`, `legal.source`, `citation.resolver`, `procedure.provider`, `practiceArea.config`, `workflow.provider`, `document.processor`, `knowledge.retrieval`, `research.provider`, `editor.engine.*`, `viewer.engine.*`, `extension.runtime`.
- Keep contribution-only contracts (`skill`, `customField.seed`, `matterType.seed`, `practiceArea.seed`, `reviewTable.schema`, `event.type`, `ui.panel`, `tool`/`command`/`hook`) out of `selectProvider`; their owning features read them directly from the registry.
- Materialize `manifest.provides` into active contributions at install; backfill existing rows.
- `selectProvider` merges built-ins, installed contributions, and materialized provides for provider contracts.
- Register built-in editor/viewer adapters through the same contribution metadata, not two lists.
- Remove hardcoded jurisdiction tokens from `PracticeConfigService.plan`; use installed `legalScope`/metadata.
- Add `provider.list` / `provider.route` capabilities (owner-only for route).

**Verification:**

- `india-legal` `court.adapter` and `citation.resolver` become selectable after install.
- `knowledge-rag` `knowledge.retrieval` becomes selectable.
- Plugin editor route fails cleanly if no runtime adapter, instead of silently using a built-in.
- Practice plan recognizes a new jurisdiction from manifest metadata.
- `check:contracts` + `check:generated` green.

**Harvey benchmark:** Ecosystem / Knowledge. Open provider routing replaces Harvey’s closed vendor integrations.

---

## FM-00.4 — Thread Binding, Case Manager, D11 Coordinator

**Tier:** Foundational correction  
**Readiness:** Partially implemented  
**Prerequisites:** FM-00.1, FM-00.2

**Owner/boundary:** `threads`, `workspace-sessions`, `agents`, `ApprovalService`, `Server.ts`, desktop `session.ts`.

**Changes:**

- Add `matter_case_manager(matter_id PK, thread_id UNIQUE, created_by, created_at)`.
- `WorkspaceSessionService.activeThreadId` selects the thread.
- Desktop chat key becomes `thread:<threadId>`.
- Agent start/run carries `threadId`; `threads.session_id` and `agent_sessions` bind.
- `ThreadService.create`/`ensureCaseManager` for the primary planning thread.
- Move D11 interrupt/resume orchestration from `Server.ts` to an `AgentApprovalCoordinator` in `agents`/kernel.
- `Server.ts` keeps transport/SSE only.

**Verification:**

- Matter opens with a case-manager thread; chat stays on it across reload.
- Agent resume after approval returns to the same thread/session.
- D11 restart recovery test passes with coordinator.
- `npm run check` + E2E thread flow.

**Harvey benchmark:** Memory / Agents. Maverick has durable matter continuity without making chat transcript authoritative.

---

# Slice 7

## FM-01.1 — Feature Platform, Generator, Feature Map, Generated UI

**Tier:** Slice 7A  
**Readiness:** Requires extension  
**Prerequisites:** FM-00.1–00.4

**Owner/boundary:** `tools/generate-capabilities.mjs`, `tools/check-features.mjs`, `tools/check-renderer.mjs`, `src/features/*`, `apps/desktop/src/features/*`, `packages/client-framework`.

**Changes:**

- Generalize `check:features` to auto-discover every `src/features/*` (anatomy, ownership, cross-feature imports, no DB/AppLayer).
- Add feature manifest for desktop contributions (`tabs`, `cards`, `navItems`, `commands`).
- Generate `docs/feature-map.md` + `docs/feature-map.json`.
- Generate desktop `commands.ts` and contribution registry; `RightPane`/`ConversationCardHost` consume generated registries.
- Add `test:e2e` harness (Playwright Electron + daemon + runtime) with seeded workspace; at least Home/Matter/Chat/Document/Approval flows.
- Slim `session.ts` to shell/workspace/active scope/chat transport; feature event/card hydration moves to features.

**Verification:**

- Add a synthetic `procedures` feature folder; generator adds CLI/MCP/desktop/feature map without editing `RightPane`/card host/commands.
- `check:features` catches a cross-feature internal import and missing anatomy for a non-pilot.
- `test:e2e` boots and screenshots.
- `npm run check` green.

**Harvey benchmark:** Ecosystem / developer simplicity. Coding agents add isolated features without shared-root edits.

---

## FM-01.2 — Migrate Remaining Capabilities Into Features

**Tier:** Slice 7B  
**Readiness:** Requires extension  
**Prerequisites:** FM-01.1

**Owner/boundary:** `src/features/*`; retire `src/capabilities/domains/*`.

**Migration groups (all 127 names preserved):**

- `workspace` / `auth` / `actors` / `audit` / `system` / `service`.
- `clients` / `contacts` / `parties` / `matter-types` / `practice-areas` / `custom-fields`.
- `tasks` / `scheduling` / `hearings` / `dashboard`.
- `threads` / `workspace-sessions`.
- `memory` / `knowledge` / `context` / `practice`.
- `approvals` / `verification` (move remaining approvals/verification legacy handlers).
- `agents` / `jobs` / `codemode`.
- `extensions` / `practice`.
- Capability discovery/notes/today.

**Changes:**

- Move contract schemas into feature `contract.ts`; retire `src/capabilities/schemas.ts`.
- Preserve capability names, schemas, permissions, aliases, MCP exposure.
- Feature-local tests.
- `AppServices` remains composition-root only; handlers declare their own service requirements.

**Verification:**

- Contract fingerprint unchanged (names/schemas/permissions).
- `src/capabilities/domains` empty.
- `check:features` all features.
- `npm run check`.

**Harvey benchmark:** Overview / Spaces. One coherent workspace ownership model rather than stage-named capability bundles.

---

## FM-01.3 — Retire Duplicate Composition and Surfaces

**Tier:** Slice 7C  
**Readiness:** Requires extension  
**Prerequisites:** FM-01.2

**Changes:**

- Retire `makeExtraRoutes` legacy `/capability` and `/agent/*` aliases after clients migrate; keep one typed `MvryksApi` + `/events`.
- Remove dead desktop channels and untyped `invoke` paths.
- Fold `FileBrokerService` internals into `DocumentService`; preserve `matter.*` capability names.
- Split `MaverickSupervisor` into worker process manager, session coordinator, credential bridge.
- Colocate schemas; delete the monolith.
- Remove “pack” terminology from code/docs.

**Verification:**

- CLI/MCP/desktop use one API.
- No duplicate route in `Server.ts`.
- `FileBroker` capability behavior unchanged.
- Supervisor tests; restart/reconnect.
- `npm run check`.

**Harvey benchmark:** Overview. A single transparent surface instead of closed/duplicated APIs.

---

# Legal and Scope Foundations

## FM-02.0 — Document/Knowledge Scope and Artifact Roles

**Tier:** Legal foundation  
**Readiness:** Architectural conflict  
**Prerequisites:** FM-01.2

**Owner/boundary:** `documents`, `knowledge`, `review-tables`, `matters`, `documents.public`.

**Changes:**

- Add `scope_kind` (`matter | personal | firm | legal_source`), nullable `matter_id`, `scope_owner_id`, `legal_source_id`.
- Add `artifactRole` and `reviewStatus`; map legacy `status`/`lifecycle_state` as compatibility projections.
- Resolve paths by scope:
  `Matters/`, `Libraries/personal/<user>/`, `Libraries/firm/`, `LegalSources/`.
- ACL:
  matter = assignments; personal = owner only; firm = staff policy; legal source = read-all/signed.
- `knowledge_documents` mirrors scope; queries scoped.
- `review_tables` scope `matter | firm`; no personal.
- `verification` remains matter-only; `approvals` matter optional.

**Verification:**

- Personal document register/read/search only owner.
- Firm document readable by staff, not cross-firm.
- Legal source readable, immutable.
- Existing matter rows migrate.
- No cross-scope query.
- `npm run check`.

**Harvey benchmark:** Vault / Spaces / Knowledge. Local personal/firm libraries with explicit provenance, not a shared cloud bucket.

---

## FM-03.0 — Legal Sources, Sections, Rules

**Tier:** Legal foundation  
**Readiness:** Requires extension  
**Prerequisites:** FM-02.0

**Owner/boundary:** `legal-sources`; extension contracts `legal.source`, `citation.resolver`.

**Changes:**

- `LegalSource`, `LegalSourceSection`, `LegalRule`, `LegalSourceVersion`, `SourceVersionDiff`.
- Sign-off, effective dates, reference-date basis, specificity, rule categories.
- Precedence/conflict resolver.
- Migrate/extend `legal_authorities` into the legal-source model (case-law kind) rather than a parallel registry.
- Capabilities: `legalSource.register`, `legalSource.sign`, `legalSource.list/get`, `legalSource.rules`, `legalSource.diff`, `legalSource.resolve`.
- UI: source library, rule inspection, sign-off.
- MCP/agent read; owner-only write/sign.

**Verification:**

- One court rulebook yields jurisdiction/procedure/pleading/presentation/limitation rules.
- Two consumers use same `ruleId`/`sourceSha256`.
- Effective-date filtering and conflict finding.
- Source update diff; old version retained.
- `npm run check`.

**Harvey benchmark:** Knowledge / Horizon Scanning. Signed, effective-dated, inspectable law vs opaque retrieval.

---

## FM-04.0 — Proceedings and Legal-Context Resolution

**Tier:** Legal foundation  
**Readiness:** Requires extension  
**Prerequisites:** FM-02.0, FM-03.0

**Owner/boundary:** `matters`, `context` (resolver).

**Changes:**

- `matter_proceedings` entity; optional proceeding link on hearings.
- `LegalContextResolver` owns applicability/provenance/conflicts/clarifications only; remove facade behavior.
- Resolve per proceeding; matter-level defaults remain.
- `matter.setLegalContext` is human-owner-only; `matter.proposeLegalContext` is the agent path.
- Capabilities: proceeding create/update/list; resolve context; set/propose legal context.
- UI: proceeding tabs/selector.

**Verification:**

- Writ scenario: two proceedings with different courts/rules.
- Unresolved fields produce clarification prompts.
- Agent cannot set; human can.
- `matter.resolveContext` returns rule IDs, not prompt text.
- `npm run check`.

**Harvey benchmark:** Knowledge / Legal Work. Multi-forum matters without hardcoded court hierarchy.

---

## FM-05.0 — Context Assembler and CitationRef Bundle

**Tier:** Context foundation  
**Readiness:** Requires extension  
**Prerequisites:** FM-03.0, FM-04.0

**Owner/boundary:** `context`; feature context providers.

**Changes:**

- Canonical `CitationRef`.
- `ContextAssembler` orchestrates providers: matters, memory, knowledge, procedures, skills, thread summary.
- Token budget, dedupe, authority tiers, citations, `contextHash`.
- Persist context assemblies; audit.
- Remove caller-supplied legal fields or make explicit owner-approved overrides.
- Capabilities: `context.assemble`, `context.explain`, `context.citations`.
- Agent runtime consumes bundle.

**Verification:**

- Drafting prompt includes accepted facts and citations.
- Full corpus is not loaded.
- Source refs survive into review/memory.
- Context hash reproducible.
- `npm run check`.

**Harvey benchmark:** Vault / Memory. Bounded, cited context instead of an opaque long-context prompt.

---

## FM-06.0 — Structured Memory Completion

**Tier:** Context foundation  
**Readiness:** Partially implemented  
**Prerequisites:** FM-05.0

**Owner/boundary:** `memory`.

**Changes:**

- `superseded_by` chaining on correction/replacement.
- `sourceRefs: CitationRef[]` validation.
- Promotion rules: human accepted facts/decisions; agent requires approval.
- Default reads exclude superseded.
- Context provider includes accepted facts/open issues.
- UI: memory review/promote/supersede.
- Capabilities: propose/list/promote/supersede.

**Verification:**

- Corrected fact supersedes old; old remains auditable.
- Unverified suggestion is not injected as fact.
- Agent promotion requires approval.
- `npm run check`.

**Harvey benchmark:** Memory / Facts. Explicit epistemic tiers instead of implicit model memory.

---

## FM-07.0 — Document Processing, OCR, Knowledge Retrieval

**Tier:** Knowledge foundation  
**Readiness:** Partially implemented  
**Prerequisites:** FM-02.0, FM-05.0

**Owner/boundary:** `documents` (processors), `knowledge` (retrieval/index).

**Changes:**

- `document.processor` port; built-in PDF.js/Mammoth/read-excel-file/plain text; OCR processor optional.
- `knowledge.retrieval` executable adapter; local lexical default; semantic/hybrid replaceable.
- Index scoped by document scope; version/hash-bound.
- Top-K with `CitationRef`; provider/fallback status.
- Fix `KnowledgeService.status` ACL.
- Capabilities: index/remove/query/status; providers.
- UI: knowledge search with citations.

**Verification:**

- Index 300 docs; query returns cited top-K.
- OCR provider replacement; unsupported format explicit.
- Provider unavailable falls back or fails visibly.
- Scope isolation.
- `npm run check` + E2E search.

**Harvey benchmark:** Vault / Knowledge. Rebuildable local indexes and replaceable OCR/retrieval.

---

## FM-08.0 — Skills Catalogue and Extension Skill Roots

**Tier:** Extension foundation  
**Readiness:** Partially implemented  
**Prerequisites:** FM-01.1

**Owner/boundary:** `skills` + runtime.

**Changes:**

- Skill catalogue (name/version/source/path/hash/permissions).
- Pass bundled + installed plugin skill roots to `skill_read`, validated and contained.
- Progressive disclosure; `allowed-tools` advisory; policy authoritative.
- Audit skill invocation.
- Capabilities: `skill.list/describe`, `skill.read` (runtime), `skill.audit`.
- UI: skill browser/install visibility.

**Verification:**

- Installed plugin `SKILL.md` readable.
- Path escape blocked.
- Profile skills resolve.
- Agent cannot read outside roots.
- `npm run check`.

**Harvey benchmark:** Ecosystem / Agents. Portable `agentskills.io` skills, not vendor prompt packs.

---

# Orchestration

## FM-09.0 — Workflow Engine

**Tier:** Orchestration foundation  
**Readiness:** Requires extension  
**Prerequisites:** FM-01.2, FM-08.0

**Owner/boundary:** `workflows`.

**Changes:**

- `WorkflowDefinition`, `WorkflowInstance`, `WorkflowEvent`.
- Durable state, idempotent transitions, restart resume, version pinning.
- Step kinds: task, skill, capability, verification, document, approval, procedure, subworkflow, wait, notify, human input.
- Approval step creates hash-bound approval; verification step creates record.
- Capabilities: define/publish/start/advance/complete/cancel/get/list.
- UI: workflow start/status/actions; no manual transition bypass.
- Agent: run allowed workflow steps through capabilities.

**Verification:**

- Intake workflow end-to-end.
- Restart resumes.
- Illegal transition rejected.
- Approval/verification integrated.
- `npm run check` + E2E.

**Harvey benchmark:** Legal Work Orchestration. Editable workflows with durable execution and audit, not prompt-only chains.

---

## FM-10.0 — Procedures and Presentation Profiles

**Tier:** Legal orchestration  
**Readiness:** Requires extension  
**Prerequisites:** FM-03.0, FM-04.0, FM-09.0

**Owner/boundary:** `procedures`; `editor`/export for presentation.

**Changes:**

- `ProcedureDefinition` compiled from signed `LegalRule`s; locked states/transitions/evidence; version/sign-off.
- `procedure.provider` adapter; import/list/get.
- Presentation rules consumed by `editor`/export.
- Procedure step in workflow.
- Capabilities: procedure define/import/list/get; presentation get/apply.
- UI: procedure checklist/deadlines; formatting preview.

**Verification:**

- SLP counter-affidavit procedure with filing/deadline/annexure/verification requirements.
- Presentation applies paper/margins/font/spacing.
- Locked definition cannot be edited.
- Rule version pinning.
- `npm run check`.

**Harvey benchmark:** Legal Work Orchestration / Contract Intelligence. Signed legal procedure vs editable prompt workflow.

---

## FM-11.0 — Review Inbox

**Tier:** Workbench  
**Readiness:** Requires extension  
**Prerequisites:** FM-00.4, FM-09.0

**Owner/boundary:** `review-inbox`.

**Changes:**

- Projection over approvals, verification, workflows, procedures, review tables, tasks, legal-source changes, provider availability.
- Per-user read/dismiss/snooze only.
- Home/Matter/Firm views.
- Provider ports with timeouts; degraded state.
- Capabilities: list/count/dismiss/snooze.
- UI: inbox with deep links.

**Verification:**

- Items dedupe across providers.
- ACL correct for staff/owner.
- One provider failure does not blank inbox.
- Dismiss/snooze persists.
- `npm run check` + E2E.

**Harvey benchmark:** Legal Work Orchestration / Overview. Unified human triage across all obligations without copying records.

---

# Intelligence and Extensibility

## FM-12.0 — Agent Delegation and Durable Jobs

**Tier:** Intelligence  
**Readiness:** Requires extension  
**Prerequisites:** FM-07.0, FM-08.0, FM-09.0

**Owner/boundary:** `agents`, `jobs`.

**Changes:**

- `agent.delegate` capability + `agent_delegations` state.
- Child assignment: restricted capabilities, scratch, output schema, max turns/time, no approval.
- Durable job kind; restart/abandon semantics.
- Structured `DelegationResult` with `CitationRef[]`.
- Parent receives summary; child transcript private.
- UI: delegation status/result cards.
- Audit.

**Verification:**

- 300-doc chronology fan-out returns structured rows.
- Child cannot approve/write evidence.
- Restart recovery.
- Parent context remains bounded.
- `npm run check` + E2E.

**Harvey benchmark:** Agents / Vault. Context-isolated legal work with source-cited structured results, not a black-box agent.

---

## FM-13.0 — Research Providers and Connectors

**Tier:** Knowledge  
**Readiness:** Requires extension  
**Prerequisites:** FM-03.0, FM-05.0

**Owner/boundary:** `research`, `connectors`, `plugin-host`.

**Changes:**

- `research.provider` port (CourtListener/local corpus/legal database/MCP).
- Credentials, egress allowlist, timeout, offline fallback.
- Results with citation/court/date/treatment/source hash.
- Research memory entries (`research_finding`), not accepted facts.
- Capabilities: research.search/fetch/provider list/route.
- UI: research pane, provider status.

**Verification:**

- Swap provider without changing consumers.
- Offline fallback.
- Egress blocked outside allowlist.
- Citations retained.
- `npm run check`.

**Harvey benchmark:** Partnerships / Knowledge. Bring any legal database or offline corpus; no vendor lock-in.

---

## FM-14.0 — Personal Library

**Tier:** Knowledge  
**Readiness:** Architectural conflict → resolved by FM-02.0  
**Prerequisites:** FM-02.0, FM-07.0

**Owner/boundary:** `documents` personal scope, `knowledge` personal index.

**Changes:**

- Personal files/index owner-only.
- Search/read within personal scope.
- Share/copy into matter with `originKind=personal_precedent`, non-binding citation.
- UI: personal library browser/share.
- No automatic cross-matter retrieval.

**Verification:**

- Another user cannot read personal items.
- Share creates matter copy/reference with provenance.
- Drafting cites personal but does not treat as authority.
- `npm run check`.

**Harvey benchmark:** Knowledge / Memory. Lawyer-owned personal know-how without confidentiality leakage.

---

## FM-15.0 — Firm Library

**Tier:** Knowledge  
**Readiness:** Requires extension  
**Prerequisites:** FM-02.0, FM-07.0

**Owner/boundary:** `documents` firm scope, `knowledge`, firm policy.

**Changes:**

- Firm templates/clauses/playbooks/precedents.
- Versioning and firm permissions.
- Search and share into matters.
- Non-binding provenance unless independently authoritative.
- UI: firm library.

**Verification:**

- Staff access per policy; owner curation.
- Matter copy retains firm provenance.
- Version history.
- `npm run check`.

**Harvey benchmark:** Knowledge / Spaces. Firm-owned local precedent bank with provenance.

---

## FM-16.0 - Horizon Scanning

**Tier:** Legal knowledge  
**Readiness:** Requires extension  
**Prerequisites:** FM-03.0, FM-11.0

**Owner/boundary:** `legal-sources`, `review-inbox`.

**Changes:**

- `legal.source` sync adapter; source version diff.
- Impact matching to matters/proceedings/rules/workflow instances.
- Review Inbox items; human sign-off.
- Old versions retained; running instances pin.
- Capabilities: source sync/list diffs/impact/sign-off.
- UI: change feed, affected matters.

**Verification:**

- Rule update affects matching matter.
- Inbox item created; owner signs off.
- Running instance pinned to old version.
- Audit.
- `npm run check`.

**Harvey benchmark:** Horizon Scanning. Source-verified, versioned impact rather than opaque alerts.

---

## FM-17.0 — Matter, Procedural, and Drafting Intelligence Workflows

**Tier:** Intelligence  
**Readiness:** Requires extension  
**Prerequisites:** FM-05.0–FM-12.0

**Owner/boundary:** `workflows` + `memory` + `review-tables` + `documents` + `procedures` + `verification`.

**Changes:**

- Matter intelligence workflow: ingest → extract → facts/chronology → issues/contradictions → review table → accepted facts.
- Procedural workflow: applicable rules → stages/deadlines → filing checklist.
- Drafting workflow: accepted facts + verified authorities + pleading/presentation rules → fork → draft → verify → approve → export.
- Counter-affidavit-to-SLP reference implementation.
- No god agent; capability/skill/delegation steps.
- Spec sub-items: **FM-17.1 Matter intelligence**, **FM-17.2 Procedural intelligence**, **FM-17.3 Drafting intelligence**. Each is a workflow over existing features, not a new engine.

**Verification:**

- Scenario I end-to-end: SLP proceeding, fact extraction, authority research, counter-affidavit draft, verification, owner approval, PDF export.
- All artifacts cited/pinned.
- Restart/recovery.
- `npm run check` + E2E.

**Harvey benchmark:** Facts & Chronologies / Agents / Legal Work Orchestration. Source-pinned, human-accepted truth with full audit.

---

## FM-17.4 — Contract Intelligence Workflow

**Tier:** Post-Step-7 intelligence  
**Readiness:** Requires extension  
**Prerequisites:** FM-10.0, FM-17.0

**Owner/boundary:** `workflows` + `review-tables` + `documents` + `practice`; contract-type pack contributes schemas/skills.

**Changes:**

- Contract review/drafting workflow: clause extraction, risk/obligation table, deviation from firm playbook, draft redline, verification, approval.
- Reuse `reviewTable.schema`, document fork/merge, verification, approval.
- Practice pack references `contract.type`/`practiceArea.config`; no new engine.

**Verification:**

- Review a contract against a playbook; produce cited rows.
- Draft/redline with approved clauses; verification/approval; export.
- `npm run check` + E2E contract workflow.

**Harvey benchmark:** Contract Intelligence. Open practice pack + local review table + document authority; no proprietary agent builder.

---

## FM-18.0 — Review Tables v2

**Tier:** Workbench  
**Readiness:** Partially implemented  
**Prerequisites:** FM-07.0, FM-12.0

**Owner/boundary:** `review-tables`.

**Changes:**

- Schema registry (`reviewTable.schema`).
- Batch/agent population from knowledge/delegation.
- Matter/firm scope; portfolio tables.
- Human row acceptance; agent cannot accept.
- Row/table approval; citations.
- UI: table builder, bulk review, provenance.

**Verification:**

- 300-document table generated by delegation.
- Agent rows unreviewed; human accepts.
- Firm/portfolio table.
- `npm run check` + E2E.

**Harvey benchmark:** Review Tables / Contract Intelligence. Open schema, per-row provenance, human acceptance.

---

## FM-19.0 — Dynamic Editor Adapter Registry and External Editors

**Tier:** Extensibility  
**Readiness:** Partially implemented  
**Prerequisites:** FM-01.1, FM-02.0

**Owner/boundary:** `editor`, `documents`, Electron host.

**Changes:**

- `EditorAdapterRegistry` built-ins + plugins.
- `rendererKind`, `hostProtocol`, `availability`.
- `EditorHost`/`EditorPane` dispatch by descriptor, not IDs.
- Approved/evidence read-only; fork.
- External handoff adapter contract; LibreOffice/Word deferred to FM-26.
- UI: adapter picker/status.

**Verification:**

- Plugin editor works.
- Missing Euro-Office degrades to viewer/fork.
- No document/editor coupling.
- `npm run check` + E2E.

**Harvey benchmark:** Partnerships / Ecosystem. Replaceable local editors without format lock-in.

---

## FM-20.0 — Intake, Conflict Check, Routing

**Tier:** Workbench  
**Readiness:** Architecture supported  
**Prerequisites:** FM-02.0, FM-09.0, FM-11.0

**Owner/boundary:** `intake` workflow, `clients`, `parties`, `matters`, `review-inbox`.

**Changes:**

- Guided intake workflow.
- Client/opposing party/contact capture.
- Conflict check query across contacts/clients/parties/matters.
- Engagement/assignment/conflict approvals.
- Matter setup/classification/routing.
- UI: intake form, conflict results, approval.

**Verification:**

- Conflict detected and blocked until owner decision.
- Matter created with classification/proceeding.
- Audit.
- `npm run check` + E2E.

**Harvey benchmark:** Intake. Local CRM/conflict check with auditable owner approval.

---

## FM-21.0 — Browser Capture and Authority Ingestion

**Tier:** Knowledge  
**Readiness:** Partially implemented  
**Prerequisites:** FM-02.0, FM-05.0

**Owner/boundary:** `research`, `documents`, desktop browser.

**Changes:**

- Capture URL/PDF/order/judgment with URL, timestamp, hash, actor.
- Register as matter/firm/legal-source document or citation.
- Browser session scope.
- Citation card/link.
- UI: capture action.

**Verification:**

- Capture court order into matter evidence with hash.
- URL citation.
- No cross-matter browser leakage.
- `npm run check`.

**Harvey benchmark:** Vault / Knowledge. Seamless local capture into hash-bound records.

---

## FM-22.0 — MCP/CLI/Tool-Loadout Completion

**Tier:** Surfaces  
**Readiness:** Partially implemented  
**Prerequisites:** FM-01.2

**Changes:**

- Generated MCP safe tools + `capability_search/describe/execute`.
- CLI aliases/generic `mvryks call`; no false aliases.
- `expandTools` loadout audit; allowed vs recommended vs active.
- `mcpExposedByDefault` honored.
- No bypass tools.
- UI: tool loadout visibility.
- Spec sub-items: **FM-22.1 MCP projection**, **FM-22.2 CLI projection**, **FM-22.3 tool-loadout visibility**.

**Verification:**

- Contract parity.
- Agent denied outside allowlist.
- CLI/MCP/desktop same capability.
- `npm run check`.

**Harvey benchmark:** Agents / Ecosystem. Transparent capability surface instead of closed tools.

---

# Quality and Release

## FM-23.0 — Evals

**Tier:** Quality  
**Readiness:** Requires extension  
**Timing:** Deferred  
**Prerequisites:** FM-17.0, FM-17.4

**Changes:**

- Prompt/capability datasets for research, drafting, review tables, procedure.
- Regression scoring; citation accuracy; approval behavior.
- CI gate with threshold.
- No black-box eval vendor dependency.

**Verification:**

- Eval suite runs; baseline metrics.
- Regressions block release.

**Harvey benchmark:** Agents / Contract Intelligence. Local, inspectable evaluation of legal work quality.

---

## FM-24.0 — Packaging and Installer

**Tier:** Release  
**Readiness:** Requires extension  
**Timing:** Deferred  
**Prerequisites:** FM-23.0

**Changes:**

- Compiled JS, dependencies, native paths, assets.
- Signed installer; upgrade/rollback.
- Daemon/CLI/MCP/editor boot.
- Clean install test.

**Verification:**

- Packaged app runs on a clean machine.
- Upgrade preserves workspace/DB.
- `npm run check` + packaged smoke.

**Harvey benchmark:** Overview. Local install without cloud dependency.

---

## FM-25.0 — LAN/SMB Multi-PC Acceptance

**Tier:** Release  
**Readiness:** Requires extension  
**Timing:** Deferred  
**Prerequisites:** FM-24.0

**Changes:**

- Owner daemon binds LAN with auth.
- Staff desktop/CLI access over LAN.
- SMB document access with path containment.
- No SQLite over SMB.
- Two-PC acceptance.

**Verification:**

- Staff PC reads matter records and SMB docs.
- SQLite remains owner-local.
- Auth/ACL tests.

**Harvey benchmark:** Spaces. Firm LAN access without cloud hosting.

---

## FM-26.0 — External Office Editors/Add-ins

**Tier:** Extensibility  
**Readiness:** Requires extension  
**Timing:** Deferred  
**Prerequisites:** FM-19.0

**Changes:**

- LibreOffice/Word external handoff; Office.js add-in; agent-operated Word (optional).
- Consent, file locking, save-back with hash/approval.
- Adapter availability.

**Verification:**

- Round-trip edit with version/hash.
- Approved doc read-only without approval.
- `npm run check`.

**Harvey benchmark:** Partnerships. User-chosen office tools with document authority preserved.

---

## FM-27.0 — Release/CI Gate

**Tier:** Release  
**Readiness:** Requires extension  
**Prerequisites:** FM-24.0, FM-25.0, FM-26.0

**Changes:**

- CI runs typecheck/lint/arch/features/renderer/contracts/generated/feature-map/tests.
- `test:e2e` on Electron + daemon + runtime.
- Screenshots/console/network artifacts.
- Clean install + packaged run.
- No `--passWithNoTests`.
- Spec sub-items: **FM-27.1 CI gates**, **FM-27.2 release evidence**.

**Verification:**

- CI green from clean checkout.
- E2E artifacts attached.
- Release blocked on failure.

**Harvey benchmark:** Overview / Ecosystem. Executable quality gate for agent-written code.

---

## FM-28.0 — Shared Spaces and Collaboration

**Tier:** Deferred integration (very end; after release)  
**Readiness:** Requires extension  
**Timing:** Deferred — not part of Step 7 or first release  
**Prerequisites:** FM-02.0, FM-11.0, FM-15.0

**Owner/boundary:** future `spaces` feature; integration points only in the current architecture. It reads matters/documents/threads through public contracts and never copies matter records.

**Why deferred:** the first release uses a single-owner local workspace plus firm/matter scopes. A network/collaboration model is not needed now.

**Design for later integration:**

- Reserve `spaces` as a future feature boundary; do not add space tables/capabilities now.
- Reuse `documents`/`knowledge` scope (`firm`/`matter`) and `threads`/`review-tables` public contracts.
- When enabled: `space.create/list/get/addMember/removeMember`, membership roles, explicit share-by-reference.
- No global cross-matter search; access remains membership + matter ACL.
- No network model in the current release.

**Verification (when built):**

- A firm space can share a precedent/template with staff.
- A matter space cannot leak into another matter/firm space.
- Membership changes are audited.
- `npm run check` + E2E space access.

**Harvey benchmark:** Spaces. Explicit local shared workspace with scoped membership, integrated later without changing current feature ownership.

---

## 2. Dependency Graph

```text
FM-00.1 Authority
  -> FM-00.2 Integrity
  -> FM-00.3 Extension providers
  -> FM-00.4 Threads/D11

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

---

## 3. Release Gates

### Gate A — Hardening complete

- FM-00.1–00.4 exit criteria.
- Authority tests; D11 coordinator; thread binding.
- `npm run check` green.

### Gate B — Slice 7 complete

- FM-01.1–01.3.
- No `src/capabilities/domains`; feature map generated; generated desktop composition; E2E skeleton.
- `npm run check` + `test:e2e` green.

### Gate C — Legal foundation complete

- FM-02.0–05.0.
- Scope; legal sources; proceedings; context/citations.
- Personal/firm/legal-source isolation tests.

### Gate D — Orchestration complete

- FM-08.0–11.0.
- Skills, workflow, procedures, inbox.
- Intake/procedure E2E.

### Gate E — Intelligence complete

- FM-12.0–18.0.
- Delegation, research, libraries, horizon, intelligence workflows, review tables.
- Counter-affidavit E2E.

### Gate F — Extensibility complete

- FM-19.0–22.0.
- Dynamic editors, intake, browser capture, surfaces.

### Gate G — Release

- FM-23.0–27.0.
- Evals, packaging, LAN/SMB, external editors, CI.

---

## 4. Definition of Done for Every Item

1. Capability contract + handler + schema.
2. One owner; no duplicate service.
3. Transaction + audit where state changes.
4. Policy/approval behavior tested.
5. Generated CLI/MCP/desktop projections.
6. Feature-local integration tests.
7. Feature map updated.
8. Relevant E2E flow or contract test.
9. `npm run check` green.
10. No unrelated module edits.

---

## 5. Harvey Coverage Check

| Harvey capability | Covered by |
|---|---|
| Overview | FM-01.1, FM-01.3, FM-24, FM-27 |
| Agents | FM-00.4, FM-08, FM-09, FM-12, FM-22 |
| Vault | FM-02, FM-05, FM-07, FM-14, FM-18, FM-21 |
| Review Tables | FM-18, FM-12, FM-07 |
| Knowledge | FM-03, FM-04, FM-07, FM-13, FM-14, FM-15 |
| Spaces | FM-02, FM-04, FM-15, FM-20, FM-25; shared collaboration deferred to FM-28 |
| Contract Intelligence | FM-10, FM-17, FM-17.4, FM-18 |
| Horizon Scanning | FM-16 |
| Ecosystem | FM-00.3, FM-01.1, FM-08, FM-13, FM-19 |
| Intake | FM-20 |
| Partnerships | FM-13, FM-19, FM-26 |
| Memory | FM-05, FM-06, FM-00.4 |
| Legal Work Orchestration | FM-09, FM-10, FM-12, FM-17, FM-20 |
| Facts & Chronologies | FM-05, FM-06, FM-12, FM-17, FM-18 |

Every Harvey capability has an owning sequence item and a Maverick differentiation path.

**Overview note:** Overview is delivered as the generated desktop shell/projection in FM-01.1/FM-01.3, not as a separate domain feature. It owns no legal state; it projects feature-owned state. This avoids inventing a boundary without a business capability.

**Spaces and Contract Intelligence:** FM-28 covers shared spaces/membership as a deferred integration; FM-17.4 covers contract review/drafting explicitly. Spaces is not part of the first release.

---

## 6. Final Exit Condition

The feature map is complete when:

- all product responsibilities have one owner;
- every legal source, fact, review row, and draft citation has provenance;
- every protected action has human authority;
- every optional implementation is replaceable;
- every feature is discoverable from the generated map;
- every critical flow is verified through runtime E2E;
- no scenario A-M requires a core redesign.

---

## Appendix A — Spec Field Matrix

This matrix supplies the required field 5 for every feature entry. "Verification" refers to the exit criteria in the feature card.

| FM | Canonical readiness | Capabilities / contracts | State ownership | Surfaces | Verification |
|---|---|---|---|---|---|
| 00.1 | Implemented | `matter.proposeLegalContext`; policy/status rules | Owns none; corrects matters/review-tables/documents policy | CLI, MCP, desktop; agent denial | Authority tests; `npm run check` |
| 00.2 | Implemented | No new capability; merge/review/knowledge fixes | documents, review-tables, knowledge | Tests only | Pinned merge; atomic create; ACL; `npm run check` |
| 00.3 | Partially implemented | `provider.list/route`; canonical provider keys | extensions registry | CLI/MCP/desktop; owner route | Provider materialization; `check:contracts` |
| 00.4 | Partially implemented | `thread.*`, `matter.caseManager`, agent start/run threadId | threads, workspace-sessions, agents, approvals | Desktop/agent | Thread E2E; D11 restart |
| 01.1 | Requires extension | No new domain capability; generator/feature manifest | Composition only | Desktop shell/generated UI | New feature without shared-root edits; E2E |
| 01.2 | Requires extension | Preserve all 183 names | Moves legacy resources into features | All surfaces unchanged | Fingerprint parity; all-feature checks |
| 01.3 | Requires extension | No new capability; remove duplicate routes | Composition/transport | One API; no legacy aliases | `check:contracts`; route tests |
| 02.0 | Architectural conflict | `document.*`, `knowledge.*`, `reviewTable.*` scope | documents, knowledge, review-tables | UI/CLI/MCP/agent read | Scope isolation; migration tests |
| 03.0 | Requires extension | `legalSource.register/sign/list/get/rules/diff` | legal-sources | UI/CLI/MCP/agent read | Rule projection; source diff |
| 04.0 | Requires extension | `proceeding.*`, `matter.resolveContext`, `matter.set/proposeLegalContext` | matters, context | UI/CLI/MCP/agent read | Writ scenario; clarification tests |
| 05.0 | Requires extension | `context.assemble/explain/citations` | context | UI/CLI/MCP/agent runtime | Cited bundle; budget; context hash |
| 06.0 | Partially implemented | `memory.propose/list/promote/supersede` | memory | UI/CLI/MCP/agent | Supersession; promotion guard |
| 07.0 | Partially implemented | `knowledge.index/query/status/remove`; processors | documents, knowledge | UI/CLI/MCP/agent | 300-doc query; provider fallback |
| 08.0 | Partially implemented | `skill.list/describe/read/audit` | skills | UI/CLI/MCP/agent | Plugin skill readable; path containment |
| 09.0 | Requires extension | `workflow.*` | workflows | UI/CLI/MCP/agent | Intake workflow; restart resume |
| 10.0 | Requires extension | `procedure.*`; presentation rules | procedures, editor/export | UI/CLI/MCP/agent | SLP procedure; formatting; version pin |
| 11.0 | Requires extension | `inbox.list/count/dismiss/snooze` | review-inbox | UI/CLI/MCP/agent | Provider dedupe; ACL; persistence |
| 12.0 | Requires extension | `agent.delegate` | agents, jobs | UI/agent/MCP | 300-doc fan-out; no approval; restart |
| 13.0 | Requires extension | `research.search/fetch`; provider route | research | UI/CLI/MCP/agent | Provider swap; offline fallback |
| 14.0 | Architectural conflict | Personal-scope document/knowledge operations | documents, knowledge | UI/CLI/MCP/agent | Owner-only; share provenance |
| 15.0 | Requires extension | Firm-scope document/knowledge operations | documents, knowledge | UI/CLI/MCP/agent | Staff read; firm provenance |
| 16.0 | Requires extension | `legalSource.sync/diff/impact`; `inbox.*` | legal-sources, review-inbox | UI/CLI/MCP/agent | Rule impact; sign-off; pinned instance |
| 17.0 | Requires extension | Workflow capabilities; no new engine | workflows, review-tables, memory, documents | UI/agent | Counter-affidavit E2E |
| 17.4 | Requires extension | Reuses contract review/drafting capabilities | workflows, review-tables, documents, practice | UI/agent | Contract review/draft E2E |
| 18.0 | Partially implemented | `reviewTable.*`; `reviewTable.schema` | review-tables | UI/CLI/MCP/agent | 300-doc table; human acceptance |
| 19.0 | Partially implemented | `editor.*`; adapter registry | editor, documents | UI/CLI/MCP/agent | Plugin editor; fallback |
| 20.0 | Architecture supported | `intake.*`; conflict check | intake, matters, clients, parties | UI/CLI/MCP/agent | Conflict block; owner approval |
| 21.0 | Partially implemented | `document.register`; citation capture | documents, research | UI/CLI/agent | Hash capture; URL citation |
| 22.0 | Partially implemented | No new capability; generated surfaces | None | MCP/CLI/desktop/agent | Contract parity; no bypass |
| 23.0 | Requires extension | `eval.*` (target) | None | CLI/CI | Eval baseline; regression |
| 24.0 | Requires extension | Packaging/install | Release | CLI | Clean install; upgrade |
| 25.0 | Requires extension | LAN/SMB access | Release | UI/CLI | Two-PC acceptance; no SQLite over SMB |
| 26.0 | Requires extension | External editor adapters | editor, documents | UI/CLI | Round-trip hash; read-only guard |
| 27.0 | Requires extension | Release/CI gate | Release | CI | Full check + E2E |
| 28.0 | Requires extension (deferred) | `space.create/list/get/addMember/removeMember` (when built) | spaces, memberships | UI/CLI/MCP/agent (future) | Space isolation; membership audit |

## Appendix B — Owner and Extension Point Map

| FM | Owning module/boundary | Public contract / extension point |
|---|---|---|
| 00.1 | `matters`, `review-tables`, `documents`, `PolicyService` | policy rules; feature public operations |
| 00.2 | `documents`, `review-tables`, `knowledge` | feature services/tests |
| 00.3 | `extensions`, `practice` | `ExtensionRegistryService.selectProvider`; `provides`/`contributions` |
| 00.4 | `threads`, `workspace-sessions`, `agents`, `ApprovalService` | `threads.public`, `agents` coordinator |
| 01.1 | `tools/generate-capabilities.mjs`, desktop shell | feature manifest; generated registry |
| 01.2 | `src/features/*` | each feature `public.ts` |
| 01.3 | `src/service/Server.ts`, `src/cli`, `src/transport` | typed `MvryksApi`; generated commands |
| 02.0 | `documents`, `knowledge`, `review-tables` | `documents.public`, `knowledge.public`, `review-tables.public` |
| 03.0 | `legal-sources` | `legal-sources.public`; `legal.source` |
| 04.0 | `matters`, `context` | `matters.public`, `context.public` |
| 05.0 | `context` | `context.public`; context provider ports |
| 06.0 | `memory` | `memory.public` |
| 07.0 | `documents`, `knowledge` | `document.processor`, `knowledge.retrieval` |
| 08.0 | `skills` + runtime | `skills.public`; `skill_read` |
| 09.0 | `workflows` | `workflows.public`; `workflow.provider` |
| 10.0 | `procedures`, `editor`/export | `procedure.provider`; presentation rules |
| 11.0 | `review-inbox` | `inbox.public`; provider ports |
| 12.0 | `agents`, `jobs` | `agent.delegate`; durable job kind |
| 13.0 | `research`, `plugin-host` | `research.provider`; connectors |
| 14.0 | `documents`, `knowledge` | personal scope; `documents.public` |
| 15.0 | `documents`, `knowledge` | firm scope; `documents.public` |
| 16.0 | `legal-sources`, `review-inbox` | `legal.source`; `inbox.public` |
| 17.0 | `workflows`, `memory`, `review-tables`, `documents` | public feature contracts |
| 17.4 | `workflows`, `review-tables`, `documents`, `practice` | contract workflow; `reviewTable.schema` |
| 18.0 | `review-tables` | `reviewTable.schema` |
| 19.0 | `editor`, `documents` | `EditorAdapterRegistry`; `hostProtocol` |
| 20.0 | `intake`, `matters`, `clients`, `parties` | `intake.public`; conflict read contract |
| 21.0 | `research`, `documents` | `document.register`; `CitationRef` |
| 22.0 | `src/mcp`, `src/cli`, `src/transport`, desktop client | generated projections |
| 23.0 | `evals` | eval suite/CI |
| 24.0 | release/packaging | installer/CLI |
| 25.0 | release/transport | LAN/SMB config |
| 26.0 | `editor` | external adapter contract |
| 27.0 | CI/release | `npm run check` + `test:e2e` |
| 28.0 | future `spaces` | `spaces.public` (deferred integration) |

## Appendix C — Readiness Normalization

- `Implemented + defect` → **Implemented** with a correction item.
- `Architectural conflict → resolved by FM-02.0` → **Architectural conflict** until FM-02.0 is complete.
- `Deferred` → **Requires extension** or **Architecture supported**, with deferred timing recorded below.
- All readiness values above are one of the five required states; deferred timing is not a sixth readiness state.

## Appendix D — Deferred Scope

These are not part of Step 7 acceptance, and the feature map does not claim them as implemented:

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

If any deferred item is pulled into scope, it must enter this map as a new sequence item with readiness, prerequisites, owner, contracts, state, surfaces, and verification.

## Appendix E — Harvey Differentiation Signals

| Harvey capability | Concrete Maverick signal |
|---|---|
| Overview | FM-01.1/01.3 generated local shell; no cloud tenant; feature map drives navigation |
| Agents | FM-00.4/12 OS-isolated assignments; human approval; structured delegation |
| Vault | FM-02/05/07/14/18/21 hash-bound documents + version-bound index + citations |
| Review Tables | FM-18 row provenance + human acceptance + table approval |
| Knowledge | FM-03/04/07/13/14/15 signed/effective legal sources + personal/firm/matter scopes |
| Spaces | FM-28 explicit shared spaces/membership; deferred integration; local ACLs |
| Contract Intelligence | FM-10/17.4/18 practice pack + clause/risk review + drafting workflow |
| Horizon Scanning | FM-16 source diff → rule/matter impact → inbox → owner sign-off |
| Ecosystem | FM-00.3/01.1/08/13/19 signed providers/skills/workflows; one registry |
| Intake | FM-20 guided intake + conflict check + owner approval |
| Partnerships | FM-13/19/26 replaceable research/editor connectors; offline fallback |
| Memory | FM-05/06 explicit memory tiers + case-manager continuity + supersession |
| Legal Work Orchestration | FM-09/10/12/17 one durable workflow engine + locked procedures |
| Facts & Chronologies | FM-05/06/12/17/18 source-pinned facts + contradiction review + human acceptance |
