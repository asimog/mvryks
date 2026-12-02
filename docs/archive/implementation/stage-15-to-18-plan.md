<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Detailed Implementation Plan — Stages 15 to 18
## Scheduling, Structured Memory, Workers & AG-UI, Full Application UX & Windows LAN Packaging

> **Scope:** Stage 15 (Unified Scheduling & Structured Provenance-Aware Memory), Stage 16 (Worker Coordination & AG-UI / CopilotKit Streaming), Stage 17 (Global Navigation, Home, Firm CRM, Adaptive Matter Workspaces, Shared Review Tables & Multi-Session UX), Stage 18 (Clean Windows Packaging, Two-PC LAN/SMB Verification & Full Acceptance).
> **Prerequisite:** Stages 11–14 complete (Controlled Code Mode, Composable Extensions, First-Party Packs, Extensible Legal Domain & Custom Fields).
> **Reference:** [Reconciled Mega Prompt](maverick-mega-prompt.md) | [Stage 11–14 Plan](stage-11-to-14-plan.md)

## Session Execution Checklist (For Each Stage)
1. **Inspect first:** Read the referenced existing files in `src/`, `packages/maverick-runtime/src/`, `apps/desktop/`, and `src/db/migrations/` before editing.
2. **Wire through canonical seams:** Register new Effect services in `src/services/AppLayer.ts`, schemas in `src/capabilities/schemas.ts`, capabilities in `src/capabilities/catalogue.ts`, HTTP routes in `src/transport/ApiContract.ts` + `src/service/Server.ts`, client helpers in `src/transport/Client.ts`, and CLI commands in `src/cli/main.ts`.
3. **Verify:** Run `npm run check` (`npm run typecheck`, `npm run lint`, `npm test`) plus the stage's dedicated test file.

---

## Stage 15 — Unified Scheduling & Structured Provenance-Aware Memory

**Objective:** Unify tasks, appointments, meetings, hearings, and extension-defined events into one coherent scheduling model, and persist structured, provenance-aware Matter and Firm memory in `mvryks` distinct from Pi transcripts.

### Slice 15A — Unified Scheduling (`src/services/ScheduleService.ts`)
- **Files:** `src/db/migrations/0010_unified_scheduling.ts` (new), `src/domain/models.ts`, `src/services/TaskService.ts`, `src/services/HearingService.ts`, `src/services/ScheduleService.ts` (new), `src/services/AppLayer.ts`, `src/capabilities/catalogue.ts`, `src/cli/main.ts`.
- Migration `0010`:
  - Allow `tasks.matterId` to be nullable (supporting firm-level tasks without a matter, while matter tasks link to their matter; explicit `ownerId` and `scope`).
  - Add `schedule_events` table: `id`, `kind` (`appointment | meeting | hearing | deadline | reminder | <extension-event-kind>`), `matterId?`, `hearingId?`, `title`, `startsAt`, `endsAt?`, `participantsJson`, `extensionId?`, `metadataJson`, timestamps.
- Expose unified scheduling & notification capabilities in `src/capabilities/` and `mvryks` CLI without creating separate per-practice calendars.

### Slice 15B — Structured Matter & Firm Memory (`src/services/StructuredMemoryService.ts`)
- **Files:** `src/db/migrations/0011_structured_memory.ts` (new), `src/services/StructuredMemoryService.ts` (new), `src/services/AppLayer.ts`, `src/capabilities/catalogue.ts`, `src/cli/main.ts`.
- Migration `0011`:
  - `memory_entries` table: `id`, `scopeKind` (`"matter" | "firm"`), `matterId?`, `category` (`summary | accepted_fact | chronology | instruction | lawyer_decision | legal_issue | open_question | research_finding | authority | drafting_progress | activity_summary`), `verificationState` (`accepted | approved_decision | research_finding | unverified_suggestion`), `content`, `sourceRefsJson`, `proposedBy`, `approvedBy?`, timestamps.
- Enforce that `CaseManager` (`maverick-legal`) and `Firm CRM Manager` (`maverick-admin`) propose updates through `StructuredMemoryService`; `accepted_fact` and `approved_decision` require human `Approval` and remain distinct from `unverified_suggestion` and Pi transcripts.
- **Verification (`tests/stage15-scheduling-and-memory.test.ts` + `npm run check`):**
  - Firm-level tasks without a matter; extension-contributed event types (e.g., contract renewal, closing date) alongside litigation hearings in one query; `CaseManager` cannot promote `unverified_suggestion` to `accepted_fact` without approval; source references preserved.

---

## Stage 16 — Worker Coordination & AG-UI / CopilotKit Streaming

**Objective:** Coordinate resource-heavy workers (OCR, document conversion, browser automation) via `JobService` + Effect TS with crash isolation, and connect `packages/maverick-runtime` to React via a Pi-to-AG-UI adapter and CopilotKit.

### Slice 16A — Supervised Heavy Workers (`JobService` + `WorkerIsolationProvider`)
- **Files:** `src/services/JobService.ts`, `src/services/ConverterService.ts`, `src/services/WorkerIsolationProvider.ts`, `src/capabilities/catalogue.ts`.
- Run heavy/unstable operations (OCR, document conversion, browser automation) in isolated worker processes with timeouts, cancellation, structured progress events, and crash recovery.
- Ensure a worker crash marks the job `failed` without crashing `mvryks` or corrupting source documents.

### Slice 16B — Pi-to-AG-UI Adapter & CopilotKit Integration
- **Files:** `packages/maverick-runtime/src/agui-adapter.ts` (new), `packages/maverick-runtime/src/control-server.ts`, `src/service/Server.ts`, `src/transport/Client.ts`, `apps/desktop/src/`.
- Map Pi `AgentSessionEvent`s (`message_update`, tool calls/results, run lifecycle, approval requests) to standard AG-UI events over SSE (`GET /events`).
- Support stream interruption, frontend disconnect, and status/history recovery on reconnect.
- Wire CopilotKit in `apps/desktop/src/` for agent chat/streaming while keeping all authoritative CRM, Matter, Document, and Approval actions on the `mvryks` typed HTTP path (`src/transport/Client.ts`).
- **Verification (`tests/stage16-workers-and-agui.test.ts` + `npm run check`):**
  - Kill OCR/conversion worker mid-job → `mvryks` stays healthy and reports failure cleanly; AG-UI event ordering, interruption, and disconnect-reconnect recovery tests pass.

---

## Stage 17 — Application Navigation, Firm CRM, Matter Workspaces, Review Tables & Multi-Session UX

**Objective:** Implement the full adaptive desktop UX in `apps/desktop/` backed by `mvryks` application services and shared `Review Tables`.

### Slice 17A — Shared Review Tables, Threads & Workspace Sessions (`mvryks` Backend)
- **Files:** `src/db/migrations/0012_review_tables_and_sessions.ts` (new), `src/services/ReviewTableService.ts` (new), `src/services/WorkspaceSessionService.ts` (new), `src/services/ThreadService.ts` (new), `src/services/AppLayer.ts`, `src/capabilities/catalogue.ts`, `src/transport/ApiContract.ts`, `src/cli/main.ts`.
- Migration `0012`:
  - `review_tables`, `review_table_columns`, `review_table_rows`: configurable typed columns, filters/sorting/grouping, row status, review assignments, comments, source citations + page/paragraph links, provenance, confidence/review state, export, and human approval—linked to matters/documents/research artifacts (never a standalone DB authority).
  - `workspace_sessions`: `workspaceSessionId`, `matterId`, `activeThreadId`, `selectedView`, `rightPaneTabsJson`, `activeTab`, `browserStateJson`, `editorRefsJson`.
  - `threads`: supports `scope` (`global | single_matter | multi_matter`), `matterIdsJson`, and `purpose` (`General | Research | Drafting | Review | Planning | Other`) kept strictly separate from scope; linking a global thread to a matter requires confirmation and never copies full transcripts across threads.

### Slice 17B — Desktop Navigation, Workspaces & Right-Pane Providers (`apps/desktop/src/`)
- **Files:** `apps/desktop/src/App.tsx` and modular workspace components under `apps/desktop/src/`.
- **Persistent Global Navigation Rail:** `Home`, `Firm`, `Tasks`, `Recent threads`, `Global options` (Knowledge, Workflows, Extensions, Extension Builder / Creator Mode), `Settings / Profile`.
- **Home:** General assistant chat + Matter/Project scope selector (0 / 1 / multi-matter explicit scope visible before send) + 4 authoritative dashboard cards (`Matters`, `Tasks`, `Upcoming events`, `Pending approvals`) + Continue working + Recent threads + Suggested actions.
- **Firm Workspace:** Overview, **Firm CRM Manager** (`maverick-admin` persistent conversation), Clients, Matters, Contacts, Parties, Engagements, Conflicts, Firm tasks/events, Activity, Settings.
- **Global Tasks View:** `My tasks`, `Firm tasks`, `Matter tasks`, `Assigned tasks`, due dates, priority, status, pending approvals, completed work.
- **Adaptive Matter Workspace:** Overview, **CaseManager** (`maverick-legal` persistent coordinator), **Research** (multiple independent threads), **Drafting** (multiple threads + revisions/approvals), **Review Tables**, **Other** (lightweight quick chats/suggestions), Files, Documents, Proceedings (only where relevant), Knowledge, Matter settings.
- **Multiple Restorable `WorkspaceSession`s & Replaceable Right-Pane Providers:** Browser, PDF viewer, embedded Euro-Office Document editor, File preview, Research Table, Review Table, and extension-provided views. Switching matters restores independent UI state with zero global `currentMatterId` security leak.
- **Verification (`tests/stage17-ux-and-review-tables.test.ts` + `npm run check`):**
  - Home works with 0, 1, and multiple matters; dashboard cards match authoritative DB counts; Firm CRM Manager & CaseManager operate through `mvryks` services; Review Tables work for both Litigation (evidence/chronology) and Commercial (clause deviation/due diligence) with source provenance; switching `WorkspaceSession`s preserves independent browser/editor state with zero cross-matter leakage.

---

## Stage 18 — Clean Windows Packaging, LAN/SMB Verification & Full Acceptance

**Objective:** Package the complete platform for clean Windows installation and verify multi-machine LAN/SMB operation and full security/architecture acceptance criteria.

### Slice 18A — Windows Packaging & Clean-Machine Bootstrap
- Bundle `mvryks` daemon, `packages/maverick-runtime`, `apps/desktop` (Electron + React + reduced Euro-Office 9.3.8), and bundled first-party packs so the installed app runs with **zero source repository** and stores user data (`mvryks.db`, `MaverickData/`, `~/.maverick/agent`) outside the installation directory with user-selected Matter workspace root.

### Slice 18B — Two-PC Windows LAN / SMB & Full Acceptance Suite
- Verify `owner` machine (local SQLite + LAN HTTP/MCP service + Windows SMB share) + `staff` machine (UNC/mapped SMB document access + LAN HTTP/MCP calls) with `ShareUnavailable` and `FileConflict` guards.
- Run full `npm run check` (`typecheck`, `lint`, `vitest`) plus all OS isolation, policy/approval, extension lifecycle, domain/custom-field, worker-crash, and UI/CLI acceptance tests.
- **Deliverable:** Final acceptance report distinguishing verified, failed, and unverified checks (never claiming unrun Windows OS tests as passing).
