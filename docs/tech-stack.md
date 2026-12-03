# Technology Stack

**Status:** Current reference. Architecture, ownership, and enforcement are governed by [`architecture.md`](architecture/architecture.md); this file records technology choices only.

## Runtime and language

- **Language:** TypeScript 7, checked with `@effect/tsgo`.
- **Runtime:** Node.js >= 22.19.
- **Linting:** `oxlint` with the repository plugin `tools/oxlint-mvryks-plugin.mjs`.
- **Database:** local SQLite via `node:sqlite` and `@effect/sql-sqlite-node`; forward migrations under `src/db/migrations/`.
- **Application layer:** Effect TS v4 (`effect`, `@effect/platform-node`, `@effect/sql-sqlite-node`) in the long-lived daemon.
- **Transport:** typed `HttpApi` + SSE; JSON wire payloads; no Effect type crosses the wire.
- **Interfaces:** single `mvryks` CLI, MCP, and Electron + React desktop.
- **Agent runtime:** Pi 1.7.0 SDK in `packages/maverick/` and `packages/maverick-runtime/`; OS-isolated assignment workers; no Codex App Server/CLI.
- **Desktop:** React, Tailwind CSS v4, Radix UI, `react-resizable-panels`, `pdfjs-dist`, `@mvryks/client-framework`.
- **Documents:** ordinary local folders/SMB shares; pure-JS extraction; read-only viewers; Euro-Office 9.3.8 for DOCX/XLSX/PDF edit sessions; plain-text editing.
- **Effect is an implementation detail, never the architecture.** Domain ownership, boundaries, and contracts are defined by [`architecture.md`](architecture/architecture.md). The Dune enforcement rules (process isolation, `useEffect` ban, comment ban, imperative-timer ban, co-located features, `shared/` purity) are defined in [§18](architecture/architecture.md#18-dune-enforcement).

## Effect TS v4 conventions

- Model services with `Context.Service` and construct them in `Layer`s.
- Keep service signatures free of leaked requirements: `Effect<A, E, never>`.
- Write sequential workflows with `Effect.gen`; wrap named operations in `Effect.fn` for tracing.
- Validate external inputs/outputs with `Schema`; model domain failures with `Schema.TaggedError`; never use untyped throws or swallowed errors.
- Wrap multi-step database writes and audit appends in `SqlClient.withTransaction`.
- Use `NodeRuntime.runMain` at process entrypoints for graceful cleanup and interruption.
- Use Effect only where it adds real value: services, boundaries, typed errors, DI, transactions, resource lifecycles. Do not wrap trivial pure functions.
- Use cancellation/resource management only where the resource outlives a call; do not advertise cancellation nothing honours.
- Handler requirements and feature DTO ownership follow [`architecture.md`](architecture/architecture.md) §6.4 and §7.1; `AppServices` is composition-root only.
- The wire/renderer boundary is [`architecture.md`](architecture/architecture.md) §4.5; no Effect type crosses it.

## Reference source trees

Read these, never guess APIs, and never edit them for product code:

- `repos/effect/` — Effect v4 source.
- `repos/pi/` — Pi v1.7.0 source.
