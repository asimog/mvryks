# Maverick — Architecture Exceptions

**Date:** 2026-12-03  
**Status:** Current. Approved deviations only.
**Purpose:** Define how Maverick may deviate from `architecture.md` without silently eroding its authority, ownership, or replaceability invariants.  
**Companion documents:**

- [`architecture.md`](architecture.md) — the only normative architecture
- [`feature-map.md`](feature-map.md) — execution order and ownership index
- [`decisions.md`](decisions.md) — accepted decision reasoning (required for the decisions a spec cites)

> **Rule:** An exception is not a preference, a shortcut, or a new pattern. It is an explicitly approved, evidence-backed deviation from a named invariant, with an owner, a scope, and an expiry or a permanent adoption decision.

---

## 1. Why Exceptions Exist

Architectural invariants are decisions made under uncertainty. A real constraint can appear later:

- an external system forces a different persistence or transport boundary;
- a regulatory requirement changes data residency or audit behavior;
- a security boundary requires process isolation not anticipated by the current runtime;
- a product capability requires a second protocol or execution model;
- a performance limit makes a single mechanism impractical.

Without a controlled process, teams either:

- violate the architecture silently, and the documentation becomes fiction; or
- refuse a legitimate requirement, and the architecture becomes dogma.

Maverick therefore allows exceptions, but makes them **rare, explicit, owner-approved, and auditable**.

---

## 2. What Is an Exception?

An exception is an approved deviation from:

1. an invariant in `architecture.md` §2;
2. an accepted decision tagged `D-xx` in `architecture.md` §22;
3. a prohibited duplication listed in §3 below.

P-01–P-20 are stable exception-register labels mapped to the numbered invariants in `architecture.md` §2.

### What is not an exception

These are normal architecture decisions, not exceptions:

- adding a new feature under `src/features/<name>/`;
- adding a capability to an existing feature;
- adding a provider/adapter under an existing contract;
- adding a migration;
- choosing a different implementation for an existing provider contract;
- adding a test, check, or generated projection;
- replacing an adapter through owner routing;
- adding a new workflow definition, skill, or practice pack;
- adding a UI contribution through the generated registry.

If the change fits an existing owner, contract, and invariant, it is ordinary work.

---

## 3. Protected Invariants and Prohibited Duplications

The following are the default “no” list. Any proposal that adds one of these requires an exception.

| ID | Protected invariant | Prohibited without exception |
|---|---|---|
| P-01 | One application authority | A second authority process or bypass of `mvryks` capabilities |
| P-02 | One capability contract | A per-surface business implementation of an existing capability |
| P-03 | One persistence owner | A second SQLite owner, second database, or direct DB access outside the daemon |
| P-04 | One extension registry | A second registry for providers/plugins/adapters |
| P-05 | One workflow engine | A second workflow/procedure orchestration engine |
| P-06 | One agent runtime | A second agent runtime, second Pi host, or unmanaged agent loop |
| P-07 | One document byte authority | A second store of document bytes/versions/hashes |
| P-08 | Human approval authority | An agent or extension approving protected actions |
| P-09 | Original evidence immutability | Any mutation of `original_evidence` |
| P-10 | Approved/filed/legal-source byte immutability | Mutating `approved_artifact`/`filed_final` without a new hash-bound approval, or mutating registered `legal_source` bytes |
| P-11 | Scope isolation | Matter/personal/firm/legal-source data crossing scopes without explicit share |
| P-12 | Conversation is not authority | Treating chat history as authoritative matter state |
| P-13 | Legal content Source, Integrity, and Legal Approval | Legal content lacking source/integrity tracking, effective dates, or required scoped legal approval; treating ingestion/hash checks as lawyer approval |
| P-14 | No hardcoded legal taxonomy | Hardcoding a jurisdiction, court, practice area, or provider in the core |
| P-15 | One extension/provider key vocabulary | A parallel provider contract namespace |
| P-16 | Generated composition | Manual per-feature registration in shared roots where generation is required |
| P-17 | Review Inbox is a projection | Copying source records into the inbox |
| P-18 | Derived knowledge is source-bound | Facts/findings/cells without provenance |
| P-19 | No second backend/event store/ORM | PostgreSQL, microservices, event store, repository/ORM layer |
| P-20 | Local-first SQLite locality | SQLite over SMB or cloud-replicated authoritative DB |

---

## 4. Exception Classes

| Class | Meaning | Default lifetime |
|---|---|---|
| **Temporary** | Needed for a migration, pilot, or vendor constraint; expected to be removed. | Fixed expiry date; mandatory review |
| **Conditional** | Valid only under a named condition (e.g., offline deployment, specific court integration). | Reviewed when condition changes |
| **Permanent** | The owner decides the exception is the new architecture. | Must update the decision record and `architecture.md`; exception closes as “adopted” |

Permanent exceptions are not “exceptions” after adoption; they become decisions. The exception record remains as history.

---

## 5. Required Fields for Every Exception

Every exception entry must contain:

1. **ID** — `AX-0001`, sequential.
2. **Title**
3. **Status** — Proposed / Approved / Rejected / Expired / Superseded / Adopted.
4. **Class** — Temporary / Conditional / Permanent.
5. **Invariant(s) affected** — e.g., P-04, D-06.
6. **Decision(s) affected** — e.g., D-06, D-27.
7. **Proposal** — exactly what is being added/changed.
8. **Problem** — the concrete requirement or constraint.
9. **Why existing mechanisms are insufficient** — evidence, not preference.
10. **Alternatives considered** — at least two; include “reuse/extend existing mechanism.”
11. **Trade-offs** — complexity, security, performance, migration, operational burden.
12. **Blast radius** — modules, contracts, data, surfaces, agents, checks.
13. **Migration plan** — how existing behavior/data is preserved.
14. **Rollback plan**
15. **Owner approval** — human owner name and date.
16. **Expiry/review date** — required for Temporary/Conditional.
17. **Checks/tests changed** — which static/runtime gates enforce the exception.
18. **Decision-register update** — link if the exception changes a decision.
19. **Architecture update** — link if permanent.

An exception missing any required field is **not approved**.

---

## 6. Approval Authority

- Only a **human workspace owner** may approve an architecture exception.
- Agents, staff, extensions, and coding agents may propose; they may not approve.
- The approving owner must record:
  - why the exception is necessary;
  - why alternatives are insufficient;
  - the accepted trade-off;
  - the expiry/review date.
- If the owner is unavailable, the exception remains **Proposed**; work may not depend on it.

---

## 7. Process

1. **Propose**
   - Create an `AX-` entry in this register with all required fields.
   - Link the affected decision/invariant and the failing requirement.
   - Do not implement until approved.

2. **Review**
   - Verify the problem with repository evidence.
   - Verify that existing mechanisms cannot solve it.
   - Check blast radius and migration.
   - Check whether the proposal is actually a normal feature/contract change.

3. **Decide**
   - Owner sets `Approved`, `Rejected`, or `Superseded`.
   - For approval: record owner/date/expiry.
   - For rejection: record reason; do not implement.

4. **Implement**
   - Reference the `AX-` ID in the implementation PR/commit.
   - Update the relevant check/test in the same change.
   - Do not broaden the exception beyond its approved scope.

5. **Verify**
   - Run `npm run check`.
   - Run the relevant E2E/security tests.
   - Confirm the exception did not create an unapproved second authority/registry/engine.

6. **Review/close**
   - At expiry, review: remove, renew, or adopt.
   - If adopted, update the decision record and `architecture.md`; set status `Adopted`.
   - If no longer needed, remove the exception path and set `Expired`.

---

## 8. Enforcement

Minimum enforcement:

- No exception without an `AX-` entry.
- No approved exception without human owner/date/expiry (unless Permanent).
- The implementation must reference the `AX-` ID.
- The affected architectural check/test must be updated in the same change.
- `npm run check` must pass.
- No “temporary” code comment, chat approval, or undocumented deviation counts.

Recommended later:

- a lightweight `check:exceptions` script that fails if:
  - an approved Temporary/Conditional exception lacks owner/date/expiry;
  - an exception references an unknown decision;
  - an exception is referenced in code but not in the register;
  - a permanent exception has not updated the decision record.

Enforcement must not become a second architecture. It exists to keep exceptions visible.

---

## 9. How a Future Proposal Is Checked

Before accepting a proposal, answer:

1. Which invariant or decision does it affect?
2. Is this actually an exception, or a normal feature/contract change?
3. What existing mechanism was tried?
4. What is the smallest deviation?
5. What is the blast radius?
6. How is existing behavior/data preserved?
7. Who approved it, and when does it expire?
8. Which check/test proves the exception is bounded?
9. If permanent, which decision or architecture section changes?

If any answer is missing, the proposal is not ready.

---

## 10. Register

### Current approved exceptions

**None.** The current architecture has no approved exceptions.

### Proposed exceptions

**None.**

### Rejected exceptions

**None.**

### Expired/superseded exceptions

**None.**

---

## 11. Exception Entry Template

```markdown
### AX-0000 — Title

**Status:** Proposed
**Class:** Temporary | Conditional | Permanent
**Date proposed:** YYYY-MM-DD
**Proposer:** name/handle
**Invariant(s) affected:** P-XX, P-YY
**Decision(s) affected:** D-XX, D-YY
**Feature/owner:** feature/owner

#### Proposal
What exactly is being added or changed?

#### Problem
What concrete requirement/constraint cannot be met today?

#### Evidence
Repository paths, symbols, tests, runtime observations.

#### Why existing mechanisms are insufficient
What was tried? Why can the existing registry/workflow/engine/scope not solve it?

#### Alternatives considered
1. Reuse existing mechanism — pros/cons; rejected because ...
2. Extend existing mechanism — pros/cons; rejected because ...
3. Deviation — pros/cons; accepted because ...

#### Trade-offs accepted
Complexity, security, performance, migration, operational burden.

#### Blast radius
Modules, contracts, data, surfaces, agents, checks.

#### Migration plan
How existing behavior/data is preserved.

#### Rollback plan
How to remove the exception safely.

#### Approval
Owner: name
Date: YYYY-MM-DD
Expiry/review: YYYY-MM-DD (required for Temporary/Conditional)

#### Checks/tests changed
- `check:...`
- test file/path

#### Decision-register update
Link if permanent/adopted.

#### Architecture update
Link if permanent/adopted.
```

---

## 12. Reconciliation Review — Effect and Dune Audits

A reconciliation review covered the read-only Effect audit and the Dune ownership audit.

**Result:** no architecture exceptions are required.

The findings were handled as normal decision refinements recorded in `decisions.md` under `D-46`–`D-57`:

- feature-specific handler requirements (`D-46`);
- feature-owned DTOs (`D-47`);
- output-schema enforcement/labelling (`D-48`);
- contact identity owner (`D-49`);
- user identity owner (`D-50`);
- taxonomy owner and extension seed path (`D-51`);
- extension-record owner (`D-52`);
- context/profile ownership (`D-53`);
- explicit read-only projections (`D-54`);
- Effect client-adapter boundary (`D-55`);
- feature-platform completion and archived baseline (`D-56`);
- targeted central-file reduction (`D-57`).

None of these adds a second authority, registry, workflow engine, agent runtime, SQLite owner, document byte authority, or hardcoded legal taxonomy. Therefore:

- **Approved exceptions:** none.
- **Proposed exceptions:** none.
- **Rejected exceptions:** none.
- **Expired/superseded exceptions:** none.

If a future implementation of any decision requires one of the protected duplications in §3, it must reopen this register and obtain owner approval before implementation.

## 13. Relationship to the Decision Record and the Architecture

- `decisions.md` records **normal accepted decisions**.
- `exceptions.md` records **approved deviations** from those decisions or invariants.
- An exception may temporarily override a decision; it does not silently rewrite it.
- A permanent exception must update the decision record and `architecture.md`, then close as `Adopted`.
- An exception without a decision link is invalid.

---

## 14. Owner Review Checklist

Before approving any exception, the owner should confirm:

- [ ] The problem is real and evidenced.
- [ ] Existing mechanisms were genuinely attempted.
- [ ] The deviation is the smallest possible.
- [ ] Authority/approval/audit are not bypassed.
- [ ] Scope isolation is preserved.
- [ ] Document/evidence immutability is preserved.
- [ ] A single writer/owner still exists.
- [ ] Migration and rollback are defined.
- [ ] Checks/tests enforce the boundary.
- [ ] Expiry/review is set unless permanent.
- [ ] The decision record and `architecture.md` are updated if permanent.
