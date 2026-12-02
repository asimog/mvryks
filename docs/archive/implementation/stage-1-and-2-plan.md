<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Detailed Implementation Plan — Stages 1 & 2 Only

> **Scope:** Stage 1 (`mvryks` as single application owner & long-lived service) and Stage 2 (one public `mvryks` CLI).
> **Prerequisite:** [Phase 0 Audit](phase-0-audit.md) | **Reference:** [Maverick Mega Prompt](maverick-mega-prompt.md)
> **Rule:** Implement in narrow vertical slices (`1A -> 1B -> 1C -> 2A -> 2B -> 2C`). Run `npm run check` and real-process tests after every slice. Do not begin Stages 3–15 until Stages 1 & 2 pass all checks.

---

## Stage 1 — Establish `mvryks` as the Application Owner

**Objective:** Consolidate all legal business logic inside `src/services/`, establish a unified `MvryksAppLayer` (including `MaverickSupervisor` and job/worker coordination ownership), and enable `mvryks` to run as one headless long-lived Effect TS application service without Electron.

### Slice 1A — Consolidate Leaked Application Logic into Canonical Services

**Current owner & gap:**
- `src/desktop/bridge.ts` owns `today:queue` composition (lines 276–280), Euro-Office blank-template resolution (`document:register` lines 348–352), and the entire `document:exportPdf` workflow (lines 399–446).
- `apps/desktop/electron/editor-host.ts` owns `approved`-document read-only enforcement and `.docx`/`.xlsx` ↔ `Editor.bin` session orchestration (`openDocument`, `saveSessionBytes`).
- Missing service-level operations needed for parity: `WorkspaceService.getStatusSnapshot` (workspace + active DB/service health), `TaskService.getTodaySummary` / `WorkspaceTodayService` (or `MatterContextService.getTodayQueue`), `DocumentService.exportDocumentPdf`, `DocumentService.registerFromTemplate`.

**Intended changes:**
1. **`src/services/DocumentService.ts`**:
   - Add `exportDocumentPdf(actor, { documentId, targetRelativePath? })` (inject `ConverterService` or compose in a `DocumentWorkflowService` / `DocumentService` method using `ConverterService.exportToPdf` + atomic `commitNewVersion` / `registerDocument` + `AuditService`). Keep `DocumentService` free of Electron/HTTP dependencies.
   - Add optional `template?: "docx" | "xlsx"` support to `RegisterDocumentInput` inside `DocumentService.registerDocument` (using `ConverterService.getEuroOfficeRoot` to locate `converter/empty/en-US/new.{template}`) so CLI, MCP, and Desktop all share one implementation.
2. **`src/services/MatterContextService.ts` (or `TodayService`)**:
   - Add `getTodayQueue(actor)` combining `HearingService.getUpcomingCalendar(actor)` and `TaskService.getTodayQueue(actor)` in one canonical call.
3. **`src/services/EditorSessionService.ts` (new canonical service in `src/services/`)**:
   - Move document editor session policy (`openSession`, `saveSessionBytes`, `closeSession`, read-only enforcement when `document.status === "approved"`, SHA-256 base tracking) out of `apps/desktop/electron/editor-host.ts` into `src/services/EditorSessionService.ts`.
   - Keep `apps/desktop/electron/editor-host.ts` purely as the `mvryks-eo://app/` HTTP/protocol static-asset and font-serving transport delegating all state/policy to `EditorSessionService`.
4. **`src/desktop/bridge.ts`**:
   - Reduce `document:register`, `document:exportPdf`, and `today:queue` cases to thin 1–3 line calls into `DocumentService` and `MatterContextService`.

**Affected contracts & verification:**
- Existing `tests/slice5-documents-and-versions.test.ts`, `tests/slice6-desktop-and-rpc.test.ts`, `tests/slice7-euro-office.test.ts` continue to pass.
- Add `tests/stage1a-canonical-services.test.ts`: test `DocumentService.exportDocumentPdf`, `registerDocument({ template })`, `MatterContextService.getTodayQueue`, and `EditorSessionService` read-only/conflict guards directly at service seam (without Electron).

---

### Slice 1B — Unified `AppLayer`, Job Registry & Worker Ownership (`JobService`)

**Current owner & gap:**
- `src/services/AppLayer.ts` excludes `MaverickSupervisor` and has no `JobService` to track long-running operations (`exportPdf`, future OCR/browser/indexing jobs) or worker health/cancellation.
- `ConverterService` spawns `x2t.exe` directly via `node:child_process` inside whichever process loaded `AppLayer`.

**Intended changes:**
1. **`src/domain/models.ts` & `src/domain/ids.ts`**:
   - Add `JobId` (`job_...`), `JobStatus` (`"queued" | "running" | "succeeded" | "failed" | "cancelled"`), and `JobRecord` schema (`id`, `kind`, `matterId`, `actorUserId`, `status`, `progress`, `resultJson`, `errorMessage`, `createdAt`, `updatedAt`).
   - Decide persistence: keep `JobRecord` either in-memory `Ref<HashMap>` (ephemeral per-service run for Stage 1) or a small `0005_jobs.ts` SQLite migration so job status survives inspection across CLI calls to the running `mvryks` service. **Recommendation:** add `0005_jobs.ts` forward migration so `mvryks jobs get/list/cancel` works deterministically both against the daemon and across restarts.
2. **`src/services/JobService.ts` (new Effect TS service)**:
   - Uses `Effect.Fiber` / `Queue` / `Ref` + `SqlClient` to submit, track, inspect (`getJob`, `listJobs`), get result (`getJobResult`), and cancel (`cancelJob` interrupting active fiber and marking status `"cancelled"` + `AuditEvent`).
   - Enforces actor authorization (`owner` sees all jobs; `staff` sees own/assigned-matter jobs).
   - Wraps long-running converter work (`document.exportPdf` as the first async-capable job example) without replacing synchronous `DocumentService.exportDocumentPdf`.
3. **`src/services/AppLayer.ts`**:
   - Export `makeCoreAppLayer(dbFilename)` (DB + domain services + `JobService` + `EditorSessionService`, no Maverick child-process supervisor for lightweight unit tests/standalone tools) and `makeRuntimeAppLayer(dbFilename, options)` (includes `MaverickSupervisor.layer(...)`).
   - Keep `makeAppLayer` backwards-compatible or alias cleanly so existing Slice 1–7 tests remain green.

**Affected contracts & verification:**
- `tests/stage1b-job-coordination.test.ts`: real Effect fiber execution + cancellation + `Unauthorized` check for `staff` on another actor's job + `AuditEvent` check + DB persistence check.

---

### Slice 1C — Long-Lived `mvryks` Headless Service Daemon & Local Control Contract

**Current owner & gap:**
- There is no long-lived `mvryks` service process. CLI, MCP, and Electron each open SQLite independently.
- Electron Main (`apps/desktop/electron/main.ts`) owns `ManagedRuntime` and `MaverickSupervisor`.

**Intended changes:**
1. **`src/service/Server.ts` & `src/service/bin.ts` (using Effect `effect/http` `HttpRouter` + `@effect/platform-node` `NodeHttpServer` + `NodeRuntime.runMain`)**:
   - Run `mvryks` as a single long-lived Node.js process bound to `127.0.0.1:<port>` (configurable port or ephemeral port + local runtime lock/discovery file in `~/.mvryks/runtime.json` with `{ pid, port, dbPath, token, startedAt }` and `0600` token check).
   - On startup:
     - Initializes `makeRuntimeAppLayer(dbPath)` once (SQLite + migrations + services + `JobService` + `MaverickSupervisor`).
     - Exposes minimal internal local-control HTTP endpoints for Stage 1–2 (`GET /health`, `POST /shutdown`, `POST /rpc/capability` or typed JSON capability dispatch + `/agent/*` proxy to `MaverickSupervisor`). *(Note: Full canonical capability catalogue & external typed HTTP API come in Stages 3 & 4; Stage 1C establishes the minimal local daemon lifecycle + control contract so CLI & Electron can connect to one process.)*
     - Handles `SIGINT`/`SIGTERM` cleanly via `NodeRuntime.runMain` (`Scope` finalizers stop `MaverickSupervisor`, drain `JobService`, close SQLite).
2. **Isolate failures**:
   - Wrap `MaverickSupervisor` calls and child-process exit listeners so an unexpected exit/crash in Maverick marks supervisor state degraded/stopped without crashing the `mvryks` daemon.
3. **Update Electron Main (`apps/desktop/electron/main.ts`) minimally** (or prepare connection helper):
   - Keep existing Electron IPC working; if an `mvryks` service lockfile is running (or launched as a managed background service by Electron), verify Electron can talk to it without duplicating `MaverickSupervisor` (full React/Electron transport migration finishes in Stage 4, while Stage 1C proves `mvryks` runs completely headless without Electron).

**Affected contracts & verification:**
- `tests/stage1c-long-lived-service.test.ts`: spawn `mvryks` service in a real child Node process (no Electron), verify `/health`, run operations across two sequential connections against the single service, verify Maverick crash does not kill `mvryks`, verify graceful shutdown cleans up `runtime.json` and child processes.

---

## Stage 2 — Establish the One Public `mvryks` CLI

**Objective:** Make `mvryks` (`src/cli/bin.ts`, `src/cli/main.ts`) the single public CLI covering **100% of application capabilities**, machine-operable (`--json`, `--input`, deterministic errors & exit codes), able to control the `mvryks` service, inspect/cancel jobs, discover commands, and operate Maverick via `mvryks agent ...` — with zero business logic inside CLI handlers and no separate `maverick` CLI exposed to users.

### Slice 2A — Machine-Mode Envelope, Error/Exit-Code Mapping & Service Client Resolution

**Current owner & gap:**
- `src/cli/main.ts` logs raw `JSON.stringify(x, null, 2)` with no `--json` flag, no `--input`, no structured error JSON, and generic exit code `1`.
- Every command directly instantiates `makeAppLayer`.

**Intended changes:**
1. **`src/cli/runtime.ts` (CLI execution helper — zero business logic)**:
   - Add global/shared flags:
     - `--json` (boolean): machine-readable JSON output (`{ ok: true, data }` on stdout; `{ ok: false, error: { tag, code, message, detail } }` on stdout/stderr) with zero ANSI formatting.
     - `--input <path>` (optional string): read structured JSON payload from file (or `-` for stdin) instead of repeating long flags.
     - `--db <path>` and `--actor <handleOrId>` (with `MVRYKS_ACTOR` env fallback, explicit error if missing when actor required).
     - `--service-url <url>` / auto-discovery of `~/.mvryks/runtime.json`: if a live `mvryks` service is running for the target DB, dispatch to the running service over HTTP; otherwise run cleanly against local `makeCoreAppLayer(db)` (headless standalone mode) so CLI works both standalone and daemon-connected.
   - Deterministic exit code mapping from `DomainError` + `CliError`:
     - `0`: success
     - `2`: `CliError` / `ValidationFailed` (invalid arguments/input)
     - `3`: `Unauthorized` / `ApprovalRequired`
     - `4`: `NotFound` / `ShareUnavailable`
     - `5`: `FileConflict`
     - `1`: `StorageError` / unexpected failure
   - Use `effect/cli` `CliOutput.layerPresenter` to keep stdout clean in `--json` mode.
2. **Human vs Machine formatting (`src/cli/format.ts`)**:
   - Clean concise human tables/summaries when `--json` is omitted; strict schema-consistent JSON when `--json` is passed.

**Affected contracts & verification:**
- `tests/stage2a-cli-machine-mode.test.ts`: invoke real `src/cli/bin.ts` child process with `--json`, `--input`, invalid flags, `Unauthorized` (`staff` calling owner-only command -> exit code `3`), `NotFound` (-> exit code `4`), `FileConflict` (-> exit code `5`).

---

### Slice 2B — Full Capability Parity Across All Legal Domain Commands + Jobs & Service Commands

**Current owner & gap:**
- `src/cli/main.ts` is missing >15 existing service methods plus new Stage 1 capabilities (`jobs`, `service`, `status`).

**Intended changes to `src/cli/main.ts`:**
Add/complete every domain command namespace so **every service method in `src/services/` has a CLI command**:
- Top-level:
  - `mvryks status` (workspace metadata + DB + active service/Maverick health summary)
  - `mvryks service start | status | stop` (headless long-lived service lifecycle)
- `mvryks workspace init | status`
- `mvryks staff add | list | activate | deactivate`
- `mvryks client create | get | list`
- `mvryks matter open | get | list | context | summarize | assign | unassign | assignments | close | archive | folder`
- `mvryks note add | list`
- `mvryks task assign | list | status | reschedule | today`
- `mvryks hearing add | update | list | outcome`
- `mvryks calendar upcoming`
- `mvryks document register | list | history | sync | path | export-pdf` (including `--template docx|xlsx` and `--async` to enqueue via `JobService`)
- `mvryks audit list [--limit N]`
- `mvryks jobs list | get | cancel | result`
- `mvryks capabilities list [--category ...] | search <query> | describe <name>` (initial registry-backed command discovery over the CLI/service capability metadata, establishing the CLI seam before Stage 3 formalizes the full JSON-Schema catalogue).

**Affected contracts & verification:**
- `tests/stage2b-cli-parity.test.ts`: end-to-end CLI process tests covering every new command (`client get`, `matter get/context/summarize/archive/unassign/assignments`, `task status/reschedule/list/today`, `hearing update/list/outcome`, `document list/history/export-pdf`, `jobs get/cancel`, `audit list`, `capabilities list/search/describe`) in `--json` mode + verifying `staff` isolation via CLI.

---

### Slice 2C — `mvryks agent` Command Namespace & Retire Public `maverick` CLI Exposure

**Current owner & gap:**
- There is no `mvryks agent ...` command in `src/cli/main.ts`.
- `packages/maverick/package.json` still exposes `bin: { "maverick": "./dist/cli.js" }` as a separate public CLI.

**Intended changes:**
1. **Add `mvryks agent` subcommands in `src/cli/main.ts`** (routing through `mvryks` service / `MaverickSupervisor` control contract, **never** spawning Pi interactive CLI as a user-facing tool):
   - `mvryks agent status` — reports Maverick supervisor/runtime state, active session ID, actor, matter ID, streaming status.
   - `mvryks agent start [--matter <id>] [--cwd <dir>]` — starts/binds Maverick session under explicit `--actor` & optional `--matter`.
   - `mvryks agent stop` — stops active Maverick runtime cleanly.
   - `mvryks agent session list | show <id> | new | fork <id>` — inspects or manages Pi sessions for the workspace/actor (using `SessionManager` metadata via `MaverickSupervisor` / service control; `fork` wired cleanly to session manager or staged for Stage 5/6 if SDK session service is added there, explicitly documented).
   - `mvryks agent run --actor <actor> [--matter <id>] --prompt <text> [--json]` — submits a prompt through the `mvryks` -> `MaverickSupervisor` control contract and returns/streams structured status.
   - `mvryks agent abort` — aborts the active run cleanly.
2. **Enforce single public CLI packaging**:
   - Remove public `bin` exposure from root/workspace installation scripts (keep `packages/maverick` internal entrypoint for `MaverickSupervisor` only, and add root `package.json` `"bin": { "mvryks": "./src/cli/bin.ts" }` / compiled bin target).
   - Add an architecture check verifying `src/cli/` imports zero business logic / zero SQL (`thin-adapters-only` already checks SQL; extend `tools/oxlint-mvryks-plugin.mjs` if needed so `src/cli/` cannot spawn `pi` or `maverick` directly).

**Affected contracts & verification:**
- `tests/stage2c-agent-cli.test.ts`: real `mvryks service start` + `mvryks agent start/status/stop` over the `mvryks` CLI (without Electron), verifying `mvryks` is the sole public CLI and Maverick runs supervised under explicit actor identity.

---

## Stage 1 & 2 Exit Gate (Definition of Done)

Before starting Stage 3:
1. `npm run check` (`effect-tsgo tsc --noEmit`, `oxlint --type-aware --deny-warnings`, `vitest run`) passes with 0 errors/warnings.
2. All 18 existing Slice 1–7 tests pass alongside new Stage 1A–1C and Stage 2A–2C integration tests.
3. `mvryks` runs headless as a single long-lived service without Electron.
4. Every service capability in `src/services/` is callable through `mvryks <cmd> --json` with deterministic exit codes and zero duplicated business rules in `src/cli/` or `src/desktop/bridge.ts`.
5. `mvryks agent status/start/stop/run/abort` works through `mvryks` without exposing a separate `maverick` CLI.
