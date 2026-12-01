<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# mvryks — Implementation Index

Vertical-slice build order for `mvryks`. Architectural boundaries, domain entities, and deferred scope live in [Architecture](../architecture.md); this index defines sequence only.

## Rules

- Build one vertical slice at a time in the order below.
- Write and validate each slice specification under `docs/implementation/slices/` before starting the next; convert its status to a link when written.
- Do not create specifications for features marked deferred in [Architecture](../architecture.md).

## Phase 1 — Core Local & Agent-Native Product

| Order | Slice | Outcome | Spec | Status |
|---|---|---|---|---|
| 1 | Workspace & Staff | Initialize `owner` SQLite DB, local workspace root, `staff` identities, and actor resolution. | [01-workspace-and-staff.md](slices/01-workspace-and-staff.md) | done |
| 2 | Clients, Matters & Assignments | Create clients/contacts, open Matters (notes-first or client-linked), and assign `staff`. | [02-clients-matters-and-assignments.md](slices/02-clients-matters-and-assignments.md) | done |
| 3 | Maverick Harness & Matter Context | Rebrand Pi 1.7.0 as `maverick`, wire `mvryks` MCP server, and retrieve Matter context/summaries in natural language. | [03-maverick-harness-and-matter-context.md](slices/03-maverick-harness-and-matter-context.md) | done |
| 4 | Notes, Tasks & Hearings | Create notes, assign tasks (assignor-owned due dates), and manage hearings/upcoming schedule via services, MCP, and CLI. | [04-notes-tasks-and-hearings.md](slices/04-notes-tasks-and-hearings.md) | done |
| 5 | Local Documents & Versions | Store/retrieve files in Matter folders, track SHA-256 hashes and `DocumentVersion`s, and detect `FileConflict`. | [05-local-documents-and-versions.md](slices/05-local-documents-and-versions.md) | done |
| 6 | Desktop Shell & Maverick RPC | Launch Electron + React UI (Today queue, Matter views) with Maverick integrated via Pi `--mode rpc`. | [06-desktop-shell-and-maverick-rpc.md](slices/06-desktop-shell-and-maverick-rpc.md) | done |

## Phase 0 & Architecture Alignment (Active — Stages 7–18)

> **Phase 0 Stages 0–6 are complete** (`58cfe5f`, `9d59dbd`). Stages 7–18 below define the remaining vertical-slice build order; earlier Phase 2 planned slices (Slices 8–10: Approvals, External Retrieval, LAN/SMB) are superseded and integrated into Stages 8, 13, and 18.

- [Maverick Mega Prompt](maverick-mega-prompt.md) — Reconciled target architecture and 18-stage Phase 0 specification.
- [Phase 0 Audit](phase-0-audit.md) — Stage 0 codebase, Pi SDK, Effect 4.1.7, MCP, AG-UI/CopilotKit, and boundary audit.
- [Stage 1 & 2 Plan](stage-1-and-2-plan.md) — **Done** (`58cfe5f`): `mvryks` application owner, `JobService`, headless daemon, and single public `mvryks` CLI.
- [Stage 3 to 6 Plan](stage-3-to-6-plan.md) — **Done** (`9d59dbd`): Stage 3 (capability catalogue), Stage 4 (typed HTTP transport & Electron decoupling), Stage 5 (Pi SDK Maverick runtime), and Stage 6 (runtime control contract).
- [Stage 7 to 10 Plan](stage-7-to-10-plan.md) — Windows worker isolation, central policy & hash-bound approvals, extensible assignment profiles (`maverick-legal`, `maverick-creator`, `maverick-admin`), scoped MCP & `Legal Context Resolver`.
- [Stage 11 to 14 Plan](stage-11-to-14-plan.md) — Controlled Code Mode, composable extension platform & Creator lifecycle, first-party packs, extensible legal domain & core custom fields.
- [Stage 15 to 18 Plan](stage-15-to-18-plan.md) — Unified scheduling & structured memory, worker coordination & AG-UI/CopilotKit, full application UX & Review Tables, clean Windows packaging & LAN/SMB verification.
- [Stage 15 to 18 Acceptance](stage-15-to-18-acceptance.md) — Implemented slices, automated proof, and explicitly unverified items.

## Earlier Phase 2 Baseline (Slice 7 Done; Slices 8–10 Superseded by Phase 0 Stages 8, 13, 18)

| Order | Slice | Outcome | Spec | Status |
|---|---|---|---|---|
| 7 | Euro-Office Reduction & Embed | Reduce Euro-Office 9.3.8 (`DesktopEditors` + `x2t.exe`) and embed immediately in Electron to edit Matter files. | [07-euro-office-reduction-and-embed.md](slices/07-euro-office-reduction-and-embed.md) | done |
| 8 | LAN Service & SMB Staff Access | Superseded by Phase 0 **Stage 18**. | — | superseded |
| 9 | Review & Human Approvals | Superseded by Phase 0 **Stage 8**. | — | superseded |
| 10 | External Court-Order Retrieval | Superseded by Phase 0 **Stage 13**. | — | superseded |
