# mvryks — Implementation Index

Vertical-slice build order for `mvryks`. Architectural boundaries, domain entities, and deferred scope live in [Architecture](../architecture.md); this index defines sequence only.

## Rules

- Build one vertical slice at a time in the order below.
- Write and validate each slice specification under `docs/implementation/slices/` before starting the next; convert its status to a link when written.
- Do not create specifications for features marked deferred in [Architecture](../architecture.md).

## Phase 1 — Core Local & Agent-Native Product

| Order | Slice | Outcome | Spec | Status |
|---|---|---|---|---|
| 1 | Workspace & Staff | Initialize `owner` SQLite DB, local workspace root, `staff` identities, and actor resolution. | `slices/01-workspace-and-staff.md` | planned |
| 2 | Clients, Matters & Assignments | Create clients/contacts, open Matters (notes-first or client-linked), and assign `staff`. | `slices/02-clients-matters-and-assignments.md` | planned |
| 3 | Maverick Harness & Matter Context | Rebrand Pi 1.7.0 as `maverick`, wire `mvryks` MCP server, and retrieve Matter context/summaries in natural language. | `slices/03-maverick-harness-and-matter-context.md` | planned |
| 4 | Notes, Tasks & Hearings | Create notes, assign tasks (assignor-owned due dates), and manage hearings/upcoming schedule via services, MCP, and CLI. | `slices/04-notes-tasks-and-hearings.md` | planned |
| 5 | Local Documents & Versions | Store/retrieve files in Matter folders, track SHA-256 hashes and `DocumentVersion`s, and detect `FileConflict`. | `slices/05-local-documents-and-versions.md` | planned |
| 6 | Desktop Shell & Maverick RPC | Launch Electron + React UI (Today queue, Matter views) with Maverick integrated via Pi `--mode rpc`. | `slices/06-desktop-shell-and-maverick-rpc.md` | planned |

## Phase 2 — Euro-Office, LAN/SMB, Approvals & External Retrieval

| Order | Slice | Outcome | Spec | Status |
|---|---|---|---|---|
| 7 | Euro-Office Reduction & Embed | Reduce Euro-Office 9.3.8 (`DesktopEditors` + `x2t.exe`) and embed immediately in Electron to edit Matter files. | `slices/07-euro-office-reduction-and-embed.md` | planned |
| 8 | LAN Service & SMB Staff Access | Expose `owner` LAN HTTP/MCP service and SMB file share for `staff` with `ShareUnavailable` and conflict guards. | `slices/08-lan-http-and-smb-staff-access.md` | planned |
| 9 | Review & Human Approvals | Submit Matter work for review and record `owner` hash-bound `Approval` / return decisions. | `slices/09-review-and-approvals.md` | planned |
| 10 | External Court-Order Retrieval | Retrieve court orders with full `ExternalSource` provenance and SHA-256 while keeping source vs verified facts distinct. | `slices/10-external-court-order-retrieval.md` | planned |
