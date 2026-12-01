<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Slice 2 — Clients, Matters & Assignments

## Goal

Support deduplicated contacts and instructing clients, notes-first or client-linked Matter intake, predictable Matter folder creation (`Pleadings/`, `Orders/`, `Notes/`, `Drafts/`, `External/`), and `owner`-controlled `staff` Matter visibility.

## Schema (`0002_clients_matters_assignments`)

- `contacts`: `id`, `kind` (`person` | `organisation`), `name`, `email`, `phone`, `notes`, `created_at`, `updated_at`.
- `clients`: `id`, `contact_id REFERENCES contacts(id)`, `reference_code`, `created_at`, `updated_at`.
- `matters`: `id`, `title`, `slug` (UNIQUE), `client_id REFERENCES clients(id)` (nullable for notes-first intake), `status` (`active` | `closed` | `archived`), `summary`, `close_disposition`, `opened_by REFERENCES users(id)`, `created_at`, `updated_at`.
- `matter_assignments`: `matter_id REFERENCES matters(id)`, `user_id REFERENCES users(id)`, `assigned_by REFERENCES users(id)`, `assigned_at`, `PRIMARY KEY (matter_id, user_id)`.

## Capability Contracts

- `ClientService`: `createClient({ kind, name, email?, phone?, notes?, referenceCode? })`, `listClients(actor)`, `getClient(actor, clientId)`.
- `MatterService`:
  - `openMatter(actor, { title, clientId?, summary? })`: generates `<kebab-title>-<shortId>`, creates `<rootPath>/Matters/<slug>/{Pleadings,Orders,Notes,Drafts,External}`, writes Matter + `AuditEvent` in one transaction.
  - `assignStaff(actor, matterId, userId)` & `unassignStaff(actor, matterId, userId)`: `owner`-only (`Unauthorized` for `staff`); rejects inactive users (`ValidationFailed`).
  - `listMatters(actor)`: `owner` sees all; `staff` sees only assigned Matters.
  - `getMatter(actor, matterId)` & `listAssignments(actor, matterId)`: checks `requireMatterAccess`.
  - `closeMatter(actor, matterId, disposition?)` & `archiveMatter(actor, matterId)`: `owner`-only.

## Verification

- Verify Matter folder tree creation, notes-first and client-linked intake, `staff` visibility isolation, `owner`-only assignment/close enforcement, and `mvryks client` / `mvryks matter` CLI commands.
