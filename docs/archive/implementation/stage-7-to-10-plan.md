<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Detailed Implementation Plan — Stages 7 to 10
## OS Worker Isolation, Policy & Approvals, Assignment Profiles & Scoped Interoperability

> **Scope:** Stage 7 (Windows Worker Isolation & Trusted Assignment Identity), Stage 8 (Central Policy Engine, File-Access Broker, Document States & Hash-Bound Approvals), Stage 9 (Extensible Assignment Profiles & Unified `mvryks` CLI), Stage 10 (Standard MCP Interoperability, `Legal Context Resolver` & Progressive Disclosure).
> **Baseline:** Commit `9d59dbd` (Stages 3–6 complete on `master`).
> **Reference:** [Reconciled Mega Prompt](maverick-mega-prompt.md) | [Stage 3–6 Plan](stage-3-to-6-plan.md)

## Session Execution Checklist (For Each Stage)
1. **Inspect first:** Read the referenced existing files in `src/services/`, `src/capabilities/`, `src/transport/`, `packages/maverick-runtime/src/`, and `src/db/migrations/` before editing.
2. **Wire through canonical seams:** Register new Effect services in `src/services/AppLayer.ts` (`AppServices`, `makeCoreAppLayer`), schemas in `src/capabilities/schemas.ts`, capabilities in `src/capabilities/catalogue.ts`, HTTP routes in `src/transport/ApiContract.ts` + `src/service/Server.ts`, client helpers in `src/transport/Client.ts`, and CLI commands in `src/cli/main.ts`.
3. **Verify:** Run `npm run check` (`npm run typecheck`, `npm run lint`, `npm test`) plus the stage's dedicated test file; report any Windows-specific OS tests separately if run on a non-Windows host.

---

## Pre-Stage 7 Baseline & Gaps

1. `MaverickSupervisor` (`src/services/MaverickSupervisor.ts`) supervises a single `ActiveRuntimeProcess` (`packages/maverick-runtime/dist/bin.js`) without Windows OS-level process/filesystem isolation, restricted tokens, or Job Object tree termination.
2. `packages/maverick-runtime/src/extensions/mvryks-guard.ts` is an in-process Pi hook rather than a host-enforced policy engine with `TrustedAssignmentContext`, brokered `matter.*` file access, document states, and hash-bound `Approval`s.
3. Only one generic runtime profile exists rather than isolated `maverick-legal`, `maverick-creator`, and `maverick-admin` worker processes sharing Pi SDK model provider credentials (`AuthStorage`/`ModelRegistry`).
4. `src/mcp/server.ts` does not yet scope exposed capabilities dynamically by `TrustedAssignmentContext` and `Legal Context Resolver`.

---

## Stage 7 — Windows Worker Isolation & Trusted Assignment Identity

**Objective:** Enforce native Windows OS-level process and filesystem isolation for agent workers behind `WorkerIsolationProvider`, and bind every worker to a host-created `TrustedAssignmentContext` while sharing Pi SDK model provider credentials.

### Slice 7A — `TrustedAssignmentContext` & Per-Assignment Workspace Layout
- **Files:** `src/domain/assignment.ts` (new), `src/domain/ids.ts`, `src/services/WorkerWorkspaceService.ts` (new), `src/services/AppLayer.ts`.
- Define `AssignmentProfileId`: `"maverick-legal" | "maverick-creator" | "maverick-admin" | (string & {})`.
- Define `TrustedAssignmentContext` Schema: `{ actorId, assignmentId, workerId, profileId, workspaceId, matterIds: ReadonlyArray<MatterId>, capabilities: ReadonlyArray<string>, policyVersion: string }`. Host-constructed only (never accepted from model/tool payloads); remove any reliance on a global `currentMatterId` for security scope.
- Implement `WorkerWorkspaceService` (`Context.Service` + `Layer`):
  - Provisions isolated per-assignment workspace directories under `MaverickData/matters/<matter-id>/`:
    - `evidence/` (RO)
    - `approved-context/` (RO)
    - `working-drafts/` (controlled RW)
    - `proposed-changes/` (RW)
    - `scratch/` (temp RW)
  - Provisions separate per-worker `sessions/`, `logs/`, and `compaction/` directories outside the Matter folder.

### Slice 7B — Native Windows `WorkerIsolationProvider`
- **Files:** `src/services/WorkerIsolationProvider.ts` (new), `src/services/MaverickSupervisor.ts`, `packages/maverick-runtime/src/bin.ts`, `packages/maverick-runtime/src/sdk-host.ts`.
- Implement `WorkerIsolationProvider` (small platform abstraction; native Windows implementation first — no Docker, containers, VMs, or Windows Sandbox):
  - **Restricted Process Identity:** Launch worker under a non-admin Windows restricted token / restricted SIDs (investigate AppContainer / LPAC as an optional stronger mode).
  - **NTFS ACLs:** Apply explicit ACLs per assignment workspace matching Slice 7A; deny access to other matters, firm root, SQLite DB/backups, app secrets, personal user folders, source repo, trusted extension install dirs, and other workers' session dirs.
  - **Handle & Env Hygiene:** Strip inherited handles (`bInheritHandles = false`) and remove sensitive host env vars before spawning.
  - **Windows Job Objects:** Assign worker to a Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` + resource limits) so child processes inherit the restricted token and terminating the worker kills the entire process tree.
  - **Network Restrictions:** Controlled network broker or Windows network restrictions allowing only approved model APIs and authorised services.
  - **Shared Pi SDK Model Credentials:** Share model provider credentials across profiles via Pi SDK `AuthStorage` / `ModelRegistry` without exposing raw provider secrets to arbitrary agent scripts.
- Update `MaverickSupervisor` (`src/services/MaverickSupervisor.ts`) to launch, track, and terminate workers through `WorkerIsolationProvider` keyed by `assignmentId`.
- **Verification (`tests/stage7-worker-isolation.test.ts` + `npm run check`):**
  - Real Windows OS tests: Legal reads assigned `evidence/`, fails at OS level to read another matter, personal Windows files, SQLite DB, app secrets, source repo, trusted extensions, or another worker's session; rejects `..` traversal, symlinks/reparse points, and inherited handles; child processes retain restricted token; Job Object kill terminates child processes; unapproved network blocked.

---

## Stage 8 — Central Policy Engine, File-Access Broker, Document States & Approval Binding

**Objective:** Enforce typed policy decisions (`ALLOW | DENY | REQUIRE_APPROVAL`) across all 10 boundaries, replace unrestricted Legal filesystem access with a brokered `matter.*` service, and enforce document states with hash-bound `Approval`s.

### Slice 8A — Central Policy Service & Audit Correlation
- **Files:** `src/services/PolicyService.ts` (new), `src/services/AuditService.ts`, `src/services/AppLayer.ts`.
- Implement `PolicyService` evaluating `(TrustedAssignmentContext, capability, action, resource, docState?, ownership?)` → `{ decision: "ALLOW" | "DENY" | "REQUIRE_APPROVAL", reason: string, policyVersion: string }`.
- Implement default Legal policy matrix (`ALLOW`: read metadata/evidence/approved-context, extract text, search approved sources, research notes, create/edit own working draft, Review Tables, propose change; `REQUIRE_APPROVAL`: modify/replace lawyer-approved doc, delete doc, change accepted facts/positions, send external comms, court filing; `DENY`: modify original evidence, modify trusted extensions, modify permissions, cross-matter access).
- Correlate `AuditService` records and agent execution logs via `correlationId`.

### Slice 8B — `matter.*` File-Access Broker, Document States & Hash-Bound Approvals
- **Files:** `src/db/migrations/0006_document_states_and_approvals.ts` (new), `src/domain/models.ts`, `src/services/FileBrokerService.ts` (new), `src/services/ApprovalService.ts` (new), `src/services/DocumentService.ts`, `src/capabilities/schemas.ts`, `src/capabilities/catalogue.ts`, `src/mcp/server.ts`, `packages/maverick-runtime/src/extensions/mvryks-guard.ts`.
- Migration `0006`:
  - Add document state column/enum (`original_evidence`, `lawyer_approved`, `agent_working`, `proposed_change`, `approved_version`) and provenance columns on `documents` / `document_versions`.
  - Add `approvals` table binding `{ id, actorId, assignmentId, matterId, resource, operation, targetDocId, targetVersion, contentHash, policyVersion, decidedBy, decidedAt, decision, rationale, expiresAt }`.
- Implement `FileBrokerService` + capabilities in `src/capabilities/`:
  - `matter.list_assigned_files`, `matter.read_evidence`, `matter.read_document`, `matter.extract_text`, `matter.create_draft`, `matter.edit_own_draft`, `matter.propose_document_change`, `matter.submit_for_approval`.
  - Canonical path resolution + symlink/reparse-point rejection + matter-scope validation + audit event.
- Implement `ApprovalService`: any post-approval change to content, target, or operation invalidates the approval and raises `ApprovalRequired` (`src/domain/errors.ts`).
- Wire `PolicyService` enforcement into tool invocation, CodeMode, MCP (`src/mcp/server.ts`), `FileBrokerService`, `DocumentService`, and `src/capabilities/catalogue.ts`.
- **Verification (`tests/stage8-policy-and-approvals.test.ts` + `npm run check`):**
  - Legal creates/edits own working draft; cannot modify original evidence; cannot overwrite lawyer-approved doc without approval; approval for Doc A / Hash 1 cannot authorize Doc B or Hash 2; expired/revoked approval rejected; CodeMode, direct MCP, and direct service calls cannot bypass `PolicyService`.

---

## Stage 9 — Extensible Assignment Profiles & Unified `mvryks` CLI

**Objective:** Instantiate `maverick-legal`, `maverick-creator`, and `maverick-admin` (plus extensible profile definitions) as isolated worker processes on `packages/maverick-runtime`, all operable via the single public `mvryks` CLI.

### Slice 9A — Assignment Profile Registry & Per-Profile Worker Isolation
- **Files:** `src/services/AssignmentProfileService.ts` (new), `src/services/MaverickSupervisor.ts`, `src/services/AppLayer.ts`, `src/transport/ApiContract.ts`, `src/service/Server.ts`, `src/transport/Client.ts`.
- Register extensible profile definitions (`maverick-legal`, `maverick-creator`, `maverick-admin`, plus future profiles like `research`, `drafting`, `review`).
- Each profile specifies workspace type, capability allowlist, policy ruleset, and default skills/instructions—while sharing `packages/maverick-runtime` Pi SDK and Pi SDK `AuthStorage`/`ModelRegistry`.
- `maverick-creator` gets an isolated dev/staging workspace (git/build/test tools) with zero default access to client matters, production SQLite, or live legal sessions.
- `maverick-admin` gets firm-CRM `mvryks` service capabilities without confidential matter document access or silent conflict/engagement approval authority.
- Update `MaverickSupervisor` and `ApiContract.ts` to manage multiple concurrent isolated worker processes keyed by `assignmentId`.

### Slice 9B — Unified `mvryks` CLI Coverage
- **Files:** `src/cli/main.ts`, `src/capabilities/schemas.ts`, `src/capabilities/catalogue.ts`.
- Expose assignment management, worker status/kill, approval listing/decision, and audit inspection through the single public `mvryks` CLI (`mvryks agent assign`, `mvryks agent workers`, `mvryks approval list|decide`, `mvryks audit list`) over `src/transport/Client.ts`.
- **Verification (`tests/stage9-assignment-profiles.test.ts` + `npm run check`):**
  - Run `maverick-legal`, `maverick-creator`, and `maverick-admin` concurrently in separate OS processes; verify shared model provider auth works, while `creator` cannot read matter files, `admin` cannot read confidential matter docs, and `legal` cannot access dev/extension dirs; verify all operations work via `mvryks` CLI.

---

## Stage 10 — Standard MCP Interoperability, `Legal Context Resolver` & Progressive Disclosure

**Objective:** Expose scoped `mvryks` capabilities over standard MCP, implement `Legal Context Resolver` with explicit precedence, and enforce progressive disclosure so agents load only relevant tools and skills.

### Slice 10A — Scoped MCP Adapter (`src/mcp/server.ts`)
- **Files:** `src/mcp/server.ts`, `src/mcp/bin.ts`.
- Filter exposed MCP tools by `TrustedAssignmentContext` + `PolicyService` (stdio + Streamable HTTP for LAN), never exposing all firm tools by default, and return `JobId` references for long-running jobs.

### Slice 10B — `LegalContextResolver` & Progressive Disclosure
- **Files:** `src/services/LegalContextResolver.ts` (new), `src/services/AppLayer.ts`, `packages/maverick-runtime/src/resources.ts`, `packages/maverick-runtime/src/sdk-host.ts`.
- Implement `LegalContextResolver` using explicit precedence: `Legal records > Matter config > Firm policies > Lawyer profile > Extension defaults > Agent suggestions`. Never silently guess missing governing law; return structured missing-context prompts when conflicting or absent.
- Keep core system prompt minimal; load capability discovery (`tool_search`), on-demand skills, prompt templates, and matter/role instructions dynamically.
- **Verification (`tests/stage10-mcp-and-context-resolver.test.ts` + `npm run check`):**
  - Independent MCP client connects, discovers only assignment-permitted tools, and fails `Unauthorized`/`ApprovalRequired` on restricted calls; `LegalContextResolver` selects Ontario contract tools for an Ontario SaaS matter without loading Indian criminal procedure; missing governing law prompts rather than guessing.
