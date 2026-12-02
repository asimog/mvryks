<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Phase 0 — Repository, Reference, and Architecture Audit (Stage 0)

> **Status:** Complete (Phase 2 Slices 8–10 paused while Phase 0 alignment & Stages 1–2 execute).
> **Canonical Goal:** [Maverick Mega Prompt](maverick-mega-prompt.md) | **Next:** [Stage 1 & 2 Plan](stage-1-and-2-plan.md)

This audit records verified findings from inspecting `mvryks` (`src/`, `apps/desktop/`, `packages/maverick/`, `.maverick/`, `tools/`, `tests/`), vendored sources (`repos/effect/`, `repos/pi/`), installed packages (`effect@4.1.7`, `vitest@5.1.2`, `@effect/tsgo@0.74.1`), and external references (`shengxiao20/pi-app`, `@modelcontextprotocol/server` & `ext-apps`, `@ag-ui/core`, `@copilotkit/react-core`).

Baseline check run on `master` (`4be5665`) before any edits:
- `npm run check`: **PASS** (`effect-tsgo tsc --noEmit`, `effect-tsgo oxlint --type-aware --deny-warnings` on 48 files / 0 errors, and `vitest run` 7 files / 18 tests passing).

---

## 1. Existing Architecture Map

- **Legal domain & persistence (`src/domain/`, `src/db/`)**:
  - `src/domain/ids.ts`, `src/domain/models.ts`, `src/domain/errors.ts`: Effect `Schema` definitions + 7 `Schema.TaggedError` types (`Unauthorized`, `NotFound`, `ValidationFailed`, `ShareUnavailable`, `FileConflict`, `ApprovalRequired`, `StorageError`).
  - `src/db/Sqlite.ts` & `src/db/migrations/0001..0004`: `@effect/sql-sqlite-node` (`node:sqlite`), `PRAGMA foreign_keys = ON`, `SqliteMigrator.fromRecord`, 11 tables (`workspace`, `users`, `audit_events`, `contacts`, `clients`, `matters`, `matter_assignments`, `notes`, `tasks`, `hearings`, `documents`, `document_versions`).
- **Application services (`src/services/`)**:
  - `AppLayer.ts` composes `SqlClient`, `NodeServices`, `AuditService`, `WorkspaceService`, `ActorService`, `ClientService`, `MatterService`, `NoteService`, `TaskService`, `HearingService`, `DocumentService`, `MatterContextService`, and `ConverterService`.
  - `Authorization.ts` provides `requireOwner` and `requireMatterAccess`.
  - `MaverickSupervisor.ts` exists in `src/services/` but is **not** part of `AppLayer.ts`; it is wired separately into Electron Main (`apps/desktop/electron/main.ts`) and tests (`tests/slice6-desktop-and-rpc.test.ts`).
  - `EuroOfficePlatform.ts` provides platform path resolution (`resolveEuroOfficeRoot`) and document kind helpers.
- **Interfaces**:
  - **CLI (`src/cli/bin.ts`, `src/cli/main.ts`)**: Built on `effect/cli` (`Command`, `Flag`). Each command handler constructs its own `makeAppLayer(resolveDb(opts.db))` and runs directly against SQLite.
  - **MCP (`src/mcp/bin.ts`, `src/mcp/server.ts`)**: Built on `effect/ai/McpServer` (`layerStdio`), exposing 20 tools via `MvryksToolkit`. Binds a single static `MVRYKS_ACTOR` env var (`"owner"` default) and constructs its own `makeAppLayer(dbPath)`.
  - **Desktop (`src/desktop/bridge.ts`, `apps/desktop/electron/main.ts`, `editor-host.ts`, `preload.cts`, `src/App.tsx`)**: Electron Main constructs `ManagedRuntime.make(Layer.mergeAll(appLayer, MaverickSupervisor.layer()))`, exposes 31 channels from `desktopChannels` + 5 Electron-only IPC channels (`mvryks:editor:open/save/close`, `mvryks:dialog:pickFile`, `mvryks:document:openOs`), and hosts Euro-Office over custom scheme `mvryks-eo://app/`.
  - **Maverick (`packages/maverick/`)**: Full source fork of `@earendil-works/pi-coding-agent@1.7.0` (`piConfig: { name: "maverick", configDir: ".maverick" }`, `bin: { maverick: "./dist/cli.js" }`) plus repo-local `.maverick/mcp.json`, `.maverick/extensions/` (`mvryks-context.ts`, `mvryks-guard.ts`), and `.maverick/skills/` (`matter-briefing`, `matter-intake`).

---

## 2. Actual Process Map (Current vs Target)

| Process | Current Owner & Responsibilities | Target Owner (Mega Prompt) |
|---|---|---|
| **Electron Main** (`apps/desktop/electron/main.ts`) | **Owns everything**: constructs `AppLayer` + SQLite directly, supervises Maverick via `MaverickSupervisor`, hosts `EditorHost`, handles OS dialogs. | Desktop shell only: launches or connects to long-lived `mvryks` service; relays typed transport & desktop dialogs/webview; **never** supervises Maverick or owns DB directly. |
| **`mvryks` Application Service** | **Does not exist as a long-lived process.** CLI, MCP, and Electron each instantiate `makeAppLayer` separately against SQLite. | Single long-lived Effect TS process owning SQLite, capabilities, job queue, worker supervision, `MaverickSupervisor`, typed transport, and optional MCP server. |
| **Maverick** (`packages/maverick/`) | Child process spawned per desktop session via `RpcClient` (`packages/maverick/dist/cli.js --mode rpc --no-builtin-tools`). Exposes its own `maverick` binary. | Separate Node.js TypeScript runtime embedding Pi SDK (`createAgentSession` / `AgentSessionRuntime`), exposing typed control + AG-UI SSE endpoint; **no** separate public `maverick` CLI. |
| **MCP Server** (`src/mcp/bin.ts`) | Child stdio process spawned by Maverick's `.maverick/mcp.json` (`node src/mcp/bin.ts`), opening a separate SQLite connection. | Adapter inside/connected to `mvryks` application service over standard MCP transport (stdio + Streamable HTTP), enforcing actor & permissions without duplicate logic. |
| **x2t Converter** (`ConverterService`) | Spawned per conversion inside `ConverterService` (serialized by `Semaphore(1)` inside Electron Main). | Worker/execution managed under `mvryks` application service & job coordination. |
| **React Renderer** (`apps/desktop/src/App.tsx`) | Talks to Electron Main via `window.mvryks.invoke(...)`; renders raw `JSON.stringify` Maverick RPC events. | Application path via typed transport/IPC to `mvryks`; Agent path via CopilotKit (`useAgent`) + AG-UI to Maverick. |

---

## 3. Existing Application Capability Map & Parity Matrix

Every operation currently exposed by `src/services/` mapped across **Service -> CLI (`src/cli/main.ts`) -> MCP (`src/mcp/server.ts`) -> Desktop Bridge (`src/desktop/bridge.ts`)**:

| Domain | Service Method | CLI (`mvryks ...`) | MCP Tool | Desktop Bridge (`mvryks:...`) | Gap / Duplication Finding |
|---|---|---|---|---|---|
| **Workspace** | `WorkspaceService.initWorkspace` | `workspace init` | — | `workspace:init` | OK |
| | `WorkspaceService.getWorkspace` | `workspace status` | `workspace_status` | `workspace:status` | Missing top-level `mvryks status` |
| **Actors** | `ActorService.createStaffUser` | `staff add` | — | — | Missing bridge/desktop user mgmt |
| | `ActorService.setUserActive` | `staff deactivate` | — | — | Missing `staff activate` in CLI |
| | `ActorService.listUsers` | `staff list` | — | `actor:list` | OK |
| **Clients** | `ClientService.createClient` | `client create` | `client_create` | `client:create` | OK |
| | `ClientService.getClient` | **MISSING** | **MISSING** | **MISSING** | Not exposed anywhere |
| | `ClientService.listClients` | `client list` | `client_list` | `client:list` | OK |
| **Matters** | `MatterService.openMatter` | `matter open` | `matter_open` | `matter:open` | OK |
| | `MatterService.getMatter` | **MISSING** | **MISSING** | **MISSING** | CLI lacks `matter get` |
| | `MatterService.listMatters` | `matter list` | `matter_list` | `matter:list` | OK |
| | `MatterService.assignStaff` | `matter assign` | — | `matter:assign` | OK |
| | `MatterService.unassignStaff` | **MISSING** | — | **MISSING** | Not exposed |
| | `MatterService.listAssignments` | **MISSING** | — | **MISSING** | Not exposed |
| | `MatterService.closeMatter` | `matter close` | — | **MISSING** | Not in desktop |
| | `MatterService.archiveMatter` | **MISSING** | — | **MISSING** | Not exposed |
| | `MatterService.resolveMatterFolder` | **MISSING** | — | **MISSING** | Not exposed |
| **Context** | `MatterContextService.getMatterContext` | **MISSING** | `matter_get_context` | `matter:context` | Missing from CLI |
| | `MatterContextService.summarizeMatter` | **MISSING** | `matter_summarize` | **MISSING** | Missing from CLI & desktop |
| **Notes** | `NoteService.addNote` | `note add` | `note_add` | `note:add` | OK |
| | `NoteService.listNotes` | `note list` | `note_list` | `note:list` | OK |
| **Tasks** | `TaskService.assignTask` | `task assign` | `task_assign` | `task:assign` | OK |
| | `TaskService.updateTaskStatus` | **MISSING** | `task_update_status` | `task:status` | Missing from CLI |
| | `TaskService.rescheduleTask` | **MISSING** | `task_reschedule` | `task:reschedule` | Missing from CLI |
| | `TaskService.listTasks` | **MISSING** | `task_list` | `task:list` | Missing from CLI |
| | `TaskService.getTodayQueue` | **MISSING** | **MISSING** | `today:queue` | `bridge.ts` composes `getUpcomingCalendar` + `getTodayQueue` |
| **Hearings** | `HearingService.upsertHearing` | `hearing add` (insert only) | `hearing_upsert` | `hearing:upsert` | CLI cannot update (`--id`, `--outcome`) |
| | `HearingService.recordOutcome` | **MISSING** | **MISSING** | **MISSING** | Not exposed anywhere |
| | `HearingService.listHearings` | **MISSING** | `hearing_list` | `hearing:list` | Missing from CLI |
| | `HearingService.getUpcomingCalendar` | `calendar upcoming` | `calendar_upcoming` | `today:queue` | OK |
| **Documents** | `DocumentService.registerDocument` | `document register` | `document_register` | `document:register` | `bridge.ts` duplicates template-path resolution (`lines 348-352`) |
| | `DocumentService.listDocuments` | **MISSING** | `document_list` | `document:list` | Missing from CLI |
| | `DocumentService.getDocumentHistory` | **MISSING** | `document_history` | `document:history` | Missing from CLI |
| | `DocumentService.syncDocumentFromDisk` | `document sync` | `document_sync` | `document:sync` | OK |
| | `DocumentService.resolveDocumentAbsolutePath` | **MISSING** | — | `document:resolvePath` | Missing from CLI |
| | `DocumentService.commitNewVersion` | **MISSING** | — | `document:saveBytes` | Missing from CLI |
| **Converter / Export** | `ConverterService.exportToPdf` | **MISSING** | **MISSING** | `document:exportPdf` | **Business logic lives in `bridge.ts:399-446`**, not in `DocumentService`! |
| **Audit** | `AuditService.listRecent` | **MISSING** | — | **MISSING** | Not exposed |
| **Agent / Jobs / Service** | `MaverickSupervisor.*` | **MISSING** | N/A | `maverick:*` | No `mvryks agent`, `mvryks jobs`, `mvryks capabilities`, `mvryks service` |

---

## 4. Existing CLI Coverage & Machine-Mode Audit

Inspecting `src/cli/bin.ts` and `src/cli/main.ts` reveals:
1. **Coverage**: Only 13 leaf commands exist (`workspace init/status`, `staff add/list/deactivate`, `client create/list`, `matter open/list/assign/close`, `note add/list`, `task assign`, `hearing add`, `calendar upcoming`, `document register/sync`). Over half of the implemented service methods lack CLI commands.
2. **Machine-mode gaps**:
   - Every command unconditionally calls `Console.log(JSON.stringify(result, null, 2))`—there is no `--json` vs human-readable output mode.
   - No `--input <file.json>` (or stdin JSON) support for structured inputs.
   - No structured JSON error envelope (`{ ok: false, error: { code, tag, ... } }`) on stderr/stdout when `--json` is passed.
   - Domain errors (`Unauthorized`, `NotFound`, `ValidationFailed`, `FileConflict`, etc.) bubble to `NodeRuntime.runMain`, producing generic exit code `1` instead of deterministic domain exit codes.
   - No `mvryks status`, `mvryks service ...`, `mvryks capabilities ...`, `mvryks jobs ...`, or `mvryks agent ...` commands.
3. **Process model**: Every CLI command instantiates `makeAppLayer(resolveDb(opts.db))` directly against SQLite, rather than talking to a running `mvryks` service when one is up (with standalone fallback when local).

---

## 5. Pi SDK Feature Audit & CLI vs SDK Comparison

Inspecting `packages/maverick/` (forked from `repos/pi/packages/coding-agent` v1.7.0) and `src/services/MaverickSupervisor.ts`:

### Current integration reality
- `MaverickSupervisor` does **not** use the Pi SDK (`createAgentSession`, `createAgentSessionRuntime`, `DefaultResourceLoader`). Instead it spawns `packages/maverick/dist/cli.js --mode rpc --no-builtin-tools` via Pi's `RpcClient`.
- `.maverick/mcp.json` uses `"command": "node", "args": ["src/mcp/bin.ts"]` — **relative to CWD**, which only works inside the `mvryks` source repo and fails in any Matter folder or installed Windows app.
- `.maverick/extensions/mvryks-context.ts` and `mvryks-guard.ts` import types from `../../packages/maverick/src/core/extensions/types.ts` (repo-relative).

### Pi 1.7.0 SDK vs CLI Feature Matrix (verified in `packages/maverick/src/index.ts`, `main.ts`, `core/sdk.ts`, `core/agent-session-services.ts`, `extensions/index.ts`)

| Pi Feature | Provided by SDK? | Loaded automatically by `createAgentSession()`? | Required Maverick Host Wiring |
|---|---|---|---|
| Agent loop (`Agent`, `AgentSession`) | Yes | Yes | Embed in Maverick Node.js runtime (`AgentSessionRuntime` / `createAgentSession`) |
| `SessionManager` (JSONL persistence, resume, fork, tree) | Yes | Yes (default or injected) | Manage per-(actor, matter) sessions in user app-data dir |
| `SettingsManager` & `ModelRuntime` / `AuthStorage` | Yes | Yes | Point `agentDir` to Maverick user app-data dir (never Matter workspace) |
| `DefaultResourceLoader` (`AGENTS.md`, skills, prompts, themes, extensions) | Yes | Yes (auto-created if omitted) | Configure explicitly with `cwd = matterFolder`, bundled resources + controlled `extensionFactories` |
| Built-in coding tools (`read`, `bash`, `edit`, `write`, `grep`, `find`, `ls`, `powershell`) | Yes (factories exported) | Yes unless `noTools: "builtin"` / `"all"` | Disable/restrict raw FS/shell tools in legal workspaces (`noTools: "builtin"` + guard hook) |
| **MCP built-in extension** (`createMcpExtension()`) | Yes (exported in `index.ts:418`) | **NO** (`CLI main.ts` loads `builtInExtensions`, SDK does not) | Add `createMcpExtension(...)` to `DefaultResourceLoader` `extensionFactories` & call `session.bindExtensions()` |
| **Code Mode** (`createCodemodeExtension()`, `quickjs-wasi`) | Yes (exported in `index.ts:415`) | **NO** | Add `createCodemodeExtension()` to `extensionFactories`; activate via settings/tools after auth gates |
| **Tool Search** (`createToolSearchExtension()`) | Yes (exported in `index.ts:419`) | **NO** | Add `createToolSearchExtension()` to `extensionFactories`; pair with `"exposure": "deferred"` / `"codemode"` |
| `llama.cpp` extension | Yes (`extensions/llama/`) | **NO** | Intentional choice later if local models needed |
| Extension startup & MCP server connection | `session.bindExtensions()` | **NO** (must be explicitly called by host) | Call `session.bindExtensions()` with non-TUI UI/dialog bridge |
| Interactive TUI, `/login`, `/mcp`, `/settings` | CLI only (`modes/interactive/`) | **NO** | **Intentionally not used** in desktop; provide typed Maverick control + AG-UI/CopilotKit |
| `pi` CLI package manager (`install/remove/update`) | CLI + `DefaultPackageManager` | **NO** | Replace ownership with Maverick package manager (Stage 14); Pi is one target |

---

## 6. External Reference Audit

### A. Pi App prior art (`shengxiao20/pi-app`)
- Transitioned from Tauri + Pi RPC to an embedded Pi TypeScript SDK Node.js service streaming over **AG-UI** SSE to a React client, with a session registry, custom Pi-to-AG-UI event adapter, separate HTTP routes for session/workspace state, and explicit registration of MCP, code mode, and tool search.
- **Reusable**: Session registry pattern, Pi SDK `DefaultResourceLoader` + `extensionFactories` + `bindExtensions()` initialization, Pi-to-AG-UI event adapter, abort/disconnect handling.
- **Different for `mvryks`**: `pi-app` is a single-user coding workspace where the agent server owns workspace operations. In `mvryks`, `mvryks` owns all legal records/permissions/jobs and supervises Maverick; Maverick must never own SQLite or bypass `mvryks`.

### B. Effect TS v4 (`effect@4.1.7` installed & vendored in `repos/effect/`)
| Area | Installed Export | Stability in `4.1.7` | Recommendation |
|---|---|---|---|
| Core (`Effect`, `Layer`, `Context`, `Scope`, `Queue`, `Semaphore`, `Schedule`) | `effect` | Stable | Use as primary application & worker/job coordinator. |
| Validation (`Schema`, `Schema.TaggedError`) | `effect/Schema` | Stable | Single canonical schema owner for domain, capabilities, HTTP, CLI, and MCP. |
| CLI (`Command`, `Flag`, `Argument`, `CliOutput`, `CliError`) | `effect/cli` | `@stability unstable` | Already used in `src/cli/main.ts`; expand with `CliOutput.layerPresenter` + deterministic error/exit mapping. |
| HTTP (`HttpRouter`, `HttpServer`, `HttpClient`, `HttpMiddleware`) | `effect/http` | `@stability unstable` | Use for `mvryks` long-lived local/LAN HTTP daemon transport (Stage 1/4) or `effect/http-api`. |
| HTTP API (`HttpApi`, `HttpApiBuilder`, `HttpApiClient`, `OpenApi`) | `effect/http-api` | `@stability unstable` | Evaluate in Stage 3–4 for typed application HTTP contracts + generated client. |
| RPC (`Rpc`, `RpcServer`, `RpcClient`) | `effect/rpc` | `@stability unstable` | Use only if an internal worker/IPC boundary specifically needs bidirectional RPC; avoid duplicating HTTP API & RPC for every op. |
| SQL (`SqlClient`, `Migrator`, `@effect/sql-sqlite-node`) | `effect/sql`, `@effect/sql-sqlite-node` | Stable in use | Keep as-is. |
| AI / MCP / AG-UI (`effect/ai/*`) | `McpServer`, `McpClient`, `AgUi`, `AgUiServer`, `McpTest` | `@stability unstable` / `experimental` | Keep existing `effect/ai/McpServer` working for Stages 1–2; evaluate vs official MCP SDK in Stage 9. Do **not** use `effect/ai/AgUiServer` inside Maverick (Maverick uses plain TS + Pi SDK, no Effect). |
| `effect/workflow`, `effect/cluster` | Available | `@stability unstable` | **Not needed now.** Do not introduce before a concrete durable workflow/cluster need exists. |

### C. MCP SDK vs Effect MCP
- **`effect/ai/McpServer` (currently used in `src/mcp/server.ts`)**: Supports MCP `2024-11-05` through `2026-07-28`, stdio (`layerStdio`) and Streamable HTTP (`layerHttp`), direct `effect/Schema` tool definitions (`Toolkit`), and `McpTest` in-process tests. **Lacks** `@modelcontextprotocol/ext-apps` (`ui://`, `_meta.ui.resourceUri`, `AppBridge`).
- **Official MCP TypeScript SDK (`@modelcontextprotocol/server` + `@modelcontextprotocol/client` v2 / `@modelcontextprotocol/sdk` v1.x + `@modelcontextprotocol/ext-apps`)**: Canonical external interoperability target with native MCP Apps support and Standard Schema / JSON Schema support.
- **Decision**: Preserve existing `src/mcp/server.ts` during Stages 1–2 so nothing breaks; in Stage 9, adopt `@modelcontextprotocol/server` (or verify `effect/ai/McpServer` HTTP interoperability + `ext-apps` support) wired to the canonical capability catalogue and tested with an independent MCP client.

### D. AG-UI & CopilotKit
- Neither `@ag-ui/core`, `@ag-ui/client`, nor `@copilotkit/react-core` is installed yet.
- Target split (Stage 13): Maverick exposes a Node.js AG-UI SSE endpoint (`@ag-ui/core` events mapped from Pi `AgentSessionEvent`s, plus run-status/history retrieval for reconnect recovery); React integrates chat/tool streaming via CopilotKit (`@copilotkit/react-core` `useAgent`) while keeping Matter workspace, Euro-Office, and approvals in custom React components.

---

## 7. Security & Process-Boundary Audit

1. **Positive boundaries already enforced**:
   - `tools/oxlint-mvryks-plugin.mjs` enforces `no-sqlite-outside-db`, `no-repos-import`, `no-throw-in-services`, and `thin-adapters-only` (checked in CI via `npm run lint`).
   - Electron `BrowserWindow` enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` (verified by `tests/slice6-desktop-and-rpc.test.ts`).
   - `DocumentService` enforces path traversal protection (`resolveSafePath`) and `FileConflict` SHA-256 optimistic concurrency.
2. **Current boundary violations / gaps**:
   - **Duplicated application authority in `src/desktop/bridge.ts` and `apps/desktop/electron/editor-host.ts`**: PDF export orchestration (`exportPdf` -> temp dir -> `ConverterService` -> lookup existing doc -> `commitNewVersion` vs `registerDocument`), blank template path resolution (`eoRoot/converter/empty/en-US/new.{ext}`), and `approved`-document read-only policy live in desktop adapters rather than `src/services/`.
   - **Electron Main owns SQLite + Maverick supervision**: No standalone `mvryks` long-lived process exists yet; CLI and Electron each open SQLite directly, and Electron Main spawns Maverick directly.
   - **Static actor & repo-relative MCP in `.maverick/mcp.json`**: `.maverick/mcp.json` runs `node src/mcp/bin.ts` relative to CWD with `MVRYKS_ACTOR` env fallback (`"owner"`), which fails outside the repo and cannot run inside an installed Windows package.
   - **Missing approval & job boundaries**: `ApprovalRequired` error exists in `src/domain/errors.ts` and `DocumentStatus` has `in_review` / `approved`, but `Approval` persistence/service and async `Job` service do not exist yet (Phase 2 Slice 9 was paused for this audit).

---

## 8. Identified Architectural Problems (Summary)

1. **No long-lived `mvryks` application service** — every entrypoint (`cli`, `mcp`, `electron`) constructs `makeAppLayer` separately against SQLite.
2. **Electron Main acts as application server & process supervisor** — owns SQLite, `MaverickSupervisor`, `EditorHost`, and desktop business logic (`bridge.ts`).
3. **Business logic leaked into `src/desktop/bridge.ts` & `editor-host.ts`** — `exportPdf`, `today:queue`, blank-template creation, and read-only rules are missing from canonical services and unavailable to CLI/MCP.
4. **Incomplete & non-machine-hardened `mvryks` CLI** — missing >50% of service capabilities, no `--json` / `--input` / structured errors / deterministic exit codes, and no `mvryks agent` or `mvryks service` commands.
5. **Duplicated schemas** across `domain/models.ts`, `services/*.ts` interfaces, `mcp/server.ts`, `desktop/bridge.ts`, `cli/main.ts`, and `App.tsx`.
6. **Maverick still runs as Pi CLI `--mode rpc` via `packages/maverick/dist/cli.js`** with repo-relative `.maverick/mcp.json` (`src/mcp/bin.ts`) and a separate `maverick` binary, rather than an embedded Pi SDK runtime controlled by `mvryks`.

---

## 9. Proposed First Implementation Slices (Stages 1 & 2 Only)

In accordance with the staged plan, **Stage 1** establishes `mvryks` as the single long-lived application owner and removes duplicated authority from desktop adapters, and **Stage 2** establishes the single public `mvryks` CLI with full capability parity, machine mode, and `mvryks service` / `mvryks agent` control.

See [Stage 1 & 2 Detailed Implementation Plan](stage-1-and-2-plan.md).
