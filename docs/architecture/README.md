# Maverick Architecture

**Status:** Current. This directory is the entrypoint for architecture, ownership, execution order, and exceptions.

## Read in this order

1. **[`architecture.md`](architecture.md)** — the only normative architecture: Dune doctrine, ownership, contracts, legal knowledge, agents, workflows, memory, documents, security, enforcement, testing, and the desktop frontend/UI delivery model (§24).
2. **[`decisions.md`](decisions.md)** — accepted decision reasoning (`D-01`–`D-67`). Required reading for the decisions a spec cites.
3. **[`feature-map.md`](feature-map.md)** — the human index: sequence, tier, readiness, prerequisites, owner, public contract, state ownership, surfaces, verification, decision tags, architecture links, spec link.
4. **[`feature-map.json`](feature-map.json)** — the generated machine index for coding agents and tooling; canonical items live in [`feature-map.source.json`](feature-map.source.json).
5. **[`exceptions.md`](exceptions.md)** — the only valid mechanism for a controlled deviation from an invariant or accepted decision.
6. **[`../tech-stack.md`](../tech-stack.md)** — technology stack and Effect TS v4 conventions.

## Spec packs

Each FM item gets one self-contained spec pack in [`../specs/`](../specs/), written when the item is next to implement. The spec pack is the authoritative implementation specification for its item: it restates the facts an implementing agent needs, defines the implementation sequence and verification requirements, and names the decisions the item was derived from. Before writing code, the implementing agent must read every decision entry the spec cites in [`decisions.md`](decisions.md). See [`../specs/README.md`](../specs/README.md).

## Optional history

- [`history/exploration-report.md`](history/exploration-report.md) — evidence, inventory, verified defects, scenarios, unresolved questions.
- [`history/docs-restructure-report.md`](history/docs-restructure-report.md) — restructure and drift snapshot.

History is not required reading and is never normative. If a spec needs a fact from history, restate it in the spec.

## Rules

- The architecture defines invariants, ownership, contracts, and enforcement.
- The decision record explains the accepted decisions; the implementing agent reads the entries its spec cites.
- The feature map defines order, readiness, prerequisites, and the ownership index.
- The spec pack defines implementation detail for one item.
- The exception register governs deviations.
- History preserves evidence only.
- Do not restate a rule in another document; link to the architecture.
- If documents conflict, the architecture wins. Record and resolve the conflict as a decision or an exception.

## Checks

- `npm run check` — typecheck, lint, architecture, features, renderer, contracts, generated artifacts, feature map, docs, tests.
- `npm run check:docs` — documentation drift: FM IDs, D IDs, filenames, section links, readiness/status values, spec links (tooling only).
- `npm run check:feature-map` — the generated feature map matches [`feature-map.source.json`](feature-map.source.json).
- `npm run test:e2e` — Electron + daemon + runtime flows (target).

Target checks (declared, not yet implemented; see [§18.7](architecture.md#187-checks)): `check:sql-owners`, `check:policy`, `check:comments`, `check:timers`, `check:hooks`.

Archived material under `docs/archive/` is historical only and is not for reading.
