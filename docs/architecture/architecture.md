# Maverick Architecture

**Status:** Normative. This is the only architecture authority.
**Adopted:** 2026-12-03.
**Execution order:** [`feature-map.md`](feature-map.md) · **Machine index:** [`feature-map.json`](feature-map.json)
**Deviations:** [`exceptions.md`](exceptions.md) · **Technology choices:** [`../tech-stack.md`](../tech-stack.md)
**Decisions (required for the decisions a spec cites):** [`decisions.md`](decisions.md) · **History (optional, non-normative):** [`history/exploration-report.md`](history/exploration-report.md)

> Dune governs this architecture. Ousterhout, Clean Architecture, and Effect are not competing doctrines. Where this document and code disagree, this document defines the target; the feature map defines migration order. A deviation from an invariant requires an approved entry in `exceptions.md`.

---

## 1. Source of Truth by Field

Every field has exactly one home. Do not restate a rule in another document; link here instead.

| Field | Single source |
|---|---|
| Invariants, ownership, contracts, legal model, security, enforcement | this document (§2–§19) |
| Desktop processes, UI ownership, planned target workspace, UI delivery milestones | this document §24 |
| Sequence, tier, readiness, prerequisites, owner index, public contract index, state index, surfaces, verification | [`feature-map.md`](feature-map.md) + [`feature-map.json`](feature-map.json) |
| Implementation detail for one FM item | `docs/specs/FM-XX.Y.md` |
| Accepted decision reasoning, alternatives, reopen conditions | [`decisions.md`](decisions.md) (read the entries the spec cites) |
| Evidence, historical findings, superseded reasoning | [`history/`](history/) (never required reading) |
| Technology and library choices | [`../tech-stack.md`](../tech-stack.md) |
| Approved deviations | [`exceptions.md`](exceptions.md) |

Decision IDs (`D-xx`) are traceability tags into [`decisions.md`](decisions.md). An agent implementing a spec must read the entries for the decisions that spec cites before writing code. The spec restates the rule it needs; if a spec needs a fact from history, restate that fact in the spec.

---

## 2. Invariants

1. **One application authority.** The `mvryks` daemon owns legal records, permissions, approvals, audit, and SQLite.
2. **One capability contract.** Every operation has one descriptor and one handler. HTTP, CLI, MCP, desktop, and agent tools are projections.
3. **One persistence owner.** Only the daemon opens SQLite in production. CLI, MCP, workers, and desktop proxy to it.
4. **Feature ownership.** A feature owns its contract, service, capabilities, public surface, tests, and desktop contribution.
5. **One writer per durable value.** No table or state has two writers.
6. **Forbidden dependencies fail mechanically.** Import direction, cycles, DB ownership, contract parity, generated freshness, and feature anatomy are checked.
7. **Typed host and client.** The daemon is the Host; the renderer uses a typed Client. No ad-hoc channel strings.
8. **One extension registry.** `ExtensionRegistryService` is the only provider/plugin registry.
9. **No second backend or database.** No microservices, PostgreSQL, event store, ORM/repository layer, Docker, or containers.
10. **Human authority with explicit delegation (`D-64`, `D-65`).** Maverick separates **Ownership** (which feature/scope owns the data and lifecycle), **Authority** (who holds decision entitlement: `public`, `authenticated_actor`, `matter_authority`, or `workspace_owner`), and **Delegation** (who may execute on behalf of an authority: `none`, `human_delegate`, `trusted_provider`, `agent_assignment`, or `agent_with_approval`). Direct `workspace_owner` governance (staff creation/activation, approval policy and firm-level or non-matter-bound approval decisions/revocations, provider routing/credentials, extension lifecycle, firm policy, taxonomy/custom-field definitions) has `delegation: "none"` so the owner retains ultimate authority without becoming a bottleneck for routine legal work. Matter/legal decisions (`document.approve`, `verification.decide`, `reviewTable.approve`, `matter.setLegalContext`, `matter.assign/unassign/close/archive`) carry `matter_authority` with `human_delegate` semantics, and an approval bound to a matter follows that matter's authority holder for `approval.decide`/`approval.revoke`; human staff with matter access may accept/reject review rows; agents may not make final human sign-off decisions.
11. **Agents perform substantial work via delegation without escalating authority.** Agents always execute under a host-issued `TrustedAssignmentContext` (`agent_assignment` or `agent_with_approval` delegation). Within their assigned matters and capability allowlist, agents perform substantial legal work (drafting, editing working copies, building review tables, extracting propositions, submitting verification evidence, running workflows) rather than only trivial suggestions, while never receiving implicit owner or final-decision authority.
12. **Original evidence is immutable.**
13. **Approved, filed, and legal-source document artifacts are byte-immutable.** Approved and filed artifacts require a new hash-bound approval to change; registered `legal_source` document bytes are immutable (`documents` byte immutability is distinct from legal approval).
14. **Document bytes have one authority.** `documents` owns bytes, versions, hashes, anchors, and merges.
15. **Legal Content: Source, Integrity and Legal Approval.** Legal content must be traceable to its source, versioned, and subject to appropriate legal review: (1) **Source** — record the origin of legal content and available evidence of its authenticity; (2) **Integrity** — use cryptographic hashes to verify that stored documents and versions have not changed; (3) **Legal approval** — authorised lawyers may approve legal sources, extracted legal content, or their applicability, recording who approved what and when. Automated ingestion, provider verification, and hash checks do not constitute legal approval. Legal content must also retain its jurisdiction and relevant effective dates.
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
26. **Feature isolation.** Features interact only through the owner's public contract. Central composition is wiring only.
27. **One writer, many readers.** Every mutable resource has one authoritative writer. Read-only projections are allowed only when ownership and consistency survive.
28. **Process isolation.** Electron main/preload and the renderer are separate trust domains and may not import each other.
29. **No unchecked convention.** A boundary that matters is enforced by a check, not by honor-system prose.

---

## 3. System Shape

### 3.1 Processes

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

Desktop topology:

- `apps/desktop/electron/` is Electron main and preload.
- `apps/desktop/src/` is the sandboxed renderer.
- They are separate trust domains. The renderer never imports Node, Electron, or backend modules. Main never imports renderer modules. Cross-imports fail the dependency-graph check.

Runtime ownership:

- **Effect** owns service composition, typed `Schema.TaggedError` modeling, resource lifecycles, and SQLite transactions inside the daemon. It is an implementation detail, never the architecture (§4.5); it does not become a second composition authority and no Effect type crosses the wire or the renderer boundary (`D-55`).
- **Maverick Runtime** (`packages/maverick-runtime/`) owns Pi execution: sessions, tools, compaction, and subagent runtime events. It consumes the typed Runtime Control Contract; it does not own legal state, persistence, or approvals.
- **AG-UI** sits at the daemon transport boundary. Runtime events are mapped to AG-UI events in the daemon and delivered over one SSE channel; the renderer consumes them as typed events (§24.1).
- Do not wrap Effect or Pi in an abstraction that duplicates their responsibilities. A wrapper is justified only when it expresses a Maverick boundary (authority, ownership, transport), not when it re-exports library behavior.

### 3.2 Logical rings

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

`matters`, `clients`, `contacts`, `parties`, `custom-fields`, `documents`, `editor`, `verification`, `review-tables`, `threads`, `workspace-sessions`, `memory`, `context`, `knowledge`, `statutes`, `case-law`, `workflows`, `procedures`, `review-inbox`, `skills`, `agents`, `jobs`, `tasks`, `scheduling`, `practice`, `research`, `intake`, `workspace`, `auth`, `actors`.

**Ring 3 — Replaceable implementations:**

Extension-contributed providers and built-in adapters behind the one registry.

### 3.3 Dependency direction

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
- Features never import another feature's internals; only `public.ts`.
- Kernel never imports features.
- Runtime package never imports `src/**`.
- Renderer never imports Node/Electron/backend.
- Main/renderer never import each other.
- No cycles.

---

## 4. Dune Doctrine

Dune governs the architecture. It is not a style preference and not a competing doctrine with Ousterhout, Clean Architecture, or Effect.

### 4.1 One feature, one owner, one boundary

A feature is a cohesive business capability and ownership boundary, not just a folder. It owns:

- its domain concepts and rules;
- its models and schemas;
- its operations and workflows;
- its persistence and invariants;
- its capabilities and events;
- its internal modules;
- its tests and public contract.

A feature may contain internal modules when that keeps it cohesive. It may not expose them.

### 4.2 One writer per mutable resource

Every mutable resource has exactly one authoritative writer. Other features, agents, CLI commands, MCP tools, and UI components request mutations through that owner. Many consumers are expected; multiple writers are forbidden.

Read-only projections are allowed only when ownership and consistency survive. Hidden cross-feature SQL is not a projection; it is a boundary violation.

### 4.3 Central composition is wiring only

Central composition owns:

- capability registry;
- startup and dependency assembly;
- transport routing;
- generated contract index.

It owns no feature business logic, schemas, or persistence rules. If a shared root file grows a branch for a feature, the design has drifted.

### 4.4 Adapters are projections

Adapters (HTTP, CLI, MCP, desktop, agent tools) route to the same capabilities. They hold no business logic, no feature state, and no persistence rules. A surface-specific implementation of an existing capability is a defect.

### 4.5 Effect, Ousterhout, and Clean Architecture

- **Effect** is an implementation detail: services, Layers, transactions, typed errors, interruption, schema authoring. No Effect type crosses a process boundary or a renderer wire contract.
- **Ousterhout** is adopted as design philosophy: deep modules, information hiding, pull complexity downward, a complexity budget. It is not a hard limit and never overrides Dune. Each feature must remain self-contained; internal modules are allowed to keep it cohesive. Define errors out of existence where safe (closing an absent editor session, removing an absent index); preserve hard errors (`Unauthorized`, `ApprovalRequired`, `FileConflict`, `NotFound` for mandatory records).
- **Clean Architecture**'s dependency rule is consistent with this document but is not a separate authority. Dune feature ownership governs; the dependency direction in §3.3 is the concrete rule.
- Size is not the defect. Mixed decisions and duplicated ownership are. A large cohesive feature service is acceptable; a shallow facade or a second writer is not.

---

## 5. Ownership Map

### 5.1 Kernel owns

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

### 5.2 Features own

| Feature | Owns |
|---|---|
| `matters` | Matter, Proceeding, assignment, matter legal context, matter folder, matter-type/practice-area taxonomy |
| `clients` | Client role links |
| `contacts` | Contact identity, merge/dedupe, contact lookup |
| `parties` | Party role links |
| `custom-fields` | Custom field definitions/values/suggestions |
| `documents` | Source document bytes, immutable document versions, cryptographic hashes, document anchors and source locations, document storage and retrieval, identity/scope/merges/extraction/index hooks |
| `editor` | Editor sessions/adapters/read-only/compare |
| `verification` | Verification records/evidence/checks/state machine |
| `review-tables` | Review tables/rows/provenance/row status |
| `threads` | Thread, thread-matter, case-manager mapping, summary/session binding |
| `workspace-sessions` | Workspace layout/browser/editor refs/active thread |
| `memory` | Memory entries, promotion, supersession |
| `context` | Legal context resolver (cross-source legal applicability) + context assembler (combined legal-context assembly) + context assemblies + firm/lawyer profile configuration |
| `knowledge` | Knowledge index/chunks/retrieval adapter use |
| `statutes` | Legislation, statutory instruments, provisions, amendments, commencement, repeal, legislative history, statutory rules, versions, and diffs |
| `case-law` | Judicial decisions, opinions, published representations, paragraphs, propositions, recorded citations, and subsequent judicial treatment |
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

### 5.3 Adapters own

Only implementations of provider contracts. They never own authoritative tables, approvals, audit, or SQLite.

### 5.4 Shared domain and contract modules own no feature lifecycle

`src/domain/` (actor and assignment vocabulary, IDs, errors, permission and policy-rule data, and shared entity schemas) and `src/contracts/` (contract fingerprint/parity tooling and the generated capability index) are shared vocabularies, not features:

- They hold types, schemas, pure data, pure functions, and generated parity artifacts only.
- They never own a table, a lifecycle, a capability, or a writer.
- A shared entity schema in `src/domain/models.ts` describes the shape of a record; it does not grant its owner. Behaviour, queries, and mutations stay in the owning feature.
- Feature-specific domain logic stays in the owning feature; a concept moves into `src/domain/` only when several features must agree on the same vocabulary and no feature can own it without another feature depending on that feature's internals.

Ownership of a domain concept follows the table and lifecycle that persist it, not the file that declares its type. `Matter` and `Proceeding` are owned by `matters`; document bytes, versions, and hashes by `documents`; statutory records by `statutes`; judicial decisions, propositions, citations, and treatment by `case-law`; memory entries by `memory`; context assemblies and profiles by `context`. Legal-source document bytes remain `documents`; the legal record and its legal approval remain `statutes` or `case-law` (`D-10`, `D-59`, `D-61`).

Independent ownership is preserved as declared: `statutes` and `case-law` stay separate, `documents` and `knowledge` stay separate, `workflows` and `procedures` stay separate. Do not introduce a symmetrical split, a shared legal-authority module, or a "domain god-module" to make the map look uniform (`D-58`, `D-61`).

---

## 6. Feature Conventions

### 6.1 Anatomy

```text
src/features/<feature>/
  contract.ts        # schemas + capability descriptors
  service.ts         # business logic/SQL/transactions/audit
  capabilities.ts    # handlers
  public.ts          # cross-feature surface only
  manifest.ts        # optional desktop/entrypoint metadata
  <feature>.test.ts  # integration tests
```

Optional:

```text
  desktop/           # feature-owned React UI/hooks
  adapters/          # feature-local built-in adapter implementations
```

Migrations remain centrally owned under `src/db/migrations/` because the daemon is the sole SQLite migrator. A feature may document its schema and own its table access, but it does not run a second migrator.

New feature work goes in an isolated directory with recognizable entry points. Do not add a feature by branching inside a shared root file (`RightPane`, card host, `commands.ts`, `Server.ts`, central schema files).

### 6.2 Cross-feature rules

- Import another feature only through `public.ts`.
- Never import another feature's `service.ts`, `contract.ts` internals, SQL, or DB.
- A feature that needs another feature's data calls its public capability/service contract.
- Composition belongs to the generated index and `AppLayer`, not to features.

### 6.3 Capability ownership

Every capability name belongs to exactly one feature. Namespaces follow ownership:

`matter.*`, `contact.*`, `client.*`, `party.*`, `document.*`, `editor.*`, `verification.*`, `reviewTable.*`, `thread.*`, `memory.*`, `knowledge.*`, `statute.*`, `caseAuthority.*`, `workflow.*`, `procedure.*`, `inbox.*`, `skill.*`, `agent.*`, `job.*`, `task.*`, `schedule.*`, `hearing.*`, `practice.*`, `research.*`, `actor.*`, `workspace.*`, `auth.*`, `approval.*`.

No feature may implement another feature's namespace.

### 6.4 Generated composition

`generate-capabilities.mjs`:

- discovers all feature contracts;
- builds the immutable capability index;
- generates CLI/MCP/desktop/catalog projections;
- generates `docs/architecture/feature-map.md` and `feature-map.json` from the canonical FM index;
- generates `DesktopFeatureContribution` registrations;
- fails on stale output.

No hand-maintained central registration for new capabilities. Feature DTOs live in the feature `contract.ts`; `src/capabilities/schemas.ts` is limited to genuinely shared envelopes and common cross-capability types.

### 6.5 Desktop contribution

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

## 7. Core Contracts

### 7.1 Capability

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
    authority: "public" | "authenticated_actor" | "matter_authority" | "workspace_owner"
    delegation: "none" | "human_delegate" | "trusted_provider" | "agent_assignment" | "agent_with_approval"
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

- Non-`public` authorities always require `actorRequired: true`.
- `authority` declares decision entitlement (`workspace_owner`, `matter_authority`, `authenticated_actor`, `public`); `delegation` declares who may execute on behalf of that authority (`none`, `human_delegate`, `trusted_provider`, `agent_assignment`, `agent_with_approval`), separate from feature data `ownership` (`D-64`).
- `mcpExposedByDefault` only applies to sync capabilities whose authority is `public` or `authenticated_actor` and whose delegation permits agents (`agent_assignment` or `agent_with_approval`).
- Every non-runtime capability has a resolving CLI alias or explicit assignment-only exemption.
- Every declared desktop channel maps to exactly one capability.
- No capability implementation per surface.
- `executeCapability` resolves actor/assignment, enforces policy, decodes schema, calls one handler.
- A capability handler's Effect requirement is its feature's actual services, not `AppServices`. `AppServices` belongs at the composition root and outer dispatch boundary only.
- An output schema is enforced on at least one authoritative execution path or explicitly labelled metadata. It is not a universal runtime promise merely because it is declared.

### 7.2 Ownership, Authority, and Delegation

Maverick separates three orthogonal permission concepts (`D-64`) and avoids `owner-only` as a general permission convention:

1. **Ownership:** Which Dune feature (and content scope: `matter`, `personal`, `firm`, `legal_source`) owns the durable state and lifecycle. Ownership determines persistence boundaries and public contracts, not runtime executor identity.
2. **Authority:** Who is entitled to hold or make a decision (`public`, `authenticated_actor`, `matter_authority`, `workspace_owner`). The workspace owner retains ultimate governance authority (`workspace_owner`) without becoming an operational bottleneck for routine legal work.
3. **Delegation:** Who is permitted to execute an operation on behalf of an authority (`none`, `human_delegate`, `trusted_provider`, `agent_assignment`, `agent_with_approval`). Agents are intended to perform substantial legal work—not merely passive suggestions—through `agent_assignment` and `agent_with_approval` delegation within `TrustedAssignmentContext` bounds.

- `ActorContext`: user id, handle, display name, role, performer kind.
- `TrustedAssignmentContext`: host-created, actor-bound, workspace/matter scope, capability allowlist, policy version, correlation/worker IDs.
- Agents are always assignment-bound.
- Human calls may be direct actor calls, delegated human calls under explicit grant, or assignment-initiated.

**Delegation grants (`D-65`).** `human_delegate` and `trusted_provider` are host-resolved grants, never caller-supplied flags:

- Per-matter delegation: `matter_assignments.authority_level` (`contributor` | `matter_authority`), owner-promoted. A `matter_authority` staff member holds `human_delegate` authority on `matter_authority` capabilities for that matter, including `ApprovalService.decideApproval` for that matter's approvals.
- Global legal-source delegation: `users.legal_source_reviewer` (owner-toggled), authorizing delegated human `statutes` / `case-law` actions on `matter_id = NULL` legal content.
- Provider delegation: an owner-routed `trusted_provider` grant is bounded by extension/provider identity, jurisdiction/court scope, permitted source kinds, approved hosts, and operations.
- Every grant resolution records actor and grant provenance in audit.
- A capability handler receives resolved grants from the kernel. It does not accept a grant identifier, role string, or provider assertion from a caller as proof of delegation.
- The baseline implementation of these grants is tracked as an implementation defect, not as an architecture question (§24.4, defect register in `history/prompt-1-audit-report.md`).

### 7.3 Errors

Use `Schema.TaggedError` only:

`NotFound`, `Unauthorized`, `ValidationFailed`, `ApprovalRequired`, `FileConflict`, `StorageError`, `ShareUnavailable`.

Do not swallow, stringify, or invent ad-hoc error channels.

### 7.4 Approval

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

Who decides: a human holding the approval's authority. A matter-bound approval is decided or revoked by the workspace owner or by a human staff member holding `matter_authority` on that matter (§7.2, `D-64`, `D-65`). A firm-level or non-matter-bound governance approval is decided only by the human workspace owner. Agents never decide or revoke. `verifyAndConsume` checks every binding and consumes exactly once.

### 7.5 Audit

Every authoritative mutation writes:

- actor, performer kind, matter, action, subject kind/id;
- correlation/assignment/worker/policy version where applicable;
- detail sufficient to reconstruct the decision;
- timestamp.

Audit failures surface; they are not silently ignored.

### 7.6 Events

One typed runtime event contract. Approval interrupt/resume is transport, not authority. Feature events are owned by the feature that emits them and exposed through its public contract; no parallel event registry.

---

## 8. Extension Model

### 8.1 Plugin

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

"Pack" is retired. "Extension" remains the technical alias for the installed record.

### 8.2 `provides` vs `contributions`

**`provides`** declares provider contracts:

- `jurisdiction.provider`
- `court.adapter`
- `statute.source`
- `caseLaw.source`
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

A connector is a configured external HTTP/MCP integration with credentials and egress policy. A knowledge pack is plugin content (statutes, court rules, practice material) with source provenance and integrity metadata and no executable authority. "Agent" is not a component type; an agent is an assignment/session with a profile, skills, loadout, scope, and policy.

### 8.3 Provider selection

- One provider per contract: auto-selected.
- Multiple providers: owner must route explicitly.
- Routing is audited.
- Disabled/unavailable provider:
  - existing instances keep pinned version;
  - new operations use routed fallback or fail explicitly;
  - Review Inbox surfaces affected work.

Install/routing lifecycle:

1. Author manifest + artifact.
2. `extension.candidate.create` validates manifest/signature.
3. `extension.validate` + `extension.stage` hash and isolate the artifact.
4. `extension.propose` creates a hash-bound owner approval.
5. `extension.install` verifies approval, writes version/contributions, seeds fields/types/areas.
6. `provider.route` selects a provider per contract.
7. Disable/rollback preserves old versions and pins running instances.
8. Runtime code, if enabled, executes only inside the worker sandbox.

### 8.4 Runtime isolation

- Extension backend code never executes in the daemon.
- If `extension.runtime` is enabled, it runs in the OS-isolated worker.
- Worker gets only its assignment credential and scoped workspace.
- Daemon never imports extension code.

### 8.5 Built-ins

Built-in adapters (viewer/editor/document processors/knowledge local) register through the same registry metadata, not a parallel hardcoded list.

### 8.6 Exceptions

No deviation from the invariants or an accepted decision is valid by chat, code comment, or prompt. An exception must be recorded in [`exceptions.md`](exceptions.md) with the invariant/decision affected, evidence, alternatives, blast radius, migration/rollback, owner approval, expiry/review, and check/test changes. An exception that becomes permanent updates this architecture and the decision record, then closes as adopted.

---

## 9. Legal Knowledge Model

### 9.1 Independent Legal Knowledge Features: Statutes and Case Law

Maverick models primary legal knowledge as two independent features with separate domain models, persistence, migrations, and public contracts:

- **`statutes`** owns legislation, statutory instruments, provisions, amendments, commencement, repeal, legislative history, and statutory rule projections.
- **`case-law`** owns judicial decisions, opinions, published representations, paragraphs, issues and candidate/reviewed propositions, recorded citations, and subsequent judicial treatment.

Statutes and judgments must not be collapsed into one generic `LegalSource` or `LegalAuthority` domain model, combined with a discriminator such as `type: statute | judgment`, or placed under a third `legal-authorities` feature or shared legal-authority domain module.

**Document ownership boundary:** `documents` remains the sole owner of source document bytes, immutable document versions, cryptographic hashes, document anchors and source locations, and document storage and retrieval. `statutes` and `case-law` own their respective legal-domain records and reference stored documents through `documents.public`. Neither feature becomes another document-management system.

### 9.2 Legal Content: Source, Integrity and Legal Approval

**Legal Content: Source, Integrity and Legal Approval**

Legal content must be traceable to its source, versioned, and subject to appropriate legal review.

1. **Source:** Record the origin of legal content and available evidence of its authenticity.
2. **Integrity:** Use cryptographic hashes to verify that stored documents and versions have not changed.
3. **Legal approval:** Authorised lawyers may approve legal sources, extracted legal content or their applicability. Record who approved what and when.

Automated ingestion, provider verification and hash checks do not constitute legal approval. Legal content must also retain its jurisdiction and relevant effective dates.

The architecture enforces these distinctions across every feature and consumer:

- Provenance and authenticity evidence belong under the **Source** principle.
- A cryptographic hash establishes **Integrity** against a recorded hash; it does not establish authenticity or legal authority.
- Source registration does not mean lawyer approval.
- Provider attestation does not mean lawyer approval.
- Legal approval is attributable to an authorised lawyer and scoped to what was approved.
- Approval of a source does not automatically approve every extracted proposition or its application.
- Lawyer approval is not a universal prerequisite for ingestion or registration.
- Version, jurisdiction, publication date, commencement date, and effective dates are properties of legal content, not additional trust categories.

Detailed ingestion, extraction, and review methods belong in the owning feature specifications rather than a universal trust framework here. Trust state must distinguish six separate dimensions rather than collapsing them into one enum: (1) source provenance, (2) byte integrity, (3) authenticity evidence, (4) source status (official, reported, unofficial, user-supplied), (5) human legal review, and (6) legal applicability. Human owners govern trust policy, extension routing, and scoped provider ingestion grants; approved providers may ingest within their grant via `documents.public` (`registerLegalSourceDocument`), delegated human reviewers perform routine legal review/metadata/treatment operations per policy, and agents may read and propose candidates only.

### 9.3 Integration Boundary and Consumer Composition

`statutes` and `case-law` are independent writers with separate models, tables, migrations, and public capability contracts. Neither feature directly queries the other's tables or shares a generic legal-authority module.

Separate domain ownership does not prohibit integration through consumer-owned composition:

- Cross-source legal applicability belongs to **FM-04** (`matters` / `context`).
- Combined legal-context assembly belongs to **FM-05** (`context`).
- Document processing and retrieval belong to **FM-07** (`documents` / `knowledge`), subject to existing ownership.
- Research orchestration belongs to **FM-13** (`research`).
- Source-change monitoring, synchronization orchestration, and operational workflows belong to **FM-16** (`workflows` and `review-inbox`), consuming `statutes` and `case-law` diff/impact contracts without duplicating domain ownership.
- Research, drafting, procedures, verification, and other consumers read `statutes` and `case-law` through public contracts rather than accessing feature internals.

For byte ingestion, `documents` reserves public `document.register` for `legal_source` scope to direct `workspace_owner` authority and denies all post-registration byte mutations, while exposing `registerLegalSourceDocument` on `documents.public` for trusted core-feature ingestion (`human_delegate` or `trusted_provider`, `D-62`, `D-64`). Grants are kernel-verified (§7.2, `D-65`). The legacy `legal_authorities` table and `src/features/legal-sources` (`authority.*`) are retired cleanly by FM-03.0 as a pre-release schema redesign with no backfill or compatibility layer (`D-63`).

### 9.4 Consumers

| Domain output / rule category | Consumer |
|---|---|
| Statutory rules and jurisdiction/limitation applicability (`statutes`, jurisdiction packs) | `LegalContextResolver` (FM-04), `procedures` |
| Procedure, filing, deadline, and service rules (`statutes`, court packs) | `procedures`, `workflows`, `scheduling` |
| Judicial decisions, propositions, treatment, and citations (`case-law`) | `LegalContextResolver` (FM-04), `ContextAssembler` (FM-05), `research`, drafting, `verification` |
| Pleading, averment, and verification requirements | Drafting skills, `verification` |
| Presentation profiles | `editor`/export |
| Citation conventions | `citation.resolver`, `research`, drafting |

### 9.5 Precedence

Cross-source precedence and applicability are resolved by consumers (FM-04) using jurisdiction and court packs (`jurisdiction.provider`, `court.adapter`), statutory commencement and effective dates (`statutes`), judicial hierarchy, bench, issue, and subsequent treatment (`case-law`), and the Source, Integrity, and Legal Approval state of each item. Core features do not hardcode a universal court hierarchy or a universal `binding` classification.

Where applicable within a jurisdiction, consumer-owned resolution respects the general authority order:

1. In-force legislation and statutory instruments on the reference date (`statutes`).
2. Applicable judicial authority under the relevant court hierarchy and subsequent treatment (`case-law`).
3. Specific court or bench practice directions.
4. General procedural or territorial defaults.
5. Matter-level lawyer override (human owner, rationale, audit).
6. Firm policy or lawyer preference where permitted.
7. Personal precedent or commentary (non-binding).
8. Agent suggestion (never authoritative).

Same-precedence or unresolved conflicts produce an explicit conflict finding and block automatic choice.

### 9.6 Versioning and horizon scanning

- **`statutes`** preserves original legislation, amending legislation, consolidated statutory text, partial commencement, savings/transitional provisions, and version diffs/impact without treating every amendment as whole-instrument replacement.
- **`case-law`** distinguishes corrections to published representations from subsequent judicial treatment of individual issues or propositions, preserving the original source record and treatment history.
- Running workflow and procedure instances pin source versions/references.
- **FM-16** monitors source changes through `statutes` and `case-law` public contracts and surfaces affected matters and workflows as Review Inbox items for human review and sign-off.

### 9.7 Personal/firm/matter libraries

- Personal: owned by its `scopeOwnerId` user under direct human `workspace_owner` authority (`delegation: "none"`); `originKind=personal_precedent`; never binding.
- Firm: firm-curated; owner/curator writes; staff read by default; versioned. No per-library ACL until a concrete firm requirement requires one.
- Matter: matter-scoped; assignment ACL.
- Legal source bytes (`documents` `legal_source` scope): all read; byte-immutable once registered (`documents` byte registration is distinct from legal approval in `statutes` and `case-law`).
- Citation records `sourceKind` + locator + hash.

---

## 10. Domain Model

### 10.1 Matter and proceeding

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
- Resolver merges matter defaults + proceeding overrides while keeping legal dimensions distinct: **jurisdiction** (legal system/territorial framework), **court/forum**, **governing law**, **procedural law**, **practice area**, and **matter type**. A matter may span multiple jurisdictions, governing laws, or forums; governing law is never inferred from lawyer, client, workspace, or court location.
- A matter is the persistent environment: records, documents/versions, knowledge, research, facts/chronology, issues, tasks, artifacts, approvals, conversations, and durable execution history. Multiple threads share matter state without sharing private chat.

### 10.2 Document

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
  reviewStatus: "draft" | "in_review" | "approved" | null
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

- `original_evidence`, `approved_artifact`, `filed_final` are immutable without approval; `legal_source` bytes are immutable once registered (`documents` byte immutability is distinct from legal approval).
- `working_draft` editable by owner/authorized agent.
- `proposed_change` is a proposal; apply requires approval when target protected.
- `DocumentVersion` immutable; hash is identity.
- `DocumentMerge` pins source version/hash and target base hash.
- Legacy `status`/`lifecycle_state` are compatibility projections only.

Document progression: original source (`original_evidence`) → extracted/normalized (`document_version_texts`) → derived structured knowledge (chunks, review tables, memory) → working copy (`working_draft`) → agent proposal (`proposed_change` or `DocumentMerge(status=proposed)`) → lawyer-edited version → approved version (`approved_artifact`, hash-bound approval) → filed/final (`filed_final`, immutable with export receipt/hash). `legal_source` is a separate artifact role for immutable legal-source document bytes; `statutes` and `case-law` own legal-domain records and legal approvals independently.

### 10.3 Scope rules

| Scope | Owner/ACL | Indexed? | Authority |
|---|---|---|---|
| `matter` | Matter assignments | Yes | Matter record |
| `personal` | Owned by `scopeOwnerId` (`workspace_owner` authority, `delegation: "none"`) | Yes, personal scope | Personal, non-binding |
| `firm` | Firm/staff policy | Yes | Firm-curated, non-binding |
| `legal_source` | Owner registers via `document.register`; trusted core ingestion via `documents.public` (`registerLegalSourceDocument`); read-all; byte-immutable; `reviewStatus = null` | Yes | Source document bytes for `statutes` / `case-law` (registration ≠ legal approval) |

Path roots:

```text
<workspace>/Matters/<matter-slug>/
<workspace>/Libraries/personal/<user-id>/
<workspace>/Libraries/firm/
<workspace>/LegalSources/<source-id>/
```

Logical roots, not a requirement to rename existing folders in one migration.

### 10.4 Review tables

- Scope: `matter` or `firm`.
- Rows: `unreviewed | in_review | accepted | rejected | flagged`.
- Agents may write `unreviewed | in_review | flagged`.
- Humans with matter access decide `accepted | rejected`.
- Table approval is human owner.
- Every agent row carries `CitationRef[]`.

### 10.5 Verification

- Matter-scoped.
- Agent may request/submit evidence.
- Human owner decides.
- Evidence pins document/version/anchor/hash.
- Target document drift blocks decision.

### 10.6 Threads

- Existing `ThreadPurpose`.
- Purposes: `planning` (primary case-manager continuity), `research` (sources, authorities, memo), `drafting` (accepted facts and document production), `review` (extraction/verification), `general`/`other`.
- Primary `planning` thread per matter via `matter_case_manager`.
- `WorkspaceSession.activeThreadId`.
- Chat key is `thread:<threadId>`.
- `threads.session_id` binds runtime session.
- Conversation history is private; summary is controlled.
- No separate conversation tables; a thread is the conversation scope.

### 10.7 Memory

- Scope: matter or firm.
- Verification states: `unverified_suggestion | research_finding | accepted_fact | approved_decision`.
- `sourceRefs: CitationRef[]`.
- Correction sets `superseded_by`.
- Default reads exclude superseded.
- Human promotion for accepted facts/decisions; agent promotion requires approval.

### 10.8 CitationRef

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

### 10.9 Contact, client, party

- `Contact` is the identity root, owned by `contacts`.
- `Client` is a role link owned by `clients`.
- `Party` is a role link owned by `parties`.
- `Matter` links a client and many parties.
- Conflict check queries contacts/clients/parties/matters through public contracts.

### 10.10 Actors, workspace, taxonomy, extension records

- `actors` owns `users` (owner/staff identity, role, active state).
- `workspace` owns the workspace row and root; initialization delegates owner-user creation to `actors.public`.
- `matters` owns `matter_types` and `practice_areas`; extensions seed them through `matters.public`, not direct SQL.
- `extensions` owns `extension_records`; `practice` records installations through the extension public operation.
- `context` owns `context_assemblies`, `firm_policies`, and `lawyer_profiles`; it reads matter/proceeding classification through `matters.public` and custom fields through `custom-fields.public`.

---

## 11. Context and Memory Architecture

### 11.1 `LegalContextResolver`

`LegalContextResolver` is the real domain resolver for cross-source legal applicability and precedence, owned by `context` (`D-34`, `D-65`). It answers *what law applies*, not *what text to put in a prompt*. `ContextAssembler` depends on it; it never depends on `ContextAssembler`. The legacy inverted facade — a resolver that called `ContextAssembler.assemble` and returned prompt scaffolding — is what `D-42` removes, not the resolver itself.

Input:

- actor;
- matter;
- optional proceeding;
- optional owner-approved overrides with provenance;
- optional assignment.

Optional overrides do not silently replace authoritative records. They are accepted only from a human owner, with the affected field, source, rationale, and audit record. Caller-supplied legal context from agents is not authoritative.

Legal dimensions are multi-valued and kept distinct: a matter may have several jurisdictions, forums, governing laws, and procedural laws, plus practice area and matter type. Resolution never truncates to the first array element and never infers governing law from lawyer, client, workspace, or court location.

Every resolved field records: value; source tier (`legal_records`, `matter_config`, `firm_policies`, `lawyer_profile`, `extension_defaults`, `agent_suggestions`); source record/version; who set it (`lawyer_selected`, `record_derived`, `source_verified`, `plugin_default`); timestamp; and conflicts.

Output:

```ts
interface ResolvedLegalContext {
  matterId: string
  proceedingId?: string
  dimensions: {
    jurisdictions: string[]
    governingLaws: string[]
    forums: string[]
    proceduralLaws: string[]
    practiceAreas: string[]
    matterTypes: string[]
  }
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

`resolved` holds single-valued convenience projections only where exactly one value applies; absent or ambiguous dimensions stay `null` rather than defaulting. Proceeding overrides are resolved per proceeding; a matter with several proceedings yields one resolution per proceeding plus matter-level defaults. Mixed values are never flattened into one string.

No prompt, token budget, skills, or tool loadout.

### 11.2 `ContextAssembler`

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

The dependency is one-way: `context` owns both services, `ContextAssembler` composes the resolver's output, and the resolver must not call the assembler (`D-34`, §11.1). The assembler's `purpose` is supplied by the caller — a hardcoded `general` purpose is an implementation defect, not an architectural allowance (`D-65`, §24.4).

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

### 11.3 State tiers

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

## 12. Agents, Tools, Skills, Workflows, Procedures

### 12.1 Agent

An agent is not a persistent authority. It is:

- an assignment (profile, actor, scope, capabilities, policy);
- a runtime session/run;
- a tool loadout;
- private scratch;
- structured results crossing back through capabilities.

### 12.2 Profiles

- `maverick-legal`: matter-scoped legal work.
- `maverick-creator`: extension/skill/workflow authoring in staging.
- `maverick-admin`: firm CRM/intake/scheduling without confidential matter bytes.
- Extensible profiles: same runtime, different workspace/tool/policy scope.

Research and drafting "agents" are not separate runtimes. They are assignment profiles or thread purposes combined with skills, workflow definitions, capability loadouts, and delegation policy. An agent execution strategy is likewise a workflow/profile composition; replacing the low-level Pi runtime is a product-level runtime change, not a plugin.

### 12.3 Tool loadout

- Allowed = assignment capability allowlist.
- Recommended = purpose-based subset.
- Active = initial loadout; `expandTools` unlocks more allowed capabilities.
- Guard enforces policy on every tool call.
- No agent receives an unregistered bypass tool.

### 12.4 Delegation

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

**Assignment lifecycle and limits.** A delegation is an assignment with an explicit parent:

- The `agents` feature records parent/child delegation edges in SQLite. Delegation depth, fan-out width, turn budget, token budget, and wall-clock budget are enforced when the child is created; a child cannot exceed its parent's scope or spawn a grandchild beyond the configured depth.
- Cancellation is explicit and cascades: aborting a parent aborts its children before the parent's run is marked terminal.
- Termination of a parent marks orphaned children `cancelled` and records partial results as such. They are never silently promoted to completed.
- Retry is idempotent per delegation: a retried child reuses its delegation id and writes results only through the owning feature's capability, which enforces idempotency on the result key.
- Partial results are visible to the parent as a `needs_approval` or partial `structuredOutput`, never fabricated as complete.
- Restart recovery reconciles persisted delegation edges and run state on daemon startup; a run that cannot be resumed is reported as failed with the reason.

### 12.4.1 Work form boundaries

| Form | Owner | State | Use |
|---|---|---|---|
| Ad hoc agent work | `agents` + Pi sessions | assignment/session/run | Interactive reasoning, research, drafting within an assignment |
| Structured workflow | `workflows` | durable workflow instance | Multi-step, repeatable coordination with explicit states |
| Governed procedure | `procedures` | locked definition, instance in the same engine | Owner-approved, effective-dated legal steps |
| Durable job | `jobs` | persistent job record/result/events | Long-running deterministic work and background execution |
| Human approval / Review Inbox item | `approvals` / `review-inbox` | approval record / per-user state | Human decision and triage |

Rules:

- A Pi interaction does not have to run through a workflow. Interactive work is assignment-bound and audited; a workflow is required only when the work has repeatable multi-step coordination that must survive restart.
- `workflows` and `procedures` share one engine (`D-27`). A procedure is a locked workflow definition, not a second engine.
- `jobs` executes work, not legal decisions. A job result becomes legal state only when the owning feature records it through its own capability.
- A visual workflow builder is not required by this architecture. Editing definitions through capability contracts is sufficient; any builder is a UI decision recorded in the planned UI section (§24.3).

### 12.4.2 Durable execution state

- `jobs` persists job definitions, handlers, status, results, and events in SQLite. In-memory fiber maps are caches only, never the record.
- Runtime run tracking for the worker control plane persists run state in SQLite; a restart reconstructs it.
- Terminal state updates are not dropped: a failure to persist a terminal state is surfaced, not ignored.
- Retry and idempotency follow the delegation rules above.

### 12.5 Skills

- `SKILL.md` + frontmatter.
- Catalogue records name/version/source/path/hash/permissions.
- Runtime reads only validated roots (bundled + installed plugin roots).
- `allowed-tools` is advisory; policy is authoritative.
- Invocation can be audited.
- Skills hold no business state.

### 12.6 Workflow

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

### 12.7 Procedure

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
  approvedBy: string
  approvedAt: string
}
```

- Compiled from owner-approved statutory and procedural rules.
- Executed by the workflow engine.
- Users cannot edit locked states/transitions/evidence.
- Instances pin version.
- A procedure step maps to the same `WorkflowInstance.stepState` as a workflow step; guards are evaluated by the engine from `guards[].ruleId` and recorded with the rule/source version.

**Compilation contract.** Compiling a procedure is a governed operation, not automated legal interpretation:

1. **Rule input.** Source rules come from `statutes` (statutory and procedural rules), `case-law` where a judicial statement defines a procedural requirement, and court packs (`court.adapter`) for filing, service, and formatting requirements. Each compiled step and guard records its `ruleId` plus the source version and hash it was compiled from.
2. **Interpretation stays human.** The compiler assembles and validates owner-approved rule input; it does not infer an obligation that no approved rule states. A missing rule is a recorded gap, not a default invented by the compiler.
3. **Applicability is resolved by the consumer.** Jurisdiction, court, forum, and effective-date applicability are resolved by `LegalContextResolver` (`D-34`) and the court/jurisdiction packs, not hardcoded in the procedure definition (`D-60`).
4. **Validation before sign-off.** A procedure definition is validated for unreachable states, missing evidence requirements, unresolvable rule references, and cycle conditions before it can be proposed for approval.
5. **Human approval and versioning.** Only a workspace owner signs a procedure (`workspace_owner` + `none`). Approval records the compiler input set (rule IDs, versions, hashes) and the approver. A compiled definition is immutable once approved; a correction creates a new version.
6. **Provenance into instances.** An instance pins definition version, rule versions, and hashes. A later source change never silently rewrites a running instance; it surfaces through `FM-16` horizon scanning and Review Inbox.
7. **No automatic legal interpretation.** The engine evaluates explicit guards and transitions. It does not use a model to decide what the law requires.

### 12.8 Intelligence composition

| Intelligence | Composed from |
|---|---|
| Matter | documents + knowledge + review tables + memory + verification + delegation |
| Procedural | resolver + procedures + schedule |
| Drafting | accepted facts + verified authorities + pleading/presentation rules + documents + editor + verification |

No separate god agent per intelligence type.

Work form:

| Work | Form | Reason |
|---|---|---|
| Parse PDF, OCR, extract text | Capability + document processor adapter | Deterministic |
| Extract dates/chronology from many documents | Workflow/job + delegation | High volume, structured output |
| Resolve court rules/eligibility | Resolver + procedures | Deterministic over approved rules and pack data |
| Search/synthesize judgments | Child assignment with output schema | Context isolation |
| Compare pleadings / detect contradictions | `document.diff` + agent + review table | Deterministic diff + semantic reasoning |
| Draft a counter-affidavit | Drafting workflow/thread | Multi-step, human approval |
| Apply court formatting/export | Capability + presentation rules | Deterministic |
| Approve document/fact/verification | Human capability | Authority |
| Install/route extension | Owner capability | Authority |

### 12.9 Target capability catalogue for new features

| Capability | Owner | Execution | Permissions | Owns/reads state |
|---|---|---|---|---|
| `statute.grant.*`, `.register`, `.ingestOfficial`, `.review`, `.correctMetadata`, `.supersede` | `statutes` | sync | `workspace_owner` + `none` on grants; `human_delegate` / `trusted_provider` per policy; agents denied | writes provider grants, statutory records, provisions, amendments, rules, versions, reviews |
| `statute.list/get/rules/checkPins/diff/impact` | `statutes` | sync | `authenticated_actor` + `agent_assignment` | reads statutory text, history, rules, pin checks, diffs, impact |
| `caseAuthority.grant.*`, `.register`, `.ingestOfficial`, `.review`, `.correctMetadata`, `.recordTreatment`, `.supersede` | `case-law` | sync | `workspace_owner` + `none` on grants; `human_delegate` / `trusted_provider` per policy; agents denied | writes provider grants, judicial decisions, representations, opinions, paragraphs, propositions, citations, treatment, reviews |
| `caseAuthority.list/get/resolve/citations/checkPins/diff/impact` | `case-law` | sync | `authenticated_actor` + `agent_assignment` | reads decisions, representations, propositions, citations, treatment, pin checks, diffs, impact |
| `workflow.define/publish/start/advance/complete/cancel/get/list` | `workflows` | sync | `workspace_owner` / `human_delegate` edit; `authenticated_actor` + `agent_assignment` run | writes workflow definitions/instances/events |
| `procedure.define/import/list/get` | `procedures` | sync | `workspace_owner` + `none` define/sign; `authenticated_actor` + `agent_assignment` read | writes procedure definitions; reads rules |
| `inbox.list/count/dismiss/snooze` | `review-inbox` | sync | `authenticated_actor` + `human_delegate` | writes per-user inbox state; reads providers |
| `skill.list/describe` | `skills` | sync | `authenticated_actor` + `agent_assignment` | reads skill catalogue |
| `agent.delegate` | `agents` | job | `authenticated_actor` + `agent_assignment` | writes delegation + child assignment |
| `provider.list/route` | `practice` | sync | `list`: `authenticated_actor` + `agent_assignment`; `route`: `workspace_owner` + `none` | writes provider routing |
| `research.search/fetch` | `research` | sync/job | `authenticated_actor` + `agent_assignment` | reads providers; writes research results via memory |
| `context.assemble/explain/citations` | `context` | sync | `authenticated_actor` + `agent_assignment` | writes context assembly; reads public providers |
| `memory.propose/list/promote/supersede` | `memory` | sync | `human_delegate` promote; `agent_with_approval` / `agent_assignment` propose | writes memory entries |
| `knowledge.index/query/status/remove` | `knowledge` | sync/job | `authenticated_actor` + `agent_assignment` | writes knowledge index; reads documents public |
| `contact.create/list/resolve` | `contacts` | sync | `authenticated_actor` + `agent_assignment` | writes contact identity |
| `matter.proposeLegalContext` | `matters` | sync | `authenticated_actor` + `agent_assignment`; human authority acceptance | writes suggestion/approval, never legal context directly |
| `matter.setLegalContext` | `matters` | sync | `matter_authority` + `human_delegate` | writes matter legal context |

Exact input/output schemas are defined in each feature `contract.ts`; owner routing uses the one extension registry. Every `human_delegate` and `trusted_provider` entry in this table is satisfied by kernel-resolved grants (§7.2, `D-65`), not by a caller-asserted flag.

---

## 13. Knowledge, Research, and Document Processing

### 13.1 `document.processor`

- Input: bytes/path/version.
- Output: text, pages, structure, chunks, metadata, or OCR result.
- Built-in local processors: PDF.js text, Mammoth DOCX, read-excel-file, plain text.
- OCR is a processor capability, not a separate service.
- Processors are version/hash-bound.
- Failure is explicit (`unsupported`, `needs_ocr`, `provider_unavailable`).

### 13.2 `knowledge.retrieval`

- Input: query, scope, filters, topK, budget.
- Output: `KnowledgeHit[]` with `CitationRef`.
- Local lexical adapter is default.
- Semantic/hybrid/external adapters are replaceable.
- Index is rebuildable and version-bound.
- No query executes without actor scope.

### 13.3 `research.provider`

- Input: query, jurisdiction/court filters, source constraints.
- Output: results with citation, court, date, treatment, source hash/URL.
- Credentials are owner-configured.
- Egress is allowlisted per assignment/connector.
- Offline/local corpus fallback.
- Results enter research findings/memory with provenance; they do not auto-become law.

### 13.4 Browser research

- Browser pane is a research surface, not an authority.
- Downloaded orders/judgments can be registered as documents with hashes.
- Page/URL citations use `CitationRef(sourceKind=external_url)`.
- Capture must record URL, timestamp, hash, and actor.

### 13.5 Knowledge domains

The word "knowledge" must always be qualified; these are not interchangeable.

| Domain | Contents | Authority | Owner |
|---|---|---|---|
| Record knowledge | Matter documents, evidence, orders, correspondence | Authoritative bytes | `documents` + `matters` |
| Derived document knowledge | Extracted text, chunks, indexes | Derived, version-bound | `documents` / `knowledge` |
| Matter-derived knowledge | Facts, chronology, issues, contradictions, summaries | Derived, source-bound | `memory` + `review-tables` |
| Firm knowledge | Templates, clauses, playbooks, precedent bank | Firm-curated, versioned | `documents` firm scope + `knowledge` |
| Statutory knowledge | Statutes, statutory instruments, amendments, commencement, rules | Source-tracked, hash-verified, scoped legal approval | `statutes` |
| Case-law knowledge | Judicial decisions, opinions, propositions, citations, treatment | Source-tracked, hash-verified, scoped legal approval | `case-law` |
| Procedural knowledge | Applicable rules, stages, deadlines, filings | Effective-dated, owner-approved | `procedures` |
| Operational knowledge | Skills, prompts, loadouts, context assemblies, audit | Operational | `skills` / `context` / audit |
| Personal knowledge | Personal precedents, notes, research, templates | Owner-scoped | `documents` personal scope |

**Provenance survives every transformation.** Each derived tier is produced from a specific upstream record and must be traceable to it:

- `documents` owns bytes, versions, hashes, and anchors. Extraction, OCR, and text normalization produce derived document knowledge; the derived record references the source `documentId`, `versionNo`, and `sha256` it was produced from.
- `knowledge` owns chunks and indexes. A chunk references its source document or legal record and version. Re-indexing is a new derived generation, not a silent overwrite of provenance.
- `memory` owns typed entries. Every entry carries `sourceRefs: CitationRef[]`; an entry with no source is an unverified suggestion, never an accepted fact (§10.7).
- `context` owns assemblies. A bundle records the `contextHash`, the source versions it composed, and the citations it emitted (§11.2). An assembly is reproducible from its inputs.
- `documents` never owns knowledge indexes, memory entries, or context assemblies; `knowledge`, `memory`, and `context` never write document bytes or versions.
- A transformation that cannot record provenance is not performed. Guessing a source is prohibited (§16).

---

## 14. Documents and Editor

### 14.1 Documents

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

### 14.2 Editor

Owns:

- adapter registry;
- sessions/tokens;
- read-only enforcement;
- dirty state;
- conversion to/from editor formats;
- compare/diff display;
- UI integration.

Never owns document identity/versions/approvals.

Rules:

- `editor` imports only `documents.public`; `documents` never imports `editor`.
- `editor` never writes SQLite or document files directly.
- A session token is actor/document/version bound.
- Opening a protected artifact for edit requires a valid `document.modify_approved` approval bound to the document, version, and content hash. Without it, the session is read-only.

### 14.3 Adapter descriptor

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

## 15. Review Inbox

### 15.1 Contract

- `inbox.list`, `inbox.count`, `inbox.dismiss`, `inbox.snooze`.
- Views: Home (assigned to me), Matter, Firm.
- Providers: approvals, verification, workflows, procedures, review tables, tasks, statute and case-law changes, provider unavailability.

### 15.2 Item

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

### 15.3 State

Only per-user `readAt`, `dismissedAt`, `snoozedUntil`. No record copies. Provider failure is isolated and shown as degraded.

---

## 16. Security and Authority

1. Human authority and explicit delegation (`D-64`, `D-65`). Direct `workspace_owner` governance (staff management, approval policy and firm-level or non-matter-bound approval decisions/revocations, provider routing/credentials, extension lifecycle, firm policy, taxonomy/custom-field schemas) has `delegation: "none"`. Matter/legal decisions (`document.approve`, `verification.decide`, `reviewTable.approve`, `matter.setLegalContext`, `matter.assign/unassign/close/archive`) carry `matter_authority` with `human_delegate` delegation; a matter-bound approval may be decided or revoked by a human holding `matter_authority` on that matter; human staff with matter access may accept/reject review rows; agents may not decide approvals or sign off legal records.
2. Agents execute substantial legal work under `TrustedAssignmentContext` (`agent_assignment` / `agent_with_approval` delegation) while inheriting the initiating actor's scope and never escalating authority.
3. Agents cannot modify original evidence, approved/filed artifacts, legal-source bytes, or `statutes`/`case-law` authoritative records.
4. Agents cannot set `matter.setLegalContext`; use `matter.proposeLegalContext` and owner acceptance.
5. Agents cannot set review-row `accepted`/`rejected`.
6. Approved documents open read-only unless a valid approval is presented.
7. Merge applies exactly the pinned source version/hash.
8. Review-table creation is atomic.
9. Path access is contained under the workspace/scope root with realpath/reparse checks.
10. Only the daemon opens SQLite; WAL, busy timeout, foreign keys, transactions.
11. Worker credentials are per-assignment; no master token in workers.
12. Extension code runs only in the worker sandbox.
13. Legal content follows Source, Integrity, and Legal Approval (source provenance, hash integrity, effective dates, and attributable, scoped lawyer approval; ingestion, provider verification, and hash checks never constitute legal approval).
14. Provenance is passed, not guessed.
15. Audit is not ignored.
16. Secrets are not plaintext; rotation/revocation supported.
17. One typed event contract; one SSE channel.
18. One context assembler; no second prompt that suppresses sections.
19. Scope isolation: matter/personal/firm/legal-source.
20. No unverified evidence copies; hashes verified.

---

## 17. Persistence and Migrations

### 17.1 Rules

- Only the daemon opens SQLite in production.
- Forward-only migrations under `src/db/migrations/`.
- One migrator; features do not run their own migrations or open their own database.
- Multi-step writes and audit in `SqlClient.withTransaction`.
- WAL, `busy_timeout`, `foreign_keys=ON`, `synchronous=NORMAL`.
- Tests may use temp SQLite.
- No SQLite over SMB.

### 17.2 Planned migration groups

1. **Scope** (`0020+`): documents/knowledge scope; path roots; personal owner; legal-source links.
2. **Proceeding** (`0021+`): `matter_proceedings`; hearing proceeding link; legal-context provenance.
3. **Statutes and case law** (`0022+`): pre-release schema redesign — drop `legal_authorities` (no backfill or compatibility layer) and create independent `statutes` and `case-law` schemas.
4. **Context/memory** (`0023+`): citation columns; supersession indexes; context bundle fields.
5. **Workflows/procedures** (`0024+`): definitions/instances/events; procedure definitions.
6. **Inbox/delegation** (`0025+`): inbox state; agent delegations; job kinds.
7. **Skills/extensions** (`0026+`): skill catalogue; provider materialization backfill.

Exact numbering is assigned by the implementing slice, not fixed here.

---

## 18. Dune Enforcement

These are mandatory target rules. Enforce them at framework, linter, or dependency-graph level wherever possible. A rule that exists only in prose is not enforced.

### 18.1 Process isolation

- `apps/desktop/electron/` is Electron main/preload; `apps/desktop/src/` is renderer.
- Reject cross-imports between them with a dependency-graph analyzer.
- Renderer must never import Node/Electron/backend modules.
- Main must not import renderer modules.

Current gate: `check:renderer` (no-renderer-node, no-main-renderer). Target gate: `check:arch` dependency graph covers the same edges at package level.

### 18.2 Ban `useEffect` in product code

- Allowed only in narrow framework/core APIs and the editor bridge.
- Current allowlist: `apps/desktop/src/client/events.ts` (one SSE subscription) and `apps/desktop/src/features/editor/bridge.ts` (imperative editor/viewer integration).
- Use typed client queries/events and render-derived state instead.
- Product features may not use effects for data loading or synchronization.

### 18.3 Ban code comments

- Adopt the near-total comment ban in CI.
- A comment that explains what the code does is rejected; names, types, and tests carry intent.
- Allowed only as narrow, reviewed exceptions:
  - legal invariants;
  - schema/API documentation;
  - generated-file markers;
  - public contract documentation.
- Target gate: `check:comments`.

### 18.4 Ban imperative timers

- `setTimeout`, `requestAnimationFrame`, and `requestIdleCallback` are prohibited in product code.
- Use framework scheduling, Effect resource/timer APIs, or worker offload.
- Tooling, tests, and approved framework adapters may use timers only inside an explicit boundary.
- Target gate: `check:timers`.

### 18.5 Co-located feature folders

- New features live in isolated directories with recognizable entry points (`contract.ts`, `service.ts`, `capabilities.ts`, `public.ts`, tests).
- No new feature work by branching inside shared root files.
- `shared/` may contain only pure TypeScript types, schemas, and zero-dependency pure functions.
- A shared folder is not a home for feature logic, adapters, clients, or persistence.

### 18.6 Anti-patterns to reject

- Dumping everything in `shared/`.
- Exposing raw `ipcRenderer.send` through `contextBridge`.
- Blocking Electron main with heavy CPU work.
- Relying on "honor system" conventions without automated checks.

### 18.7 Checks

Current checks:

| Check | Enforcement |
|---|---|
| `check:db-owner` | Only daemon imports DB/AppLayer |
| `check:arch` | No cycles; DB-owner violations |
| `check:features` | Cross-feature imports; anatomy; capability ownership; no DB/AppLayer in features; cross-feature SQL table access by non-owning features |
| `check:renderer` | No Node/Electron/backend in renderer; `useEffect` allowlist; no raw channels; no main<->renderer |
| `check:contracts` | Capability/CLI/MCP/desktop/HTTP parity |
| `check:generated` | Generated artifacts current |
| `check:docs` | FM IDs, D IDs, filenames, section links, readiness/status, spec links (spec packs may still be pending) |
| `npm test` | Unit/service/transport/security |

Target checks:

| Check | Enforcement |
|---|---|
| `check:feature-map` | Feature map current |
| `check:sql-owners` | SQL table access matches the declared owning feature; cross-feature reads go through `public.ts` |
| `check:hooks` | Approved client hooks/commands |
| `check:policy` | Agent-denied capabilities, `CODEMODE_READ_ALLOWED_PREFIXES` contains no write capability, and every agent call fails closed without a bound assignment |
| `check:comments` | Comment ban and allowed exceptions |
| `check:timers` | Imperative timer ban |
| `test:e2e` | Electron + daemon + runtime; screenshots; console/network |

`check:docs` is tooling under `tools/`; it never imports product code and never becomes a second architecture.

`check:features` currently inspects module imports only. SQL table access is checked separately by `check:sql-owners`, which parses SQL in feature and kernel files and compares each referenced table with the owner declared in the feature's contract or manifest. A feature reading another feature's table without a declared public projection fails the check (`D-54`, `D-66`). Until `check:sql-owners` exists, known cross-feature SQL reads are recorded as implementation defects (§24.4), not treated as permitted.

### 18.8 Generated desktop composition

- `RightPane` imports the generated contribution registry, not feature components.
- `ConversationCardHost` imports the generated card registry.
- `commands.ts` is generated from capability contracts.
- Feature UI is discovered from `apps/desktop/src/features/<feature>/index.ts`.

### 18.9 Runtime verification

- Feature map.
- Playwright Electron boot.
- Seeded workspace.
- Matter open, document view/edit/save, approval, verification, review table, workflow/procedure, inbox.
- Screenshots/console/network artifacts.

---

## 19. Testing Strategy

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
| Security | cross-matter, worker token, authority/delegation, path escape | `npm test` |
| Packaging | clean install, daemon, CLI, MCP, editor, upgrade | release gate |

Definition of done for a capability:

- one descriptor, one handler, one audit path;
- reachable from generated surfaces;
- tests in the feature;
- boundary enforced;
- runtime path covered by E2E or contract test;
- feature map updated.

---

## 20. Coding-Agent Workflow

1. Read `docs/architecture/feature-map.json`, this document, and the relevant feature `public.ts`.
2. Open the item's spec pack in `docs/specs/`; it is the only implementation input for that item.
3. Identify the owner; do not duplicate a service.
4. Create/modify only the owning feature folder.
5. Add contract + service + capabilities + tests.
6. Add desktop contribution manifest if needed.
7. Run `npm run generate:capabilities`.
8. Run `npm run check`.
9. Run `npm run test:e2e` for user-visible work.
10. Attach concrete evidence: screenshots, console clean, network/SSE evidence.
11. Do not edit shared roots (`RightPane`, card host, commands) manually; let generation compose them.

---

## 21. Non-Goals and Deliberate Trade-offs

- No second agent runtime; Pi remains the foundation.
- No external executable plugin code in the daemon.
- No second database/backend/event store/ORM.
- No cloud dependency for core work.
- No per-jurisdiction core enums.
- No per-agent tool registry.
- No separate personal-library service.
- No separate procedure engine.
- No generic `LegalSource` / `LegalAuthority` domain model, `legal-authorities` feature, or shared legal-authority module.
- No automatic agent acceptance of facts/rows.
- No conversation transcript as authority.
- No full-corpus prompt.
- No Review Inbox record copies.
- No MCP Apps/CopilotKit runtime in the baseline.
- No second doctrine: Dune governs; Ousterhout and Effect are subordinate design/implementation aids.

---

## 22. Decision Traceability

Decision IDs are tags, but they are not optional reading. Before implementing an item, the agent must read the entries in [`decisions.md`](decisions.md) for every decision the item's spec cites. The spec restates the rule it needs; the entry supplies the reasoning, rejected alternatives, and reopen conditions.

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
| D-11 | Legal authority/provenance (superseded by D-58, D-59) |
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
| D-56 | Feature-platform completion and archived baseline |
| D-57 | Targeted central-file reduction |
| D-58 | Independent `statutes` and `case-law` ownership and domain history |
| D-59 | Source, Integrity, and Legal Approval for legal content |
| D-60 | Jurisdiction-neutral core legal features with pack-supplied rules |
| D-61 | Cross-feature composition and `documents` byte authority |
| D-62 | Owner-governed trust framework, scoped provider ingestion, delegated review, and `documents` ingestion boundary |
| D-63 | Pre-release schema transition for `legal_authorities` retirement |
| D-64 | Separation of Ownership, Authority, and Delegation |
| D-65 | Kernel delegation grants, durable execution, and legal-context consumer ownership |
| D-66 | Desktop frontend boundaries, feature UI ownership, and UI delivery milestones |
| D-67 | Rejected and deferred Prompt 1 recommendations |

---

## 23. Deferred Integration

These are intentionally not in the current target implementation. They are documented so later integration does not require re-architecting.

### 23.1 Shared Spaces and Collaboration (very end)

- **Status:** Deferred; no network model in the first release.
- **Future owner:** `spaces` feature.
- **Integration points reserved now:** `documents`/`knowledge` scope (`firm`/`matter`), `threads`, `review-tables`, `documents.public`, existing ACLs.
- **When enabled:** `space.create/list/get/addMember/removeMember`, membership roles, explicit share-by-reference; no global cross-matter search.
- **Not now:** space tables, space capabilities, network/sync model, real-time co-editing.
- **Why deferred:** the first release is single-owner local plus firm/matter scope; a collaboration/network model is not required to complete the feature map or the legal harness.

This is the only planned feature deliberately placed after release. It must not be used as a reason to add a network model, a second backend, or a space registry now.

---

## 24. Desktop Frontend Architecture and UI Delivery

This section separates three things that are easy to conflate: what the desktop implements **today**, what is an **accepted architectural boundary**, and what is a **planned target UI** that is not built yet. Nothing in §24.3 describes current behavior.

Normative ownership: this section owns process boundaries, UI ownership, the planned target workspace, milestone framing, and the defect/gap registers referenced below. Feature-level UI requirements belong to each FM item.

### 24.1 Process and trust boundaries (accepted; partly implemented)

| Layer | Location | Owns | Must not |
|---|---|---|---|
| Renderer | `apps/desktop/src/` | React UI, shell composition, navigation, Context Workspace, feature screens, presentation-only state | Access SQLite, Node filesystem/APIs, Electron internals, or daemon services directly; become an application authority; duplicate backend persistence or domain models |
| Preload | `apps/desktop/electron/preload.cts` | Narrow, typed, explicitly enumerated IPC bridge | Expose raw `ipcRenderer.send`/`invoke`, or an untyped passthrough channel registry that lets the renderer reach arbitrary main-process functions |
| Electron main | `apps/desktop/electron/` | Window lifecycle, native OS integration, editor host, startup/shutdown, daemon supervision | Contain legal/business logic, own persistence, or become a second backend |
| Maverick daemon | `src/service/`, `src/features/` | Authority: capability contracts, permissions, approvals, audit, provenance, SQLite, AG-UI transport boundary | Trust renderer or worker assertions; accept a caller-supplied delegation grant |
| Maverick runtime | `packages/maverick-runtime/` | Agent execution, Pi sessions, tools, subagents, runtime events | Write SQLite or approve protected actions |
| Extension providers | `packages/extensions/*`, registered adapters; contracts in `src/extensions/sdk.ts` | Only provider-contract implementations | Hold authority, persistence, or approvals |

Controlled generative UI:

- AG-UI events cross the daemon transport boundary; the renderer maps them to typed conversation cards.
- Features own their registered card/tab components and receive validated data.
- Executing arbitrary agent-generated React or HTML is prohibited. A2UI and MCP Apps are not part of this stage; adopting either requires an approved architecture change, not a feature decision.
- CopilotKit is **not** present in the baseline and is not an accepted dependency. If a future accepted decision adopts a React agent-integration library, it must sit on top of the AG-UI contract without creating a second event or authority path (§21).

Reuse rules:

- Use the existing stack: React, Tailwind, Radix primitives, selective shadcn/ui patterns, `react-resizable-panels`, and the existing `packages/client-framework` contributions/store model.
- Do not introduce Zustand or a second frontend state or component architecture. Add a state library only if a demonstrated requirement cannot be met by the existing single-writer store plus feature state.
- Feature UI registers through `apps/desktop/src/features/<feature>/index.ts` and the generated contribution registry. Shell code does not import feature components directly (§18.8).

### 24.2 Current implemented desktop (baseline fact, not target)

As of this document's baseline, `apps/desktop` is a working prototype:

- Left: a collapsible `GlobalRail` with nav items and a matter list.
- Middle: a single central `ChatPanel` (`AppShell.tsx`).
- Right: a collapsible `RightPane` that renders generated tabs filtered by area (`tabsForArea`), with matter-scoped tab memory held in session state.
- Inline browser tab rendering a raw `<iframe>`; an Electron `mvryks:browser:fetchUrlBytes` IPC handler that fetches a URL without an egress allowlist.
- No global Matter Context Selector, no dedicated Home harness distinct from the chat pane, no unified two-scope tab manager, no Focused Work Mode.
- Tab IDs are not globally unique: `overview` and `settings` each appear in more than one area (`desktop-features.generated.ts`).

The prototype's defects are recorded in §24.4 and the audit report; they are not architectural allowances. `features/browser`, `features/home`, and matter tabs exist as feature-owned UI, which satisfies the feature-ownership direction but not the target layout.

### 24.3 Planned target workspace (not implemented)

This is the accepted target design that guides UX work and the shared UI foundation. It is **planned**; no part of it should be described as current.

**Three persistent working areas:**

1. **Left — Global Navigation.** Collapsible; firm-level entries (Home, Firm, Statutes, Case Law, Research, All Documents, Tasks, Calendar, Review Inbox, Settings) plus matters. Navigation expresses location; it does not carry feature business logic.
2. **Middle — Agent Workspace.** Conversations and sessions; streaming responses; tool-execution visibility; approval interrupts; rich feature-owned conversation components; a **Matter Context Selector**; and a composer that distinguishes, with explicit semantics, (a) temporary conversation attachments, (b) reference material, and (c) formal matter documents. Windows Explorer drag-and-drop is a suggested interaction, not a required protocol.
3. **Right — Context Workspace.** One unified, resizable, collapsible workbench with a single tab manager and Focused Work Mode. The embedded document editor and embedded browser are hosted as tabs inside it, not as permanent fourth and fifth panels.

**One tab manager, two scopes:**

- **Scope A — persistent global tabs.** Independent of the selected matter (`All Matters`, `All Clients`, `Research`, `All Documents`, `Tasks`, `Calendar`, `Review Inbox`). They persist across matter switches and are never recreated if already open.
- **Scope B — matter-scoped tabs.** Bound to a stable `matterId` (for example `matter:{matterId}:overview`, `parties`, `proceedings`, `files`, `research`, `notes`). Switching matters swaps the active matter tab group while preserving background matter tab state and unsaved-work protection. Switching matters must not force navigation away from an active global tab, and must not conflate conversation context with workspace navigation.
- Tab identity is globally unique. A shared global tab and a matter tab never collide on id.

**Embedded surfaces:**

- The document editor is hosted inside Context Workspace tabs. `documents` keeps document authority and `editor` keeps session authority (§14); the tab is presentation.
- The embedded browser respects Electron process isolation (an isolated view, not an unvalidated descendant-frame embed) and passes page content to agents only through explicitly authorized capture (§13.4, `FM-21.0`).

**Home.** The Home dashboard is distinct from Context Workspace tabs and from the three working areas. It surfaces recent matters, hearings and deadlines, tasks, pending approvals, Review Inbox, recent documents and conversations, and quick actions.

**Shell vs feature ownership:**

- **Shell owns:** global layout, collapsible global navigation composition, the Agent Workspace container, the general-purpose Context Workspace container, the unified tab manager, panel resizing, Focused Work Mode, the shared design system, and cross-feature UI composition.
- **Features own:** their screens, feature-specific components, feature data loading through daemon capability contracts, feature-local presentation state, feature-specific generative UI components, and their UI tests and acceptance.
- The shell never centralizes feature business logic and never becomes a hard-coded per-feature registry. Backend and domain ownership are authoritative; UI layout never dictates them.

### 24.4 Delivery milestones and known defects

UI delivery follows the feature map rather than a parallel UI roadmap:

1. **Architecture and governance (this phase).** Frontend boundaries, feature UI ownership, and UI governance are documented. Minimal usable UI exists only where an implemented backend feature needs it. No shared UI foundation and no final three-area layout yet.
2. **Backend foundations (`FM-03.0` onward).** Each backend FM states its functional UI requirement and builds only the minimal usable UI it needs. A backend item never waits on final visual design.
3. **UX design and validation gates.** Before the shared foundation, designated UX milestones produce product-wide UX specification, information architecture, user journeys, wireframes, interactive prototypes, and state/accessibility specifications, validated against legal procedures, deadlines, and human-in-the-loop workflows. Gaps found here surface as normal specs/decisions; they do not redesign backend ownership around screens. These gates are sequenced with `FM-09.0` (workflow engine) and `FM-10.0` (procedures) and are not separate numbered feature-map items.
4. **Shared UI foundation.** Shared design tokens, reusable primitives, application shell, global navigation, Agent Workspace foundation, unified Context Workspace with the two-scope tab manager, Matter Context Selector, Focused Work Mode, and accessibility/UI test foundations are implemented and proven against a first substantial feature. The first substantial feature is `FM-11.0` Review Inbox unless a decision designates another; Review Inbox keeps its own `FM-11.0` identity, and the shared foundation is delivered alongside it rather than as a competing milestone number.
5. **Feature-owned UI (`FM-11.0` onward).** Every applicable FM implements its own UI alongside its backend using the shared foundation. There is no later all-features UI phase.

Known baseline defects and gaps (unfixed by this document; resolved by the named stages). This is the architecture-level index; the evidence and detail live in `history/prompt-1-audit-report.md` and the owning item's spec. Remove a row when its stage lands; the index is a snapshot, not a permanent allowance.

| ID | Kind | Finding | Owner stage |
|---|---|---|---|
| `G-01` | Implementation defect | `human_delegate` has no kernel grant resolution; `decideApproval` hardcodes owner | Pre-`FM-03.0` (`D-65`) |
| `G-02` | Implementation defect | `PolicyService` fails open for agents without an assignment; `scopeKind` not forwarded; `document.register` permits `agent_assignment` for `legal_source` | Pre-`FM-03.0` |
| `G-03` | Implementation defect | Session/run mutations and tenant metadata declared `public` | Before `FM-22.0` |
| `G-04` | Implementation defect | Verification rejects `legal_source` / `firm` evidence documents | Pre-`FM-03.0` |
| `G-05` | Implementation defect | `CapabilityHandler` fixes `R = AppServices` | Before large FMs |
| `G-06` | Implementation defect / verification gap | Cross-feature SQL reads; no SQL-owner check | `FM-04.0`–`FM-20.0` isolation |
| `G-07` | Implementation defect | Read-only CodeMode allowlist includes write capabilities; runtime drops `approvalId` | Pre-`FM-03.0`, `FM-07.0`, `FM-12.0` |
| `G-08` | Implementation defect | Resolver inverted over assembler; `[0]` truncation; hardcoded `purpose` | `FM-04.0`, `FM-05.0` |
| `G-09` | Implementation defect | Ignored audit/interrupt appends; disk-before-transaction and split transactions | `FM-11.0`, `FM-12.0` |
| `G-10` | Implementation defect / design gap | In-memory runs and fibers; no persisted delegation tree or limits | `FM-09.0`, `FM-12.0` (`D-65`) |
| `G-11` | Implementation defect | Memory lacks firm guard, authority check, hash, supersession filters | `FM-06.0` |
| `G-12` | Implementation defect | SSRF-unguarded URL fetch; unvalidated `<iframe>`; duplicate tab ids; no Matter Context Selector | `FM-03.0` UI, `FM-21.0` |
| `G-13` | Documentation drift | Stale headers, stale `FM-14.0` readiness, missing checks, duplicate `/mcp` lookups | This document; `FM-03.0` |

