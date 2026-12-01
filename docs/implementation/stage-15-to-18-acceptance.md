<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Stages 15–18 Implementation & Acceptance

> **Scope:** Stage 15 (Unified Scheduling & Structured Memory), Stage 16 (Worker Coordination & AG-UI), Stage 17 (Navigation, Firm CRM, Matter Workspaces, Review Tables & Multi-Session UX), Stage 18 (Clean Windows packaging & LAN/SMB readiness).
> **Baseline:** Stages 11–14 complete and green.
> **Verification:** `npm run check` → typecheck, lint, 29 test files / 54 tests passing; `@mvryks/maverick-runtime` and `mvryks-desktop` build.

## What was implemented

### Stage 15 — Scheduling & structured memory
- Migration `0010`: firm/matter task scope, owner, priority, nullable matter link; shared `schedule_events`.
- `ScheduleService`: built-in and extension event kinds (`extension_contributions.contract = 'event.type'`), unified agenda combining events, hearings, and task due dates.
- `TaskService.listAll`: global task views with scope/assignee/status filters; firm tasks without a matter.
- Migration `0011` + `StructuredMemoryService`: categories, verification states, provenance, approval-bound promotion for accepted facts/decisions.
- `today.queue` now uses the unified agenda.

### Stage 16 — Workers & AG-UI
- `HeavyWorkerService` runs crash-prone work in a child process with timeout kill; jobs record success/failure without crashing `mvryks`.
- `jobs.submitWorker` capability records worker runs through `JobService`.
- `packages/maverick-runtime/src/agui-adapter.ts`: defensive mapping of Pi events to `RUN_STARTED`, `TEXT_MESSAGE_CONTENT`, `TOOL_CALL_START/RESULT`, `RUN_FINISHED`, `RUN_ERROR`.
- SSE contract now emits a parallel `agui` channel; Electron forwards `mvryks:agui:event`.

### Stage 17 — Application UX & Review Tables
- Migration `0012`: `review_tables`, `review_table_rows`, `threads`, `workspace_sessions`.
- `ReviewTableService`: typed schema, row cells, review status, assignments, comments, confidence, provenance (agent rows require provenance), owner approval.
- `ThreadService`: purpose (`general|research|drafting|review|planning|other`) is independent of scope (`global|single_matter|multi_matter`); linking a global thread requires explicit confirmation; controlled summaries rather than transcript copying.
- `WorkspaceSessionService`: independent per-matter view, right-pane tabs, browser navigation and editor references; closing preserves matter, threads, documents.
- `DashboardService`: authoritative Home cards.
- Desktop `App.tsx` rebuilt with persistent global rail (Home, Firm, Tasks, Recent threads, Global options, Settings), Home scope selector (0/1/multi-matter) with chat, Firm CRM panels, global tasks, threads, matter workspace with CaseManager/Research/Drafting/Review Tables/Documents/Knowledge, and a replaceable right pane (context, browser, Euro-Office editor, preview).
- New desktop channels for all new capabilities.

### Stage 18 — Clean packaging
- `src/packaging/layout.ts`: clean-install invariant that SQLite, `MaverickData`, extensions, runtime file, and agent directory live outside the install directory (env overridable).
- `scripts/package-windows.mjs`: assembles `app/` (source, runtime dist, first-party packs, lockfile) and writes `build-manifest.json` with user-data paths.
- `dist-package/` ignored by git.

## Automated verification

| Requirement | Test |
|---|---|
| Firm task without matter; extension event kind; unified agenda; memory provenance + approval promotion | `tests/stage15-scheduling-and-memory.test.ts` |
| Worker crash/timeout becomes failed job; daemon healthy; AG-UI mapping | `tests/stage16-workers-and-agui.test.ts` |
| Review table provenance both litigation & commercial; thread scope/purpose; global thread isolation; multi-session state isolation; dashboard counts | `tests/stage17-threads-reviewtables-sessions.test.ts` |
| Data outside install dir; packaging manifest inputs | `tests/stage18-packaging.test.ts` |

## Not verified / deferred

- Real two-PC Windows LAN + SMB session (Stage 18B) was not run; the existing `ShareUnavailable`/`FileConflict` guards remain the contract.
- Screenshot/visual verification of the Electron renderer was not performed; ownership/isolation is proven by service tests.
- Engagements and Conflicts panels are placeholders until extension/workflow contributions define their records; they are not second authorities.
- Third-party executable extension providers still run only in isolated workers; no backend extension host.
- Packaging script assembles a layout; creating a signed Windows installer is out of scope for this slice.
