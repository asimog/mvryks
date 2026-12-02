# Architecture Documentation Index

**Status:** Canonical Phase D documentation.  
**Date:** 2026-12-03.

## Current canonical documents

Read in this order:

1. **`phase-d-canonical-architecture.md`** — the target architecture blueprint: core/feature/adapter ownership, contracts, legal knowledge, agents, workflows, memory, documents, security, enforcement.
2. **`phase-d-decision-register.md`** — the full reasoning record for every accepted decision (`D-01`–`D-57`): alternatives, trade-offs, evidence, consequences, reopen conditions.
3. **`phase-d-sequential-feature-map.md`** — the spec-ready ordered roadmap (`FM-00.1`–`FM-28.0`), with readiness, prerequisites, owners, contracts, state, surfaces, verification, and Harvey signals.
4. **`architecture-exceptions.md`** - the only valid mechanism for a controlled deviation from an invariant/decision.
5. **`phase-d-exploration-report.md`** - the Phase D reasoning/evidence report: inventory, current architecture, philosophy, evidence register, scenarios A-M, simplification, Harvey benchmark, evolution plan.
6. **`docs/tech-stack.md`** - technology stack and Effect TS v4 conventions.

## Historical

- **`docs/archive/architecture/dune-phase-1-evaluation.md`** — historical Phase 1 baseline audit at commit `13b5874`. It is not current authority. Do not regenerate conclusions from it.

## Rules

- The Canonical Architecture defines the target.
- The Decision Register explains why.
- The Feature Map defines execution order.
- The Exception Register governs deviations.
- The Exploration Report preserves evidence and history.
- Only the canonical documents may drive implementation. If they conflict, the Canonical Architecture and Decision Register take precedence; record the conflict and resolve it as a decision or exception.
