<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Slice 4 — Notes, Tasks & Hearings

## Goal

Add Matter-scoped working notes, assignable tasks with strict assignor/`owner` due-date authority, scheduled court hearings, and derived calendar/Today views across Effect services, `effect/ai/McpServer`, and `mvryks` CLI.

## Schema (`0003_notes_tasks_hearings`)

- `notes`: `id`, `matter_id REFERENCES matters(id)`, `title`, `body`, `author_id REFERENCES users(id)`, `created_at`, `updated_at`.
- `tasks`: `id`, `matter_id REFERENCES matters(id)`, `title`, `description`, `assignee_id REFERENCES users(id)`, `assigned_by REFERENCES users(id)`, `due_at`, `status` (`open | in_progress | done | cancelled`), `created_at`, `updated_at`.
- `hearings`: `id`, `matter_id REFERENCES matters(id)`, `forum`, `case_number`, `scheduled_at`, `purpose`, `outcome`, `created_by REFERENCES users(id)`, `created_at`, `updated_at`.

## Invariants

- Every operation enforces `requireMatterAccess(sql, actor, matterId)`.
- `TaskService.rescheduleTask`: only `owner` or `task.assignedBy` may modify `dueAt` (`Unauthorized` otherwise).
- Calendar is derived directly from `hearings.scheduled_at` and `tasks.due_at` (no separate Calendar table).

## Verification

- Test Note/Task/Hearing workflows, assignor/`owner` due-date enforcement, `staff` visibility isolation in derived calendar, MCP tools, and CLI commands.
