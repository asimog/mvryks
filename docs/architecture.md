# mvryks — Architecture

`mvryks` is a local-first, agent-native legal workspace. One Lawyer (`owner`) owns the workspace and assigns work to `staff`. **Maverick** (a source fork and rebrand of Pi 1.7.0) is the AI operating interface alongside the Electron desktop, backed by one shared Effect TS capability layer.

---

## 1. Product and ownership model

| Role | Authority |
|---|---|
| `owner` | One Lawyer who owns the installation, SQLite database, and shared workspace folder. Full read, write, assignment, review, and approval authority across all Matters. |
| `staff` | Assigned users who work on assigned Matters, tasks, hearings, notes, and documents. Cannot grant themselves authority, manage workspace ownership, or approve legally significant actions reserved to `owner`. |

- A **user** is an identifiable human actor (`owner` or `staff`). A **role** determines application authority.
- No separate administrator hierarchy, multiple firms, departments, branches, complex delegation chains, ethical walls, or multi-tenant infrastructure exist in V1.
- The schema should not block adding users later, but multi-firm or distributed capabilities must not delay the first product.

---

## 2. Conceptual architecture

```text
                         mvryks
                           |
                 Shared Matter Workspace
                           |
                Application Capabilities
                           |
        ---------------------------------------
        |                  |                  |
     Desktop           Maverick              CLI
    Electron        Pi 1.7.0 Fork           Admin /
     React        (--mode rpc / CLI)        Direct
  + Euro-Office            |
                           |
                          MCP
                           |
               Effect TS Application Services
                           |
           ---------------------------------
           |                               |
     Local SQLite                   File Workspace
    (owner process)                  Local / SMB
```

- **One capability layer:** Effect TS application services own all legal business logic, validation, permission checks, transactions, and audit history.
- **Thin interfaces:** Electron/React, Maverick (Pi RPC), MCP handlers, and CLI commands all invoke the same application services and contain no business rules.
- **Agent-optional:** Every core legal workflow works through the desktop UI and CLI even when Maverick/Pi is not running.

---

## 3. Domain model and data ownership

Keep the SQLite schema small: ordinary relational tables, foreign keys, explicit transactions, forward migrations, and simple audit history. Do not introduce ORMs, repository frameworks, PostgreSQL, graph/vector databases, or event sourcing.

### Core V1 entities

| Entity | Responsibility & key fields |
|---|---|
| `Workspace` | Single-row installation metadata (firm/practice name, root folder path, schema version). |
| `User` | Human participant (`id`, `email`/`handle`, `displayName`, `role`: `owner` \| `staff`, `active`). |
| `Contact` & `Client` | Deduplicated person/organisation (`Contact`) and instructing client role (`Client`). One client may have many Matters; a client is optional at intake. |
| `Matter` | The engagement and unit of confidentiality/workspace (`id`, `title`, `slug`, `clientId?`, `status`: `active` \| `closed` \| `archived`, `summary`, `closeDisposition?`). A Matter may start with a note alone. |
| `MatterAssignment` | Explicit `staff` assignment to a Matter (`matterId`, `userId`, `assignedBy`). `owner` has implicit access to every Matter. |
| `Note` | Matter-scoped working record (`matterId`, `title`, `body`, `authorId`, timestamps). |
| `Task` | Assignable work (`matterId`, `title`, `description`, `assigneeId?`, `assignedBy`, `dueAt?`, `status`: `open` \| `in_progress` \| `done` \| `cancelled`). Assignor/`owner` controls due dates. |
| `Hearing` | Scheduled court occurrence (`matterId`, `forum`, `caseNumber?`, `scheduledAt`, `purpose`, `outcome?`). Calendar views derive directly from hearings and task due dates. |
| `Document` & `DocumentVersion` | Legal file record (`matterId`, `relativePath`, `title`, `docType`, `status`: `draft` \| `in_review` \| `approved`) and recorded snapshots (`versionNo`, `sha256`, `byteSize`, `source`, `createdBy`, `createdAt`). |
| `ExternalSource` | Provenance for retrieved court orders/authorities (`matterId`, `documentId?`, `sourceUrl`, `court`, `caseId`, `orderDate?`, `retrievedAt`, `sha256`, `verificationStatus`: `unverified` \| `verified` \| `rejected`). |
| `Approval` | Explicit human sign-off (`matterId`, `subjectKind`, `subjectId`, `subjectHash`, `decision`: `pending` \| `approved` \| `rejected`, `decidedBy?`, `rationale?`, `decidedAt?`). |
| `AuditEvent` | Append-only activity record (`id`, `occurredAt`, `actorUserId`, `performerKind`: `human` \| `agent` \| `system`, `matterId?`, `action`, `subjectKind`, `subjectId`, `detailJson`). |

### Explicitly not separate entities

- **Workspace / Project:** The `Matter` is the workspace.
- **Calendar:** A derived view over `Hearing` rows and `Task` due dates.
- **Pi Chat Session:** Maverick's Pi session logs are conversational transport state, never authoritative legal records. Important outputs must be committed through `mvryks` capabilities.

### Legal provenance invariant

Retrieved external material (such as a downloaded High Court order), agent-extracted summaries/facts, and `owner`-approved legal records are kept distinct. External documents never become accepted legal facts automatically.

---

## 4. Effect TS v4 application boundary

`mvryks` uses Effect TS v4 (`effect`, `@effect/platform-node`, `@effect/sql-sqlite-node`) for the application layer:

- **Capabilities over generic CRUD:** Model services around legal work (`openMatter`, `getMatterContext`, `summarizeMatter`, `addNote`, `assignTask`, `upsertHearing`, `registerDocument`, `submitForReview`, `recordApproval`, `recordExternalOrder`).
- **Service design:** Define services with `Context.Service` and construct them in `Layer`s. Keep public service methods at `Effect<A, E, never>` (no leaked `SqlClient` or internal dependencies).
- **Workflows & tracing:** Write multi-step use cases with `Effect.gen` and wrap service operations with `Effect.fn` for clean stack traces and telemetry.
- **Validation & errors:** Validate all boundary inputs and outputs (HTTP, MCP, CLI, RPC payloads) with `Schema`. Represent domain and permission failures as `Schema.TaggedError` values (`Unauthorized`, `NotFound`, `ValidationFailed`, `ShareUnavailable`, `FileConflict`, `ApprovalRequired`).
- **Transactions & lifecycles:** Wrap state mutations and their corresponding `AuditEvent` writes inside `SqlClient.withTransaction`. Use `NodeRuntime.runMain` for daemon/CLI process supervision and graceful shutdown.
- **Simplicity rule:** Use Effect for service boundaries, errors, DI, transactions, and resource lifecycles—not for trivial pure utilities or framework-style registries.

---

## 5. Maverick (Pi 1.7.0 fork) harness boundary

**Pi is the complete agent harness, not an SDK.** Do not use Pi's in-process `createAgentSession` SDK to build a second agent loop.

### Rebranding & modes

- Fork **Pi 1.7.0** (`@earendil-works/pi-coding-agent`) into `packages/maverick/` as plain Pi TypeScript (do not rewrite Maverick in Effect TS) and rebrand via `package.json`:
  - `bin`: `{ "maverick": "./dist/cli.js" }`
  - `piConfig`: `{ "name": "maverick", "configDir": ".maverick" }`
- Preserve all standard Pi 1.7.0 harness capabilities: interactive TUI, `--print` and `--mode json`, `--mode rpc`, sessions, built-in tools, built-in MCP client (`.maverick/mcp.json`), skills, extensions, settings, and model providers.

### Integration with `mvryks`

```text
Electron Main ──(stdin/stdout JSONL: maverick --mode rpc / RpcClient)──▶ Maverick (Pi 1.7.0)
                                                                              │
                                                                 MCP + Pi Extensions/Skills
                                                                              ▼
                                                                 mvryks Application Server
                                                                 (MCP + LAN HTTP + Effect)
```

1. **Desktop ↔ Maverick:** Electron spawns and supervises `maverick --mode rpc` (via Pi's `RpcClient`), consuming `message_update`, tool execution events, and `agent_settled` for streaming UI and voice/text input.
2. **Maverick ↔ `mvryks`:**
   - **MCP (`effect/ai` `McpServer`):** Exposes typed legal capabilities (`matter_*`, `note_*`, `task_*`, `hearing_*`, `document_*`, `source_*`) with zero business logic inside MCP handlers.
   - **Pi Extensions & Skills (`.maverick/extensions/`, `.maverick/skills/`):** Supply `mvryks` Matter-context injection, UI/confirmation prompts, and legal workflow skills; disable or gate unrestricted built-in shell/write tools (`--no-builtin-tools` / `--tools` / `tool_call` hooks) when operating on legal workspaces so Maverick cannot bypass `mvryks` permissions.
3. **CLI retention:** The `maverick` CLI remains directly usable for terminal workflows and administration against the same `mvryks` MCP/service layer.

### Shared context, authority & approvals

- Every Maverick invocation binds to an explicit initiating `User` (`owner` or `staff`) and optional active `Matter` context.
- Natural-language references ("this Matter", "change its hearing date", "add this order") resolve from the current authorized context when unambiguous; Maverick asks the user only when essential inputs are missing or ambiguous.
- Maverick inherits the initiating user's permissions and Matter assignments—never implicit `owner` authority.
- **Permissions and approvals belong to `mvryks`:** Pi confirmation prompts are UX only and never substitute for `mvryks` authorization. Read/summarize operations run immediately when authorized; material or legally significant actions (approving work, marking filing-ready/sending, deleting/archiving authoritative records) require explicit human `Approval` recorded by `mvryks`.

---

## 6. SQLite and local / SMB file workspace boundary

### Ownership & topology

- **Lawyer (`owner`) machine owns both authoritative stores:**
  1. **Local SQLite database** (`@effect/sql-sqlite-node` over Node's `node:sqlite`, WAL mode, foreign keys enabled, `BEGIN IMMEDIATE` transactions, `SqliteMigrator` forward migrations). Stored locally on the `owner` machine (e.g., `%LOCALAPPDATA%\mvryks\mvryks.db` or configured local app data path).
  2. **Shared workspace root folder** on the `owner` machine, shared to `staff` over standard Windows SMB.
- **Critical SQLite constraint:** Multiple machines must **never** open or write to the SQLite file over SMB. SQLite stays strictly local to the `owner` machine's `mvryks` server process.
- **Staff LAN access:** `staff` clients access document files directly over the SMB share and access Matter records/capabilities over the `owner` machine's local-LAN HTTP/MCP service.

### Workspace folder layout & file tracking

```text
<workspace-root>/
  Matters/
    <matter-slug>-<short-id>/
      Pleadings/
      Orders/
      Notes/
      Drafts/
      External/
```

- Files live as ordinary DOCX/PDF/text files in predictable Matter folders—no proprietary blob store or custom file server.
- `mvryks` records each tracked document's `relativePath` (portable across local path on `owner` and UNC/mapped drive on `staff`), `byteSize`, `mtime`, and `sha256` hash in SQLite.

### Change detection, offline share & conflicts

- **Change detection:** When opening, listing, importing, or committing a document version, `mvryks` hashes the file on disk and compares it to the latest recorded `DocumentVersion.sha256`. A changed file registers a new `DocumentVersion` (or flags an external edit) without erasing prior version metadata.
- **Unavailable SMB share:** If the network share is unreachable from a `staff` machine (or an external path is temporarily offline), `mvryks` fails document-file operations with a typed `ShareUnavailable` error rather than silently creating a disconnected shadow database. Structured records remain readable while the `owner` HTTP/MCP service is reachable.
- **Conflicting file changes:** V1 does not implement distributed file sync, CRDTs, or automatic merge. If a file's on-disk `sha256` changed since the user/agent last read it, `mvryks` raises `FileConflict`, preserves existing version history, and asks the human to resolve (save under a new version or inspect differences).

---

## 7. Euro-Office integration

Document editing uses **Euro-Office 9.3.8** (DesktopEditors + `x2t.exe`) in local mode—no `DocService` server process, RabbitMQ, or Docker.

1. **Step 1 — Package reduction:** Produce the reduced English-only Euro-Office 9.3.8 local runtime (Word, Spreadsheet, PDF editors, `sdkjs/common`, `x2t.exe`, English dictionaries, and fonts; removing Presentation, Visio, non-English locales/help, `AdminPanel`, and `Metrics`) with required AGPL-3.0 licence notices and source obligations respected.
2. **Step 2 — Immediate Electron embedding:** Embed the reduced Euro-Office frontend and `x2t` directly inside the Electron desktop shell, opening Matter files from the local/SMB workspace.
3. **Record boundary:** Euro-Office renders and edits document bytes only. It receives no SQLite access and owns no legal state; `mvryks` owns file references, hashes, versions, and approvals.

---

## 8. Interfaces

| Interface | Role & boundary |
|---|---|
| **Desktop (Electron + React)** | Primary visual workspace (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, narrow typed preload). Hosts Today queue, Matter views, embedded Euro-Office, Review/Approvals, and Maverick dock (via Pi `--mode rpc`), supporting typed and voice instructions. |
| **Maverick (Pi 1.7.0 fork)** | Agent-native conversational and multi-step operating interface (Electron RPC dock + standalone CLI). Calls `mvryks` capabilities via MCP and Pi extensions. |
| **MCP server** | First-class typed capability surface (`effect/ai` `McpServer`) over stdio (local) and Streamable HTTP (LAN). Zero business logic. |
| **CLI** | CLI-first deterministic administration, Matter workflows, workspace bootstrap, migrations, and scripting over Effect services (`effect/cli`). |

---

## 9. Deferred scope

The following are explicitly out of V1 and must not be built prematurely:

- Multi-firm / multi-tenant hosting, departments, branches, or complex delegation hierarchies.
- Multi-machine SQLite replication or offline-first database conflict resolution.
- Real-time co-editing, live cursors, presence, and Euro-Office `DocService` / DocumentServer.
- PostgreSQL, Docker, pgvector, graph databases, or event-sourced storage.
- Automated court-filing portal submission, billing/time-tracking, and full email-server ingestion.
- Voice-pipeline infrastructure beyond what is needed once core text Maverick + Matter slices work.
