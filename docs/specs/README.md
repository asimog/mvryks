# FM Specification Process and Conventions

**Status:** Normative specification workflow. One risk-proportional, self-contained spec pack per FM item, authored when that item is next to implement.

> **Core rule:** Every Feature Module (FM) follows one repeatable, risk-proportional process: **Stage A (Pre-Authoring Assessment)** -> **Stage B (Specification Authoring)** -> **Adversarial Review** -> **Implementation & Verification**. There is no separate Plan Mode stage or second implementation plan.

This process prevents recurring specification failures: drafting from feature-map summaries alone, missing domain lifecycles or Ownership/Authority/Delegation distinctions (`D-64`), overlooking cross-feature boundaries or Pi/Effect runtime realities, repeating boilerplate at uniform weight, conflating specs with separate plan-mode documents, and either marking user-facing FMs complete on backend-only passes or blocking backend FMs on final visual design.

---

## 1. Documentation Authority and Cross-Cutting Architecture Rule

Maverick separates four documentation responsibilities. Each has one role and must not encroach on the others:

| Document | Responsibility | Authority & Limits |
|---|---|---|
| **Architecture** ([`../architecture/architecture.md`](../architecture/architecture.md)) | Defines system structure, invariants, feature ownership, contracts, security, testing, and desktop UI delivery (§24). | **Normative authority.** Specs must conform unless an explicit architecture amendment or approved exception ([`../architecture/exceptions.md`](../architecture/exceptions.md)) exists. |
| **Decisions** ([`../architecture/decisions.md`](../architecture/decisions.md)) | Explains why decisions (`D-01`–`D-67`+) were made, alternatives rejected, trade-offs, and reopen conditions. | Accepted decisions are binding through the architecture. Superseded decisions are historical only. |
| **FM Specifications** (`docs/specs/FM-XX.Y.md`) | Translates architecture and cited decisions into an implementable contract for one FM item. | **Authoritative implementation contract** for its FM item. Sufficient for direct implementation without a separate planning stage. |
| **Implementation Status & Reports** | Records implemented behaviour, verification evidence, deviations, and completion state. | Descriptive only. Execution order and map-level status live in [`../architecture/feature-map.md`](../architecture/feature-map.md) and [`../architecture/feature-map.json`](../architecture/feature-map.json). |

**Cross-cutting architecture rule:** Cross-cutting concerns—actor authority and delegation ([`D-64`](../architecture/decisions.md#d-64--separation-of-ownership-authority-and-delegation), [`D-65`](../architecture/decisions.md#d-65--kernel-verified-delegation-grants-durable-execution-state-and-resolver-direction-correction)), audit and provenance, typed errors, events, durable execution, document integrity, jurisdiction neutrality ([`D-60`](../architecture/decisions.md#d-60--jurisdiction-neutral-core-legal-features-with-pack-supplied-legal-rules)), Pi/worker boundaries, workflow/procedure semantics, UI shell/tab composition ([`§24`](../architecture/architecture.md#24-desktop-frontend-architecture-and-ui-delivery), [`D-66`](../architecture/decisions.md#d-66--desktop-frontend-boundaries-feature-ui-ownership-and-ui-delivery-milestones)), and testing conventions ([`§19`](../architecture/architecture.md#19-testing-strategy))—are defined **once** in [`../architecture/architecture.md`](../architecture/architecture.md) and consumed, never reinvented or copied, by individual FM specs.

---

## 2. Mandatory Reading

### 2.1 Before Stage A / Authoring
1. Inspect the FM card in [`../architecture/feature-map.md`](../architecture/feature-map.md), its upstream prerequisites, and its downstream consumers.
2. Read the relevant sections of [`../architecture/architecture.md`](../architecture/architecture.md), [`../architecture/exceptions.md`](../architecture/exceptions.md), and [`../tech-stack.md`](../tech-stack.md).
3. Read the **complete entry** in [`../architecture/decisions.md`](../architecture/decisions.md) for every relevant decision (check status: `Accepted`, `Superseded`, or `Amended`, plus `Reopen only if`). For cross-feature or shared-contract work, scan the full decision corpus rather than relying on keyword search.
4. Inspect existing implementation, tests, and schema in the repository (and vendored `repos/effect/` or `repos/pi/` when runtime APIs are involved; never guess APIs).

### 2.2 Before Implementing
1. Re-check the spec's recorded `**Baseline:**` commit/date against the current repository; update the spec first if material files have drifted.
2. Read the complete [`../architecture/decisions.md`](../architecture/decisions.md) entry for every decision cited by the spec.
3. Implement directly against the spec without creating a separate plan-mode document. Do not silently override accepted decisions, reinterpret invariants, duplicate services, or expand scope; if a conflict is discovered, stop and resolve it explicitly via decision amendment or [`../architecture/exceptions.md`](../architecture/exceptions.md).

---

## 3. Two Mandatory Specification Stages

### 3.1 Stage A — Pre-Authoring Assessment

Occurs **before** drafting an FM specification. Inspect the feature-map entry, upstream dependencies, downstream consumers, canonical architecture sections, cited decisions, exceptions, and current repository code/tests.

Assess **only the dimensions materially relevant** to the FM:

- **A. Product purpose & boundaries:** Problem solved, callers/users, in-scope outcomes, explicit non-goals, and what another feature owns.
- **B. Domain model:** Entities, relationships, lifecycles, states/transitions, invariants, and missing or misleading abstractions.
- **C. Ownership, Authority, and Delegation (`D-64`, `D-65`):** Feature/scope persistence ownership; decision `authority` (`public`, `authenticated_actor`, `matter_authority`, `workspace_owner`); permitted `delegation` (`none`, `human_delegate`, `trusted_provider`, `agent_assignment`, `agent_with_approval`); agent autonomy vs. human authorization; and audit requirements. Never default to `ownerOnly`.
- **D. Architecture & contracts:** Upstream/downstream dependencies, public contracts/capabilities, local vs. referenced data, and whether an architecture amendment or decision is needed first (never redesign canonical architecture inside an FM spec).
- **E. Data & persistence:** Persisted records, constraints, idempotency, versioning/effective dates, provenance, transactions, and forward migrations.
- **F. Runtime & execution:** Sync/job/runtime model, initiator (human/agent/worker/provider), timeouts, cancellation, retries, duplicate prevention, restart recovery, and progress visibility.
- **G. Cross-feature integration:** Public contract calls, event/projection consumers, degraded dependency behaviour, and cycle avoidance.
- **H. Legal & jurisdictional requirements (where applicable):** Jurisdiction neutrality ([`D-60`](../architecture/decisions.md#d-60--jurisdiction-neutral-core-legal-features-with-pack-supplied-legal-rules)), pack/adapter rules, legal-source provenance/integrity/approval separation ([`D-59`](../architecture/decisions.md#d-59--source-integrity-and-legal-approval-principles-for-legal-content)), effective dates, citations, and stale/conflicting law handling.
- **I. User experience & frontend boundaries (where applicable):** User journeys, navigation/Context Workspace scope, agent/generative UI interaction, UI states, accessibility, and feature-owned UI vs. shell boundaries (respecting §7 milestone maturity).
- **J. Security & trust:** Identity, capability/scope isolation, path safety, external trust grants, secrets, and agent escalation threats.
- **K. Verification strategy:** Domain invariants, contract parity, integration, persistence/migration, security negative paths, runtime recovery, and UI/accessibility/E2E acceptance criteria.

**Stage A Output:** A concise assessment recorded in the FM working draft or approved review location (**not** a permanent extra file per FM) covering: boundaries, domain/lifecycle, ownership/authority/delegation, integration contracts, open architecture questions, relevant operational/security/legal/UI requirements, verification strategy, **recommended specification depth (§4)** with justification, and blockers.

### 3.2 Stage B — Specification Authoring

Proceed to Stage B **only after** Stage A is reviewed and blocking architecture or domain decisions are resolved. Author `docs/specs/FM-XX.Y.md` as an implementable contract:

- Reference canonical architecture sections and cited decisions (`decisions.md`) rather than repeating them; restate only the binding rules needed locally for implementation.
- Omit non-applicable optional detail and mark non-applicable surfaces/UI explicitly; preserve all `check:docs` required structural headings cleanly (§5.3).
- Separate specification from implementation planning: **do not** require a separate plan-mode approval document before coding. Agents may plan internally during execution; completion is evaluated strictly against spec acceptance criteria and verification gates.

---

## 4. Risk-Proportional Specification Depth

Depth scales **detail to risk**, not quality. Stage A must justify the chosen level:

1. **Standard:** Bounded, low-risk features using settled patterns. Covers scope, ownership, required behaviour, contracts/permissions, acceptance criteria, and verification.
2. **Detailed:** Features with meaningful domain models, persistence, integrations, permissions, or user journeys. Adds entity lifecycles, invariants, error semantics, integration failure modes, security, and operational behaviour.
3. **Critical:** Features affecting legal authority, approvals, legal-source trust, permissions, durable execution, multi-actor delegation, data integrity, or core platform boundaries. Adds threat boundaries, authority transitions, recovery/concurrency semantics, provenance, versioning, negative cases, and explicit invariants.

---

## 5. Specification Structure and Conventions

### 5.1 Naming and Lifecycle
- **Path:** `docs/specs/FM-XX.Y.md`, matching the FM ID in [`../architecture/feature-map.md`](../architecture/feature-map.md). Sub-spec sections (e.g. `FM-17.1`) live inside the parent file.
- **Authoring order:** Author only when the item is next to implement; pre-generating later specs causes drift.
- **Self-contained boundaries:** Link to other FM IDs rather than specifying their implementation. Every capability has one owner and one handler.
- **Tool-independence:** Describe Maverick's architecture, contracts, and behaviour—not coding-agent tool mechanics.

### 5.2 Header Metadata
Every specification starts with:
- Title: `# FM-XX.Y — <Name>`
- `**Owner:**` primary owning feature(s) and consuming features.
- `**Readiness:**` matching `feature-map.md` (`Implemented`, `Partially implemented`, `Architecture supported`, `Requires extension`, or `Architectural conflict`).
- `**Prerequisites:**` FM IDs or `None`.
- `**Baseline:**` repository commit hash and date authored against (plus implementation commit/date once implemented).
- `**Depth:**` `Standard` | `Detailed` | `Critical` (with one-line Stage A justification).
- `**Spec status:**` `Draft` | `In Review` | `Approved` | `Approved with conditions` | `Changes required` | `Blocked` | `Implemented` | `Verified` | `Partially implemented` | `Deferred`.

### 5.3 Sections and `check:docs` Compatibility
[`../../tools/check-docs.mjs`](../../tools/check-docs.mjs) enforces `# FM-XX.Y`, the required header fields (`**Owner:**`, `**Readiness:**`, `**Prerequisites:**`, `**Baseline:**`), and every heading marked **`[checked]`** below:

1. **Purpose** — Problem statement, scope, and observable outcomes.
2. **Dune Boundary and Ownership** `[checked]` — Owned state/behaviour, consumed contracts, non-movable boundaries, and integration points.
3. **Decision IDs and Canonical Sections** `[checked]` — Canonical links to [`../architecture/decisions.md`](../architecture/decisions.md) and [`../architecture/architecture.md`](../architecture/architecture.md), plus concise local restatement of binding rules.
4. **Current Baseline and Required Behaviour** — Observed baseline (files/behaviour) and concrete requirements, lifecycles, invariants, error handling, edge cases, and failure/recovery semantics scaled to the chosen depth. *(May be split into `Current Baseline` and `Required Behaviour`.)*
5. **Contracts, Permissions, and State** `[checked]` — Capability/contract names, DTO ownership, explicit Ownership/Authority/Delegation rules (`D-64`, `D-65`), and durable state/migration ownership.
6. **Surfaces** `[checked]` — Affected CLI, MCP, agent, and Desktop UI surfaces, including denial paths.
7. **UI/UX** — Required for every applicable subsequent FM (§7.2); backend-only FMs explicitly state `Not Applicable` with justification. *(May appear as its own `##` section or clearly under `Surfaces`.)*
8. **Files to Inspect and Change** `[checked]` — Verified repository paths; mark unverified areas as requiring investigation rather than prescribing unverified paths.
9. **Tests and Verification** `[checked]` — Scope-appropriate verification requirements and commands (§8).
10. **Out of Scope** `[checked]` — Explicit exclusions.
11. **Implementation Sequence** `[checked]` — Ordered, executable implementation steps replacing any separate plan-mode document (preparatory checks, feature tasks, dependencies, contracts/migrations, surfaces, tests, verification, status update).
12. **Definition of Done** `[checked]` — Measurable completion, verification, status, and handoff criteria (§9).

Include optional sections such as **Resolved Ambiguities**, **Open Questions**, or **Review Record** (§6) where needed; omit boilerplate that does not apply.

---

## 6. Mandatory Adversarial Specification Review

Before any FM spec is marked ready for implementation, a separate adversarial review must challenge it across all applicable dimensions:

1. **Domain correctness & invariants** — Entities, lifecycles, state transitions, and edge cases hold.
2. **Single-writer feature ownership** — No shared-table writes or competing authorities.
3. **Ownership / Authority / Delegation (`D-64`, `D-65`)** — No `ownerOnly` shortcuts; host-resolved grants only.
4. **Canonical architecture & decision compliance** — No silent overrides or unapproved deviations.
5. **Zero duplication** — Reuses existing services, entities, registries, and shared primitives.
6. **Cross-feature integration & failure semantics** — Explicit public contracts, degraded modes, no cycles.
7. **Runtime, workflow, job, cancellation & recovery soundness** — Persisted state, budgets, restart reconciliation.
8. **Persistence, versioning, provenance, transactions & migrations** — Atomic writes, forward migrations, hash/provenance integrity.
9. **Security, isolation & secrets** — Scope isolation, path containment, fail-closed checks, no agent escalation.
10. **Legal/jurisdictional neutrality & traceability** — Pack-supplied rules (`D-60`), Source/Integrity/Legal Approval separation (`D-59`).
11. **UI/UX journeys, states, shell boundaries & milestone alignment** — Conforms to §7 and [`§24`](../architecture/architecture.md#24-desktop-frontend-architecture-and-ui-delivery).
12. **Objectively testable acceptance criteria & verification** — Concrete checks for every requirement and negative path.
13. **Stack feasibility** — Compatible with `Effect` v4, `Pi` 1.7.0, `SQLite`, `Electron`, and `React`.
14. **Scope discipline** — No unrequested redesign or scope creep.

**Explicit Review Outcomes:**
- **Approved** — Ready for implementation.
- **Approved with non-blocking conditions** — Ready for implementation; conditions must be satisfied before completion.
- **Changes required** — Spec must be revised and re-reviewed before implementation.
- **Blocked** — Cannot proceed until an architecture, decision, or upstream dependency issue is resolved.

Record material review findings, outcome, and resolutions directly in a **Review Record** section inside the spec (do not create per-FM review files).

---

## 7. Mandatory UI/UX Governance and Milestone Maturity

UI delivery follows [`../architecture/architecture.md#24-desktop-frontend-architecture-and-ui-delivery`](../architecture/architecture.md#24-desktop-frontend-architecture-and-ui-delivery) and [`D-66`](../architecture/decisions.md#d-66--desktop-frontend-boundaries-feature-ui-ownership-and-ui-delivery-milestones).

### 7.1 Milestone-Proportional UI/UX Expectations

| Milestone | UI/UX Scope & Rule |
|---|---|
| **Architecture & Governance baseline** | Frontend technical boundaries, feature UI ownership, and UI/UX governance established; no full shared UI foundation yet. |
| **Pre-FM-11 Backend Foundations** (`FM-03.0`–`FM-08.0` and backend FMs) | Define functional user tasks/requirements and build minimal usable UI **only** if needed for operation or verification. Do not build final visual layouts or block backend FMs on final UX design. |
| **Pre-FM-11 UX Design & Validation Gates** (reconciled with `FM-09.0` / `FM-10.0`) | Produce product-wide UX specification (information architecture, journeys, wireframes, interactive prototypes, state/accessibility specs) validated against legal/procedural workflows. Route any backend contract gaps through normal spec/decision channels. |
| **Shared UI Foundation (`FM-11.0`)** | Build shared design system, generic primitives, shell, Global Nav, Agent Workspace foundation, unified Context Workspace (global + matter-scoped tab manager), Matter Context Selector, Focused Work Mode, and accessibility/UI test foundations—proven via `FM-11.0` Review Inbox (or decision-designated equivalent). |
| **FM-11.0 Onward** | Every applicable FM implements its own feature UI/UX alongside its backend using the shared foundation. There is no separate post-backend UI-only phase. |

### 7.2 Mandatory UI/UX Section for Every Applicable FM

Every applicable subsequent FM specification must include a **UI/UX** section (backend-only/internal FMs explicitly mark UI **Not Applicable** with justification) covering relevant items:

- **A. UI Applicability** — User-facing vs. backend-only/internal (with justification).
- **B. User Journeys** — Functional tasks/outcomes (pre-UX-design) or full UX-aligned journeys (from UX milestone onward).
- **C. Navigation & Workspace Contributions** — Global Nav item, global Context Workspace view, matter-scoped tab, editor/browser contribution, or registered agent generative UI component.
- **D. Feature-Owned Screens & Components** — Registered through `apps/desktop/src/features/<feature>/index.ts` and the shared foundation (from `FM-11.0` onward); never centralize feature logic in the shell.
- **E. Context Workspace Integration** — Tab scope (global vs. matter-scoped `matter:{matterId}:*`), stable identity, Focused Work Mode, preserved state, and unsaved-work protection.
- **F. Agent & Generative UI Integration** — Registered feature-owned components with validated payloads; no arbitrary agent-generated React/HTML; explicit distinction between agent proposals and human approvals.
- **G. Interaction Behaviour** — Search, filters, sorting, selection, editing, forms, confirmations, bulk actions, and keyboard shortcuts.
- **H. UI States** — Loading, empty, success, error, disabled, permission-denied, unsaved/dirty, and processing states.
- **I. Accessibility** — Keyboard navigation, focus management, semantic controls, labels, and accessible error announcements.
- **J. Verification & Completion Tracking** — Once UI implementation is in scope, user-facing FMs track three distinct completion states:
  1. **Backend implementation**
  2. **UI implementation**
  3. **Product acceptance** (component, interaction, and Electron E2E verification; a passing build or backend-only test does **not** mark a user-facing FM complete once UI is in scope).

---

## 8. Mandatory Verification

Each spec must define scope-appropriate checks rather than copying a generic catalogue:

- **A. Functional & Domain:** Acceptance criteria, invariants, lifecycles, error handling, edge cases, persistence, and restart recovery.
- **B. Architectural:** Single-writer ownership, module boundaries, dependency direction, contract parity, and compliance with cited decisions.
- **C. Integration:** Affected surfaces (CLI, MCP, agent, daemon/runtime, SQLite, cross-feature contracts) and regression risks.
- **D. Security & Legal Trust:** Authentication, `D-64`/`D-65` authorization and denial paths, scope isolation, path safety, secrets, audit/provenance, and `D-59` legal-source trust separation.
- **E. Quality & UI/UX:** Typecheck, lint, unit/integration/contract/migration tests, `npm run check`, `npm run check:docs`, plus component, accessibility, and Electron `npm run test:e2e` checks when UI is in scope.

**Failed verification:** Investigate root cause (implementation, test infra, environment, or spec), fix, re-run affected checks, and record any unresolved failure explicitly. Never silently skip failed checks or mark unverified requirements as verified.

---

## 9. Completion, Status Reporting, and Implementation Handoff

An FM item is **not** complete merely because code compiles or backend tests pass.

### 9.1 Completion Requirements
- Approved scope implemented (both backend and UI where UI is in scope).
- Architectural invariants and cited decisions satisfied; any deviations approved via [`../architecture/exceptions.md`](../architecture/exceptions.md).
- Required verification executed with concrete evidence; failures resolved or explicitly accounted for.
- Spec header updated (`**Spec status:**` and implementation commit/date in `**Baseline:**`). When map-level readiness or status changes, update [`../architecture/feature-map.source.json`](../architecture/feature-map.source.json) and regenerate [`../architecture/feature-map.md`](../architecture/feature-map.md) and [`../architecture/feature-map.json`](../architecture/feature-map.json) via `npm run generate:capabilities`.

### 9.2 Implementation Handoff Report
Every implementation handoff (in the task completion summary—never a separate duplicate status file) must report:
1. **Implemented behaviour** — What was built and where.
2. **Satisfied acceptance criteria** — Mapped against spec requirements (including UI/UX completion state: Backend, UI, Product acceptance).
3. **Commands and tests actually run** — Exact commands, pass/fail counts, and skipped checks with reasons.
4. **Incomplete or unverified items** — Any remaining work or unverified requirements.
5. **Spec deviations** — Any divergence from the spec (and `AX-` ID if an architecture exception was required).
6. **Newly discovered architecture issues** — Any newly surfaced boundary, contract, or decision gaps requiring follow-up.

### 9.3 Status Classifications
- **Implemented:** Code exists, pending full verification.
- **Verified:** Implemented and confirmed via executed verification checks with evidence.
- **Partially implemented:** Some required behaviour or surfaces (e.g., backend without required UI) are complete while others remain.
- **Blocked:** Cannot proceed or verify due to an unresolved dependency, conflict, or environment block.
- **Deferred:** Explicitly postponed out of current scope with traceability.
- **Not applicable:** Does not apply to this FM item's scope.
