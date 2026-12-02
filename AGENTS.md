# mvryks

`mvryks` is a local-first, agent-native legal workspace for one Lawyer (`owner`) and assigned `staff`, supporting **all legal work** (litigation, transactions, contracts, compliance, advisory, research, document review, and due diligence). **Maverick** is its capability, extension, and agent platform built on a single Pi 1.7.0 SDK runtime foundation (`packages/maverick/` and `packages/maverick-runtime/`).

## Technology direction

- **Language & runtime:** TypeScript 7 (`@effect/tsgo` LSP + strict `oxlint` with custom architectural plugin `tools/oxlint-mvryks-plugin.mjs`), Node.js (>=22.19).
- **Application layer:** Effect TS v4 (`effect`, `@effect/platform-node`, `@effect/sql-sqlite-node`) for the long-lived `mvryks` daemon (`src/service/Server.ts`), canonical capability catalogue (`src/capabilities/` + `src/features/*/contract.ts`), typed `HttpApi` + SSE transport (`src/transport/`), single public `mvryks` CLI (`src/cli/`), and MCP server (`src/mcp/`).
- **Database:** Local SQLite (`node:sqlite` via Effect SQL); forward migrations (`SqliteMigrator` in `src/db/migrations/`, currently through `0019_persistent_approval_interrupts`).
- **Agent runtime:** `packages/maverick-runtime/` embeds the **Pi 1.7.0 SDK** (`packages/maverick/`, plain Pi TypeScript—no Effect TS inside Maverick—and **no Codex App Server/CLI**), supervised by `MaverickSupervisor` over the typed HTTP/SSE Runtime Control Contract (`src/runtime/`) and isolated per assignment via `WorkerIsolationProvider`.
- **Interfaces:** Single public CLI (`mvryks`), MCP (`effect/ai` `McpServer`), and decoupled Electron + React desktop (`apps/desktop/` using `@mvryks/client-framework`, Tailwind CSS v4, Radix UI, `react-resizable-panels`, and `pdfjs-dist` in a 3-pane Always-Chat layout connecting to `mvryks` via `src/transport/Client.ts` with zero in-process SQLite).
- **Documents & files:** Ordinary local folders and SMB network shares, with 3-way separation: pure-JS extraction (`FileBrokerService`/`KnowledgeService`), lightweight read-only viewing (`viewer.engine.*`: `pdfjs-dist`, `mammoth`, `read-excel-file`, plain-text), and isolated editing (`editor.engine.*`: embedded Euro-Office 9.3.8 strictly for `.docx`/`.xlsx`/`.pdf` edit mode, plus plain-text editing).

## Canonical documentation & reference sources

**`docs/architecture/README.md` is the documentation entrypoint.**
Read the Canonical Planned Architecture and Decision Register before starting any phase or slice. The Feature Map defines execution order. The Exception Register is the only valid mechanism for a controlled deviation.

Current canonical documents:

- `docs/architecture/phase-d-canonical-architecture.md` — target architecture
- `docs/architecture/phase-d-decision-register.md` — full decision rationale (`D-01`–`D-57`)
- `docs/architecture/phase-d-sequential-feature-map.md` — ordered roadmap (`FM-00.1`–`FM-28.0`)
- `docs/architecture/architecture-exceptions.md` — controlled deviations
- `docs/architecture/phase-d-exploration-report.md` — evidence and scenario report

`docs/archive/architecture/dune-phase-1-evaluation.md` is historical only, not current authority.

- **Vendored reference source trees (read, never guess):**
  - `repos/effect/` — Effect v4 (`effect@4.1.7`) full source (`packages/effect/src`, `packages/platform/node`, `packages/sql/sqlite-node`, etc.). Inspect real implementations and patterns here rather than guessing APIs.
  - `repos/pi/` — Pi (`v1.7.0`) full source (`packages/coding-agent`, SDK, extensions, skills, `codemode`, `tool_search`, `mcp`). Read here when wiring Maverick; never edit `repos/` directly for product code.

## Architectural boundaries

- **Three-way separation (`mvryks` vs `maverick` vs assignment profiles):**
  - **`mvryks`** owns authoritative CRM & legal records, `Matter`s, `MatterType`s, `PracticeArea`s, custom fields, structured matter/firm memory, Review Table records, anchored documents, verification records, business rules, SQLite, permissions, hash-bound approvals, persistent D11 interrupts, and audit history.
  - **`maverick`** owns the Pi-SDK runtime, OS worker isolation (`WorkerIsolationProvider`), capability discovery (`LegalContextResolver`), canonical extension manifest/SDK/lifecycle, MCP integration, and policy orchestration (`ALLOW | DENY | REQUIRE_APPROVAL`).
  - **Assignment profiles** (`maverick-legal`, `maverick-creator`, `maverick-admin`, extensible) share one Pi SDK runtime and model provider credentials (`AuthStorage`/`ModelRegistry`), while running in **separate OS-isolated worker processes** with distinct workspaces, sessions, file ACLs, and permissions.
- **Feature slices & one capability contract:** Feature slices under `src/features/` (`documents`, `matters`, `review-tables`, `editor`, `verification`) and application services under `src/services/` own all legal business logic, validation, permissions, transactions, and audit history (`tools/generate-capabilities.mjs` generates CLI, MCP, catalog, and desktop channel projections). Desktop UI, Maverick workers, MCP handlers, extensions, and the single `mvryks` CLI are thin callers.
- **Actor & approval authority:** Every capability call runs under a host-created `TrustedAssignmentContext` for an identifiable human actor (`owner` or `staff`). Agents inherit the initiating user's permissions and scope, never receive implicit `owner` authority, and cannot approve protected actions or modify original evidence.
- **OS isolation & SQLite locality:** `mvryks` owns SQLite strictly locally on the `owner` machine—never open or replicate SQLite over SMB, and never grant agent workers or extensions direct SQLite access. Staff access document files over SMB and legal records over the `owner` machine's LAN HTTP/MCP service.
- **Document authority:** Euro-Office edits bytes only (for `editor.engine.*` edit sessions). `mvryks` owns file references, SHA-256 hashes, document states, versions, anchors, verification records, and hash-bound approvals.

## Effect TS v4 conventions

- Model services with `Context.Service` and construct them in `Layer`s; keep service method signatures free of leaked requirements (`Effect<A, E, never>`).
- Write sequential workflows with `Effect.gen` and wrap named operations in `Effect.fn` for tracing.
- Validate all external inputs/outputs with `Schema`; model domain failures with `Schema.TaggedError` (never untyped throws or swallowed errors).
- Wrap multi-step database writes and audit appends in explicit `SqlClient.withTransaction` scopes; use `NodeRuntime.runMain` at process entrypoints for graceful cleanup.
- Use Effect only where it adds real value (services, boundaries, errors, DI, transactions, resource lifecycles)—never wrap trivial pure functions.

## Engineering & testing rules

- Verify changes with `npm run check` (`typecheck`, `lint`, `check:arch`, `check:features`, `check:renderer`, `check:contracts`, `check:generated`, and `npm test` via `vitest` + `@effect/vitest`), and rebuild `@mvryks/maverick-runtime` and `mvryks-desktop` when runtime or UI files change.
- Test behaviour end-to-end at application service, transport, MCP, desktop renderer, or OS-worker seams rather than mocking internal details.
- Do not add dependencies, abstractions, ORMs, repositories, generic CRUD endpoints, or infrastructure (e.g., PostgreSQL, Docker, containers, VMs, distributed sync) before a concrete stage requires them.
