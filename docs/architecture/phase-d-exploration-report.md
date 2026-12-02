# Maverick — Phase D Exploration and Resolution Report

**Date:** 2026-12-02  
**Repository:** `mvryks` (`master`)  
**Scope:** Post-Slices 1–6 baseline, Slice 7, Phase 1 product scope, Harvey benchmark  
**Status:** Phase D planning artifact — adoption pending owner approval  
**Decision register:** `docs/architecture/phase-d-decision-register.md`  
**Exception policy:** `docs/architecture/architecture-exceptions.md`  
**Relationship to Phase 1:** `docs/architecture/dune-phase-1-evaluation.md` remains the current authoritative baseline until this document and the Canonical Planned Architecture are formally adopted. This document does not modify source code.

**Deliverable map:** §1 executive assessment · §2 product inventory · §3 repository evidence · §4 philosophy · §5 45 questions · §6 core/extension · §7 legal knowledge · §8 cross-domain mapping · §9 domain model · §10 capability/intelligence · §11 vault/conversation/context · §12 documents/editor · §13 Dune/enforcement · §14 scenario summary · §15 simplification · §16 Harvey benchmark · §17 evolution plan · §18 conclusion.

---

## 1. Executive Architectural Assessment

### 1.1 Verified baseline

The Slice 1–6 baseline is real and healthy in the places that matter most:

- One daemon owns SQLite. CLI, MCP, desktop, and workers interact over typed HTTP/SSE or MCP.
- One capability catalogue exists (`183` capability names) with generated CLI, MCP, desktop-channel, and catalogue projections.
- `executeCapability` is the common policy/audit gate, and protected operations are hash-bound through `ApprovalService`.
- Documents have immutable versions, SHA-256 lineage, anchors, fork/diff/merge, and a separate editor feature.
- Verification has a strict human-owner decision state machine and hash-bound evidence.
- The Pi worker runtime is OS-isolated per assignment with per-worker credentials.
- `npm run check` passes: typecheck, lint, architecture, feature boundaries, renderer gates, contract parity, generated-artifact freshness, and `101` tests.

### 1.2 The real problem

The architecture is not failing because the core is too small or too large. It is failing because the product is **half-migrated**:

- `56` capabilities live in feature slices; `127` remain in legacy stage-named modules.
- The platform is strong in documents, approvals, verification, and runtime isolation.
- The legal knowledge, context, workflow, procedure, library, and delegation layers are either absent or declarative only.
- Several “universal” services still contain domain assumptions (hardcoded jurisdictions, matter-only scopes, decorative provider IDs).
- Several authority invariants are not yet enforced at the service boundary (agent writes to legal context, agent acceptance of review rows, approved-document edit sessions).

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

Maverick is **architecturally ready for Slice 7**, provided Slice 7 starts with a short **boundary-hardening** sub-slice that closes the authority and data-integrity gaps found in Phase C. The core does not need replacement, a second backend, a second database, a second registry, or a second workflow engine.

The correct simplification is:

> **Keep the authority kernel small, move legal/workbench responsibilities into owned features, push replaceable implementations behind one registry, and make the boundaries executable.**

---

## 2. Complete Product and Feature Inventory

### 2.1 Readiness classification

| Classification | Meaning |
|---|---|
| **Implemented** | Exists in Slices 1–6 and can be inspected at runtime. |
| **Partially implemented** | Core service/schema exists, but the complete product responsibility does not. |
| **Architecture supported** | Not implemented, but existing boundaries accommodate it without a new core concept. |
| **Requires extension** | Needs a specific new contract, scope, entity, adapter, or feature boundary. |
| **Architectural conflict** | Current schema/boundary would force duplication or block the feature. |

### 2.2 Inventory

| # | Feature / responsibility | Owner after Phase D | Readiness | Key gap / decision |
|---|---|---|---|---|
| 1 | Workspace, staff, authentication, per-user and per-worker tokens | `workspace` + `auth` features / platform | **Implemented** | Move legacy services into features; add rotation/revocation UX. |
| 2 | Clients, contacts, parties, matter relationships | `clients` / `parties` / `matters` | **Implemented** | Contact merge and conflict-check query still needed. |
| 3 | Matters, assignments, matter types, practice areas | `matters` | **Implemented** | Add optional `Proceeding`; preserve simple advisory matters. |
| 4 | Custom fields and applicability | `custom-fields` | **Implemented** | Agent suggestions already gated; preserve provenance. |
| 5 | Legal context resolution | `context` (with `matters` input) | **Partially implemented** | `LegalContextResolver` is a facade; must own applicability/conflicts only. |
| 6 | Documents, versions, anchors, merges | `documents` | **Implemented** | Generalize scope; pin merge source; orthogonal artifact role. |
| 7 | Viewer/editor separation and sessions | `editor` + `documents` | **Implemented** | Static adapter map; hardcoded adapter IDs; approved-doc open gap. |
| 8 | Verification lifecycle and evidence | `verification` | **Implemented** | Surface richer UI and link facts/review tables/citations. |
| 9 | Hash-bound approvals and D11 interrupts | platform `ApprovalService` + `agents` coordinator | **Implemented** | Move interrupt/resume orchestration out of `Server.ts`. |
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
| 33 | Evals | `evals` | **Requires extension** | D17; deferred timing, after discovery surface exists. |
| 34 | Packaging / installer | release | **Requires extension** | Deferred timing; compiled JS, native paths, signed installer. |
| 35 | LAN/SMB multi-PC staff access | transport/deployment | **Requires extension** | Deferred timing; local SQLite locality remains. |
| 36 | Feature map and runtime E2E | `tools/` + `apps/desktop` | **Requires extension** | `docs/feature-map.*` absent; no Playwright Electron gate. |
| 37 | Multi-window desktop | `apps/desktop` | **Requires extension** | Deferred by Phase 1; not a Step 7 gate. |
| 38 | RPC as selectable transport | `src/runtime` | **Requires extension** | Deferred by Phase 1; one typed HTTP/SSE transport remains. |
| 39 | Voice interaction | `apps/desktop` + runtime | **Requires extension** | Deferred by Phase 1; no current implementation. |
| 40 | MCP Apps | MCP/desktop | **Requires extension** | Deferred; requires sandboxed third-party UI and runtime middleware. |
| 41 | Contact merge/dedupe | `contacts` | **Requires extension** | Deferred; contact identity owner first. |
| 42 | First-class lawyer practice areas | `actors`/`matters` | **Requires extension** | Deferred; explicit profile/practice-area mapping. |
| 43 | Shared spaces/collaboration | future `spaces` | **Requires extension** | Deferred to very end; no network model now. |
| 44 | External executable plugin sandbox | `plugin-host` | **Requires extension** | Deferred; worker-only, signed, owner-approved. |
| 45 | Formal verification / TLA+ | architecture/CI | **Requires extension** | Deferred; property tests first. |
| 46 | Word/LibreOffice/agent-Word automation | `editor` | **Requires extension** | Deferred; FM-26 covers adapter boundary only. |

### 2.3 Readiness normalization

All rows use one of the five required states. Deferred timing is recorded in the “Key gap” column, not as a sixth readiness state. `Deferred` items map to **Requires extension** because implementation timing is deferred, not because the architecture already supports them.

### 2.4 What is explicitly not missing

The following are already sufficient and must not be rebuilt:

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

| State | Current owner |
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
| Approval/D11 | `src/services/ApprovalService.ts`; `src/service/Server.ts`; migration `0019` |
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
| V7 | Contract keys drift | Phase 1 uses `court.rules`; code uses `court.adapter` | Canonical defect |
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

### 3.7 Complexity profile

| Signal | Current state | Assessment |
|---|---|---|
| Capability migration | 56 in features, 127 legacy | Half-migrated; structural |
| Central DTO file | 185 schemas, 1,329 raw lines | High ownership concentration |
| Manual composition | 40-service `AppServices`, ~146 lines of layer edges | High coupling |
| Test locality | 0 feature tests, 14 central files | Verification weakness |
| Large files | `main.ts` 2,482; `Server.ts` 1,843; `schemas.ts` 1,329; `MaverickSupervisor` 1,551 | Mixed; size is a symptom, not the defect |
| Deep files | `DocumentService` ~2,018 but cohesive | Keep; not all size is accidental |
| Feature map | absent | Navigation/agent weakness |
| E2E | absent | Runtime verification weakness |

### 3.8 Evidence register for material findings

Each material finding below is recorded in the required form: **Observation → Evidence → Problem/Opportunity → Reasoning → Decision → Consequences.**

| ID | Observation | Evidence | Problem/Opportunity | Reasoning | Decision | Consequences |
|---|---|---|---|---|---|---|
| V1 | Agents can write legal context | `matter.setLegalContext` in `LEGAL_ALLOWED_PREFIXES`; `MatterService.setLegalContext` has no human guard | Authority inversion | Legal classification is lawyer-owned; agents may propose only | Human-owner write; `matter.proposeLegalContext` for agents | Security/tests; owner approval |
| V2 | Agents can accept/reject review rows | `ReviewTableService.create/updateRow` accept arbitrary status | Self-acceptance of agent work | Human review is the point of review tables | Agents write `unreviewed/in_review/flagged` only | Authority tests; UI guard |
| V3 | Approved docs open in edit mode | `DocumentService.openEditorSession` read-only logic | Invariant gap | Approved artifact should be read-only without approval | Force read-only or fork | Editor UX; security test |
| V4 | Merge applies latest source bytes | `DocumentService.applyMerge` reads latest source | Provenance/integrity | Merge record pins source version/hash | Apply pinned source; fail drift | Data-integrity tests |
| V5 | Review-table create not atomic | `ReviewTableService.create` inserts table before row validation | Partial records | Table and rows are one operation | Transaction + pre-validation | Integrity tests |
| V6 | `provides` providers inactive | `contributionEntries` ignores `manifest.provides` | Dead extension metadata | Providers must be selectable after install | Materialize `provides` | Extension tests |
| V7 | Contract keys drift | Phase 1 names vs `src/extensions/sdk.ts` | Canonical inconsistency | One provider vocabulary | Lock SDK keys; update docs | Contract tests |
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

### 3.9 Evidence classification

- **Verified implementation facts:** code paths, tables, counts, tests, generated artifacts in this report.
- **Intended product requirements:** Phase 1 evaluation, Harvey benchmark, explicit product scope.
- **Architectural hypotheses:** target behavior not yet implemented (e.g., workflow engine, legal sources).
- **Recommendations:** the Phase D target decisions and migration sequence.
- **Unresolved questions:** listed in §17.7.

### 3.6 Current composition and dependency map

| Layer | Current composition | Evidence |
|---|---|---|
| Authority kernel | Workspace, actor, auth, policy, approval, audit, workspace paths | `src/services/*`, `src/domain/*` |
| Capability dispatch | One `executeCapability`, generated index | `src/capabilities/catalogue.ts`, `src/contracts/index.generated.ts` |
| Feature slices | 5 features / 56 capabilities | `src/features/*` |
| Legacy capability domains | 22 files / 127 capabilities | `src/capabilities/domains/*` |
| Runtime | `MaverickSupervisor` + typed control contract + OS-isolated workers | `src/services/MaverickSupervisor.ts`, `src/runtime/contract.ts` |
| Persistence | Daemon-owned SQLite, 19 migrations | `src/db/Sqlite.ts`, `src/db/migrations/*` |
| Transport | Typed HTTP `MvryksApi`, SSE, legacy extra routes, MCP | `src/transport/ApiContract.ts`, `src/service/Server.ts`, `src/mcp/server.ts` |
| Desktop | React renderer + typed client + Electron main/editor host | `apps/desktop/*`, `packages/client-framework/*` |

Cross-feature edges currently exist only through `public.ts` (documents → matters/editor/verification/JobService/KnowledgeService). The central services `ContextAssembler`, `KnowledgeService`, `CustomFieldService`, and `WorkerWorkspaceService` also query feature tables directly; those are ownership gaps, not public contracts.

**Verified execution paths:**

- Desktop renderer → typed Client → daemon `/capabilities/execute` → `executeCapability` → policy → feature handler → feature service → SQLite/files.
- CLI → daemon HTTP; MCP → `executeCapability` or generated safe tool → same handler.
- Worker → `/worker/capabilities/execute` with assignment token → `executeCapability` → same handler.
- Editor → `documents.public` → `DocumentService`; editor owns only the session adapter.
- Runtime run → typed runtime contract → worker; AG-UI SSE → desktop event bridge.

---

## 4. Resolved Architectural Philosophy

### 4.1 Microkernel: three rings, one authority

**Ring 1 — Authority kernel (not replaceable):**

- identity, actors, authentication, authorization;
- policy (`ALLOW | DENY | REQUIRE_APPROVAL`);
- hash-bound approvals and persistent interrupts;
- audit;
- SQLite ownership and migrations;
- capability dispatch and contract validation;
- runtime supervision and assignment credentials;
- extension registry/lifecycle;
- workspace/file-path authority.

**Ring 2 — Core legal/workbench features (owned, composable, not plugins):**

- matters, clients, parties, proceedings;
- documents, editor, verification, review tables;
- tasks, hearings, scheduling;
- threads, memory, knowledge, context;
- workflows, procedures, review inbox;
- skills catalogue, agents/assignments, jobs;
- legal sources, practice configuration.

**Ring 3 — Replaceable implementations (adapters/plugins):**

- editors, viewers, OCR/document processors;
- knowledge retrieval;
- research providers and connectors;
- jurisdiction/court/statute/procedure content providers;
- practice-area packs;
- workflows/skills contributed by plugins;
- UI contributions;
- extension runtime.

**Rule:** the kernel knows contracts and authority, not particular jurisdictions, courts, practice areas, editors, or research vendors.

### 4.2 Ousterhout rules adopted

1. **Deep modules over shallow wrappers.**
   - `LegalContextResolver` must not be a facade over `ContextAssembler`.
   - `FileBrokerService` must not duplicate `DocumentService` validation/hashing.
   - `ContextAssembler` must hide retrieval orchestration and token budgeting behind one contract.
2. **Pull complexity downward.**
   - Callers provide matter/thread/purpose; the assembler resolves legal context, retrieval, loadout, and citations.
   - Callers do not coordinate extraction, chunking, ranking, deduplication, and token budgeting.
3. **Define errors out of existence where safe.**
   - Closing an absent editor session succeeds.
   - Removing an absent knowledge index is idempotent.
   - “Already approved” is a valid no-op only when the same content hash is requested.
4. **Preserve hard errors.**
   - `Unauthorized`, `ApprovalRequired`, `FileConflict`, `NotFound` for mandatory records, invalid legal state, hash drift, and permission violations.
5. **Complexity budget.**
   - Every new service/registry/table must name the independent decision it protects.
   - Do not add a second registry, workflow engine, byte authority, or agent runtime.

### 4.3 Dune alignment (with the documented research limitation)

Dune is an internal framework, not a public package. Maverick adopts principles, not invented APIs:

- feature-owned folders and UI;
- one writer per durable value;
- generated composition rather than central registration;
- mechanically forbidden dependencies;
- restricted `useEffect` outside framework/editor integration;
- runtime verification, feature map, screenshots/E2E;
- executable constraints over prose.

Maverick does **not** adopt Dune’s Electron folder names, literal comment bans, a Dune dependency, or a second application framework.

### 4.4 General architecture rules

1. **Authority before convenience.** A feature that writes protected state must go through the kernel.
2. **One owner per durable value.** No two services write one table/state.
3. **One contract per operation.** HTTP/CLI/MCP/desktop/agent are projections.
4. **Adapters are replaceable; authority is not.**
5. **Legal content is signed, cited, effective-dated, and versioned.**
6. **Derived knowledge is source-bound and never silently authoritative.**
7. **Conversation is not matter state.**
8. **Human acceptance is explicit for facts, decisions, verification, and approvals.**
9. **A missing optional provider degrades; a missing mandatory authority blocks.**
10. **Local-first, single-owner SQLite, no cloud dependency.**

---

## 5. Socratic Investigation and Resolved Questions

The 45 questions from the investigation are resolved below. Each answer is the canonical decision; detailed contracts follow in later sections and in the Canonical Planned Architecture.

| # | Question | Resolved decision |
|---|---|---|
| 1 | What is the stable application core? | The authority kernel in §4.1 plus the core feature contracts: capability dispatch, policy, approval, audit, SQLite, runtime supervision, registry. |
| 2 | What belongs outside the core? | Replaceable adapters, legal content, practice packs, editor/viewer engines, retrieval/research/OCR providers, third-party connectors, contributed skills/workflows/UI. |
| 3 | What should be replaceable? | Editor/viewer engines, OCR/document processors, retrieval, research providers, court/jurisdiction/statute/procedure content, practice packs, agent execution strategy (workflow/profile), UI contributions. |
| 4 | What is the appropriate extension model? | One signed plugin bundle format (`extension.yaml`/`plugin.yaml`) with providers, skills, workflows, procedures, schemas, seeds, UI, profile defaults, and optional worker-only runtime. |
| 5 | How are adapters/packs/capabilities discovered and composed? | One `ExtensionRegistryService`; manifest `provides` materialized as active contributions; owner-routed providers; generated capability catalogue; feature manifests. |
| 6 | One registry or many? | One registry. Ownership-specific maps may exist inside a feature, but no second registry. |
| 7 | How are jurisdictions, courts, proceedings, matters, practice areas, governing laws represented? | First-class `Matter`, optional `Proceeding`, `LegalSource`/`LegalRule`; `MatterType`/`PracticeArea` are classification data; courts/jurisdictions come from providers, never core enums. |
| 8 | How do advocate/firm profiles contribute? | `FirmPolicy`, `LawyerProfile`, `AssignmentProfile`, and installed pack defaults contribute only where law/policy permits; provenance is recorded. |
| 9 | How are client/contact/party/matter relationships modelled? | `Contact` is the identity root; `Client` and `Party` are role links; `Matter` may link a client and many parties; conflict check queries contacts/clients/parties/matters. |
| 10 | How are original documents, versions, working copies, approved artifacts distinguished? | One `Document` identity + immutable `DocumentVersion`s + `artifactRole` + `reviewStatus` + parent lineage + approvals; evidence/legal-source/filed artifacts immutable. |
| 11 | How are legal authority and provenance represented? | Signed `LegalSource`/`Section`/`Rule` with effective dates, source hash, version, signer; canonical `CitationRef`; precedence and conflict findings. |
| 12 | What belongs in jurisdiction adapters? | Territorial/subject/pecuniary framework, limitation, citation conventions, execution/notarization/e-sign formalities, terminology. |
| 13 | What belongs in court adapters? | Hierarchy/divisions, filing venues/channels, forms, fees, service, practice directions, presentation profiles, deadlines. |
| 14 | What belongs in practice-area packs? | Domain matter types, custom fields, review schemas, skills, checklists, templates, workflows, risk calibration; references jurisdiction/court IDs. |
| 15 | What belongs in personal libraries? | Lawyer-owned precedents, research, notes, templates; owner-only; explicit non-authoritative provenance when shared to a matter. |
| 16 | What belongs in matter-specific knowledge? | Documents, versions, anchors, extracted text, facts, chronology, issues, research, review tables, drafts, authorities, derived summaries. |
| 17 | How does one source serve multiple capabilities? | One signed source + typed `LegalRule` projections keyed by `ruleId`/`sourceSha256`; consumers reference, never copy. |
| 18 | How are legal rules separated from procedural and presentation requirements? | Rule categories: jurisdiction, procedure, pleading, presentation, limitation; each has an owning consumer and no cross-writing. |
| 19 | How are conflicting rules/sources resolved? | Deterministic precedence + specificity + effective/reference date + explicit human override; conflicts block automatic use. |
| 20 | What constitutes a capability? | A schema-typed, policy-enforced, audited operation that owns or reads authoritative state. |
| 21 | When is a capability exposed as a tool? | When an agent needs it during reasoning; generated MCP safe tools or `capability_search/describe/execute`; `mcpExposedByDefault` is not decorative. |
| 22 | When should a capability use an agent? | When the task needs iterative reasoning, specialized knowledge, or independent execution; deterministic work stays a capability. |
| 23 | When is a specialized agent justified? | Only for a distinct security boundary or context-isolated high-volume synthesis; otherwise use a workflow + skills + capabilities. |
| 24 | How is matter intelligence organized? | Documents + knowledge + review tables + memory + verification + bounded delegation; no god agent. |
| 25 | How is procedural intelligence organized? | `LegalContextResolver` + `procedures` + `schedule`; authoritative rules vs advisory analysis are labelled. |
| 26 | How is drafting intelligence organized? | A drafting thread/workflow consuming accepted facts, verified authorities, procedure/pleading rules, presentation rules, documents, verification, editor. |
| 27 | How do skills, workflows, and legal procedures relate? | Skills are know-how; workflows are editable state machines; procedures are signed locked definitions executed by the same engine. |
| 28 | Who owns authoritative application state? | The `mvryks` daemon/features; only through capabilities; never workers or extensions directly. |
| 29 | Who owns agent execution state? | `agents` feature + runtime; sessions/runs persisted via the runtime contract; no authoritative legal state in Pi transcripts. |
| 30 | How does private agent state work? | Per-assignment scratch + private session; only structured, cited results cross back through capabilities. |
| 31 | How does matter memory differ from conversation memory? | Memory is explicit, typed, provenance-bound, supersedable; conversation is private history and never authoritative. |
| 32 | How does a long-running case manager maintain continuity? | Primary case-manager thread per matter + controlled summary + accepted facts/tasks/procedures; not transcript authority. |
| 33 | How do research and drafting sessions share information? | Through matter state: legal authorities, accepted facts, review tables, documents, verification; not through shared chat history. |
| 34 | Should `LegalContextResolver` be separate from `ContextAssembler`? | Yes. Resolver = applicability/conflicts; Assembler = retrieval/budget/loadout/citations. |
| 35 | How are large collections processed without overwhelming the main agent? | Top-K cited retrieval + budgeted context + `agent.delegate` fan-out writing structured review/memory artifacts. |
| 36 | How does the desktop interact with the runtime? | Renderer -> typed client -> daemon -> typed runtime control contract -> OS-isolated worker; no renderer DB/Node. |
| 37 | How are editors replaceable? | Dynamic `EditorAdapterRegistry`, `rendererKind`/`hostProtocol`, availability/fallback; documents remain byte authority. |
| 38 | How do document lifecycle and editor sessions remain separate? | Documents own identity/versions/hashes/approvals; editor sessions own ephemeral buffers and adapter state; save commits a new version with expected SHA. |
| 39 | How do interfaces use the same capabilities? | One contract projected to HTTP/CLI/MCP/desktop/agent; no per-surface business logic. |
| 40 | Which modules are too large/shallow? | `Server.ts` (D11 orchestration), `MaverickSupervisor` (process/session/credentials), `LegalContextResolver` (facade), `FileBrokerService` (duplicate), `schemas.ts` (monolith), desktop `session.ts`/`RightPane`/card host (centralized). |
| 41 | Which responsibilities are duplicated? | File broker vs document service; built-in editor adapters vs registry built-ins; `makeExtraRoutes` vs typed API; legal authority vs future legal sources; chat key vs thread. |
| 42 | Which abstractions should be removed? | `LegalContextResolver` facade, `AppServices` as every handler’s type environment, “pack” terminology, static adapter maps, per-surface metadata, dead `providerId` metadata. |
| 43 | Which boundaries need strengthening? | Kernel/feature/adapter; scope (matter/personal/firm/legal-source); prospective `Proceeding`; context/resolver; feature UI composition; extension provider materialization. |
| 44 | Which rules should be automatic? | Import direction, cycles, DB owner, feature anatomy/ownership, contract parity, generated freshness, renderer restrictions, feature map, E2E, authority denials. |
| 45 | Smallest changes before Slice 7? | Authority/integrity fixes V1–V5, contract/provider fixes V6–V7, thread binding/D11 extraction, then Slice 7 feature platform/migration. |

**No question is left as "it depends."** Full reasoning, alternatives, trade-offs, evidence, consequences, and reopen conditions for every decision are recorded in `docs/architecture/phase-d-decision-register.md` (`D-01`–`D-45`, `D-46`–`D-57`). Remaining implementation choices are recorded in §17 and the feature map.

---

## 6. Core and Extension Architecture

### 6.1 Responsibility map

| Responsibility | Owner | Replaceable? |
|---|---|---|
| Identity, roles, tokens | kernel / `auth` | No |
| Policy, approvals, audit | kernel | No |
| SQLite, migrations | kernel | No |
| Capability dispatch | kernel | No |
| Runtime supervision, worker isolation | kernel / `agents` | No |
| Extension registry/lifecycle | kernel `plugin-host` | No |
| Matters/clients/parties/proceedings | `matters`/`clients`/`parties` | No |
| Documents/versions/anchors | `documents` | No |
| Editor sessions | `editor` | UI adapters yes |
| Verification | `verification` | No |
| Review tables | `review-tables` | No |
| Threads/memory/context | `threads`/`memory`/`context` | No |
| Knowledge/retrieval | `knowledge` | retrieval adapter yes |
| Legal sources/rules | `legal-sources` | content providers yes |
| Workflows/procedures | `workflows`/`procedures` | definitions yes |
| Review inbox | `review-inbox` | No |
| Skills catalogue | `skills` | skill packages yes |
| Agents/assignments/jobs | `agents`/`jobs` | execution strategy yes (workflow/profile) |
| Jurisdiction/court content | plugin providers | Yes |
| Research/OCR/editor vendors | plugin providers | Yes |

### 6.2 Extension taxonomy

| Component | Definition | Authority |
|---|---|---|
| **Capability** | Atomic typed operation owned by a feature; policy/audit enforced. | Writes authoritative state. |
| **Adapter** | Replaceable implementation of a typed provider contract. | No direct DB/authority bypass. |
| **Plugin** | Signed distribution bundle of adapters, skills, workflows, procedures, schemas, seeds, UI, profile defaults. | Installed/activated/rolled back by owner. |
| **Skill** | `SKILL.md` progressive-disclosure know-how. | Advisory; no state/authority. |
| **Workflow** | Editable typed state machine over capabilities/tasks/skills/approvals/waits. | Durable instance state. |
| **Procedure** | Signed, effective-dated locked definition executed by the workflow engine. | Legal authority; human sign-off. |
| **Connector** | Configured external HTTP/MCP integration with credentials and egress policy. | External data only. |
| **Knowledge pack** | Plugin content (statutes, court rules, practice material). | Signed source metadata; no executable authority. |

“Agent” is not a component type. An agent is an assignment/session with a profile, skills, tool loadout, scope, and policy.

### 6.3 Extension lifecycle

1. Author manifest + artifact.
2. `extension.candidate.create` validates manifest/signature.
3. `extension.validate` + `extension.stage` hash and isolate the artifact.
4. `extension.propose` creates a hash-bound owner approval.
5. `extension.install` verifies approval, writes version/contributions, seeds fields/types/areas.
6. `provider.route` selects a provider per contract.
7. Disable/rollback preserves old versions and pins running instances.
8. Runtime code, if enabled, executes only inside the worker sandbox.

### 6.4 Canonical provider contracts

Provider contracts resolved by `selectProvider`:

```
jurisdiction.provider
court.adapter
legal.source
citation.resolver
procedure.provider
practiceArea.config
workflow.provider
document.processor
knowledge.retrieval
research.provider
editor.engine.* / viewer.engine.*
extension.runtime
```

Contribution contracts queried by their owning feature (not `selectProvider`):

```
skill
customField.seed
matterType.seed
practiceArea.seed
reviewTable.schema
event.type
ui.panel
tool / command / hook
workflow payload
procedure payload
```

`provides` declares provider contracts. `contributions` declares skills, seeds, UI, schemas, and other bundle content. Install materializes both; `selectProvider` sees `provides`, while review tables/skills/seeds read contributions directly.

---

## 7. Legal Domain and Knowledge Architecture

### 7.1 Authoritative source hierarchy

1. Signed statute/regulation in force on the reference date.
2. Binding superior-court rule/judgment.
3. Specific court/bench practice direction (`lex specialis`).
4. General procedural code / territorial default.
5. Explicit matter-level lawyer override (human owner, rationale, audit).
6. Firm policy / lawyer preference where the law permits choice.
7. Personal precedent / commentary (persuasive only).
8. Agent suggestion (never authoritative).

### 7.2 Knowledge domains

| Domain | Contents | Authority | Owner |
|---|---|---|---|
| Record knowledge | Matter documents, evidence, orders, correspondence | Authoritative bytes | `documents` + `matters` |
| Derived document knowledge | Extracted text, chunks, indexes | Derived, version-bound | `documents` / `knowledge` |
| Matter-derived knowledge | Facts, chronology, issues, contradictions, summaries | Derived, source-bound | `memory` + `review-tables` |
| Firm knowledge | Templates, clauses, playbooks, precedent bank | Firm-curated, versioned | `documents` firm scope + `knowledge` |
| Legal-source knowledge | Statutes, regulations, court rules, judgments, commentary | Signed/external law | `legal-sources` |
| Procedural knowledge | Applicable rules, stages, deadlines, filings | Effective-dated, signed | `procedures` |
| Operational knowledge | Skills, prompts, loadouts, context assemblies, audit | Operational | `skills` / `context` / audit |
| Personal knowledge | Personal precedents, notes, research, templates | Owner-scoped | `documents` personal scope |

The word “knowledge” must always be qualified; these are not interchangeable.

### 7.3 One source, multiple consumers

A court rulebook is registered once as `LegalSource` + `LegalSourceSection`s. Typed projections produce:

- jurisdiction/forum/limitation rules for `LegalContextResolver`;
- procedure/filing/deadline rules for `procedures`;
- pleading/averment/verification rules for drafting skills and verification checklists;
- presentation rules for `editor`/export;
- citation conventions for `citation.resolver`.

Each consumer uses `ruleId` + `sourceSha256`. No consumer owns a private copy. Changes create new source versions; running instances pin old versions; affected matters surface in Review Inbox.

### 7.4 Jurisdiction, court, practice-area, personal, and matter knowledge

- **Jurisdiction provider:** framework metadata and formalities.
- **Court adapter:** hierarchy, venues, forms, fees, service, practice directions, presentation.
- **Practice-area pack:** knowledge + skills + workflows + schemas + templates; references jurisdiction/court IDs.
- **Personal library:** owner-only; explicit non-authoritative origin when shared.
- **Firm library:** firm-curated, versioned, permissioned.
- **Matter knowledge:** matter-scoped documents, facts, issues, research, drafts, authorities.
- **Horizon scanning:** source-sync adapter → diff → affected rules → affected matters/workflows → Review Inbox → human sign-off.

### 7.5 Profiles

- `AssignmentProfile` = agent capability/policy/workspace profile.
- `LawyerProfile` = preferences and defaults; never overrides law.
- `FirmPolicy` = firm defaults; never overrides law.
- `Matter`/`Proceeding` = case-specific classification.
- Provenance records which tier supplied each field.

---

## 8. Cross-Domain Responsibility Mapping

### 8.1 Court rulebook ownership

| Rule kind | Authoritative representation | Consumer | Must not own |
|---|---|---|---|
| Territorial/subject/pecuniary jurisdiction | `LegalRule(category=jurisdiction)` | `LegalContextResolver` | filing steps, formatting |
| Limitation | `LegalRule(category=limitation)` | resolver + procedures/schedule | drafting prose |
| Filing procedure/forms/fees/service/deadlines | `LegalRule(category=procedure)` | `procedures` + `workflows` | page layout |
| Pleading/averment/verification | `LegalRule(category=pleading)` | drafting skills + verification | court hierarchy |
| Paper/margins/font/spacing/pagination/annexures | `LegalRule(category=presentation)` | `editor`/export | legal validity |
| Citation format | `citation.resolver` + source metadata | research/drafting | procedure execution |

### 8.2 Legal vs procedural vs pleading vs presentation vs production

- **Legal/jurisdictional intelligence:** forum/route eligibility, governing law, limitation.
- **Procedural intelligence:** steps, deadlines, filings, service, compliance.
- **Pleading intelligence:** substantive/formal requirements.
- **Presentation intelligence:** structure and formatting.
- **Document production:** generation, editing, conversion, export.

These are distinct responsibilities. They may share one source, but they do not share one mutable service.

---

## 9. Domain Model and Ownership

### 9.1 Core entities

| Entity | Owner | Identity / lifecycle |
|---|---|---|
| `Contact` | `clients`/`parties` | Person/org identity root |
| `Client` | `clients` | Role link to contact |
| `Party` | `parties` | Matter-scoped role link |
| `Matter` | `matters` | Persistent legal engagement |
| `Proceeding` | `matters` | Optional case/forum/procedural unit |
| `Hearing` | `matters`/`scheduling` | Legal event; projected to calendar |
| `Task` | `tasks` | Atomic work item |
| `ScheduleEvent` | `scheduling` | Non-hearing calendar entry |
| `Document` | `documents` | Artifact identity |
| `DocumentVersion` | `documents` | Immutable bytes/hash |
| `DocumentAnchor` | `documents` | Version-bound locator/comment |
| `DocumentMerge` | `documents` | Proposed/applied source→target change |
| `ReviewTable` / row | `review-tables` | Structured review artifact |
| `VerificationRecord` | `verification` | Claim/evidence/decision |
| `Approval` | kernel | Hash-bound human decision |
| `LegalSource` / section / rule | `legal-sources` | Signed, effective-dated authority |
| `ProcedureDefinition` | `procedures` | Locked legal state machine |
| `WorkflowDefinition` / instance | `workflows` | Editable/durable process |
| `Thread` | `threads` | Conversation scope/purpose/session |
| `MemoryEntry` | `memory` | Provenance-bound fact/decision/finding |
| `KnowledgeDocument` / chunk | `knowledge` | Version-bound derived index |
| `Skill` | `skills` | Catalogue metadata + path/hash |
| `Extension` / contribution | `plugin-host` | Installed provider/bundle metadata |
| `Assignment` / worker / session / run | `agents` | Execution identity/state |
| `Job` | `jobs` | Durable background work |
| `ContextAssembly` | `context` | Audit record of assembled bundle |
| `InboxItemState` | `review-inbox` | Per-user read/dismiss/snooze only |
| `AuditEvent` | kernel | Append-only history |

### 9.2 Classification provenance

Every legal-environment field records:

- value;
- source tier (`legal_records`, `matter_config`, `firm_policies`, `lawyer_profile`, `extension_defaults`, `agent_suggestions`);
- source record/version;
- who set it (`lawyer_selected`, `record_derived`, `source_verified`, `plugin_default`);
- timestamp;
- conflicts.

Agents may propose; humans accept.

### 9.3 Document separation

1. Original source: `artifactRole=original_evidence`, immutable.
2. Extracted/normalized: `document_version_texts`, version/hash-bound.
3. Derived structured: knowledge chunks, review tables, memory entries.
4. Working copy: `artifactRole=working_draft`, owner assignment.
5. Agent proposal: `proposed_change` or `DocumentMerge(status=proposed)`.
6. Lawyer-edited version: human `DocumentVersion`.
7. Approved version: `approved_artifact`, hash-bound approval.
8. Filed/final: `filed_final`, immutable, export receipt/hash.

`legal_source` is a separate artifact role for authoritative legal bytes.

---

## 10. Capabilities, Intelligence, Agents, Tools, Skills, Workflows

### 10.1 Decision matrix

| Work | Form | Reason |
|---|---|---|
| Parse PDF, OCR, extract text | Capability + document processor adapter | Deterministic |
| Extract dates/chronology from 200 documents | Workflow/job + delegation | High volume, structured output |
| Resolve court rules/eligibility | Resolver + procedures | Deterministic over signed rules |
| Search/synthesize 300 judgments | Child assignment with output schema | Context isolation |
| Compare pleadings / detect contradictions | `document.diff` + agent + review table | Deterministic diff + semantic reasoning |
| Draft counter-affidavit | Drafting workflow/thread | Multi-step, human approval |
| Apply court formatting/export | Capability + presentation rules | Deterministic |
| Approve document/fact/verification | Human capability | Authority |
| Install/route extension | Owner capability | Authority |

### 10.2 Intelligence composition

- **Matter Intelligence** = documents + knowledge + review tables + memory + verification + fan-out.
- **Procedural Intelligence** = resolver + procedures + schedule.
- **Drafting Intelligence** = accepted facts + verified authorities + procedure/pleading rules + presentation + documents + editor + verification.

No separate “intelligence agent” per type.

### 10.3 Workflows and procedures

One engine, two authorities:

- **Workflow:** editable, firm/personal/installed, step graph.
- **Procedure:** signed, effective-dated, locked definition from `procedure.provider`.

Engine requirements: durable instance state, idempotent transitions, version pinning, restart resume, approval interrupts, task steps, capability steps, skill steps, wait/notify, subworkflow, procedure step.

### 10.4 Delegation

`agent.delegate` creates a child assignment with restricted capabilities, private scratch, output schema, max turns/time, and no approval authority. It returns structured artifacts + `CitationRef`s. It is not a second runtime and not a swarm of autonomous agents.

---

## 11. Matter Vaults, Conversations, State, Memory, Context

### 11.1 Matter as persistent environment

A matter owns: records, documents/versions, knowledge, research, facts/chronology, issues, tasks, artifacts, approvals, conversations, durable execution history. Multiple threads/activities share matter state without sharing private chat.

### 11.2 Conversation types

Use existing `ThreadPurpose`:

- `planning` — primary case-manager continuity;
- `research` — sources, authorities, memo;
- `drafting` — accepted facts, authorities, document production;
- `review` — extraction/verification;
- `general` / `other`.

No separate conversation tables. A `matter_case_manager` mapping designates the primary planning thread.

### 11.3 State and memory tiers

1. Authoritative application state (matter records/documents/approvals).
2. Structured matter/firm memory (explicit, provenance-bound).
3. Derived indexes/caches (rebuildable, version-bound).
4. Durable execution/workflow state (jobs, approvals, workflow instances).
5. Conversation history (private, non-authoritative).
6. Agent-private working state (scratch, ephemeral).
7. Context bundle (budgeted view, audit hash).
8. Audit history (append-only).

### 11.4 Resolver vs assembler

- `LegalContextResolver`: applicability, provenance, conflicts, clarifications, rule/source IDs.
- `ContextAssembler`: calls resolver + feature context providers; budget, dedupe, citations, loadout, `contextHash`.

Context providers:

- `matters.contextSnapshot`
- `memory.contextSnapshot`
- `knowledge.search`
- `procedures.contextSnapshot`
- `skills.catalogue`
- `threads.summary`

No feature table is queried directly by the assembler.

### 11.5 Context isolation

- Top-K retrieval, not full corpus.
- Accepted facts by default; suggestions only on request/label.
- Source citations retained.
- Child assignment results structured; raw transcript stays private.
- No cross-matter/private-state leakage.

---

### 11.6 Multi-agent state ownership

| State | Owner | Shared? | Mutability |
|---|---|---|---|
| Matter records/documents/approvals | daemon features | Yes, through capabilities | Authoritative |
| Thread summary | `threads` | Yes, per matter/thread ACL | Controlled write |
| Conversation history | runtime session | Only owner/thread | Private |
| Child assignment scratch | child worker | No | Ephemeral |
| Delegation result | `agents`/`jobs` | Parent + matter ACL | Immutable structured result |
| Review-table rows | `review-tables` | Matter/firm | Human-accepted |
| Memory entries | `memory` | Matter/firm | Proposed/promoted/superseded |
| Context bundle | `context` | Audit record | Immutable snapshot |

No child agent writes another agent’s private state or authoritative matter records directly.

## 12. Document and Editor Architecture

### 12.1 Document authority

`documents` owns identity, scope, bytes, versions, hash, anchors, merges, artifact role, review status, approvals, extraction, indexing, provenance.

### 12.2 Editor authority

`editor` owns sessions, adapters, dirty state, read-only enforcement, conversion to/from editor formats, compare display, UI integration.

### 12.3 Rules

- Editor imports only `documents.public`.
- Documents never imports editor.
- Editor never writes SQLite/files directly.
- Session token is actor/document/version bound.
- Approved/evidence/legal-source artifacts are read-only without approval.
- Save always commits a new immutable version with `expectedSha256` and re-anchors.
- Replacing an adapter cannot silently change document identity.
- Unavailable editor degrades to read-only viewer/fork.

---

## 13. AI-Assisted Development, Dune Alignment, Enforcement

### 13.1 Feature anatomy

```
src/features/<feature>/
  contract.ts
  service.ts
  capabilities.ts
  public.ts
  manifest.ts          # optional UI/entrypoint contribution metadata
  <feature>.test.ts
```

Generated:

```
src/contracts/index.generated.ts
catalog/index.json
catalog/<category>.json
docs/feature-map.md
docs/feature-map.json
apps/desktop/src/generated/desktop-contributions.ts
apps/desktop/src/generated/commands.ts
```

### 13.2 Mechanical gates

| Gate | Catches |
|---|---|
| `check:arch` | cycles, DB-owner violations |
| `check:features` | cross-feature internals, missing anatomy, capability ownership |
| `check:renderer` | Node/Electron/backend in renderer, `useEffect` outside allowlist, unknown channels |
| `check:contracts` | capability/CLI/MCP/desktop/HTTP drift |
| `check:generated` | stale generated artifacts |
| `check:feature-map` | stale human/agent feature map |
| `test:e2e` | real Electron/daemon/runtime flows, screenshots, console/network |
| `npm test` | unit/service/transport/security |

### 13.3 Coding-agent workflow

1. Read `docs/feature-map.json` + canonical architecture.
2. Identify owner; no duplicate service.
3. Create feature folder + contract/service/public/capabilities.
4. Add feature manifest/UI contribution if needed.
5. Run generator; no manual shared-root edits.
6. Add integration tests + E2E flow.
7. Run `npm run check` and `npm run test:e2e`.
8. Update feature map (generated) and docs.

---

## 14. Scenario Validation Summary

Phase C traced Scenarios A–M. Results:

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

## 15. Simplification Opportunities

| Opportunity | Action | Complexity removed |
|---|---|---|
| `FileBrokerService` duplicates document validation/hashing | Fold internals into `DocumentService`; keep capability names as thin adapters | ~589-line middle layer |
| `LegalContextResolver` is a facade | Make it applicability/conflict-only; `ContextAssembler` consumes it | One shallow layer |
| `src/capabilities/schemas.ts` monolith | Colocate schemas in feature `contract.ts` | Navigation/ownership ambiguity |
| `Server.ts` owns D11 orchestration | Move to `AgentApprovalCoordinator` | God-file; CLI/MCP bypass |
| `MaverickSupervisor` owns process + sessions + credentials | Split three concerns | 1,461-line module |
| `AppServices` is every handler’s type environment | Per-feature requirements; composition root only | Compile-time coupling |
| Built-in editor adapters duplicated | Register built-ins through the same registry | Two divergent lists |
| Legacy `makeExtraRoutes` duplicates typed API | Retire aliases after client migration | Two HTTP surfaces |
| “Pack” terminology | Retire; use plugin | Vocabulary drift |
| `KnowledgeService` provider metadata only | Execute adapter or remove | Decorative configuration |
| `superseded_by` unused | Implement chaining | Stale memory |
| `review_inbox` copies? | Projection only | Duplicate state |
| Separate `PersonalLibraryService`? | No; use document/knowledge scope | Duplicate byte/index authority |
| Separate procedure engine? | No; one workflow engine | Parallel orchestration |
| Separate legal registry? | No; one `legal-sources` | Duplicate authority |
| Separate OCR service? | No; `document.processor` port | Provider sprawl |
| Per-agent tool registry? | Use context loadout + policy | Registry sprawl |

---

## 16. Harvey Competitive Benchmark Synthesis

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

## 17. Architectural Evolution Plan and Implementation Implications

### 17.1 Essential architectural corrections (before/during Slice 7)

1. **Authority fixes:** V1 (agent legal context), V2 (agent review-row acceptance), V3 (approved-doc edit open).
2. **Integrity fixes:** V4 (merge source pinning), V5 (atomic review-table create).
3. **Extension correctness:** V6 (`provides` materialization), V7 (canonical contract keys), V9 (skill roots).
4. **State correctness:** V12 (thread-bound chat), thread/case-manager mapping.
5. **Transport depth:** move D11 orchestration out of `Server.ts`.
6. **Verification:** generalized feature anatomy/ownership; feature map; Slice 7 migration.

**Step 7 status:** Step 7 is not a completed platform. The five feature slices predate the remaining Step 7 work; 127 capabilities remain in 22 legacy files, `check:features` is pilot-scoped for anatomy/ownership, and the feature map/E2E gates do not exist. This is incomplete ownership, not contradictory ownership; the migration plan in Prompt 2 covers it.

### 17.2 High-value improvements

- V8/V10/V11: executable retrieval, dynamic editor adapters, remove hardcoded planning tokens.
- V13: document/knowledge scope model.
- V16: `Proceeding`.
- V14: workflow/procedure engine.
- V15: Review Inbox.
- V18: delegation/durable jobs.
- V17: E2E/runtime verification.
- Context/memory/citation completion.

### 17.3 Deferrable implementation (not architecture)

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

### 17.4 Deliberately accepted trade-offs

- Pi remains the single low-level agent runtime.
- One local SQLite owner; no LAN/SMB DB.
- External executable plugins only in worker sandbox; deferred.
- Personal library private by default.
- Review tables matter/firm scoped, not personal.
- Legal source bytes may be local or referenced; local uses document authority.
- Review Inbox never copies records.
- No second backend, registry, workflow engine, or agent runtime.

### 17.5 Affected modules and migration concerns

- Migrations `0020+`: scope columns/table rebuilds; `matter_proceedings`; `matter_case_manager`; `legal_sources`/sections/rules; `workflow_definitions/instances/events`; `procedure_definitions`; `inbox_state`; `agent_delegations`; typed `CitationRef` columns; memory supersession indexes; legal source links.
- Feature moves in Slice 7: 127 legacy capabilities into `src/features/*`.
- Desktop: `session.ts` split; `RightPane`/card host generated; thread-key chat.
- Runtime: skill roots from extensions; delegation; D11 coordinator.
- Transport: retire legacy aliases.
- Tests: service/transport/security/E2E.

### 17.6 Sequencing risks

| Risk | Mitigation |
|---|---|
| Capability name breakage | Contract snapshot parity. |
| Migration downtime | Forward-only migrations; table rebuilds with backup tests. |
| Duplicate code during migration | Strangler; delete old path in same slice. |
| Desktop regression | Feature map + seeded E2E + screenshots. |
| Authority regression | Security tests for V1–V5. |
| Provider routing complexity | One registry; explicit owner routing; built-in defaults. |
| Workflow overreach | One engine; capabilities remain deterministic. |
| Context overreach | Budgeted providers; top-K; citations. |
| Docs drift | Generated feature map + canonical docs. |

---

### 17.7 Unresolved questions

These are the only remaining material questions. They are implementation/spec choices, not unresolved architecture:

| ID | Question | What settles it |
|---|---|---|
| U-01 | Exact migration numbering and cutover for scope/legal-source/workflow tables | Implementation spec + migration rehearsal |
| U-02 | Whether `spaces` collaboration includes real-time co-editing | Product decision; default defer |
| U-03 | Exact firm-library per-document ACL if needed | Firm security requirement; default staff-read |
| U-04 | Token-budget/ranking constants for context assembly | Eval/benchmark after retrieval exists |
| U-05 | Provider runtime execution model for external research/OCR | Connector/worker sandbox spec |
| U-06 | Whether `legal_authorities` remains a compatibility view or is dropped after migration | Migration rehearsal + downstream query audit |

### 17.8 Contract and dependency impact of essential corrections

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
| Phase 1 archive | docs/AGENTS only | None | Owner approval first |

### 17.9 Documentation deprecation

`docs/architecture/dune-phase-1-evaluation.md` is a historical baseline audit (commit `13b5874`). After Phase D adoption, it must be archived under `docs/archive/architecture/` with a deprecation/redirect note, `AGENTS.md` must point to the Phase D canonical documents, and `docs/architecture/README.md` must list current vs historical sources. Do not keep a document labelled authoritative while it embeds a stale baseline audit.

### 17.10 Central design answer

> **How can Maverick become a universal, extensible local desktop legal harness — surpassing Harvey — while remaining simple, coherent, locally operable, secure, Dune-aligned, and understandable by humans and coding agents?**

By keeping **authority in a small non-replaceable kernel**, giving every legal/workbench responsibility **one owned feature and one writer**, pushing variable legal content and implementations **behind one signed provider registry**, making agents use **human-authorised capabilities and bounded delegation**, and enforcing the boundaries **mechanically** with generated composition, feature maps, and runtime E2E. The product scope expands through providers, packs, skills, workflows, procedures, and libraries; the architecture does not expand into a second backend, registry, engine, or authority.

### 17.11 Phase 1 gap coverage (R1–R16)

| Phase 1 item | Phase D owner / disposition |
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

### 17.12 Phase 1 bug/gap coverage (B1–B19)

| Phase 1 item | Current disposition |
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
| B19 Stale docs | Phase 1 archive after adoption; §17.9 |

### 17.13 Slice 7 status and exit criteria

**Status:** incomplete by design. Five feature slices own 56 capabilities; 127 capabilities remain in 22 legacy files. `check:features` enforces cross-feature imports for all features but anatomy/ownership only for the five pilots. `docs/feature-map.md/json`, generated desktop composition, and `test:e2e` are absent.

**Exit criteria:** all 183 capabilities in `src/features/*`; `src/capabilities/domains` empty; all-feature anatomy/ownership checks; generated feature map/desktop contributions/commands; feature-local tests; Electron/daemon/runtime E2E; `npm run check` green.

## 18. Phase D Readiness Conclusion

The architecture is coherent, locally operable, and extensible enough for the complete intended product. The core should not be rebuilt. The work is:

1. close authority/integrity gaps;
2. finish Slice 7 feature ownership and generated composition;
3. add the legal-source, proceeding, workflow/procedure, context/memory, delegation, and inbox layers as owned features;
4. make providers executable;
5. verify through runtime E2E.

This report is the reasoning record. The target architecture is defined in `phase-d-canonical-architecture.md`; the execution order is defined in `phase-d-sequential-feature-map.md`.

---

## Appendix A — Scenario Validation Record (A–M)

The detailed Phase C traces are summarized here so this report is self-contained.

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
