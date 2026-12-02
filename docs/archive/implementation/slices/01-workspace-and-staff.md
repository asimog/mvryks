<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Slice 1 — Workspace & Staff

## Goal

Initialize the `owner` SQLite database (`node:sqlite` via `@effect/sql-sqlite-node`), local workspace root (`<root>/Matters/`), `staff` user identities, explicit actor resolution, append-only audit logging, and the `mvryks` admin CLI.

## Schema (`0001_workspace_and_staff`)

- `workspace`: singleton installation row (`id INTEGER PRIMARY KEY CHECK (id = 1)`), `firm_name`, `root_path`, `schema_version`, `created_at`, `updated_at`.
- `users`: `id TEXT PRIMARY KEY`, `handle TEXT NOT NULL UNIQUE`, `display_name TEXT NOT NULL`, `email TEXT`, `role TEXT NOT NULL CHECK (role IN ('owner', 'staff'))`, `active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))`, `created_at`, `updated_at`.
- `audit_events`: append-only (`id`, `occurred_at`, `actor_user_id REFERENCES users(id)`, `performer_kind CHECK (performer_kind IN ('human', 'agent', 'system'))`, `matter_id`, `action`, `subject_kind`, `subject_id`, `detail_json`).
- Connection guarantees: WAL mode, 5s `busy_timeout`, `BEGIN IMMEDIATE` write transactions, and `PRAGMA foreign_keys = ON`.

## Capability Contracts

- `WorkspaceService`:
  - `initWorkspace({ firmName, rootPath, ownerHandle, ownerDisplayName, ownerEmail? })`: creates `<rootPath>/Matters`, inserts singleton `workspace` row and initial `owner` user + `AuditEvent` in one transaction. Rejects re-initialization with `ValidationFailed`.
  - `getWorkspace()`: returns current `Workspace` or fails with `NotFound`.
- `ActorService`:
  - `resolveActor(handleOrId, performerKind)`: returns active `ActorContext` or fails with `Unauthorized` if missing/inactive.
  - `createStaffUser(actor, { handle, displayName, email? })`: `owner`-only (`Unauthorized` for `staff`); rejects duplicate handles (`ValidationFailed`); emits `AuditEvent`.
  - `setUserActive(actor, userId, active)`: `owner`-only; cannot deactivate `owner` (`ValidationFailed`); emits `AuditEvent`.
  - `listUsers(actor)`: lists users in workspace.
- `AuditService`:
  - `append(input)` & `listRecent(limit?)`.

## CLI Commands (`mvryks`)

- `mvryks workspace init --firm ... --root ... --owner-handle ... --owner-name ... [--owner-email ...]`
- `mvryks workspace status`
- `mvryks staff add --actor <owner> --handle ... --name ... [--email ...]`
- `mvryks staff list --actor <handle>`
- `mvryks staff deactivate --actor <owner> --user-id <id>`

## Verification

- `npm run check` (`effect-tsgo tsc --noEmit`, `effect-tsgo oxlint --type-aware --deny-warnings` extending `@effect/tsgo/oxlint-presets/strict.json` + custom `tools/oxlint-mvryks-plugin.mjs` boundary rules, and `@effect/vitest`).
- Real temp SQLite DB + temp directory integration tests via `@effect/vitest`.
- Confirm `PRAGMA foreign_keys = 1`, singleton workspace constraint, `owner` vs `staff` authorization, transactional rollback + `AuditEvent` persistence, and CLI command execution.
