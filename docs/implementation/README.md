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

## Phase 0 & Architecture Alignment (Active — Phase 2 Paused)

> **Phase 2 (Slices 8–10) is paused** pending completion of the Phase 0 audit and staged realignment toward one long-lived `mvryks` application owner, one public `mvryks` CLI, and an embedded Pi SDK Maverick runtime.

- [Maverick Mega Prompt](maverick-mega-prompt.md) — Target architecture and 15-stage specification.
- [Phase 0 Audit](phase-0-audit.md) — Stage 0 codebase, Pi SDK, Effect 4.1.7, MCP, AG-UI/CopilotKit, and boundary audit.
- [Stage 1 & 2 Plan](stage-1-and-2-plan.md) — **Done** (`58cfe5f`): `mvryks` application owner, `JobService`, headless daemon, and single public `mvryks` CLI.
- [Stage 3 to 6 Plan](stage-3-to-6-plan.md) — Detailed slice plan for Stage 3 (capability catalogue), Stage 4 (typed HTTP transport & Electron decoupling), Stage 5 (Pi SDK Maverick runtime), and Stage 6 (runtime control contract).

## Phase 2 — Euro-Office, LAN/SMB, Approvals & External Retrieval (Paused after Slice 7)

| Order | Slice | Outcome | Spec | Status |
|---|---|---|---|---|
| 7 | Euro-Office Reduction & Embed | Reduce Euro-Office 9.3.8 (`DesktopEditors` + `x2t.exe`) and embed immediately in Electron to edit Matter files. | [07-euro-office-reduction-and-embed.md](slices/07-euro-office-reduction-and-embed.md) | done |
| 8 | LAN Service & SMB Staff Access | Expose `owner` LAN HTTP/MCP service and SMB file share for `staff` with `ShareUnavailable` and conflict guards. | `slices/08-lan-http-and-smb-staff-access.md` | planned |
| 9 | Review & Human Approvals | Submit Matter work for review and record `owner` hash-bound `Approval` / return decisions. | `slices/09-review-and-approvals.md` | planned |
| 10 | External Court-Order Retrieval | Retrieve court orders with full `ExternalSource` provenance and SHA-256 while keeping source vs verified facts distinct. | `slices/10-external-court-order-retrieval.md` | planned |
