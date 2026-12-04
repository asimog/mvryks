# Documentation Restructure and Drift Report

**Date:** 2026-12-03  
**Status:** Historical snapshot of the documentation restructure. Not normative.  
**Scope:** Documentation only. No product source was modified and no FM item was implemented.

## 1. Files Changed

### Renamed and reorganized

| Before | After |
|---|---|
| `docs/architecture/phase-d-canonical-architecture.md` | `docs/architecture/architecture.md` |
| `docs/architecture/phase-d-sequential-feature-map.md` | `docs/architecture/feature-map.md` |
| `docs/architecture/architecture-exceptions.md` | `docs/architecture/exceptions.md` |
| `docs/architecture/phase-d-exploration-report.md` | `docs/architecture/history/exploration-report.md` |
| `docs/architecture/phase-d-decision-register.md` | `docs/architecture/history/decisions.md` |

### Added

| File | Purpose |
|---|---|
| `docs/architecture/feature-map.json` | Machine index for Plan Mode: sequence, name, tier, readiness, status, prerequisites, owner, contract, state, surfaces, verification, decisions, architecture sections, spec path. |
| `docs/specs/README.md` | Spec-pack convention and required sections. |
| `tools/check-docs.mjs` | Documentation drift gate. Tooling only; imports no product code. |
| `docs/architecture/history/docs-restructure-report.md` | This report. |

### Rewritten

| File | Change |
|---|---|
| `docs/architecture/README.md` | Entrypoint now points to the architecture, feature map, JSON index, exceptions, spec packs, and optional history. Removed phase labels. |
| `docs/tech-stack.md` | Kept separate; status now points to `architecture.md`; Dune enforcement link added. |
| `AGENTS.md` | Still two lines. Line 1 no longer names a phase; it points to the architecture documents. |

### Removed

The five pre-restructure architecture files no longer exist. Their content was merged into `architecture.md`, reduced to history, or replaced by links.

## 2. Source-of-Truth Reduction

| Field | Single home after the restructure |
|---|---|
| Invariants, ownership, contracts, legal model, security, enforcement | `architecture.md` |
| Sequence, tier, readiness, status, prerequisites, owner index, contract index, state index, surfaces, verification | `feature-map.md` + `feature-map.json` |
| Implementation detail | `docs/specs/FM-XX.Y.md` |
| Evidence and historical findings | `history/` |
| Technology | `docs/tech-stack.md` |
| Deviations | `exceptions.md` |

Removed duplication:

- The authority rule no longer appears in four documents; it lives in `architecture.md` §2 and is linked.
- The old Appendix A spec matrix and Appendix B owner map were removed. Each FM card is now the single source for its contract, state, owner, surfaces, and verification.
- The old Harvey coverage table and Appendix E were removed; each card carries one Harvey signal.
- The exploration report no longer repeats the microkernel, domain model, capability, workflow, document/editor, or enforcement policy. It links to the architecture and keeps evidence, inventory, defects, scenarios, simplification, benchmark, evolution, and unresolved questions.
- The decision history no longer presents itself as a required register. It is optional history; decision IDs are tags.

## 3. Checks Performed

| Check | Result |
|---|---|
| `npm run check:docs` | PASS — 35 FM cards in markdown and JSON, 57 Decision IDs, 103 architecture anchors, 1/35 spec packs (FM-00.1 authored; the rest pending by design). |
| `npm run check` | PASS — typecheck, lint, `check:arch`, `check:features`, `check:renderer`, `check:contracts` (183 capabilities, 185 CLI commands, 51 MCP tools), `check:generated` (39 artifacts), 19 test files / 101 tests. |
| `AGENTS.md` line count | 2. |
| Stale phase labels in `docs/architecture/**` | None. The archived tree under `docs/archive/**` was not modified or scanned. |
| Legacy architecture filenames | None outside this report's rename table. |
| JSON validity | `feature-map.json` parses. |
| FM ID parity | Markdown and JSON agree on all 35 IDs, names, sequence, tier, readiness, status, prerequisites, and decisions. |
| Local links | Every non-spec local link in `docs/architecture/**` and `docs/tech-stack.md` resolves; spec links are checked as pending warnings. |
| Sequence | Contiguous 1–35, no duplicates. |
| Prerequisites | Every JSON prerequisite resolves to an FM ID. |
| Decision IDs | Every card decision resolves to the architecture index and decision history. |
| Architecture section links | Every markdown and JSON link resolves to a heading. |
| Spec links | Every card points at `docs/specs/<FM>.md`; the files are not authored yet. |
| Readiness/status values | Within the five readiness labels and three status labels. |
| Product source | No product source changed. |

One intermediate `npm test` run flaked in `apps/desktop/src/features/matters/MatterWorkspace.test.tsx` (the `PDF` button was not found); the file passed in isolation and the next full `npm run check` passed 101/101. No product code changed.

### Spec canary evaluation — FM-00.1

`docs/specs/FM-00.1.md` is self-contained enough to implement without reading the architecture corpus: it names the current defective paths, the exact target behavior, the new capability and DTOs, every file to change, the test cases, the expected generated counts, and the commands.

The evaluation found two documentation gaps, both fixed before implementation:

- the protected-edit approval operation (`document.modify_approved`) and its policy-version source were not explicit in the architecture's document/editor rules;
- the feature-map card did not name that operation.

The fixes are in `architecture.md` §14 and the `FM-00.1` public-contract line. The spec now states that the opening assignment's policy version is used, with `"v1"` for direct human calls.

Deliberate spec choices, not unresolved architecture: the legal-context proposal is an approval request plus an audit record; automatic application is out of scope; per-field provenance is audit-level in this item. Verdict: ready to implement.

## 4. Remaining Contradictions and Gaps

1. **Spec packs: 1/35.** `FM-00.1` is authored as the canary; the other 34 links target future files. This is intentional: one pack is written when the item is next to implement. `npm run check:docs` reports warnings; `npm run check:docs -- --strict-specs` will fail until every pack exists. The next session implements `FM-00.1` from its pack, then authors the next pack.
2. **The feature-map JSON is hand-maintained for now.** `architecture.md` §6.4 requires the generator to produce `feature-map.md` and `feature-map.json` from the canonical FM index. `FM-01.1` owns that generator change. Until then, `check:docs` enforces agreement between the two files.
3. **`check:docs` is not in the `npm run check` aggregate.** It was added as a standalone gate so the aggregate stays green while spec packs are pending. Add it to `check` once specs exist, or keep it as a separate docs gate.
4. **Target checks are documented but not implemented.** `check:comments`, `check:timers`, `check:feature-map`, `check:hooks`, `check:policy`, and `test:e2e` are target gates. The comment ban and imperative-timer ban are normative in `architecture.md` §18 but are not yet enforced by the current lint.
5. **`FM-27.0` depends on deferred items.** The release/CI gate is marked `target`, but its prerequisites `FM-24.0`, `FM-25.0`, and `FM-26.0` are `deferred`. This is the intended release sequencing, not a readiness claim.
6. **Sub-spec sections are not separate FM cards.** `FM-17.1`–`FM-17.3`, `FM-22.1`–`FM-22.3`, and `FM-27.1`–`FM-27.2` live inside their parent spec files. They are not separate JSON items.
7. **`Implemented` does not mean defect-free.** `FM-00.1` and `FM-00.2` are `Implemented` with authority/integrity corrections. Their cards describe the correction, not a green baseline.
8. **The archived tree still contains historical files with old names.** `docs/archive/**` is historical and not for reading; it was not renamed or scanned. This is deliberate.
9. **Dune `shared/` purity is not mechanically enforced yet.** `apps/desktop/shared` currently holds types and channel constants; `src/shared` is empty. No violation was found, but enforcement is a target check.

## 5. Unresolved Decisions

Architecture-level unresolved questions remain the six from the exploration report:

- U-01 migration numbering and cutover;
- U-02 whether collaboration includes real-time co-editing;
- U-03 firm-library per-document ACL;
- U-04 context token-budget/ranking constants;
- U-05 external research/OCR provider runtime model;
- U-06 whether `legal_authorities` remains a compatibility view.

Documentation-process decisions left open:

- when `check:docs` joins the `npm run check` aggregate;
- when the generator replaces hand-maintained `feature-map.json` (owned by `FM-01.1`);
- whether the archived tree is ever renamed (not done now; it is historical and not read).

## 6. Next Session Input

Implement `FM-00.1` from `docs/specs/FM-00.1.md`. The spec is the only implementation input. After implementation, verify the generated counts, update the snapshot tests, and run `npm run check` + `npm run check:docs`. Then author the next spec pack for the next item in sequence.

## 7. Later Change — Decision Record (2026-12-04)

The decision register moved from `docs/architecture/history/decisions.md` to `docs/architecture/decisions.md`. It is no longer optional history: an agent implementing a spec must read the entries for the decisions that spec cites. The "optional history" wording in this report describes the 2026-12-03 restructure only.
