# Maverick — Canonical Planned Architecture

**Date:** 2026-12-02  
**Status:** Phase D canonical target architecture — adopted 2026-12-03. Phase 1 is archived historical.  
**Supersedes:** `docs/archive/architecture/dune-phase-1-evaluation.md` (historical baseline).  
**Reasoning record:** `docs/architecture/phase-d-exploration-report.md`  
**Decision register:** `docs/architecture/phase-d-decision-register.md`  
**Exception policy:** `docs/architecture/architecture-exceptions.md`  
**Execution order:** `docs/architecture/phase-d-sequential-feature-map.md`

> This document defines the target architecture in plain, actionable terms. It does not prescribe code changes by itself. When this document and an older implementation disagree, this document defines the target; the feature map defines the migration order.

---

## 1. Invariants

1. **One application authority.** The `mvryks` daemon owns legal records, permissions, approvals, audit, and SQLite.
2. **One capability contract.** Every operation has one descriptor and one handler. HTTP, CLI, MCP, desktop, and agent tools are projections.
3. **One persistence owner.** Only the daemon opens SQLite in production. CLI, MCP, workers, and desktop proxy to it.
4. **Feature ownership.** A feature owns its contract, service, capabilities, public surface, tests, and desktop contribution.
5. **One writer per durable value.** No table/state has two writers.
6. **Forbidden dependencies fail mechanically.** Import direction, cycles, DB ownership, contract parity, generated freshness, and feature anatomy are checked.
7. **Typed host and client.** The daemon is the Host; the renderer uses a typed Client. No ad-hoc channel strings.
8. **One extension registry.** `ExtensionRegistryService` is the only provider/plugin registry.
9. **No second backend or database.** No microservices, PostgreSQL, event store, ORM/repository layer, Docker, or containers.
10. **Human authority.** Approval decisions, owner-only actions, verification decisions, legal-context writes, table approval, extension install/route, and owner-only capabilities require the human owner. Human staff with matter access may accept/reject review rows; agents may not.
11. **Agents inherit, never escalate.** Agents inherit the initiating user’s scope and permissions; they never receive implicit owner authority.
12. **Original evidence is immutable.**
13. **Approved/filed/legal-source artifacts are immutable without a new hash-bound approval.**
14. **Document bytes have one authority.** `documents` owns bytes, versions, hashes, anchors, and merges.
15. **Legal content is signed.** Legal sources/rules are cited, effective-dated, versioned, and lawyer-approved.
16. **Personal and firm libraries are not law.** They carry non-authoritative provenance.
17. **Conversation is not matter state.**
18. **Derived knowledge is source-bound.** Facts, findings, summaries, and table cells carry `CitationRef`s.
19. **Context is budgeted and cited.** No full-corpus prompt; no unverified conclusion silently becomes fact.
20. **Optional providers degrade.** Missing editor/research/OCR/retrieval provider falls back or fails explicitly; it never fabricates.
21. **One workflow engine.** Procedures are locked definitions in the same engine.
22. **Review Inbox is a projection.** It stores only per-user read/dismiss/snooze state.
23. **Scope is explicit.** Matter, personal, firm, and legal-source data never leak across scopes.
24. **Audit is not ignored.** Failures surface or are explicitly accepted with a reason.
25. **Local-first.** Staff access files over SMB and records over LAN HTTP/MCP; SQLite stays on the owner machine.

---

## 2. System Shape

### 2.1 Processes

```text
Electron renderer (sandboxed React)
  -> preload
  -> Electron main (no SQLite)
  -> typed HTTP + SSE
  -> mvryks daemon

mvryks daemon
  -> typed runtime control contract
  -> maverick-runtime worker (Pi 1.7.0, one per assignment)

mvryks daemon
  -> HTTP MCP + /worker/capabilities
  -> OS-isolated assignment workers
```

### 2.2 Logical rings

**Ring 1 — Authority kernel:**

- `src/domain` — actor, assignment, errors, IDs, policy data, models.
- `src/db` — SQLite layer and migrations.
- `src/services` kernel services — workspace, actor, auth, policy, approval, audit.
- `src/capabilities/catalogue*` — capability contract/dispatch.
- `src/service/Server.ts` — transport composition only.
- `src/runtime` — typed Runtime Control Contract.
- `src/extensions` + `ExtensionRegistryService`/`ExtensionLifecycleService` — plugin host.

**Ring 2 — Core features:**

`src/features/*` and migrated services:

`matters`, `clients`, `contacts`, `parties`, `custom-fields`, `documents`, `editor`, `verification`, `review-tables`, `threads`, `workspace-sessions`, `memory`, `context`, `knowledge`, `legal-sources`, `workflows`, `procedures`, `review-inbox`, `skills`, `agents`, `jobs`, `tasks`, `scheduling`, `practice`, `research`, `intake`, `workspace`, `auth`.

**Ring 3 — Replaceable implementations:**

Extension-contributed providers and built-in adapters behind the one registry.

### 2.2.1 Dune ownership target

Every feature is a cohesive business capability and ownership boundary. It owns its domain concepts, rules, models, schemas, operations, persistence, capabilities, events, internal modules, tests, and invariants. Other features interact only through the owner's `public.ts`.

Every mutable resource has exactly one authoritative writer. Other features, agents, CLI commands, MCP tools, and UI components request mutations through that owner. Read-only projections are allowed only when ownership and consistency survive.

Central composition — capability registration, startup, transport routing, generated registry — is wiring, not business ownership. It must not accumulate feature DTOs, persistence rules, or business logic.

### 2.3 Dependency direction

```text
transports/CLI/MCP/desktop/worker
        -> capabilities
        -> feature services + kernel services
        -> domain/db

features -> platform/kernel + other features' public.ts
platform/kernel -> domain/db
adapters -> provider contracts only
runtime worker -> daemon HTTP/MCP only
```

Rules:

- Features never import `src/db` or `AppLayer`.
- Features never import another feature’s internals; only `public.ts`.
- Kernel never imports features.
- Runtime package never imports `src/**`.
- Renderer never imports Node/Electron/backend.
- Main/renderer never import each other.
- No cycles.

---

## 3. Ownership Map

### 3.1 Kernel owns

| Concern | Owner |
|---|---|
| Workspace/root/path authority | `WorkspaceService` / `workspace` feature |
| Actors/users/staff | `ActorService` / `auth` |
| Authentication/tokens | `AuthService` / `auth` |
| Policy decisions | `PolicyService` |
| Approvals/interrupts | `ApprovalService` + `AgentApprovalCoordinator` |
| Audit | `AuditService` |
| SQLite/migrations | `src/db` |
| Capability dispatch | `executeCapability` |
| Runtime supervision/credentials | `MaverickSupervisor` / `agents` |
| Extension registry/lifecycle | `ExtensionRegistryService` / `ExtensionLifecycleService` |
| Typed runtime contract | `src/runtime` |
| Transport | `src/service`, `src/transport` |

### 3.2 Features own

| Feature | Owns |
|---|---|
| `matters` | Matter, Proceeding, assignment, matter legal context, matter folder, matter-type/practice-area taxonomy |
| `clients` | Client role links |
| `contacts` | Contact identity, merge/dedupe, contact lookup |
| `parties` | Party role links |
| `custom-fields` | Custom field definitions/values/suggestions |
| `documents` | Document identity/scope/bytes/versions/anchors/merges/extraction/index hooks |
| `editor` | Editor sessions/adapters/read-only/compare |
| `verification` | Verification records/evidence/checks/state machine |
| `review-tables` | Review tables/rows/provenance/row status |
| `threads` | Thread, thread-matter, case-manager mapping, summary/session binding |
| `workspace-sessions` | Workspace layout/browser/editor refs/active thread |
| `memory` | Memory entries, promotion, supersession |
| `context` | Legal context resolver + context assembler + context assemblies + firm/lawyer profile configuration |
| `knowledge` | Knowledge index/chunks/retrieval adapter use |
| `legal-sources` | Legal sources/sections/rules/versions/diffs |
| `workflows` | Workflow definitions/instances/events/transitions |
| `procedures` | Procedure definitions/sign-off/versioning |
| `review-inbox` | Inbox projection + per-user state |
| `skills` | Skill catalogue/metadata/hash/permissions/read audit |
| `agents` | Assignments/profiles/sessions/runs/delegation policy |
| `jobs` | Durable job definitions/handlers/results/events |
| `tasks` | Tasks |
| `scheduling` | Hearings, schedule events, agenda projection |
| `practice` | Practice planning/installation/provider routing |
| `research` | Research provider selection/orchestration |
| `intake` | Intake workflow/projection over clients/parties/matters |
| `actors` | Users, owner/staff identity, role, active state |
| `workspace` | Workspace record/root/init/status |
| `auth` | Login/token/rotation/revocation |

### 3.3 Adapters own

Only implementations of provider contracts. They never own authoritative tables, approvals, audit, or SQLite.

---

## 4. Core Contracts

### 4.1 Capability

```ts
interface CapabilityContract {
  name: string
  category: CapabilityCategory
  description: string
  inputSchema: Schema
  outputSchema: Schema
  errorTags: DomainErrorTag[]
  permissions: {
    actorRequired: boolean
    ownerOnly: boolean
    approvalRequired: boolean
  }
  executionType: "sync" | "job" | "runtime"
  supportsCancellation: boolean
  mcpExposedByDefault: boolean
  skill?: string
  cliAlias?: string
  desktopChannel?: string
  mcpTool?: string
}
```

Rules:

- `ownerOnly` means human owner.
- `mcpExposedByDefault` only applies to sync, non-owner-only capabilities.
- Every non-runtime capability has a resolving CLI alias or explicit assignment-only exemption.
- Every declared desktop channel maps to exactly one capability.
- No capability implementation per surface.
- `executeCapability` resolves actor/assignment, enforces policy, decodes schema, calls one handler.

### 4.2 Actor and assignment

- `ActorContext`: user id, handle, display name, role, performer kind.
- `TrustedAssignmentContext`: host-created, actor-bound, workspace/matter scope, capability allowlist, policy version, correlation/worker IDs.
- Agents are always assignment-bound.
- Human calls may be direct actor calls or assignment-initiated.

### 4.3 Errors

Use `Schema.TaggedError` only:

`NotFound`, `Unauthorized`, `ValidationFailed`, `ApprovalRequired`, `FileConflict`, `StorageError`, `ShareUnavailable`.

Do not swallow, stringify, or invent ad-hoc error channels.

### 4.4 Approval

An approval binds:

- actor;
- assignment (optional);
- matter (optional);
- resource and operation;
- target document/version (optional);
- content hash;
- policy version;
- expiry;
- interrupt/run/capability/payload (for agent re-invocation).

Approval lifecycle: `pending → approved | rejected | revoked | expired | consumed`.

Only a human owner decides/revokes. `verifyAndConsume` checks every binding and consumes exactly once.

### 4.5 Audit

Every authoritative mutation writes:

- actor, performer kind, matter, action, subject kind/id;
- correlation/assignment/worker/policy version where applicable;
- detail sufficient to reconstruct the decision;
- timestamp.

Audit failures surface; they are not silently ignored.

### 4.6 Events

One typed runtime event contract. Approval interrupt/resume is transport, not authority.

---

## 5. Feature Conventions

### 5.1 Anatomy

```
src/features/<feature>/
  contract.ts        # schemas + capability descriptors
  service.ts         # business logic/SQL/transactions/audit
  capabilities.ts    # handlers
  public.ts          # cross-feature surface only
  manifest.ts        # optional desktop/entrypoint metadata
  <feature>.test.ts  # integration tests
```

Optional:

```
  desktop/           # feature-owned React UI/hooks
  adapters/          # feature-local built-in adapter implementations
```

Migrations remain centrally owned under `src/db/migrations/` because the daemon is the sole SQLite migrator. A feature may document its schema and own its table access, but it does not run a second migrator.

### 5.2 Cross-feature rules

- Import another feature only through `public.ts`.
- Never import another feature’s `service.ts`, `contract.ts` internals, SQL, or DB.
- A feature that needs another feature’s data calls its public capability/service contract.
- Composition belongs to the generated index and `AppLayer`, not to features.

### 5.3 Capability ownership

Every capability name belongs to exactly one feature. Namespaces follow ownership:

`matter.*`, `contact.*`, `client.*`, `party.*`, `document.*`, `editor.*`, `verification.*`, `reviewTable.*`, `thread.*`, `memory.*`, `knowledge.*`, `legalSource.*`, `workflow.*`, `procedure.*`, `inbox.*`, `skill.*`, `agent.*`, `job.*`, `task.*`, `schedule.*`, `hearing.*`, `practice.*`, `research.*`, `actor.*`, `workspace.*`, `auth.*`, `approval.*`.

No feature may implement another feature’s namespace.

### 5.4 Generated composition

`generate-capabilities.mjs`:

- discovers all feature contracts;
- builds the immutable capability index;
- generates CLI/MCP/desktop/catalog projections;
- generates `docs/feature-map.md` / `.json`;
- generates `DesktopFeatureContribution` registrations;
- fails on stale output.

No hand-maintained central registration for new capabilities. Feature DTOs live in the feature `contract.ts`; `src/capabilities/schemas.ts` is limited to genuinely shared envelopes and common cross-capability types.

### 5.5 Desktop contribution

```ts
interface DesktopFeatureContribution {
  id: string
  tabs?: ReadonlyArray<{ id: string; label: string; component: string; area?: "matter" | "firm" | "global" }>
  cards?: ReadonlyArray<{ kind: string; component: string }>
  navItems?: ReadonlyArray<{ id: string; label: string; area: string }>
  commands?: ReadonlyArray<string> // generated capability commands
}
```

`RightPane` renders registered tabs; `ConversationCardHost` renders registered cards. Shell code does not import feature components directly.

---

## 6. Extension Model

### 6.1 Plugin

A plugin is a signed bundle containing any of:

- provider contributions;
- skills;
- workflow definitions;
- procedure definitions;
- review-table schemas;
- custom fields/matter types/practice areas;
- UI contributions;
- profile defaults;
- optional worker-only runtime entrypoint.

“Pack” is retired. “Extension” remains the technical alias for the installed record.

### 6.2 `provides` vs `contributions`

**`provides`** declares provider contracts:

- `jurisdiction.provider`
- `court.adapter`
- `legal.source`
- `citation.resolver`
- `procedure.provider`
- `practiceArea.config`
- `workflow.provider`
- `document.processor`
- `knowledge.retrieval`
- `research.provider`
- `editor.engine.*` / `viewer.engine.*`
- `extension.runtime`

**`contributions`** declares bundle content:

- skills;
- custom fields;
- matter types;
- practice areas;
- UI panels;
- commands/tools/hooks;
- workflow/procedure payloads;
- review-table schemas (`reviewTable.schema`);
- event types (`event.type`).

Install materializes both. `selectProvider(contract)` merges installed contributions and built-ins for provider contracts. Contribution-only contracts (skills, seeds, review schemas, event types, UI) are queried by their owning feature through the registry; they do not need `selectProvider`. A provider declared only in `provides` is visible to routing and selection.

### 6.3 Provider selection

- One provider per contract: auto-selected.
- Multiple providers: owner must route explicitly.
- Routing is audited.
- Disabled/unavailable provider:
  - existing instances keep pinned version;
  - new operations use routed fallback or fail explicitly;
  - Review Inbox surfaces affected work.

### 6.4 Runtime isolation

- Extension backend code never executes in the daemon.
- If `extension.runtime` is enabled, it runs in the OS-isolated worker.
- Worker gets only its assignment credential and scoped workspace.
- Daemon never imports extension code.

### 6.5 Built-ins

Built-in adapters (viewer/editor/document processors/knowledge local) register through the same registry metadata, not a parallel hardcoded list.

### 6.6 Exceptions

No deviation from the invariants or the decision register is valid by chat, code comment, or prompt. An exception must be recorded in `docs/architecture/architecture-exceptions.md` with the invariant/decision affected, evidence, alternatives, blast radius, migration/rollback, owner approval, expiry/review, and check/test changes. An exception that becomes permanent updates the decision register and this architecture, then closes as adopted.

---

## 7. Legal Knowledge Model

### 7.1 `LegalSource`

```ts
interface LegalSource {
  id: string
  kind: "statute" | "regulation" | "court_rule" | "practice_direction" | "judgment" | "commentary"
  jurisdictionId: string
  courtId?: string
  citation: string
  title: string
  publisher?: string
  sourceUrl?: string
  documentId?: string          // local bytes in documents(scope=legal_source)
  sourceSha256: string
  effectiveFrom: string
  effectiveTo?: string
  version: string
  status: "draft" | "signed" | "superseded" | "repealed"
  signedBy?: string
  signedAt?: string
}
```

**Migration from `legal_authorities`:** case-law rows are migrated into `LegalSource(kind="judgment")` with `sourceId`, citation, court, date, treatment, and effective metadata. `legal_authorities` remains a read-only compatibility view/table for one release; it has no second writer. New code reads/writes `legal-sources` only.

### 7.2 `LegalSourceSection`

Stable section path, heading, text, effective dates, hash. Sections are version-bound.

### 7.3 `LegalRule`

```ts
interface LegalRule {
  ruleId: string
  sourceId: string
  sectionRef: string
  category: "jurisdiction" | "procedure" | "pleading" | "presentation" | "limitation"
  jurisdictionId: string
  courtId?: string
  proceedingTypes: string[]
  effectiveFrom: string
  effectiveTo?: string
  referenceDateBasis: "cause_of_action" | "filing" | "hearing" | "service"
  specificity: number
  parameters: Record<string, unknown>
  sourceSha256: string
  signedBy: string
  signedAt: string
}
```

### 7.4 Consumers

| Rule category | Consumer |
|---|---|
| jurisdiction/forum/limitation | `LegalContextResolver`, `procedures` |
| procedure/filing/deadline/service | `procedures`, `workflows`, `scheduling` |
| pleading/averment/verification | drafting skills, `verification` |
| presentation | `editor`/export |
| citation conventions | `citation.resolver`, `research`, drafting |

### 7.5 Precedence

1. Signed statute/regulation in force on reference date.
2. Binding superior-court rule/judgment.
3. Specific court/bench practice direction.
4. General procedural/territorial default.
5. Matter-level lawyer override (human owner, rationale, audit).
6. Firm policy/lawyer preference where permitted.
7. Personal precedent/commentary.
8. Agent suggestion.

Same-precedence conflict → explicit conflict finding; no automatic choice.

### 7.6 Versioning and horizon scanning

- New source version creates a diff (`oldSha256`, `newSha256`, affected rules, effective date).
- Running workflow/procedure instances pin old rule versions.
- Affected matters/workflows surface as Review Inbox items.
- Human signs off before updating active rules or procedures.

### 7.7 Personal/firm/matter libraries

- Personal: owner-only; `originKind=personal_precedent`; never binding.
- Firm: firm-curated; owner/curator writes; staff read by default; versioned. No per-library ACL until a concrete firm requirement requires one.
- Matter: matter-scoped; assignment ACL.
- Legal source: signed; all read; owner authors.
- Citation records `sourceKind` + locator + hash.

---

## 8. Domain Model

### 8.1 Matter and proceeding

`Matter` remains the engagement. `Proceeding` is optional:

```ts
interface Proceeding {
  id: string
  matterId: string
  title: string
  proceedingType: string
  jurisdictionId: string
  courtId: string
  forumName?: string
  caseNumber?: string
  governingLaw?: string
  proceduralStage?: string
  activeProcedureId?: string
  metadata: Record<string, unknown>
  createdAt: string
  updatedAt: string
}
```

- Simple advisory/contract matters may have zero proceedings.
- `matter_legal_context` remains matter-level defaults.
- `Hearing` may reference `proceedingId`.
- Resolver merges matter defaults + proceeding overrides.

### 8.2 Document

```ts
interface Document {
  id: string
  scopeKind: "matter" | "personal" | "firm" | "legal_source"
  matterId?: string
  scopeOwnerId?: string      // required for personal
  legalSourceId?: string
  relativePath: string
  title: string
  docType: string
  artifactRole: "original_evidence" | "working_draft" | "proposed_change" | "approved_artifact" | "filed_final" | "legal_source"
  reviewStatus: "draft" | "in_review" | "approved"
  originKind: string
  parentDocumentId?: string
  parentVersionNo?: number
  ownerAssignmentId?: string
  createdBy: string
  createdAt: string
  updatedAt: string
}
```

Rules:

- `original_evidence`, `approved_artifact`, `filed_final`, `legal_source` immutable without approval.
- `working_draft` editable by owner/authorized agent.
- `proposed_change` is a proposal; apply requires approval when target protected.
- `DocumentVersion` immutable; hash is identity.
- `DocumentMerge` pins source version/hash and target base hash.
- Legacy `status`/`lifecycle_state` are compatibility projections only.

### 8.3 Scope rules

| Scope | Owner/ACL | Indexed? | Authority |
|---|---|---|---|
| `matter` | Matter assignments | Yes | Matter record |
| `personal` | Owner user only | Yes, owner-only | Personal, non-binding |
| `firm` | Firm/staff policy | Yes | Firm-curated, non-binding |
| `legal_source` | Signed source, read-all | Yes | Authoritative law |

Path roots:

```
<workspace>/Matters/<matter-slug>/
<workspace>/Libraries/personal/<user-id>/
<workspace>/Libraries/firm/
<workspace>/LegalSources/<source-id>/
```

Logical roots, not a requirement to rename existing folders in one migration.

### 8.4 Review tables

- Scope: `matter` or `firm`.
- Rows: `unreviewed | in_review | accepted | rejected | flagged`.
- Agents may write `unreviewed | in_review | flagged`.
- Humans with matter access decide `accepted | rejected`.
- Table approval is human owner.
- Every agent row carries `CitationRef[]`.

### 8.5 Verification

- Matter-scoped.
- Agent may request/submit evidence.
- Human owner decides.
- Evidence pins document/version/anchor/hash.
- Target document drift blocks decision.

### 8.6 Threads

- Existing `ThreadPurpose`.
- Primary `planning` thread per matter via `matter_case_manager`.
- `WorkspaceSession.activeThreadId`.
- Chat key is `thread:<threadId>`.
- `threads.session_id` binds runtime session.
- Conversation history is private; summary is controlled.

### 8.7 Memory

- Scope: matter or firm.
- Verification states: `unverified_suggestion | research_finding | accepted_fact | approved_decision`.
- `sourceRefs: CitationRef[]`.
- Correction sets `superseded_by`.
- Default reads exclude superseded.
- Human promotion for accepted facts/decisions; agent promotion requires approval.

### 8.8 CitationRef

```ts
interface CitationRef {
  sourceKind: "document" | "anchor" | "legal_source" | "personal_library" | "firm_library" | "external_url"
  sourceId: string
  versionNo?: number
  sha256?: string
  effectiveDate?: string
  locator: {
    page?: number
    paragraph?: string
    section?: string
    anchorId?: string
    quote?: string
    url?: string
  }
}
```

Every knowledge hit, review cell, memory source, verification evidence, and draft citation uses this shape.

---

## 9. Context and Memory Architecture

### 9.1 `LegalContextResolver`

Input:

- actor;
- matter;
- optional proceeding;
- optional owner-approved overrides with provenance;
- optional assignment.

Optional overrides do not silently replace authoritative records. They are accepted only from a human owner, with the affected field, source, rationale, and audit record. Caller-supplied legal context from agents is not authoritative.

Output:

```ts
interface ResolvedLegalContext {
  matterId: string
  proceedingId?: string
  resolved: {
    jurisdiction: string | null
    governingLaw: string | null
    forum: string | null
    matterType: string | null
    practiceArea: string | null
    proceduralStage: string | null
  }
  provenance: Record<string, FieldResolution>
  applicableRuleIds: string[]
  conflicts: ConflictFinding[]
  clarifications: MissingContextPrompt[]
  requiresClarification: boolean
}
```

No prompt, token budget, skills, or tool loadout.

### 9.2 `ContextAssembler`

Input:

- actor/assignment;
- thread id;
- purpose;
- matter/proceeding ids;
- optional sample/include flags.

It calls:

- `LegalContextResolver`;
- `matters.contextSnapshot`;
- `memory.contextSnapshot`;
- `knowledge.search`;
- `procedures.contextSnapshot`;
- `skills.catalogue`;
- `threads.summary`.

It must not query another feature's tables directly. Each provider is a feature `public.ts` contract or an explicit read-only projection.

Output:

```ts
interface ContextBundle {
  contextHash: string
  actorId: string
  assignmentId?: string
  threadId?: string
  purpose: ContextPurpose
  matterIds: string[]
  proceedingIds: string[]
  legalContext: ResolvedLegalContext
  promptSections: {
    identity: string
    matterScope: string
    legalContext: string
    matterSnapshot: string
    skills: string
    toolLoadout: string
  }
  citations: CitationRef[]
  skills: SkillRef[]
  allowedCapabilities: string[]
  recommendedCapabilities: string[]
  activeCapabilities: string[]
  tokenBudget: { budget: number; used: number; truncated: boolean }
  clarifications: MissingContextPrompt[]
}
```

Rules:

- Providers may return empty/degraded fragments; the assembler records the gap instead of inventing content.
- Accepted facts included by default.
- Research findings included only when relevant, labelled.
- Agent suggestions excluded unless explicitly requested.
- Top-K retrieval, never full corpus.
- Every factual fragment has a citation.
- `contextHash` is persisted and audited.

### 9.3 State tiers

1. Authoritative application state.
2. Structured matter/firm memory.
3. Derived indexes/caches.
4. Durable execution/workflow state.
5. Conversation history.
6. Agent-private state.
7. Context bundle.
8. Audit.

No tier silently promotes to a higher tier; promotion is an explicit human/capability action.

---

## 10. Agents, Tools, Skills, Workflows, Procedures

### 10.1 Agent

An agent is not a persistent authority. It is:

- an assignment (profile, actor, scope, capabilities, policy);
- a runtime session/run;
- a tool loadout;
- private scratch;
- structured results crossing back through capabilities.

### 10.2 Profiles

- `maverick-legal`: matter-scoped legal work.
- `maverick-creator`: extension/skill/workflow authoring in staging.
- `maverick-admin`: firm CRM/intake/scheduling without confidential matter bytes.
- Extensible profiles: same runtime, different workspace/tool/policy scope.

Research and drafting “agents” are not separate runtimes. They are assignment profiles or thread purposes combined with skills, workflow definitions, capability loadouts, and delegation policy. An agent execution strategy is likewise a workflow/profile composition; replacing the low-level Pi runtime is a product-level runtime change, not a plugin.

### 10.3 Tool loadout

- Allowed = assignment capability allowlist.
- Recommended = purpose-based subset.
- Active = initial loadout; `expandTools` unlocks more allowed capabilities.
- Guard enforces policy on every tool call.
- No agent receives an unregistered bypass tool.

### 10.4 Delegation

```ts
interface DelegationRequest {
  parentAssignmentId: string
  parentThreadId: string
  profileId: string
  purpose: ContextPurpose
  matterIds: string[]
  proceedingIds?: string[]
  capabilities: string[]
  outputSchema: string
  instructions: string
  maxTurns: number
  timeoutMs: number
}

interface DelegationResult {
  delegationId: string
  status: "succeeded" | "failed" | "cancelled" | "needs_approval"
  structuredOutput: unknown
  citations: CitationRef[]
  artifacts: Array<{ kind: string; id: string; sha256?: string }>
  error?: string
}
```

Rules:

- Child is OS-isolated.
- Child capabilities are a strict subset.
- Child cannot approve.
- Child writes only proposals/review rows/memory suggestions.
- Parent receives structured result, not raw transcript.
- Durable; restart-resumable through `jobs`/`agents`.

### 10.5 Skills

- `SKILL.md` + frontmatter.
- Catalogue records name/version/source/path/hash/permissions.
- Runtime reads only validated roots (bundled + installed plugin roots).
- `allowed-tools` is advisory; policy is authoritative.
- Invocation can be audited.
- Skills hold no business state.

### 10.6 Workflow

```ts
interface WorkflowDefinition {
  id: string
  version: string
  scope: "personal" | "firm" | "installed"
  ownerId: string
  title: string
  description: string
  matterTypes?: string[]
  practiceAreas?: string[]
  states: WorkflowState[]
  transitions: WorkflowTransition[]
  steps: WorkflowStep[]
  triggers?: WorkflowTrigger[]
  permissions: { edit: "owner" | "firmAdmin"; run: string[] }
  status: "draft" | "published" | "retired"
}
```

Step kinds:

- task;
- skill;
- capability (including `agent.delegate`);
- verification;
- document;
- approval;
- procedure;
- subworkflow;
- wait;
- notify;
- human input.

Instance:

`id, definitionId, definitionVersion, matterId?, proceedingId?, threadId?, currentState, status, startedBy, startedAt, closedAt, pinnedVersions, stepState, history`.

Rules:

- Server validates transitions.
- UI renders allowed actions.
- Every transition audits definition/version.
- Restart resumes from persisted step state.
- Approval/verification steps create authoritative records.

### 10.7 Procedure

```ts
interface ProcedureDefinition {
  id: string
  version: string
  title: string
  jurisdictionId: string
  courtId?: string
  sourceRuleIds: string[]
  states: WorkflowState[]
  transitions: WorkflowTransition[]
  steps: WorkflowStep[]
  requiredEvidence: string[]
  guards: ReadonlyArray<{ id: string; ruleId: string; condition: string }>
  locked: true
  signedBy: string
  signedAt: string
}
```

- Compiled from signed `LegalRule`s.
- Executed by the workflow engine.
- Users cannot edit locked states/transitions/evidence.
- Instances pin version.
- A procedure step maps to the same `WorkflowInstance.stepState` as a workflow step; guards are evaluated by the engine from `guards[].ruleId` and recorded with the rule/source version.

### 10.8 Intelligence composition

| Intelligence | Composed from |
|---|---|
| Matter | documents + knowledge + review tables + memory + verification + delegation |
| Procedural | resolver + procedures + schedule |
| Drafting | accepted facts + verified authorities + pleading/presentation rules + documents + editor + verification |

No separate god agent per intelligence type.

### 10.9 Target capability catalogue for new features

| Capability | Owner | Execution | Permissions | Owns/reads state |
|---|---|---|---|---|
| `legalSource.register`, `.sign`, `.supersede` | `legal-sources` | sync | owner-only sign; actor for read | writes `legal_sources`, sections, rules |
| `legalSource.list/get/rules/diff` | `legal-sources` | sync | actor | reads legal sources/rules |
| `workflow.define/publish/start/advance/complete/cancel/get/list` | `workflows` | sync | owner/firm edit; assigned run | writes workflow definitions/instances/events |
| `procedure.define/import/list/get` | `procedures` | sync | owner-only define/sign | writes procedure definitions; reads rules |
| `inbox.list/count/dismiss/snooze` | `review-inbox` | sync | actor | writes per-user inbox state; reads providers |
| `skill.list/describe` | `skills` | sync | actor | reads skill catalogue |
| `agent.delegate` | `agents` | job | assignment/actor | writes delegation + child assignment |
| `provider.list/route` | `practice` | sync | owner-only route | writes provider routing |
| `research.search/fetch` | `research` | sync/job | assigned actor | reads providers; writes research results via memory |
| `context.assemble/explain/citations` | `context` | sync | actor/assignment | writes context assembly; reads public providers |
| `memory.propose/list/promote/supersede` | `memory` | sync | human promote; agent approval | writes memory entries |
| `knowledge.index/query/status/remove` | `knowledge` | sync/job | actor/assignment | writes knowledge index; reads documents public |
| `contact.create/list/resolve` | `contacts` | sync | actor | writes contact identity |
| `matter.proposeLegalContext` | `matters` | sync | agent/actor proposal; owner acceptance | writes suggestion/approval, never legal context directly |
| `matter.setLegalContext` | `matters` | sync | owner-only | writes matter legal context |

Exact input/output schemas are defined in each feature `contract.ts`; owner routing uses the one extension registry.

---

## 11. Knowledge, Research, and Document Processing

### 11.1 `document.processor`

- Input: bytes/path/version.
- Output: text, pages, structure, chunks, metadata, or OCR result.
- Built-in local processors: PDF.js text, Mammoth DOCX, read-excel-file, plain text.
- OCR is a processor capability, not a separate service.
- Processors are version/hash-bound.
- Failure is explicit (`unsupported`, `needs_ocr`, `provider_unavailable`).

### 11.2 `knowledge.retrieval`

- Input: query, scope, filters, topK, budget.
- Output: `KnowledgeHit[]` with `CitationRef`.
- Local lexical adapter is default.
- Semantic/hybrid/external adapters are replaceable.
- Index is rebuildable and version-bound.
- No query executes without actor scope.

### 11.3 `research.provider`

- Input: query, jurisdiction/court filters, source constraints.
- Output: results with citation, court, date, treatment, source hash/URL.
- Credentials are owner-configured.
- Egress is allowlisted per assignment/connector.
- Offline/local corpus fallback.
- Results enter research findings/memory with provenance; they do not auto-become law.

### 11.4 Browser research

- Browser pane is a research surface, not an authority.
- Downloaded orders/judgments can be registered as documents with hashes.
- Page/URL citations use `CitationRef(sourceKind=external_url)`.
- Capture must record URL, timestamp, hash, and actor.

---

## 12. Document and Editor Architecture

### 12.1 Documents

Owns:

- identity, scope, path, title, type;
- bytes, versions, SHA-256;
- artifact role, review status, origin, parent;
- anchors/replies;
- merges;
- approvals;
- extraction/index hooks;
- provenance.

Never owns editor session state or adapter internals.

### 12.2 Editor

Owns:

- adapter registry;
- sessions/tokens;
- read-only enforcement;
- dirty state;
- conversion to/from editor formats;
- compare/diff display;
- UI integration.

Never owns document identity/versions/approvals.

### 12.3 Adapter descriptor

```ts
interface EditorAdapterDescriptor {
  id: string
  label: string
  formats: string[]
  modes: ("view" | "edit" | "annotate" | "compare")[]
  host: "embedded" | "external-app" | "addin" | "headless"
  rendererKind: "text" | "eo-iframe" | "pdfjs" | "mammoth" | "sheet-grid" | "external-handoff" | "custom-panel"
  hostProtocol?: string
  availability: () => Effect.Effect<{ available: boolean; reason?: string }>
  requiresConsent: boolean
  permissions: string[]
}
```

Rules:

- `EditorHost` resolves scheme by `hostProtocol`, not adapter ID string.
- `EditorPane` dispatches by `rendererKind`.
- Approved/evidence/legal-source docs open read-only unless valid approval.
- Save commits a new version with `expectedSha256`.
- Replacing an adapter invalidates/rebinds sessions; no silent document mutation.
- Missing editor falls back to read-only viewer/fork.

---

## 13. Review Inbox

### 13.1 Contract

- `inbox.list`, `inbox.count`, `inbox.dismiss`, `inbox.snooze`.
- Views: Home (assigned to me), Matter, Firm.
- Providers: approvals, verification, workflows, procedures, review tables, tasks, legal-source changes, provider unavailability.

### 13.2 Item

```ts
interface InboxItem {
  itemKey: string
  sourceKind: string
  sourceId: string
  matterId?: string
  title: string
  requiredAction: string
  capability: string
  payload?: unknown
  priority: "low" | "normal" | "high" | "urgent"
  dueAt?: string
}
```

### 13.3 State

Only per-user `readAt`, `dismissedAt`, `snoozedUntil`. No record copies. Provider failure is isolated and shown as degraded.

---

## 14. Security and Authority

1. Human authority. Approval decisions, owner-only actions, verification decisions, legal-context writes, table approval, extension install/route, and owner-only capabilities require the human owner. Human staff with matter access may accept/reject review rows; agents may not.
2. Agents inherit the initiating actor’s scope; they never get implicit owner authority.
3. Agents cannot modify original evidence, approved/filed artifacts, or legal sources.
4. Agents cannot set `matter.setLegalContext`; use `matter.proposeLegalContext` and owner acceptance.
5. Agents cannot set review-row `accepted`/`rejected`.
6. Approved documents open read-only unless a valid approval is presented.
7. Merge applies exactly the pinned source version/hash.
8. Review-table creation is atomic.
9. Path access is contained under the workspace/scope root with realpath/reparse checks.
10. Only the daemon opens SQLite; WAL, busy timeout, foreign keys, transactions.
11. Worker credentials are per-assignment; no master token in workers.
12. Extension code runs only in the worker sandbox.
13. Legal content is signed and effective-dated.
14. Provenance is passed, not guessed.
15. Audit is not ignored.
16. Secrets are not plaintext; rotation/revocation supported.
17. One typed event contract; one SSE channel.
18. One context assembler; no second prompt that suppresses sections.
19. Scope isolation: matter/personal/firm/legal-source.
20. No unverified evidence copies; hashes verified.

---

## 15. Persistence and Migrations

### 15.1 Rules

- Only the daemon opens SQLite in production.
- Forward-only migrations under `src/db/migrations/`.
- One migrator; features do not run their own migrations or open their own database.
- Multi-step writes and audit in `SqlClient.withTransaction`.
- WAL, `busy_timeout`, `foreign_keys=ON`, `synchronous=NORMAL`.
- Tests may use temp SQLite.
- No SQLite over SMB.

### 15.2 Planned migration groups

1. **Scope** (`0020+`): documents/knowledge scope; path roots; personal owner; legal-source links.
2. **Proceeding** (`0021+`): `matter_proceedings`; hearing proceeding link; legal-context provenance.
3. **Legal sources** (`0022+`): sources/sections/rules/versions/diffs; legal_authorities migration/link.
4. **Context/memory** (`0023+`): citation columns; supersession indexes; context bundle fields.
5. **Workflows/procedures** (`0024+`): definitions/instances/events; procedure definitions.
6. **Inbox/delegation** (`0025+`): inbox state; agent delegations; job kinds.
7. **Skills/extensions** (`0026+`): skill catalogue; provider materialization backfill.

Exact numbering is assigned by the implementing slice, not fixed here.

---

## 16. Dune Alignment and Executable Enforcement

### 16.1 Directory topology

- `src/features/<feature>` for product responsibilities.
- `src/services` for kernel services and not-yet-migrated legacy services.
- `src/capabilities` for composition/dispatch/legacy domains during migration.
- `apps/desktop/src/features/<feature>` for feature UI.
- `packages/client-framework` for typed store/event/card primitives.
- `packages/maverick-runtime` for worker runtime.
- `tools/` for generators/checks.

No cosmetic folder moves before ownership is established.

### 16.2 Checks

`check:db-owner`, `check:arch`, `check:features`, `check:renderer`, `check:contracts`, `check:generated`, `npm test` are current. `check:feature-map`, `check:hooks`, `check:policy`, and `test:e2e` are target checks introduced by Slice 7.

| Check | Enforcement |
|---|---|
| `check:db-owner` | Only daemon imports DB/AppLayer |
| `check:arch` | No cycles; DB-owner violations |
| `check:features` | Cross-feature imports; anatomy; capability ownership; no DB/AppLayer in features |
| `check:renderer` | No Node/Electron/backend in renderer; `useEffect` allowlist; no raw channels; no main↔renderer |
| `check:contracts` | Capability/CLI/MCP/desktop/HTTP parity |
| `check:generated` | Generated artifacts current |
| `check:feature-map` | Feature map current |
| `check:hooks` | Approved client hooks/commands |
| `check:policy` | Agent-denied capabilities |
| `test:e2e` | Electron + daemon + runtime; screenshots; console/network |

### 16.3 `useEffect`

Allowed only in:

- `apps/desktop/src/client/events.ts` — one SSE subscription;
- `apps/desktop/src/features/editor/bridge.ts` — imperative editor/viewer integration.

No product feature uses effects for data loading/synchronization; use typed client queries/events and render-derived state.

### 16.4 Generated desktop composition

- `RightPane` imports generated contribution registry, not feature components.
- `ConversationCardHost` imports generated card registry.
- `commands.ts` is generated from capability contracts.
- Feature UI is discovered from `apps/desktop/src/features/<feature>/index.ts`.

### 16.5 Runtime verification

- Feature map.
- Playwright Electron boot.
- Seeded workspace.
- Matter open, document view/edit/save, approval, verification, review table, workflow/procedure, inbox.
- Screenshots/console/network artifacts.

---

## 17. Testing Strategy

| Level | Scope | Gate |
|---|---|---|
| Unit | schemas, policy table, paths, state machines | `npm test` |
| Service integration | temp SQLite; auth, conflicts, transactions, audit | `npm test` |
| Contract/transport | HTTP round-trip, errors, auth, SSE filtering | `npm test` |
| Runtime | fake Pi stream, typed events, worker token, loadout | `npm test` |
| Architecture | imports, cycles, DB owner, generated | `check:*` |
| Renderer | Testing Library, commands, loading/error | `check:renderer` + tests |
| Electron E2E | boot, matter, chat, editor save, approval, workflow, inbox | `test:e2e` |
| Visual | screenshots of Home/Matter/Inbox/Editor | artifacts |
| Security | cross-matter, worker token, owner-only, path escape, authority | `npm test` |
| Packaging | clean install, daemon, CLI, MCP, editor, upgrade | release gate |

Definition of done for a capability:

- one descriptor, one handler, one audit path;
- reachable from generated surfaces;
- tests in feature;
- boundary enforced;
- runtime path covered by E2E or contract test;
- feature map updated.

---

## 18. Coding-Agent Workflow

1. Read `docs/feature-map.json`, the Canonical Architecture, and the relevant feature `public.ts`.
2. Identify the owner; do not duplicate a service.
3. Create/modify only the owning feature folder.
4. Add contract + service + capabilities + tests.
5. Add desktop contribution manifest if needed.
6. Run `npm run generate:capabilities`.
7. Run `npm run check`.
8. Run `npm run test:e2e` for user-visible work.
9. Attach concrete evidence: screenshots, console clean, network/SSE evidence.
10. Do not edit shared roots (`RightPane`, card host, commands) manually; let generation compose them.

---

## 19. Non-Goals and Deliberate Trade-offs

- No second agent runtime; Pi remains the foundation.
- No external executable plugin code in the daemon.
- No second database/backend/event store/ORM.
- No cloud dependency for core work.
- No per-jurisdiction core enums.
- No per-agent tool registry.
- No separate personal-library service.
- No separate procedure engine.
- No separate legal-source registry.
- No automatic agent acceptance of facts/rows.
- No conversation transcript as authority.
- No full-corpus prompt.
- No Review Inbox record copies.
- No MCP Apps/CopilotKit runtime in the baseline.

---

## 20. Adoption Path

1. Owner reviews Phase D report, this architecture, and the feature map.
2. Resolve any remaining product choices listed in the report.
3. Adopt this document as the target architecture; update `AGENTS.md` references and Phase 1 status.
4. Phase 1 has been archived at `docs/archive/architecture/dune-phase-1-evaluation.md`; it remains historical, not current authority.
5. Add `docs/architecture/README.md` pointing to the Phase D canonical docs and exception register.
6. Implement the Slice 0 authority/integrity corrections.
7. Execute Slice 7 and the sequential feature map.
8. Keep Phase 1 as historical baseline only after the Phase D target is adopted.

---

## 21. Decision Index

Full reasoning, alternatives, trade-offs, evidence, consequences, and reopen conditions are in `phase-d-decision-register.md`. This index makes the canonical architecture traceable to every decision. The Phase D deliverables are intentionally cross-referenced: this architecture is the target blueprint; the register is the full decision record.

| ID | Topic |
|---|---|
| D-01 | Stable application core |
| D-02 | What belongs outside core |
| D-03 | What is replaceable |
| D-04 | Extension model |
| D-05 | Provider discovery/composition |
| D-06 | One registry |
| D-07 | Jurisdictions/courts/proceedings/matters/laws |
| D-08 | Advocate/firm profiles |
| D-09 | Client/contact/party/matter relationships |
| D-10 | Document/version/working/approved distinction |
| D-11 | Legal authority/provenance |
| D-12 | Jurisdiction adapters |
| D-13 | Court adapters |
| D-14 | Practice-area packs |
| D-15 | Personal libraries |
| D-16 | Matter-specific knowledge |
| D-17 | One source, multiple consumers |
| D-18 | Legal vs procedural vs presentation rules |
| D-19 | Conflict resolution |
| D-20 | Capability definition |
| D-21 | Tool exposure |
| D-22 | Agent use |
| D-23 | Specialized-agent justification |
| D-24 | Matter intelligence organization |
| D-25 | Procedural intelligence organization |
| D-26 | Drafting intelligence organization |
| D-27 | Skills/workflows/procedures |
| D-28 | Authoritative state ownership |
| D-29 | Agent execution state |
| D-30 | Private agent state |
| D-31 | Matter vs conversation memory |
| D-32 | Case-manager continuity |
| D-33 | Research/drafting information sharing |
| D-34 | Resolver vs assembler |
| D-35 | Large document collections |
| D-36 | Desktop/runtime interaction |
| D-37 | Replaceable editors |
| D-38 | Document lifecycle vs editor sessions |
| D-39 | One capability across interfaces |
| D-40 | Large/shallow modules |
| D-41 | Duplicated responsibilities |
| D-42 | Abstractions to remove |
| D-43 | Boundaries to strengthen |
| D-44 | Automatic architectural rules |
| D-45 | Smallest pre-Slice-7 changes |
| D-46 | Feature-specific handler requirements |
| D-47 | Feature-owned DTOs |
| D-48 | Output-schema enforcement/labelling |
| D-49 | Contact identity owner |
| D-50 | User identity owner |
| D-51 | Taxonomy owner and extension seeds |
| D-52 | Extension-record owner |
| D-53 | Context/profile ownership |
| D-54 | Explicit read-only projections |
| D-55 | Effect client-adapter boundary |
| D-56 | Step 7 platform and Phase 1 deprecation |
| D-57 | Targeted central-file reduction |

---

## 22. Deferred Integration Points

These are intentionally **not** in the current target implementation. They are documented so later integration does not require re-architecting.

### 22.1 Shared Spaces and Collaboration (very end)

- **Status:** Deferred; no network model in the first release.
- **Future owner:** `spaces` feature.
- **Integration points reserved now:** `documents`/`knowledge` scope (`firm`/`matter`), `threads`, `review-tables`, `documents.public`, existing ACLs.
- **When enabled:** `space.create/list/get/addMember/removeMember`, membership roles, explicit share-by-reference; no global cross-matter search.
- **Not now:** space tables, space capabilities, network/sync model, real-time co-editing.
- **Why deferred:** the first release is single-owner local plus firm/matter scope; a collaboration/network model is not required to complete Step 7 or the legal harness.

This is the only planned feature deliberately placed after release. It must not be used as a reason to add a network model, a second backend, or a space registry now.
