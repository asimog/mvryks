# FM Specification Conventions

**Status:** Normative specification workflow. One self-contained spec pack per FM item, authored when that item is next to implement.

> **Core rule:** The FM specification contains the implementation requirements, verification criteria, and implementation sequence. Agents implement directly against it. Verification is mandatory and evidence-based. There is no separate Plan Mode stage or second implementation plan.

---

## 1. Documentation Authority Model

Maverick distinguishes four documentation responsibilities. Each has a distinct role and must not encroach on the others:

| Document | Responsibility | Authority & Limits |
|---|---|---|
| **Architecture** ([`../architecture/architecture.md`](../architecture/architecture.md)) | Defines system structure, architectural invariants, feature boundaries and ownership, contracts and dependency rules, and enduring principles. | **Normative authority.** An FM specification must conform to the architecture unless an explicit architecture amendment or approved exception ([`../architecture/exceptions.md`](../architecture/exceptions.md)) exists. |
| **Decisions** ([`../architecture/decisions.md`](../architecture/decisions.md)) | Explains why decisions were made, alternatives considered and rejected, trade-offs, consequences, and reopen conditions. | Accepted decisions remain binding through their adoption into the architecture. Superseded decisions are historical and must not be treated as current requirements. Decision records must not become a competing architectural authority. |
| **FM Specifications** (`docs/specs/FM-XX.Y.md`) | Translates architectural requirements and applicable decisions into concrete, implementation-ready work for one FM item. | **Authoritative implementation specification** for its FM item. Sufficiently complete to support direct implementation without a separate planning stage. |
| **Implementation Status & Reports** | Records what actually happened: implemented functionality, verification results, deviations, outstanding work, known limitations, and completion status. | Descriptive only. Must not silently modify architectural decisions or approved specification requirements. Execution order and map-level status live in [`../architecture/feature-map.md`](../architecture/feature-map.md) and [`../architecture/feature-map.json`](../architecture/feature-map.json). |

---

## 2. Mandatory Architecture and Decision Reading

### 2.1 For Specification Authors

Reading the architecture and applicable decisions is a prerequisite for authoring an FM specification. Before writing a specification:

1. Read the relevant architecture documentation ([`../architecture/architecture.md`](../architecture/architecture.md), [`../architecture/feature-map.md`](../architecture/feature-map.md), [`../architecture/exceptions.md`](../architecture/exceptions.md), [`../tech-stack.md`](../tech-stack.md)).
2. Examine [`../architecture/decisions.md`](../architecture/decisions.md) to identify applicable decisions. For substantial architectural changes, cross-feature work, or changes affecting shared contracts, examine the full decision corpus rather than relying solely on keyword searches.
3. Read the complete text of every relevant decision, including its reasoning, alternatives, trade-offs, and `Reopen only if` conditions.
4. Check whether each candidate decision remains `Accepted`, has been `Superseded`, or has been amended.
5. Identify architectural constraints, ownership boundaries, and dependencies affecting the FM item.
6. Identify conflicts, unresolved ambiguities, and required approvals before authoring implementation tasks.

When citing decisions in the specification:
- Cite applicable Decision IDs with canonical links to [`../architecture/decisions.md`](../architecture/decisions.md) (e.g., `[D-20](../architecture/decisions.md#d-20-what-constitutes-a-capability)`).
- Restate the relevant binding requirements locally in the specification so the implementing agent has sufficient context.
- Do not copy entire decision records or whole architecture sections into specifications.
- Do not treat every historical or unrelated decision as applicable.

### 2.2 For Implementing Agents

Reading the specification does not replace reading its referenced decisions. Before writing code:

1. Re-check the specification's recorded baseline commit/date against the current repository; if material files have drifted, update the specification first.
2. Read the complete entry in [`../architecture/decisions.md`](../architecture/decisions.md) for every accepted decision cited by the specification and understand the constraints it establishes.
3. Implement directly against the specification without generating a separate persistent implementation plan or invoking a separate Plan Mode stage.

An implementing agent must **not** silently:
- Override accepted decisions.
- Reinterpret architectural invariants.
- Introduce competing feature ownership or cross-boundary shortcuts.
- Change established contracts or schemas outside the approved specification.
- Expand scope beyond the approved specification.

If a conflict between the specification, repository state, architecture, or an accepted decision is discovered, stop and resolve it explicitly before proceeding. Any proposed change to an accepted decision or invariant must follow the decision amendment or [`../architecture/exceptions.md`](../architecture/exceptions.md) process.

---

## 3. Specification Structure and Conventions

### 3.1 Naming and Lifecycle

- **Path:** `docs/specs/FM-XX.Y.md`, matching the FM ID in [`../architecture/feature-map.md`](../architecture/feature-map.md) exactly. Sub-spec sections (for example `FM-17.1`) live inside the parent file.
- **Authoring order:** Write only the next item's specification when it is next to implement. Do not pre-generate specifications for later items, as they drift against the codebase.
- **Self-contained boundaries:** Do not include implementation that belongs to another FM item; link to that item's specification or FM ID instead. Every capability must have one owner and one handler.
- **Tool-independence:** Describe Maverick's architecture, contracts, and behaviour—not the conventions or limitations of a particular coding-agent interface, planning mode, or framework.

### 3.2 Header Metadata

Every specification starts with:
- Title: `# FM-XX.Y — <Name>`
- `**Owner:**` primary owning feature(s) and any consuming features.
- `**Readiness:**` matching [`../architecture/feature-map.md`](../architecture/feature-map.md) (`Implemented`, `Partially implemented`, `Architecture supported`, `Requires extension`, or `Architectural conflict`).
- `**Prerequisites:**` FM IDs or `None`.
- `**Baseline:**` repository commit hash and date authored against (plus implementation commit/date once implemented).
- `**Spec status:**` `Draft` | `Reviewed` | `Implemented` | `Verified` | `Partially implemented` | `Blocked` | `Deferred`.

### 3.3 Required Sections

`npm run check:docs` ([`../../tools/check-docs.mjs`](../../tools/check-docs.mjs)) enforces the `# FM-XX.Y` title, the required header fields (`**Owner:**`, `**Readiness:**`, `**Prerequisites:**`, `**Baseline:**`), and the exact section headings marked **`[checked]`** below:

1. **Purpose** — Problem statement, scope, and intended observable outcomes.
2. **Dune Boundary and Ownership** `[checked]` — What this item owns, what it consumes, which boundaries must not move, and affected features/integration points. Each feature retains responsibility for its own behaviour and state.
3. **Decision IDs and Canonical Sections** `[checked]` — Applicable Decision IDs with canonical links to [`../architecture/decisions.md`](../architecture/decisions.md), canonical section links to [`../architecture/architecture.md`](../architecture/architecture.md), and local restatements of the binding rules needed for implementation.
4. **Current Baseline** — Observed repository baseline (`Commit`/files/current behaviour).
5. **Required Behaviour** — Concrete requirements, expected behaviour, error handling, edge cases, and state transitions. *(Items 4 and 5 may be combined as `Current Baseline and Required Behaviour` when concise.)*
6. **Contracts, Permissions, and State** `[checked]` — Exact capability/contract names, schemas/DTO ownership, Ownership/Authority/Delegation permission rules (`D-64`, avoiding `owner-only` as a general convention), and which feature writes which durable state.
7. **Surfaces** `[checked]` — Desktop UI, CLI, MCP, and agent exposure, including denial paths. Cover only surfaces affected by the FM item.
8. **Files to Inspect and Change** `[checked]` — Verified repository paths from inspection. Explicitly mark uncertain implementation details as requiring investigation rather than prescribing unverified file paths.
9. **Tests and Verification** `[checked]` — Concrete, scope-appropriate verification requirements and commands (see §6).
10. **Out of Scope** `[checked]` — Explicit exclusions.
11. **Implementation Sequence** `[checked]` — Ordered, practical implementation steps (see §4).
12. **Definition of Done** `[checked]` — Measurable completion, verification, status, and reporting criteria (see §7).

Optional sections (such as **Resolved Ambiguities** or **Open Questions**) may be included when needed to record design resolutions or matters requiring investigation.

---

## 4. Implementation Sequence

The `Implementation Sequence` section replaces any external planning stage or `Plan Mode Input`. It belongs inside the FM specification—never in a separate planning document.

It must provide an ordered, practical sequence concrete enough for direct execution without reconstructing the architecture or inventing missing requirements. Include, where applicable:

1. Preparatory work, baseline checks, and prerequisites.
2. Feature-level implementation tasks.
3. Dependencies and required ordering.
4. Existing features and boundaries affected.
5. Relevant source files and modules to inspect or change.
6. Contracts, schemas, migrations, and generated artifacts.
7. UI, CLI, MCP, and agent integration.
8. Tests associated with individual tasks.
9. Integration and regression testing.
10. Final verification, status update, and completion report.

**Avoid false precision:** Do not prescribe exact file paths or symbols when repository inspection has not established them. Distinguish resolved decisions from items that require investigation during implementation.

Coding agents may reason or plan internally while executing, but Maverick's specification workflow does not require any external planning tool, mode, or duplicate plan artifact.

---

## 5. Mandatory Specification Review

Before implementation begins, the specification must be reviewed for completeness and consistency. Resolve material ambiguities before coding—never leave major architectural decisions for the implementing agent to invent.

Confirm all of the following:

- [ ] The problem and intended outcome are clear.
- [ ] Scope and explicit exclusions are defined.
- [ ] Architecture ([`../architecture/architecture.md`](../architecture/architecture.md)) and applicable decisions ([`../architecture/decisions.md`](../architecture/decisions.md)) are cited and respected.
- [ ] Feature ownership is unambiguous; each feature retains responsibility for its own behaviour and state.
- [ ] Cross-feature interactions use defined public contracts.
- [ ] Required permissions, actor restrictions, and security boundaries are specified.
- [ ] Relevant interfaces and consumers (UI, CLI, MCP, agent, daemon) are identified.
- [ ] Affected repository areas have been inspected; unverified areas are marked for investigation.
- [ ] Dependencies and the `Implementation Sequence` are coherent.
- [ ] Tests and verification requirements are defined for the actual scope.
- [ ] Acceptance criteria are observable and testable.
- [ ] The Definition of Done is measurable.

---

## 6. Mandatory Verification

Verification is a required part of every FM item, not an informal final check. Each specification must define the checks appropriate to its actual scope rather than copying a generic test catalogue.

### 6.1 Verification Categories

Cover each category where applicable to the FM item:

- **A. Functional verification:** Required functionality, acceptance criteria, expected behaviour, error handling, edge cases, state transitions, persistence, and recovery.
- **B. Architectural verification:** Feature ownership, write authority and state ownership, module boundaries, dependency direction, contract compliance, absence of unintended cross-feature dependencies, and compliance with applicable architectural decisions.
- **C. Integration verification:** Only interfaces affected by the FM—Desktop UI, CLI, MCP, agent interfaces, daemon/runtime boundaries, database interactions, and regression risks.
- **D. Security verification:** Where relevant—authentication, authorization, permission enforcement, input validation, data isolation, path containment, token handling, audit and provenance, and fail-closed behaviour.
- **E. Quality verification:** Where relevant—type checking, linting, unit tests, integration tests, contract tests, build checks, packaging checks, migration checks, `npm run check`, and `npm run check:docs`.

### 6.2 Verification Evidence

The implementing agent must report concrete evidence:
- Exact commands executed and their actual results.
- Tests passed and tests failed.
- Checks skipped and the explicit reason for each skip.
- Requirements not verified.
- Known limitations, architectural deviations, and remaining issues.

Vague claims (e.g., "tests pass") are unacceptable without identifying what was executed. Successful compilation alone does not establish functional or architectural correctness, and a passing test suite alone does not prove all specification requirements are satisfied.

### 6.3 Failed Verification

When a check fails:
1. Investigate the failure.
2. Determine whether the root cause is implementation, test infrastructure, environment, or the specification itself.
3. Fix the underlying problem where possible.
4. Repeat the affected checks.
5. Record any unresolved failure explicitly.

Do not silently skip failed checks or mark unverified requirements as verified. If the specification proves incorrect, amend the specification explicitly to preserve traceability.

---

## 7. Completion, Definition of Done, and Status Reporting

An FM item is **not** complete merely because code has been written.

### 7.1 Completion Requirements

Completion requires all of the following:
- Approved scope implemented and required functionality delivered.
- Applicable architectural constraints satisfied and cited decisions respected.
- Feature ownership and boundaries preserved.
- Required tests executed and applicable verification completed.
- Failures resolved or explicitly accounted for.
- Any deviations documented (and approved via [`../architecture/exceptions.md`](../architecture/exceptions.md) if affecting an invariant or decision).
- Implementation status updated in the specification header (`**Spec status:**` and implementation commit/date in `**Baseline:**`). When map-level readiness or status changes, update [`../architecture/feature-map.source.json`](../architecture/feature-map.source.json) and regenerate [`../architecture/feature-map.md`](../architecture/feature-map.md) and [`../architecture/feature-map.json`](../architecture/feature-map.json) with `npm run generate:capabilities` (do not hand-edit generated files).
- Implementation report produced in the task completion output / change summary with full verification evidence (do not create a separate planning or duplicate status document).

Any requirement that cannot be verified must remain explicitly identified as **unverified**. Do not claim full completion where material requirements remain unimplemented or unverified.

### 7.2 Status Classifications

Distinguish item and requirement outcomes accurately using these classifications:
- **Implemented:** Code/changes for the requirement exist in the repository, pending full verification.
- **Verified:** Implemented and confirmed via executed verification checks with evidence.
- **Partially implemented:** Some required behaviour or surfaces are implemented, while others remain incomplete.
- **Blocked:** Cannot proceed or verify due to an unresolved dependency, conflict, missing prerequisite, or environment block.
- **Deferred:** Explicitly postponed out of current scope with traceability.
- **Not applicable:** Does not apply to this FM item's scope.
