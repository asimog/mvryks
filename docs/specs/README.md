# Spec Packs

**Status:** Convention. One spec pack per FM item, written when that item is next to implement.

A spec pack is the implementation input for its item. Plan Mode must be able to produce the task list from it without reading the full architecture corpus or the optional history. The implementing agent must also read every decision entry the spec cites in [`../architecture/decisions.md`](../architecture/decisions.md) before writing code.

## Naming

`docs/specs/FM-XX.Y.md`, matching the FM ID exactly. Sub-spec sections (for example `FM-17.1`) live inside the parent file.

## Required sections

1. **Title, owner, readiness, prerequisites, and baseline commit/date.**
2. **Dune boundary and feature ownership.** What this item owns, what it consumes, and which boundary must not move.
3. **Decision IDs and canonical section links.** List every decision the item was derived from. The implementing agent must read those entries in `decisions.md`. A spec that needs a rule from the architecture restates the rule locally.
4. **Capabilities/contracts, permissions, state ownership.** Exact names, owner-only/agent rules, and which feature writes which state.
5. **UI/CLI/MCP/agent exposure.** Every surface, including denial paths.
6. **Exact source files to inspect/change.** Real paths from the repository.
7. **Tests and verification.** Named tests, E2E flow, and `npm run check`.
8. **Out of scope.** What this item must not change.
9. **Plan Mode Input.** An ordered task list that Plan Mode can execute without reading the corpus.

## Rules

- **Record the baseline.** Each spec must name the commit or date it was written against. The implementing session must re-check that baseline before starting; if material files changed, update the spec first.
- The architecture owns invariants and contracts; the spec owns implementation detail.
- Do not copy whole architecture sections. Quote only the rule the implementer needs, then link.
- **The cited decisions are required reading.** Name every decision the item was derived from; before starting, the implementing agent must read those entries in [`../architecture/decisions.md`](../architecture/decisions.md). The spec still restates the rule it needs, but it does not replace the decision reasoning.
- Do not include implementation that belongs to another FM item. Link to that item's spec instead.
- Every capability named here must have one owner and one handler.
- The spec must end with a verification list that proves the boundary, not only the happy path.

## Order

Write only the next item's pack. Do not pre-generate packs for later items; they would drift before their turn. `FM-00.1` is the exemplar; validate its structure before generating any other pack.
