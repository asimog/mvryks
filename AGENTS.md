# mvryks

`mvryks` is a local-first, agent-native legal workspace for one Lawyer (`owner`) and assigned `staff`. **Maverick** is its agent harness (a source fork and rebrand of Pi 1.7.0).

## Technology direction

- **Language & runtime:** TypeScript 7 (`@effect/tsgo` LSP + strict `oxlint` with custom architectural plugin `tools/oxlint-mvryks-plugin.mjs`), Node.js (>=22.19).
- **Application layer:** Effect TS v4 (`effect`, `@effect/platform-node`, `@effect/sql-sqlite-node`) for the `mvryks` capability core, CLI, MCP server, and Desktop Main supervisor.
- **Database:** Local SQLite (`node:sqlite` via Effect SQL); simple migrations (`SqliteMigrator`).
- **Agent harness:** Maverick (`packages/maverick/`, forked Pi 1.7.0 CLI/harness in plain Pi TypeScript—no Effect TS inside Maverick—connected via RPC, `.maverick/mcp.json`, skills, and extensions).
- **Interfaces:** CLI-first (`effect/cli`), MCP (`effect/ai` `McpServer`), and Electron + React desktop (`apps/desktop/`).
- **Documents & files:** Ordinary local folders and SMB network shares; embedded Euro-Office 9.3.8 (reduced local build).

## Canonical documentation & reference sources

- [Architecture](docs/architecture.md) — stable product, domain, service, Maverick, storage, and interface decisions.
- [Implementation index](docs/implementation/README.md) — vertical-slice build order and specifications.
- **Vendored reference source trees (read, never guess):**
  - `repos/effect/` — Effect v4 (`effect@4.1.7`) full source (`packages/effect/src`, `packages/platform/node`, `packages/sql/sqlite-node`, etc.). Inspect real implementations and patterns here rather than guessing APIs.
  - `repos/pi/` — Pi (`v1.7.0`) full source (`packages/coding-agent`, RPC, MCP, extensions, skills). Read here when wiring or rebranding Maverick; never edit `repos/` directly for product code.

Do not duplicate architectural decisions across documents or create competing roadmaps.

## Architectural boundaries

- **One capability layer:** Effect TS application services own all legal business logic, validation, permissions, transactions, and audit history. Desktop UI, Maverick (Pi RPC), MCP handlers, and CLI commands are thin callers and must not duplicate business rules.
- **Pi owns agent execution; `mvryks` owns legal authority:** Use Maverick's full Pi CLI/harness (RPC, MCP, skills, extensions, sessions). Never rebuild an agent loop with the Pi SDK, never put legal rules inside Pi, and never let agents bypass application capabilities via raw shell/filesystem access.
- **Actor & approval authority:** Every capability call runs as an identifiable human actor (`owner` or `staff`). Maverick inherits the initiating user's permissions and assignments; it never receives implicit `owner` authority and cannot approve legally significant actions.
- **SQLite locality vs SMB files:** The `owner` machine owns SQLite and the shared Matter workspace folder. SQLite must stay strictly local to its owning `mvryks` process—never open or replicate SQLite over SMB. Staff access document files over SMB and legal records over the `owner` machine's LAN HTTP/MCP service.
- **Document authority:** Euro-Office edits bytes only. `mvryks` owns file references, SHA-256 hashes, versions, and approvals.

## Effect TS v4 conventions

- Model services with `Context.Service` and construct them in `Layer`s; keep service method signatures free of leaked requirements (`Effect<A, E, never>`).
- Write sequential workflows with `Effect.gen` and wrap named operations in `Effect.fn` for tracing.
- Validate all external inputs/outputs with `Schema`; model domain failures with `Schema.TaggedError` (never untyped throws or swallowed errors).
- Wrap multi-step database writes and audit appends in explicit `SqlClient.withTransaction` scopes; use `NodeRuntime.runMain` at process entrypoints for graceful cleanup.
- Use Effect only where it adds real value (services, boundaries, errors, DI, transactions, resource lifecycles)—never wrap trivial pure functions.

## Engineering & testing rules

- Verify changes with `npm run check` (`npm run typecheck`, `npm run lint`, and `npm test` via `vitest` + `@effect/vitest`).
- Test behaviour end-to-end at application service, MCP, or RPC seams rather than mocking internal details.
- Do not add dependencies, abstractions, ORMs, repositories, generic CRUD endpoints, or infrastructure (e.g., PostgreSQL, Docker, distributed sync) before a concrete slice requires them.
