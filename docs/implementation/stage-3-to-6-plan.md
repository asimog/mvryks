<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Detailed Implementation Plan — Stages 3 to 6

> **Scope:** Stage 3 (Canonical Capability Catalogue & Schema Ownership), Stage 4 (Typed Application Transport & Electron/React Decoupling), Stage 5 (Maverick Separate Process + Pi SDK 1.7.0), and Stage 6 (Maverick Runtime Control Contract & Supervision).
> **Baseline:** Commit `58cfe5f` (Stages 1 & 2 complete on `master`).
> **Reference:** [Maverick Mega Prompt](maverick-mega-prompt.md) | [Phase 0 Audit](phase-0-audit.md)

---

## Post-Stage 1–2 Analysis

Stages 1 & 2 established `src/service/Server.ts` (headless long-lived daemon), `JobService` (`0005_jobs.ts`), `EditorSessionService`, and the single public `mvryks` CLI. Inspecting the resulting code reveals four concrete architectural gaps that Stages 3–6 resolve:

1. **Duplicated schemas & string-only capability registry (`Stage 3`):**
   - `src/cli/capabilities.ts` stores `inputFields: ReadonlyArray<string>` only.
   - `src/service/Server.ts`, `src/desktop/bridge.ts`, `src/mcp/server.ts`, and `src/cli/main.ts` each maintain separate `Schema.Struct` / `Tool.make` / `Flag` payload definitions for the same operations.
2. **Electron Main still owns SQLite & `MaverickSupervisor` (`Stage 4`):**
   - `apps/desktop/electron/main.ts` constructs `makeAppLayer(dbPath)` + `MaverickSupervisor.layer()` in-process and hosts `EditorHost` directly against local `ConverterService` / `EditorSessionService`.
   - `src/service/Server.ts` lacks a typed `HttpApi` contract/client and an SSE event stream for Maverick/job updates.
3. **Maverick still runs Pi CLI `--mode rpc` with repo-relative MCP config (`Stage 5`):**
   - `MaverickSupervisor` spawns `packages/maverick/dist/cli.js --mode rpc --no-builtin-tools`.
   - `.maverick/mcp.json` uses repo-relative `node src/mcp/bin.ts`, which breaks outside the repo root and in packaged builds.
   - Pi's built-in SDK extensions (`createCodemodeExtension`, `createToolSearchExtension`, `createMcpExtension`) and `session.bindExtensions()` are not yet wired via an embedded Pi SDK runtime.
4. **No typed Maverick runtime control contract (`Stage 6`):**
   - `MaverickSupervisor` uses Pi's `RpcClient` stdin/stdout JSONL and reads `SessionManager` directly on disk for `listSessions`/`getSession`/`forkSession` instead of talking to a dedicated Maverick runtime control API supporting runs, steering, follow-up, abort, run status, and session disposal.

---

## Stage 3 — Canonical Contracts & Capability Catalogue

**Objective:** Establish one canonical capability catalogue (`src/capabilities/`) owning input/output/error Effect Schemas, permission/approval metadata, CLI mapping, JSON Schema translation (`Schema.toJsonSchemaDocument` / `JsonSchema.toDocumentDraft07`), and single-path execution so `Server.ts`, `bridge.ts`, `cli/`, and `mcp/server.ts` share the exact same definitions.

### Slice 3A — Canonical Capability Catalogue & Schema Registry (`src/capabilities/`)
- Create `src/capabilities/schemas.ts`: canonical Effect `Schema` input and output contracts for all application capabilities (workspace, actor, client, matter, note, task, hearing, calendar, document, audit, jobs, editor, system).
- Create `src/capabilities/catalogue.ts`:
  - `CapabilityDefinition` with: `name`, `category`, `description`, `inputSchema`, `outputSchema`, `errorTags`, `permissions: { actorRequired, ownerOnly, approvalRequired }`, `executionType: "sync" | "job" | "runtime"`, `supportsCancellation`, `relatedSkill?`, `cliCommand`, `mcpExposedByDefault`.
  - `CapabilityExecutor`: single canonical `executeCapability(name, actorInput, rawPayload)` Effect that validates input with `Schema.decodeUnknownEffect(def.inputSchema)`, resolves actor via `ActorService`, executes the canonical `src/services/*` operation, and returns typed output / `DomainError`.
  - Discovery & schema export helpers using Effect 4.1.7 verified APIs:
    - `listCapabilities({ category?, actorRole? })`
    - `searchCapabilities(query, { actorRole? })`
    - `describeCapability(name)` returning metadata + Draft 2020-12 (`Schema.toJsonSchemaDocument`) and Draft-07 (`JsonSchema.toDocumentDraft07`) JSON Schemas.

### Slice 3B — Eliminate Duplicated Dispatch & Schemas Across Adapters
- Update `src/service/Server.ts`: replace the 250-line `dispatchCapability` switch + duplicate `Payload` structs with `executeCapability` from `src/capabilities/catalogue.ts`.
- Update `src/cli/capabilities.ts` and `src/cli/main.ts`:
  - `src/cli/capabilities.ts` re-exports from `src/capabilities/catalogue.ts` (zero duplicate metadata).
  - `mvryks capabilities describe <name> --json` includes real generated JSON Schema (`inputJsonSchema`, `outputJsonSchema`, `permissions`, `errorTags`, `executionType`).
  - `mvryks capabilities list` / `search` respect `--actor` visibility (hiding `ownerOnly` capabilities when invoked as `staff`).
- Update `src/desktop/bridge.ts` and `src/mcp/server.ts`: reuse canonical schemas from `src/capabilities/schemas.ts` instead of re-declaring duplicate `Schema.Struct` blocks.
- **Verification (`tests/stage3-capability-catalogue.test.ts`):**
  - Assert every capability in the catalogue has a CLI command, Draft 2020-12 & Draft-07 JSON Schema export, and single shared `executeCapability` execution path.
  - Assert `staff` discovery filters out `ownerOnly` capabilities.
  - Assert `Server.ts` and CLI both decode against identical canonical schemas.

---

## Stage 4 — Typed Application Transport & Electron/React Decoupling

**Objective:** Define an explicit typed HTTP application API (`effect/http-api` `HttpApi` + `HttpApiClient` + SSE event streaming) on the `mvryks` daemon, and migrate Electron Main (`apps/desktop/electron/main.ts` & `editor-host.ts`) to be a pure desktop shell connected to the `mvryks` service—owning zero SQLite connections and zero Maverick child processes.

### Slice 4A — Typed `HttpApi` Contract, Client & Event Stream
- Create `src/transport/ApiContract.ts` using `effect/http-api` (`HttpApi`, `HttpApiGroup`, `HttpApiEndpoint`, `HttpApiSecurity.bearer`, `HttpApiSchema`) + canonical `src/capabilities/schemas.ts`:
  - `system` group: `GET /health`, `POST /shutdown`
  - `capabilities` group: `GET /capabilities`, `GET /capabilities/:name`, `POST /capabilities/execute`
  - `editor` group: `POST /editor/open`, `GET /editor/:token/info`, `GET /editor/:token/bin` (`Uint8Array`), `POST /editor/save`, `POST /editor/close`
  - `agent` group: `GET /agent/status`, `POST /agent/start`, `POST /agent/stop`, `POST /agent/new-session`, `POST /agent/prompt`, `POST /agent/abort`, `GET /agent/sessions`, `GET /agent/sessions/:id`, `POST /agent/sessions/:id/fork`
- Add `GET /events` (`text/event-stream` SSE via `HttpRouter` / `HttpServerResponse.stream`) broadcasting live Maverick & `JobService` updates with bearer auth.
- Create `src/transport/Client.ts`: typed `makeMvryksTransportClient({ baseUrl, token })` wrapping `HttpApiClient.make` + `subscribeEvents` SSE stream + binary editor helpers.
- Update `src/service/Server.ts` to serve the `HttpApiBuilder` routes + `/events` SSE while preserving full `Stage 1–2` CLI compatibility.
- Update `src/cli/runtime.ts` to use `src/transport/Client.ts` when talking to a live daemon.

### Slice 4B — Decouple Electron Main & `EditorHost` from SQLite & `MaverickSupervisor`
- Update `apps/desktop/electron/main.ts`:
  - **Remove** `makeAppLayer`, `MaverickSupervisor`, and direct SQLite DB construction from Electron Main.
  - Add `ensureMvryksServiceRunning({ dbPath, runtimeFile })`: checks `readRuntimeDiscovery()` + `GET /health`; if absent/dead, spawns `src/service/bin.ts` as a supervised backend process and waits for `/health`. If Electron spawned the service, cleanly calls `POST /shutdown` on `before-quit` (otherwise detaches cleanly if user started `mvryks` independently).
  - Route all `desktopChannels` IPC calls via `src/transport/Client.ts` (`POST /capabilities/execute` and `/agent/*`), and subscribe to daemon `/events` SSE to forward `mvryks:maverick:event` to `BrowserWindow`.
- Update `apps/desktop/electron/editor-host.ts`:
  - Delegate `openDocument`, `saveSessionBytes`, `closeSession`, `/api/info`, and `/api/bin` to the `mvryks` service's `/editor/*` endpoints (while `ConverterService.ensureFontList` or `/fonts/*` stays served cleanly without Electron opening SQLite).
- Enforce architecture via `tools/oxlint-mvryks-plugin.mjs`: forbid `apps/desktop/**` from importing `src/services/AppLayer`, `src/db/`, or `src/services/MaverickSupervisor`.
- **Verification (`tests/stage4-transport-and-desktop.test.ts`):**
  - Real `mvryks` daemon + typed `Client.ts` tests covering `HttpApiClient` capability calls, error mapping (`Unauthorized`/`NotFound`/`FileConflict`), `/editor/*` open/bin/save round-trip, and `/events` SSE stream.
  - Architecture test verifying `apps/desktop/electron/main.ts` has zero SQLite/`AppLayer`/`MaverickSupervisor` imports and `npm run build --workspace=mvryks-desktop` passes.

---

## Stage 5 — Maverick Separate Process & Pi SDK 1.7.0 Integration

**Objective:** Build the dedicated Maverick runtime (`packages/maverick-runtime/`) embedding the Pi SDK (`maverick` 1.7.0) directly via `DefaultResourceLoader`, `createAgentSession` / `AgentSessionRuntime`, `SessionManager`, `SettingsManager`, and `session.bindExtensions()`, loading `codemode`, `tool_search`, `mcp`, and bundled legal extensions/skills without relying on a source repo CWD or Pi CLI subprocess.

### Slice 5A — `packages/maverick-runtime` Package & Bundled Resource Resolution
- Create workspace package `packages/maverick-runtime/` (`package.json`, `tsconfig.json`, plain TypeScript — zero Effect TS, pinned dependency `"maverick": "1.7.0"`).
- Create `packages/maverick-runtime/src/resources.ts`:
  - Resolve bundled default legal resources (`extensions/mvryks-context.ts`, `extensions/mvryks-guard.ts`, `skills/matter-briefing`, `skills/matter-intake`) via `import.meta.url` relative to the package (never repo-relative CWD), plus user `agentDir` (default `~/.maverick/agent` or `MAVERICK_CODING_AGENT_DIR`), never storing credentials/settings inside Matter folders.
  - Export factory-based inline extensions `createMvryksContextExtension(contextProvider)` and `createMvryksGuardExtension()` so they work both in source and packaged installs.
- Create `packages/maverick-runtime/src/sdk-host.ts`:
  - Configures `SettingsManager.create(cwd, agentDir)` (trusted project/agent dir).
  - Configures `DefaultResourceLoader` with:
    - `cwd` (Matter folder or workspace root, discovering `AGENTS.md` / `AGENTS.override.md`)
    - `agentDir`
    - `extensionFactories`: `[createCodemodeExtension(), createToolSearchExtension(), createMcpExtension({ loadConfig, logPath }), createMvryksContextExtension(...), createMvryksGuardExtension()]`
    - `additionalSkillPaths`: resolved bundled skills directory
  - Calls `await resourceLoader.reload()`, constructs `SessionManager` (persistent in `agentDir/sessions` or `inMemory` when `noSession: true`), creates `AgentSessionRuntime` / `createAgentSession({ cwd, agentDir, noTools: "builtin", resourceLoader, sessionManager, settingsManager })`.
  - Registers `session.subscribe(...)` and **always calls `await session.bindExtensions(...)`** (with non-TUI extension UI host adapter + rebinding hook on `runtime.setRebindSession`) so MCP and extensions start deterministically.
  - Configures programmatic MCP server config pointing to `mvryks`'s absolute MCP entrypoint (`node <abs>/src/mcp/bin.ts` or Stage 9 HTTP endpoint) with explicit `MVRYKS_ACTOR` & `MVRYKS_DB` (never relative `"src/mcp/bin.ts"`).

### Slice 5B — Pi SDK Harness Verification
- **Verification (`tests/stage5-pi-sdk-harness.test.ts`):**
  - Run `packages/maverick-runtime` in a real temp working directory **outside** `c:\dev\mvryks` (proving no dependency on repo CWD or `.maverick/`).
  - Assert no Pi CLI child process is spawned for session creation.
  - Assert `codemode`, `tool_search`, `mcp`, `mvryks-context`, and `mvryks-guard` extensions load cleanly, `bindExtensions` connects to `mvryks` MCP server (`mcp__mvryks__*` tools discovered), built-in FS/shell tools are disabled/guarded, `AGENTS.md` + skills load, and `SessionManager` create/resume/fork persists sessions under `agentDir`.

---

## Stage 6 — Maverick Runtime Control Contract & Supervision

**Objective:** Replace `MaverickSupervisor`'s Pi `--mode rpc` subprocess with supervision of the dedicated `packages/maverick-runtime` HTTP/SSE server over a complete typed Runtime Control Contract, wired cleanly into `src/service/Server.ts`, `src/transport/ApiContract.ts`, and `mvryks agent ...` CLI.

### Slice 6A — Maverick Runtime Control Server (`packages/maverick-runtime`)
- Create `packages/maverick-runtime/src/control-server.ts` (Node.js `node:http` server bound to `127.0.0.1:<port>`, bearer secret auth from `MAVERICK_CONTROL_TOKEN` / startup handshake):
  - `GET /health` — runtime pid, uptime, active session count, loaded extensions, active runs.
  - `POST /shutdown` — disposes all `AgentSessionRuntime`s via `await runtime.dispose()`, closes MCP connections, exits `0`.
  - `GET /sessions` — lists sessions (`SessionManager.list` / `listAll`).
  - `POST /sessions` — creates or resumes session (`{ actorHandle, actorRole, matterId?, workspaceCwd, sessionId?, agentDir?, noExtensions?, noSession? }`).
  - `GET /sessions/:id` — returns session state, active tools, model info, and recent message count.
  - `POST /sessions/:id/fork` — forks session via `SessionManager.forkFrom` / `AgentSessionRuntime.fork`.
  - `DELETE /sessions/:id` — disposes session cleanly.
  - `POST /sessions/:id/runs` — starts/queues a prompt run (`{ prompt, streamingBehavior? }`), assigns `runId`, tracks run status (`running | completed | aborted | failed`) in runtime run registry, returns `{ runId, sessionId, status }`.
  - `POST /sessions/:id/steer` — calls `session.steer(text)`.
  - `POST /sessions/:id/follow-up` — calls `session.followUp(text)`.
  - `POST /sessions/:id/abort` — calls `await session.abort()` and marks active run `"aborted"`.
  - `GET /runs/:runId` — returns `{ runId, sessionId, status, error?, startedAt, finishedAt? }`.
  - `GET /events` — SSE stream of session & run events (mapped cleanly from `AgentSessionEvent`s).

### Slice 6B — Supervise `maverick-runtime` from `mvryks` & Expose in `mvryks agent` CLI
- Update `src/services/MaverickSupervisor.ts`:
  - Spawn `packages/maverick-runtime/dist/bin.js` (with `127.0.0.1:0` + generated bearer token) as a supervised child process rather than `packages/maverick/dist/cli.js --mode rpc`.
  - Implement full Runtime Control Contract methods (`getHealth`, `createOrResumeSession`, `listSessions`, `getSession`, `forkSession`, `disposeSession`, `submitRun`, `steer`, `followUp`, `abort`, `getRunStatus`, `stop`) over HTTP + SSE event forwarding into `mvryks`'s `/events` stream.
  - Isolate runtime crashes cleanly (`status: "degraded"`, zero crash of `mvryks` daemon).
- Update `src/transport/ApiContract.ts`, `src/service/Server.ts`, and `src/cli/main.ts` (`mvryks agent ...`):
  - Expose `mvryks agent run`, `mvryks agent run status <runId>`, `mvryks agent run abort`, `mvryks agent steer`, `mvryks agent follow-up`, `mvryks agent session list | show | fork | dispose` through the single `mvryks` CLI and `mvryks` daemon.
- **Verification (`tests/stage6-runtime-control.test.ts`):**
  - Real end-to-end process test: `mvryks` service -> `MaverickSupervisor` -> `packages/maverick-runtime` child process -> `GET /health`, create/resume/fork/dispose sessions, submit run, `GET /runs/:runId`, `steer`/`followUp`/`abort`, crash isolation (kill runtime child -> `mvryks` stays up & reports `degraded` -> restart runtime cleanly), and `mvryks agent ...` CLI commands.
