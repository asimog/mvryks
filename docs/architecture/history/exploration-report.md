# Maverick — Exploration and Evidence Report

**Date:** 2026-12-02  
**Repository:** `mvryks` (`master`)  
**Scope:** Slices 1–6 baseline, Slice 7, intended product scope, Harvey benchmark.  
**Status:** Optional history. Not normative and not required reading.

**Normative architecture:** [`../architecture.md`](../architecture.md)  
**Execution order:** [`../feature-map.md`](../feature-map.md)  
**Decision reasoning:** [`../decisions.md`](../decisions.md)  
**Deviations:** [`../exceptions.md`](../exceptions.md)

> This report preserves evidence and findings from the exploration. Counts, paths, and status statements describe the baseline at the time of writing and may have moved. Current rules are in the architecture. If a spec depends on a finding here, restate it in the spec. This report grants no authority and replaces no document.

---

## 1. Executive Architectural Assessment

### 1.1 Verified baseline

The Slice 1–6 baseline was real and healthy in the places that matter most:

- One daemon owns SQLite. CLI, MCP, desktop, and workers interact over typed HTTP/SSE or MCP.
- One capability catalogue existed (`183` capability names) with generated CLI, MCP, desktop-channel, and catalogue projections.
- `executeCapability` was the common policy/audit gate, and protected operations were hash-bound through `ApprovalService`.
- Documents had immutable versions, SHA-256 lineage, anchors, fork/diff/merge, and a separate editor feature.
- Verification had a strict human-owner decision state machine and hash-bound evidence.
- The Pi worker runtime was OS-isolated per assignment with per-worker credentials.
- `npm run check` passed: typecheck, lint, architecture, feature boundaries, renderer gates, contract parity, generated-artifact freshness, and `101` tests.

### 1.2 The real problem

The architecture was not failing because the core was too small or too large. It was failing because the product was **half-migrated**:

- `56` capabilities lived in feature slices; `127` remained in legacy stage-named modules.
- The platform was strong in documents, approvals, verification, and runtime isolation.
- The legal knowledge, context, workflow, procedure, library, and delegation layers were absent or declarative only.
- Several "universal" services still contained domain assumptions (hardcoded jurisdictions, matter-only scopes, decorative provider IDs).
- Several authority invariants were not yet enforced at the service boundary (agent writes to legal context, agent acceptance of review rows, approved-document edit sessions).

### 1.3 Assessment

| Dimension | Assessment |
|---|---|
| Authority kernel | Strong; preserve. |
| Capability contract and generated surfaces | Strong; preserve and complete. |
| Document/version/approval/audit lineage | Strong; preserve. |
| Feature ownership | Half-migrated; Slice 7 is the correction. |
| Legal knowledge and procedural intelligence | Largely absent; requires extension, not a new core. |
| Context, memory, and retrieval | Partially implemented and disconnected; requires a real assembler and providers. |
| Workflow/procedure orchestration | Absent; one engine is sufficient. |
| Extension platform | Registry and lifecycle exist; provider materialization and runtime roots do not. |
| Desktop composition | 3-pane shell works; UI composition is centralized and must become generated. |
| Verification | Green but not runtime-complete; no Electron/runtime E2E gate yet. |

### 1.4 Readiness verdict

Maverick was **architecturally ready for Slice 7**, provided Slice 7 started with a short **boundary-hardening** sub-slice that closed the authority and data-integrity gaps found in the scenario review. The core did not need replacement, a second backend, a second database, a second registry, or a second workflow engine.

The correct simplification was:

> **Keep the authority kernel small, move legal/workbench responsibilities into owned features, push replaceable implementations behind one registry, and make the boundaries executable.**

---

## 2. Product and Feature Inventory

### 2.1 Readiness classification

| Classification | Meaning |
|---|---|
| **Implemented** | Exists in Slices 1–6 and can be inspected at runtime. |
| **Partially implemented** | Core service/schema exists, but the complete product responsibility does not. |
| **Architecture supported** | Not implemented, but existing boundaries accommodate it without a new core concept. |
| **Requires extension** | Needs a specific new contract, scope, entity, adapter, or feature boundary. |
| **Architectural conflict** | Current schema/boundary would force duplication or block the feature. |

### 2.2 Inventory

| # | Feature / responsibility | Target owner | Readiness | Key gap / decision |
|---|---|---|---|---|
| 1 | Workspace, staff, authentication, per-user and per-worker tokens | `workspace` + `auth` / platform | **Implemented** | Move legacy services into features; add rotation/revocation UX. |
| 2 | Clients, contacts, parties, matter relationships | `clients` / `parties` / `matters` | **Implemented** | Contact merge and conflict-check query still needed. |
| 3 | Matters, assignments, matter types, practice areas | `matters` | **Implemented** | Add optional `Proceeding`; preserve simple advisory matters. |
| 4 | Custom fields and applicability | `custom-fields` | **Implemented** | Agent suggestions already gated; preserve provenance. |
| 5 | Legal context resolution | `context` (with `matters` input) | **Partially implemented** | `LegalContextResolver` is a facade; must own applicability/conflicts only. |
| 6 | Documents, versions, anchors, merges | `documents` | **Implemented** | Generalize scope; pin merge source; orthogonal artifact role. |
| 7 | Viewer/editor separation and sessions | `editor` + `documents` | **Implemented** | Static adapter map; hardcoded adapter IDs; approved-doc open gap. |
| 8 | Verification lifecycle and evidence | `verification` | **Implemented** | Surface richer UI and link facts/review tables/citations. |
| 9 | Hash-bound approvals and approval interrupt/resume | platform `ApprovalService` + `agents` coordinator | **Implemented** | Move interrupt/resume orchestration out of `Server.ts`. |
| 10 | Pi runtime, assignments, OS isolation | `agents` + `maverick-runtime` | **Implemented** | Add delegation/fan-out; split supervisor concerns. |
| 11 | Review tables | `review-tables` | **Partially implemented** | Matter-only, single-call population, agent row acceptance. |
| 12 | Structured memory | `memory` | **Partially implemented** | Supersession unused; untyped source refs; not injected into context. |
| 13 | Matter knowledge / retrieval | `knowledge` | **Partially implemented** | Lexical only; provider ignored; matter-only; no OCR. |
| 14 | Extension registry and lifecycle | `plugin-host` + `extensions` | **Partially implemented** | `provides` not materialized; no runtime loader; skill roots missing. |
| 15 | Practice planning/configuration | `practice` | **Partially implemented** | Hardcoded jurisdiction tokens; no provider routing capability. |
| 16 | Threads and workspace sessions | `threads` / `workspace-sessions` | **Partially implemented** | Chat not thread-bound; no primary case-manager thread. |
| 17 | Tasks, hearings, schedule | `tasks` / `scheduling` | **Implemented** | `Hearing` remains a legal record; `ScheduleService` is the projection. |
| 18 | Review Inbox | `review-inbox` | **Requires extension** | Projection feature and provider ports needed. |
| 19 | Workflow engine | `workflows` | **Requires extension** | No typed definition/instance/event engine exists. |
| 20 | Locked legal procedures | `procedures` | **Requires extension** | Needs signed effective-dated definitions compiled from rules. |
| 21 | Jurisdiction, court, statute, legal-source knowledge | `legal-sources` | **Requires extension** | `legal_authorities` lacks jurisdiction, sections, effective dates, versions. |
| 22 | Horizon scanning | `legal-sources` + `review-inbox` | **Requires extension** | Source-sync/diff/impact adapters and inbox notifications. |
| 23 | Personal library | `documents` + `knowledge` scope | **Architectural conflict** | `matter_id NOT NULL` blocks personal scope. |
| 24 | Firm library | `documents` + `knowledge` scope | **Requires extension** | Firm scope and ACLs needed. |
| 25 | Skills catalogue and runner | `skills` + runtime | **Partially implemented** | Bundled skills work; extension skills unreachable; no catalogue/audit. |
| 26 | External research providers and connectors | `research` / `connectors` | **Requires extension** | No `research.provider` runtime; egress/fallback policy needed. |
| 27 | Matter, procedural, drafting intelligence | composed features | **Requires extension** | Primitives exist; orchestration, contradictions, and drafting pipeline do not. |
| 28 | Matter intake and conflict/routing | `intake` + `workflows` | **Architecture supported** | CRM primitives and intake skill exist; workflow missing. |
| 29 | Browser-assisted research | `research` + desktop | **Partially implemented** | Browser pane exists; capture/hash/provenance/isolation missing. |
| 30 | Context assembly | `context` | **Partially implemented** | No retrieval, memory, procedure, or citation bundle. |
| 31 | Agent delegation / large-corpus fan-out | `agents` + `jobs` | **Requires extension** | No child assignment, private scratch, structured result contract. |
| 32 | Presentation profiles | `legal-sources` + `editor`/export | **Requires extension** | Formatting rules not modelled. |
| 33 | Evals | `evals` | **Requires extension** | Deferred timing, after discovery surface exists. |
| 34 | Packaging / installer | release | **Requires extension** | Deferred timing; compiled JS, native paths, signed installer. |
| 35 | LAN/SMB multi-PC staff access | transport/deployment | **Requires extension** | Deferred timing; local SQLite locality remains. |
| 36 | Feature map and runtime E2E | `tools/` + `apps/desktop` | **Requires extension** | `docs/feature-map.*` absent; no Playwright Electron gate. |
| 37 | Multi-window desktop | `apps/desktop` | **Requires extension** | Deferred; not a Step 7 gate. |
| 38 | RPC as selectable transport | `src/runtime` | **Requires extension** | Deferred; one typed HTTP/SSE transport remains. |
| 39 | Voice interaction | `apps/desktop` + runtime | **Requires extension** | Deferred; no current implementation. |
| 40 | MCP Apps | MCP/desktop | **Requires extension** | Deferred; requires sandboxed third-party UI and runtime middleware. |
| 41 | Contact merge/dedupe | `contacts` | **Requires extension** | Deferred; contact identity owner first. |
| 42 | First-class lawyer practice areas | `actors`/`matters` | **Requires extension** | Deferred; explicit profile/practice-area mapping. |
| 43 | Shared spaces/collaboration | future `spaces` | **Requires extension** | Deferred to very end; no network model now. |
| 44 | External executable plugin sandbox | `plugin-host` | **Requires extension** | Deferred; worker-only, signed, owner-approved. |
| 45 | Formal verification / TLA+ | architecture/CI | **Requires extension** | Deferred; property tests first. |
| 46 | Word/LibreOffice/agent-Word automation | `editor` | **Requires extension** | Deferred; FM-26 covers adapter boundary only. |

### 2.3 Readiness normalization

All rows use one of the five required states. Deferred timing is recorded in the "Key gap" column, not as a sixth readiness state. `Deferred` items map to **Requires extension** because implementation timing is deferred, not because the architecture already supports them.

### 2.4 What was explicitly not missing

The following were already sufficient and must not be rebuilt:

- one capability contract and one execution gate;
- one daemon-owned SQLite;
- one document byte authority;
- hash-bound approvals with persistent interrupts;
- verification state machine and human decision authority;
- Pi worker isolation and per-worker credentials;
- generated CLI/MCP/desktop projections as a mechanism;
- anchor/fork/diff/merge primitives.

---

## 3. Current Architecture and Verified Repository Evidence

### 3.1 Process topology

```text
Electron renderer (sandboxed React)
  -> preload contextBridge
  -> Electron main (no SQLite)
  -> typed HTTP + SSE
  -> mvryks daemon (Effect services, capability dispatch, SQLite owner)

daemon -> typed runtime control contract -> maverick-runtime worker (Pi 1.7.0)
daemon -> HTTP MCP + /worker/capabilities -> OS-isolated assignment workers
```

### 3.2 Verified counts

| Item | Verified value |
|---|---|
| Capability names | `183` |
| CLI commands | `185` |
| MCP tools | `51` |
| Generated artifacts | `39` |
| Internal `src/` cycles | `0` |
| Feature-owned capabilities | `56` across `documents`, `editor`, `matters`, `review-tables`, `verification` |
| Legacy capability names | `127` across `src/capabilities/domains/*` |
| Migrations | `0001`–`0019` |
| Tests | `19` files / `101` tests |

### 3.3 State ownership as implemented

| State | Owner at baseline |
|---|---|
| Workspace, users, tokens | `WorkspaceService`, `ActorService`, `AuthService` |
| Clients, parties, matters, assignments | `ClientService`, `PartyService`, `MatterService` |
| Documents, versions, anchors, merges | `src/features/documents` |
| Editor sessions | `src/features/editor` |
| Verification | `src/features/verification` |
| Review tables | `src/features/review-tables` |
| Approvals/interrupt context | `ApprovalService` + `Server.ts` coordination |
| Runtime sessions/runs | `MaverickSupervisor` |
| Context assembly | `ContextAssembler` |
| Knowledge index | `KnowledgeService` |
| Memory | `StructuredMemoryService` |
| Extensions | `ExtensionRegistryService` / `ExtensionLifecycleService` |
| Threads/sessions | `ThreadService` / `WorkspaceSessionService` |
| Tasks/hearings/schedule | `TaskService` / `HearingService` / `ScheduleService` |

### 3.4 Key evidence index

| Finding | Evidence |
|---|---|
| Capability dispatch and policy gate | `src/capabilities/catalogue.ts` (`executeCapability`), `src/capabilities/catalogue-core.ts` |
| Generated composition | `tools/generate-capabilities.mjs`; `src/contracts/index.generated.ts` |
| Architecture checks | `tools/check-arch.mjs`, `check-features.mjs`, `check-renderer.mjs`, `check-contracts.mjs` |
| Documents/versions/anchors/merges | `src/features/documents/service.ts`, `anchors.ts`, `DocumentExtraction.ts` |
| Editor adapters | `src/features/editor/service.ts`, `adapters.ts`; `apps/desktop/electron/editor-host.ts` |
| Context assembly | `src/services/ContextAssembler.ts` |
| Legal context facade | `src/features/matters/LegalContextResolver.ts` |
| Knowledge index | `src/services/KnowledgeService.ts` |
| Structured memory | `src/services/StructuredMemoryService.ts` |
| Threads/sessions | `src/services/ThreadService.ts`, `WorkspaceSessionService.ts` |
| Extension registry/lifecycle | `src/services/ExtensionRegistryService.ts`, `ExtensionLifecycleService.ts`, `src/extensions/manifest.ts` |
| Extension skill roots | `packages/maverick-runtime/src/resources.ts`, `extensions/mvryks-skills.ts`; `src/services/MaverickSupervisor.ts` |
| Desktop central state/UI | `apps/desktop/src/client/session.ts`, `client/chatKey.ts`, `shell/RightPane.tsx`, `shared/ConversationCardHost.tsx` |
| Approval interrupt/resume | `src/services/ApprovalService.ts`; `src/service/Server.ts`; migration `0019` |
| Scope rigidity | migrations `0004`, `0007`, `0012` |
| Verification | `src/features/verification/service.ts`; migration `0018` |
| Runtime isolation | `src/services/WorkerIsolationProvider.ts`, `MaverickSupervisor.ts`; `packages/maverick-runtime/` |

### 3.5 Verified defects and structural weaknesses

| ID | Finding | Evidence | Class |
|---|---|---|---|
| V1 | Agents can write legal context | `matter.setLegalContext` in `LEGAL_ALLOWED_PREFIXES`; no human guard | Authority defect |
| V2 | Agents can accept/reject review rows | `ReviewTableService.create/updateRow` accept arbitrary status | Authority defect |
| V3 | Approved docs open in edit mode | `DocumentService.openEditorSession` read-only logic | Invariant gap |
| V4 | Merge applies latest source bytes | `DocumentService.applyMerge` reads latest source | Integrity defect |
| V5 | Review-table create is not atomic | Table inserted before row validation | Integrity defect |
| V6 | `provides` providers are inactive | `contributionEntries` ignores `manifest.provides` | Extension defect |
| V7 | Contract keys drift | Baseline used `court.rules`; code uses `court.adapter` | Canonical defect |
| V8 | Knowledge provider is decorative | Provider ID stored; local lexical query always runs | Extension defect |
| V9 | Extension skills unreadable | Runtime skill roots only bundled assets | Extension defect |
| V10 | Editor adapters static | `makeBuiltinEditorAdapters` map; plugin route fails | Replaceability weakness |
| V11 | Hardcoded jurisdiction tokens | `PracticeConfigService.plan` | Extensibility defect |
| V12 | Chat not thread-bound | `deriveChatKey` uses area/matter | State weakness |
| V13 | Documents/knowledge matter-only | `matter_id NOT NULL` | Architectural conflict |
| V14 | No workflow/procedure engine | No definitions/instances | Requires extension |
| V15 | No Review Inbox | No feature/capability | Requires extension |
| V16 | No proceeding model | Flat `matter_legal_context` | Domain weakness |
| V17 | No feature map/E2E | `docs/feature-map.*` absent; no `test:e2e` | Verification weakness |
| V18 | No durable delegation/job handler | `JobService` takes arbitrary `Effect` | Scalability weakness |

### 3.6 Complexity profile

| Signal | Baseline state | Assessment |
|---|---|---|
| Capability migration | 56 in features, 127 legacy | Half-migrated; structural |
| Central DTO file | 185 schemas, 1,329 raw lines | High ownership concentration |
| Manual composition | 40-service `AppServices`, ~146 lines of layer edges | High coupling |
| Test locality | 0 feature tests, 14 central files | Verification weakness |
| Large files | `main.ts` 2,482; `Server.ts` 1,843; `schemas.ts` 1,329; `MaverickSupervisor` 1,551 | Mixed; size is a symptom, not the defect |
| Deep files | `DocumentService` ~2,018 but cohesive | Keep; not all size is accidental |
| Feature map | absent | Navigation/agent weakness |
| E2E | absent | Runtime verification weakness |

### 3.7 Evidence register for material findings

Each material finding was recorded as: **Observation → Evidence → Problem/Opportunity → Reasoning → Decision → Consequences.**

| ID | Observation | Evidence | Problem/Opportunity | Reasoning | Decision | Consequences |
|---|---|---|---|---|---|---|
| V1 | Agents can write legal context | `matter.setLegalContext` in `LEGAL_ALLOWED_PREFIXES`; `MatterService.setLegalContext` has no human guard | Authority inversion | Legal classification is lawyer-owned; agents may propose only | Human-owner write; `matter.proposeLegalContext` for agents | Security/tests; owner approval |
| V2 | Agents can accept/reject review rows | `ReviewTableService.create/updateRow` accept arbitrary status | Self-acceptance of agent work | Human review is the point of review tables | Agents write `unreviewed/in_review/flagged` only | Authority tests; UI guard |
| V3 | Approved docs open in edit mode | `DocumentService.openEditorSession` read-only logic | Invariant gap | Approved artifact should be read-only without approval | Force read-only or fork | Editor UX; security test |
| V4 | Merge applies latest source bytes | `DocumentService.applyMerge` reads latest source | Provenance/integrity | Merge record pins source version/hash | Apply pinned source; fail drift | Data-integrity tests |
| V5 | Review-table create not atomic | `ReviewTableService.create` inserts table before row validation | Partial records | Table and rows are one operation | Transaction + pre-validation | Integrity tests |
| V6 | `provides` providers inactive | `contributionEntries` ignores `manifest.provides` | Dead extension metadata | Providers must be selectable after install | Materialize `provides` | Extension tests |
| V7 | Contract keys drift | Baseline names vs `src/extensions/sdk.ts` | Canonical inconsistency | One provider vocabulary | Lock SDK keys; update docs | Contract tests |
| V8 | Knowledge provider decorative | `KnowledgeService.providerOr` stores ID; query local | False configurability | Provider must execute or be removed | Execute retrieval adapter; local fallback | Retrieval tests |
| V9 | Extension skills unreadable | Runtime skill roots only bundled | Plugin skills unusable | Installed roots must be scoped to worker | Pass validated roots | Skill tests |
| V10 | Editor adapters static | `makeBuiltinEditorAdapters`; plugin route fails | Replaceability gap | Adapter registry must resolve dynamic providers | Dynamic registry/descriptor | Editor tests |
| V11 | Hardcoded jurisdiction tokens | `PracticeConfigService.plan` | Extensibility defect | Planning uses registry metadata | Remove list | Practice tests |
| V12 | Chat not thread-bound | `deriveChatKey` area/matter | Continuity gap | Thread is the conversation identity | `thread:<id>` + case-manager mapping | E2E thread flow |
| V13 | Documents/knowledge matter-only | `matter_id NOT NULL` | Blocks personal/firm/legal-source | Explicit scope is required | Scope migration | Migration/isolation tests |
| V14 | No workflow/procedure engine | No definitions/instances | Orchestration gap | One engine, locked procedure definitions | Build `workflows`/`procedures` | Workflow E2E |
| V15 | No Review Inbox | No feature/capability | Human triage gap | Projection over existing providers | Build `review-inbox` | Inbox E2E |
| V16 | No proceeding model | Flat `matter_legal_context` | Multi-forum gap | Optional proceeding child | Add `Proceeding` | Writ scenario |
| V17 | No feature map/E2E | `docs/feature-map.*` absent; no `test:e2e` | Verification/navigation gap | Step 7 requires runtime evidence | Generate map + E2E | CI gate |
| V18 | No durable delegation | `JobService` arbitrary effect; no `agent.delegate` | Large-matter gap | Child assignment + structured result | Add delegation | Fan-out E2E |

### 3.8 Evidence classification

- **Verified implementation facts:** code paths, tables, counts, tests, generated artifacts in this report.
- **Intended product requirements:** baseline evaluation, Harvey benchmark, explicit product scope.
- **Architectural hypotheses:** target behavior not yet implemented (e.g., workflow engine, legal sources).
- **Recommendations:** accepted decisions and migration sequence.
- **Unresolved questions:** listed in §10.7.

### 3.9 Current composition and dependency map

| Layer | Baseline composition | Evidence |
|---|---|---|
| Authority kernel | Workspace, actor, auth, policy, approval, audit, workspace paths | `src/services/*`, `src/domain/*` |
| Capability dispatch | One `executeCapability`, generated index | `src/capabilities/catalogue.ts`, `src/contracts/index.generated.ts` |
| Feature slices | 5 features / 56 capabilities | `src/features/*` |
| Legacy capability domains | 22 files / 127 capabilities | `src/capabilities/domains/*` |
| Runtime | `MaverickSupervisor` + typed control contract + OS-isolated workers | `src/services/MaverickSupervisor.ts`, `src/runtime/contract.ts` |
| Persistence | Daemon-owned SQLite, 19 migrations | `src/db/Sqlite.ts`, `src/db/migrations/*` |
| Transport | Typed HTTP `MvryksApi`, SSE, legacy extra routes, MCP | `src/transport/ApiContract.ts`, `src/service/Server.ts`, `src/mcp/server.ts` |
| Desktop | React renderer + typed client + Electron main/editor host | `apps/desktop/*`, `packages/client-framework/*` |

Cross-feature edges at baseline existed only through `public.ts` (documents → matters/editor/verification/JobService/KnowledgeService). The central services `ContextAssembler`, `KnowledgeService`, `CustomFieldService`, and `WorkerWorkspaceService` also queried feature tables directly; those were ownership gaps, not public contracts.

**Verified execution paths:**

- Desktop renderer → typed Client → daemon `/capabilities/execute` → `executeCapability` → policy → feature handler → feature service → SQLite/files.
- CLI → daemon HTTP; MCP → `executeCapability` or generated safe tool → same handler.
- Worker → `/worker/capabilities/execute` with assignment token → `executeCapability` → same handler.
- Editor → `documents.public` → `DocumentService`; editor owns only the session adapter.
- Runtime run → typed runtime contract → worker; AG-UI SSE → desktop event bridge.

---

## 4. Design Philosophy Resolved

The exploration resolved the doctrine in favour of **Dune**, with Ousterhout as design philosophy and Effect as an implementation detail. The normative statement is in [`../architecture.md`](../architecture.md) §4 and §21.

The finding was that the kernel/feature/adapter split, one writer per durable value, generated composition, mechanical enforcement, and a complexity budget were sufficient for the intended product without a second backend, registry, engine, or authority. The detailed ring model and Ousterhout rules are no longer duplicated here; see [`../architecture.md`](../architecture.md) §3, §4, and §18.

---

## 5. Investigation Index

The 45 exploration questions are preserved as an index. The normative answers are in `../architecture.md`; the reasoning is in [`../decisions.md`](../decisions.md).

| # | Question | Decision |
|---|---|---|
| 1 | What is the stable application core? | D-01 |
| 2 | What belongs outside the core? | D-02 |
| 3 | What should be replaceable? | D-03 |
| 4 | What is the appropriate extension model? | D-04 |
| 5 | How are adapters, packs, and capabilities discovered and composed? | D-05 |
| 6 | One registry or many? | D-06 |
| 7 | How are jurisdictions, courts, proceedings, matters, practice areas, governing laws represented? | D-07 |
| 8 | How do advocate/firm profiles contribute? | D-08 |
| 9 | How are client/contact/party/matter relationships modelled? | D-09 |
| 10 | How are original documents, versions, working copies, approved artifacts distinguished? | D-10 |
| 11 | How are legal authority and provenance represented? | D-11 |
| 12 | What belongs in jurisdiction adapters? | D-12 |
| 13 | What belongs in court adapters? | D-13 |
| 14 | What belongs in practice-area packs? | D-14 |
| 15 | What belongs in personal libraries? | D-15 |
| 16 | What belongs in matter-specific knowledge? | D-16 |
| 17 | How does one source serve multiple capabilities? | D-17 |
| 18 | How are legal rules separated from procedural and presentation requirements? | D-18 |
| 19 | How are conflicting rules/sources resolved? | D-19 |
| 20 | What constitutes a capability? | D-20 |
| 21 | When is a capability exposed as a tool? | D-21 |
| 22 | When should a capability use an agent? | D-22 |
| 23 | When is a specialized agent justified? | D-23 |
| 24 | How is matter intelligence organized? | D-24 |
| 25 | How is procedural intelligence organized? | D-25 |
| 26 | How is drafting intelligence organized? | D-26 |
| 27 | How do skills, workflows, and legal procedures relate? | D-27 |
| 28 | Who owns authoritative application state? | D-28 |
| 29 | Who owns agent execution state? | D-29 |
| 30 | How does private agent state work? | D-30 |
| 31 | How does matter memory differ from conversation memory? | D-31 |
| 32 | How does a long-running case manager maintain continuity? | D-32 |
| 33 | How do research and drafting sessions share information? | D-33 |
| 34 | Should `LegalContextResolver` be separate from `ContextAssembler`? | D-34 |
| 35 | How are large collections processed without overwhelming the main agent? | D-35 |
| 36 | How does the desktop interact with the runtime? | D-36 |
| 37 | How are editors replaceable? | D-37 |
| 38 | How do document lifecycle and editor sessions remain separate? | D-38 |
| 39 | How do interfaces use the same capabilities? | D-39 |
| 40 | Which modules are too large/shallow? | D-40 |
| 41 | Which responsibilities are duplicated? | D-41 |
| 42 | Which abstractions should be removed? | D-42 |
| 43 | Which boundaries need strengthening? | D-43 |
| 44 | Which rules should be automatic? | D-44 |
| 45 | What is the smallest set of changes before Slice 7? | D-45 |

Additional refinements from the Effect and Dune audits: D-46 (feature-specific handler requirements), D-47 (feature-owned DTOs), D-48 (output-schema enforcement/labelling), D-49 (contact identity), D-50 (user identity), D-51 (taxonomy), D-52 (extension records), D-53 (context/profile ownership), D-54 (explicit read-only projections), D-55 (Effect client-adapter boundary), D-56 (feature-platform completion and archived baseline), D-57 (targeted central-file reduction).

---

## 6. Scenario Validation Summary

The scenario review traced Scenarios A–M. Results:

| Scenario | Result | Required change |
|---|---|---|
| A Assemble environment | Pass with revision | provider materialization, routing, no hardcoded tokens |
| B New jurisdiction | Pass with revision | provider/rule model |
| C Court rulebook | Pass with extension | `legal-sources`, typed rules, presentation |
| D Practice pack | Pass with extension | skills roots, workflow engine, schema use |
| E Personal library | Architectural conflict → pass after scope migration | `documents`/`knowledge` scope |
| F Large matter | Pass with extension | retrieval, OCR, delegation |
| G Case manager | Pass with revision | thread binding, primary mapping, memory |
| H Research/drafting | Pass with extension | context sources, research provider |
| I Counter-affidavit | Pass with extension + integrity fixes | workflow/procedure, merge pinning, review acceptance |
| J Writ petition | Pass with revision | `Proceeding` |
| K Replace implementation | Pass with revision | dynamic adapters, provider ports |
| L Firm extension | Pass with revision | `provides`, skills, runtime/fallback |
| M Coding agent | Pass with Slice 7 | feature map, generated UI, E2E |

No scenario requires a new core/backend/database/registry.

---

## 7. Simplification Opportunities

| Opportunity | Action | Complexity removed |
|---|---|---|
| `FileBrokerService` duplicates document validation/hashing | Fold internals into `DocumentService`; keep capability names as thin adapters | ~589-line middle layer |
| `LegalContextResolver` is a facade | Make it applicability/conflict-only; `ContextAssembler` consumes it | One shallow layer |
| `src/capabilities/schemas.ts` monolith | Colocate schemas in feature `contract.ts` | Navigation/ownership ambiguity |
| `Server.ts` owns approval interrupt/resume orchestration | Move to `AgentApprovalCoordinator` | God-file; CLI/MCP bypass |
| `MaverickSupervisor` owns process + sessions + credentials | Split three concerns | 1,461-line module |
| `AppServices` is every handler's type environment | Per-feature requirements; composition root only | Compile-time coupling |
| Built-in editor adapters duplicated | Register built-ins through the same registry | Two divergent lists |
| Legacy `makeExtraRoutes` duplicates typed API | Retire aliases after client migration | Two HTTP surfaces |
| "Pack" terminology | Retire; use plugin | Vocabulary drift |
| `KnowledgeService` provider metadata only | Execute adapter or remove | Decorative configuration |
| `superseded_by` unused | Implement chaining | Stale memory |
| Review Inbox copies? | Projection only | Duplicate state |
| Separate `PersonalLibraryService`? | No; use document/knowledge scope | Duplicate byte/index authority |
| Separate procedure engine? | No; one workflow engine | Parallel orchestration |
| Separate legal registry? | No; one `legal-sources` | Duplicate authority |
| Separate OCR service? | No; `document.processor` port | Provider sprawl |
| Per-agent tool registry? | Use context loadout + policy | Registry sprawl |

---

## 8. Harvey Competitive Benchmark Synthesis

| Harvey capability | Maverick target | Why Maverick surpasses it |
|---|---|---|
| Overview / platform coherence | One local workspace, one authority core, one capability contract | Lawyer-owned data, transparent operations, no vendor cloud lock-in |
| Agents | Profiles + assignments + workflow + delegation | Agents inherit human permissions; no implicit owner authority; OS-isolated |
| Vault | Matter vault + version-bound knowledge + citations | Bytes/hashes local; rebuildable indexes; evidence immutable |
| Review Tables | Structured review artifacts + row provenance + human acceptance | Open schema, source citations, per-row/table approval |
| Knowledge | Signed legal sources + firm/personal/matter libraries | Effective-dated, cited, lawyer-signed; provenance visible |
| Spaces | Matter/proceeding environments + shared firm libraries | Local-first, scoped, explicit ACLs |
| Contract Intelligence | Practice packs + clause/risk review schemas | Extensible pack model; no proprietary agent builder |
| Horizon Scanning | Source diffs → rule/matter impact → Review Inbox | Source-verified, version-pinned, human sign-off |
| Ecosystem | Signed plugins/providers/skills/workflows | Pi.dev-style replaceability; no vendor marketplace lock-in |
| Intake | Intake workflow + conflict check + owner approval | Local CRM; auditable conflict/engagement decisions |
| Partnerships | Research/editor/DMS/court connectors | Replaceable adapters; offline/local fallback |
| Memory | Explicit memory tiers + case-manager continuity | Conversation is not authority; supersession/provenance |
| Legal Work Orchestration | One workflow engine + locked procedures | Deterministic legal steps; durable execution; audit |
| Facts & Chronologies | Facts/chronology + contradiction review + source pins | Human acceptance; no implicit AI truth |

---

## 9. Architectural Evolution Plan

### 9.1 Essential corrections

1. **Authority fixes:** V1 (agent legal context), V2 (agent review-row acceptance), V3 (approved-doc edit open).
2. **Integrity fixes:** V4 (merge source pinning), V5 (atomic review-table create).
3. **Extension correctness:** V6 (`provides` materialization), V7 (canonical contract keys), V9 (skill roots).
4. **State correctness:** V12 (thread-bound chat), thread/case-manager mapping.
5. **Transport depth:** move approval interrupt/resume orchestration out of `Server.ts`.
6. **Verification:** generalized feature anatomy/ownership; feature map; Slice 7 migration.

**Slice 7 status at baseline:** not a completed platform. The five feature slices predated the remaining Slice 7 work; 127 capabilities remained in 22 legacy files, `check:features` was pilot-scoped for anatomy/ownership, and the feature map/E2E gates did not exist. This was incomplete ownership, not contradictory ownership.

### 9.2 High-value improvements

- V8/V10/V11: executable retrieval, dynamic editor adapters, remove hardcoded planning tokens.
- V13: document/knowledge scope model.
- V16: `Proceeding`.
- V14: workflow/procedure engine.
- V15: Review Inbox.
- V18: delegation/durable jobs.
- V17: E2E/runtime verification.
- Context/memory/citation completion.

### 9.3 Deferrable implementation (not architecture)

- semantic/vector retrieval;
- OCR engines beyond the default;
- external research providers;
- horizon scanning automation;
- full personal/firm library UX;
- Word/LibreOffice add-ins;
- packaging/installer;
- LAN/SMB acceptance;
- evals;
- MCP Apps.

### 9.4 Deliberately accepted trade-offs

- Pi remains the single low-level agent runtime.
- One local SQLite owner; no LAN/SMB DB.
- External executable plugins only in worker sandbox; deferred.
- Personal library private by default.
- Review tables matter/firm scoped, not personal.
- Legal source bytes may be local or referenced; local uses document authority.
- Review Inbox never copies records.
- No second backend, registry, workflow engine, or agent runtime.

### 9.5 Affected modules and migration concerns

- Migrations `0020+`: scope columns/table rebuilds; `matter_proceedings`; `matter_case_manager`; `legal_sources`/sections/rules; `workflow_definitions/instances/events`; `procedure_definitions`; `inbox_state`; `agent_delegations`; typed `CitationRef` columns; memory supersession indexes; legal source links.
- Feature moves in Slice 7: 127 legacy capabilities into `src/features/*`.
- Desktop: `session.ts` split; `RightPane`/card host generated; thread-key chat.
- Runtime: skill roots from extensions; delegation; approval interrupt/resume coordinator.
- Transport: retire legacy aliases.
- Tests: service/transport/security/E2E.

### 9.6 Sequencing risks

| Risk | Mitigation |
|---|---|
| Capability name breakage | Contract snapshot parity. |
| Migration downtime | Forward-only migrations; table rebuilds with backup tests. |
| Duplicate code during migration | Strangler; delete old path in the same slice. |
| Desktop regression | Feature map + seeded E2E + screenshots. |
| Authority regression | Security tests for V1–V5. |
| Provider routing complexity | One registry; explicit owner routing; built-in defaults. |
| Workflow overreach | One engine; capabilities remain deterministic. |
| Context overreach | Budgeted providers; top-K; citations. |
| Docs drift | Generated feature map + canonical docs + `check:docs`. |

### 9.7 Unresolved questions

These are the only remaining material questions. They are implementation/spec choices, not unresolved architecture:

| ID | Question | What settles it |
|---|---|---|
| U-01 | Exact migration numbering and cutover for scope/legal-source/workflow tables | Implementation spec + migration rehearsal |
| U-02 | Whether `spaces` collaboration includes real-time co-editing | Product decision; default defer |
| U-03 | Exact firm-library per-document ACL if needed | Firm security requirement; default staff-read |
| U-04 | Token-budget/ranking constants for context assembly | Eval/benchmark after retrieval exists |
| U-05 | Provider runtime execution model for external research/OCR | Connector/worker sandbox spec |
| U-06 | Whether `legal_authorities` remains a compatibility view or is dropped after migration | Migration rehearsal + downstream query audit |

### 9.8 Contract and dependency impact of essential corrections

| Correction | Affected contracts | Dependency impact | Migration concern |
|---|---|---|---|
| Authority fixes | `matter.set/proposeLegalContext`, `reviewTable.*`, `editor.open` | Policy + matters/review/documents | No data migration; tests |
| Merge pinning | `document.applyMerge` | Documents only | Use pinned source version/hash |
| Atomic review table | `reviewTable.create` | Review-tables only | Transaction; no partial rows |
| Extension providers | `provider.list/route`, registry | Extensions/practice/editor/knowledge/research | `provides` backfill |
| Thread binding | `thread.*`, agent start/run | Threads/agents/desktop | `matter_case_manager` + session binding |
| Feature ownership | all capability contracts | AppLayer/generator/desktop | Preserve 183 names; strangler migration |
| DTO ownership | feature contracts | All five features + legacy | Move schemas; no wire change |
| Step 7 platform | generated surfaces | Desktop/CLI/MCP | Feature map/E2E gate |
| Archived baseline | docs/AGENTS only | None | Owner approval first |

### 9.9 Central design answer

> **How can Maverick become a universal, extensible local desktop legal harness — surpassing Harvey — while remaining simple, coherent, locally operable, secure, Dune-aligned, and understandable by humans and coding agents?**

By keeping **authority in a small non-replaceable kernel**, giving every legal/workbench responsibility **one owned feature and one writer**, pushing variable legal content and implementations **behind one signed provider registry**, making agents use **human-authorised capabilities and bounded delegation**, and enforcing the boundaries **mechanically** with generated composition, feature maps, and runtime E2E. The product scope expands through providers, packs, skills, workflows, procedures, and libraries; the architecture does not expand into a second backend, registry, engine, or authority.

### 9.10 Archived baseline gap coverage (R1–R16)

| Archived baseline item | Current owner / disposition |
|---|---|
| R1 Auth/authz UX, rotation, all routes | `auth`/`actors`; FM-00.1/00.4; rotation UX deferred |
| R2 Remove `sourcePath` | Resolved in Step 0; `document.register` rejects it |
| R3 Binary extraction | `documents`/`document.processor`; FM-07 |
| R4 Typed/generated MCP/CLI | Slice 7 generator; FM-01.1/22 |
| R5 Context output → tool loadout | `context`; FM-05 |
| R6 Stronger legal prompt | `context`/agents; FM-05 |
| R7 Extension lifecycle/materialisation | `extensions`; FM-00.3/08 |
| R8 Production packaging | FM-24 |
| R9 Desktop UX gaps | FM-01.1/19 |
| R10 Structured memory completion | `memory`; FM-06 |
| R11 Contact merge / first-class practice areas | `contacts`/`actors`; deferred rows 41–42 |
| R12 MCP/SSE hardening | current SSE limits + FM-22 |
| R13 RPC transport | deferred row 38 |
| R14 LAN/SMB acceptance | FM-25 |
| R15 Test coverage restoration | FM-01.1/27 |
| R16 Release/CI gate | FM-27 |

### 9.11 Archived baseline defect coverage (B1–B19)

| Archived baseline item | Current disposition |
|---|---|
| B1 `sourcePath` host read | Resolved: `document.register` rawCheck rejects `sourcePath` |
| B2 `requireOwner` role-only | Resolved: human-owner check |
| B3 Agent/SSE route scoping | Resolved/partially hardened in Steps 0/5; keep regression tests |
| B4 PDF/DOCX UTF-8 decode | Resolved via Converter/DocumentExtraction path |
| B5 Context not applied to tools | Step 5 loadout; FM-05 tightens |
| B6 Extension seed/runtime | `extensions`; FM-00.3/08 |
| B7 Packaging copies TS | FM-24 |
| B8 No typed MCP/CLI | Resolved by generated projections; FM-22 |
| B9 Editor refs not persisted | WorkspaceSession editorRefs; verify in FM-19 |
| B10 Thread-bound chat | FM-00.4 |
| B11 Knowledge provider ignored | FM-07 |
| B12 Memory supersession | FM-06 |
| B13 Contact merge | Deferred; D-49 / row 41 |
| B14 Practice areas first-class | Deferred; row 42 |
| B15 SSE filtering/rate limit | Current limiter/filter; verify in FM-22 |
| B16 stdio MCP SQLite | Resolved by Step 1 DB-owner gate; verify in release |
| B17 Plaintext discovery token | Accepted local risk; tighten in auth |
| B18 Official unsigned allowlist | Operational; keep trust-key policy |
| B19 Stale docs | Archived baseline is historical; `../README.md` lists current sources |

### 9.12 Slice 7 status and exit criteria

**Status at baseline:** incomplete by design. Five feature slices owned 56 capabilities; 127 capabilities remained in 22 legacy files. `check:features` enforced cross-feature imports for all features but anatomy/ownership only for the five pilots. `docs/feature-map.md/json`, generated desktop composition, and `test:e2e` were absent.

**Exit criteria:** all 183 capabilities in `src/features/*`; `src/capabilities/domains` empty; all-feature anatomy/ownership checks; generated feature map/desktop contributions/commands; feature-local tests; Electron/daemon/runtime E2E; `npm run check` green.

---

## 10. Readiness Conclusion

The architecture is coherent, locally operable, and extensible enough for the complete intended product. The core should not be rebuilt. The work is:

1. close authority/integrity gaps;
2. finish Slice 7 feature ownership and generated composition;
3. add the legal-source, proceeding, workflow/procedure, context/memory, delegation, and inbox layers as owned features;
4. make providers executable;
5. verify through runtime E2E.

The target architecture is [`../architecture.md`](../architecture.md); the execution order is [`../feature-map.md`](../feature-map.md).

---

## Appendix A — Scenario Validation Record (A–M)

| Scenario | Baseline finding | Target path | Verdict |
|---|---|---|---|
| A — Lawyer assembles Maverick | `PracticeConfigService.plan` hardcodes jurisdictions; `provides` providers are inactive; no provider routing capability; editor/retrieval adapters are static. | Manifest metadata + provider materialization + owner routing + dynamic adapters; no core edits. | Pass with revision: FM-00.3, FM-01.1, FM-00.1. |
| B — New jurisdiction | Seeds/classification can be installed, but court/procedure/legal providers never become selectable; `matter.setLegalContext` accepts unvalidated strings. | Jurisdiction/court/legal-source providers; resolver validates classification; no hardcoded hierarchy. | Pass with revision: FM-03.0, FM-04.0. |
| C — One rulebook, many consumers | No legal-source/section/rule model; flat `legal_authorities`; no presentation rules; no procedure engine. | `LegalSource`/`Section`/`Rule`; typed categories; deterministic precedence; consumers reference `ruleId`/`sourceSha256`; version diffs. | Pass with planned extension: FM-03.0, FM-10.0, FM-16.0. |
| D — Practice-area pack | Pack is declarative; skills missing/unreadable; workflow providers are labels; review schemas unused. | Plugin bundle with provider contributions, skills roots, workflow definitions, review schemas, seeds. | Pass with planned extension: FM-08.0, FM-09.0, FM-18.0. |
| E — Personal library | `documents.matter_id` and `knowledge_documents.matter_id` are `NOT NULL`; no personal ACL. | Explicit scope (`matter/personal/firm/legal_source`), owner-only personal index, non-binding provenance when shared. | Architectural conflict → pass after FM-02.0; FM-14.0. |
| F — Large matter | Lexical-only knowledge; provider ignored; no OCR; context assembler does not retrieve; no fan-out. | Processor/retrieval providers; top-K citations; budgeted context; `agent.delegate` with private scratch and structured rows. | Pass with planned extension: FM-07.0, FM-05.0, FM-12.0. |
| G — Long-running case manager | Threads exist but chat is keyed by matter; no primary thread; memory not injected. | `matter_case_manager`; `thread:<id>` chat; thread-bound runtime session; accepted facts/summary in context. | Pass with revision: FM-00.4, FM-05.0, FM-06.0. |
| H — Research vs drafting | Purpose changes recommended tools only; no legal-source/research retrieval; accepted facts not injected. | Research thread with providers/authorities; drafting thread with accepted facts, verified authorities, procedure/presentation rules. | Pass with planned extension: FM-05.0, FM-13.0, FM-17.0. |
| I — Counter-affidavit to SLP | No proceeding/procedure/workflow; no legal-source rules; merge source not pinned; review rows agent-acceptable. | Proceeding + signed procedure + workflow + fact/authority pipeline + verification + approval + pinned merge/export. | Pass with planned extension + integrity fixes: FM-00.1/00.2, FM-10.0, FM-17.0. |
| J — Writ against District Court order | Flat `matter_legal_context` arrays; one forum only; no proceeding. | Two proceedings under one matter; per-proceeding resolver; court hierarchy from adapters. | Pass with revision: FM-04.0. |
| K — Replace implementation | Static editor map; hardcoded host/UI IDs; OCR hardcoded; provider metadata only; runtime strategy fixed. | Dynamic adapter registry, `rendererKind`/`hostProtocol`, processor/retrieval/research ports, workflow/profile strategy, fallback. | Pass with revision: FM-00.3, FM-07.0, FM-19.0. |
| L — Firm extension | Install/approval works; `provides` dead; skills unreadable; no runtime loader/fallback. | Materialized providers, skill roots, worker-only runtime, route/disable/rollback, degraded fallback. | Pass with revision: FM-00.3, FM-08.0, FM-13.0. |
| M — Independent coding agent | Feature contracts are discoverable, but AppLayer/commands/RightPane/card host are shared roots; checks are pilot-only; no feature map/E2E. | Generated feature map/commands/UI; all-feature anatomy; E2E; isolated feature folders. | Pass with Slice 7: FM-01.1–01.3, FM-27.0. |

No scenario requires a new authority core, backend, database, registry, workflow engine, document byte authority, or hardcoded legal taxonomy.

---

## Appendix B — Detailed Scenario Traces (A–M)

Each trace records the baseline boundary path, the target path, and the decision revision. No scenario requires core replacement.

### A — Lawyer assembles Maverick
- **Baseline:** desktop onboarding → `workspace.init`; `practice.plan` scores installed manifests with hardcoded jurisdiction tokens; `provides` providers are not materialized; editor/knowledge adapters are static.
- **Target:** onboarding intake → `practice.plan` from manifest metadata → signed plugin install → owner `provider.route` → dynamic editor/retrieval/research adapters → matter creation.
- **Ownership/state:** workspace row belongs to `workspace`; providers to `extensions`; route to `practice`; no core jurisdiction enums.
- **Revision:** D-56, FM-00.3, FM-01.1; provider materialization and no hardcoded tokens.

### B — New jurisdiction
- **Baseline:** seeds install, but court/procedure/legal providers never become selectable; `matter.setLegalContext` accepts unvalidated strings.
- **Target:** signed jurisdiction/court/legal-source providers; `matters.public` validates classification; resolver returns rule IDs/clarifications.
- **Ownership/state:** `matters` owns matter/proceeding; `legal-sources` owns sources/rules; no core hierarchy.
- **Revision:** FM-03.0, FM-04.0, D-51.

### C — One rulebook, many consumers
- **Baseline:** flat `legal_authorities`; no sections/effective dates; no presentation/procedure model.
- **Target:** one `LegalSource` + sections → typed `LegalRule` categories → resolver/procedures/drafting/editor; consumers use `ruleId`/`sourceSha256`; source diff → inbox.
- **Ownership/state:** `legal-sources` writes authority; consumers read; no duplicated rule text.
- **Revision:** FM-03.0, FM-10.0, FM-16.0.

### D — Practice-area pack
- **Baseline:** declarative pack; missing skills; workflow labels only; schemas unused.
- **Target:** plugin bundle → installed skills roots, workflow definitions, review schemas, seeds; references jurisdiction/court IDs.
- **Ownership/state:** pack contributes; `skills`/`workflows`/`review-tables`/`matters` own state.
- **Revision:** FM-08.0, FM-09.0, FM-18.0.

### E — Personal library
- **Baseline:** `documents.matter_id` and `knowledge_documents.matter_id` are `NOT NULL`; no personal ACL.
- **Target:** scope `personal` owner-only; private index; share to matter creates `personal_precedent` reference with non-binding citation.
- **Ownership/state:** `documents`/`knowledge` own personal scope; `matters` owns matter copy.
- **Revision:** FM-02.0, FM-14.0.

### F — Large matter
- **Baseline:** lexical knowledge; provider ignored; no OCR; context does not retrieve; no fan-out.
- **Target:** processor/retrieval providers → top-K cited snippets → budgeted context → child assignment with private scratch → structured review rows; parent receives summary.
- **Ownership/state:** `knowledge` owns index; `context` owns bundle; `agents`/`jobs` own delegation; `review-tables` own rows.
- **Revision:** FM-05.0, FM-07.0, FM-12.0.

### G — Long-running case manager
- **Baseline:** threads exist but chat key is matter-based; no primary thread; memory not injected.
- **Target:** `matter_case_manager`; `thread:<id>` chat; agent start/run threadId; controlled summary + accepted facts/open issues/procedures in context.
- **Ownership/state:** `threads` owns threads/case mapping; `memory` owns facts; conversation is private.
- **Revision:** D-56, FM-00.4, FM-05.0, FM-06.0.

### H — Research vs drafting
- **Baseline:** purpose only changes recommended tools; no legal-source/research retrieval; accepted facts not injected.
- **Target:** research thread uses providers/legal sources and writes findings/authorities; drafting thread consumes accepted facts, verified authorities, procedure/presentation rules, documents, verification.
- **Ownership/state:** `research` owns provider orchestration; `legal-sources` owns authority; `memory`/`review-tables`/`documents` own state.
- **Revision:** FM-05.0, FM-13.0, FM-17.0.

### I — Counter-affidavit to SLP
- **Baseline:** no proceeding/procedure/workflow; no legal-source rules; merge source not pinned; review rows agent-acceptable.
- **Target:** SLP proceeding → signed procedure → research/facts/authorities → review table → draft fork → verification → owner approval → pinned export.
- **Ownership/state:** `matters` owns proceeding; `procedures`/`workflows` own definitions/instances; `documents` owns bytes/versions; `verification`/`approvals` own decisions.
- **Revision:** D-46, D-48, FM-00.1/00.2, FM-10.0, FM-17.0.

### J — Writ against District Court order
- **Baseline:** flat `matter_legal_context`; one forum; no proceeding.
- **Target:** two proceedings under one matter; per-proceeding resolver; court hierarchy from adapters; no hardcoded taxonomy.
- **Ownership/state:** `matters` owns proceedings; `context` owns resolution; `legal-sources` owns rules.
- **Revision:** FM-04.0, D-51.

### K — Replace implementation
- **Baseline:** static editor map; hardcoded host/UI IDs; OCR hardcoded; provider metadata only; runtime strategy fixed.
- **Target:** dynamic adapter registry; `rendererKind`/`hostProtocol`; processor/retrieval/research ports; workflow/profile strategy; read-only fallback.
- **Ownership/state:** `editor` owns sessions; `documents` owns bytes; provider owns implementation only.
- **Revision:** D-55, FM-00.3, FM-07.0, FM-19.0.

### L — Firm extension
- **Baseline:** install/approval works; `provides` dead; skills unreadable; no runtime loader/fallback.
- **Target:** materialized providers; skill roots; worker-only runtime; route/disable/rollback; affected workflow pinning; inbox.
- **Ownership/state:** `extensions` owns registry/records; `practice` routes; plugin owns only its contribution.
- **Revision:** D-52, FM-00.3, FM-08.0, FM-13.0.

### M — Independent coding agent
- **Baseline:** feature contracts discoverable, but AppLayer/commands/RightPane/card host are shared roots; checks are pilot-only; no feature map/E2E.
- **Target:** generated feature map/commands/UI; all-feature anatomy/ownership; E2E; feature-owned tests; no shared-root edits.
- **Ownership/state:** feature owns its state/contract/tests; composition root only wires.
- **Revision:** D-46/D-47/D-56/D-57, FM-01.1–01.3, FM-27.0.
