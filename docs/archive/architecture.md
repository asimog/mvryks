<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# mvryks & Maverick — Architecture

`mvryks` is a local-first, agent-native legal workspace for one Lawyer (`owner`) and assigned `staff`, supporting **all legal work** (litigation, transactions, contracts, compliance, advisory, legal research, document review, and due diligence). **Maverick** is its capability, extension, and agent platform built on a single **Pi 1.7.0 SDK** runtime foundation (`packages/maverick/` and `packages/maverick-runtime/`).

---

## 1. Three-Way Boundary Separation

The platform has **one desktop application**, **one authoritative backend**, **one database authority**, **one public CLI (`mvryks`)**, and **one agent runtime foundation**, separated into three clear responsibilities:

| Component | Canonical Ownership | Must Never |
|---|---|---|
| **`mvryks`** (Authoritative CRM & Legal System of Record) | Workspace/firm identity, `User`s (`owner` \| `staff`), `Contact`s, `Client`s, `Party`s, `Matter`s, `MatterType`s, `PracticeArea`s, composable legal context, `Document`s & `DocumentVersion`s (SHA-256), `ExternalSource`s, core `CustomFieldDefinition`s & `CustomFieldValue`s, unified scheduling (`Task`, `Appointment`, `Meeting`, `Hearing`, extension events), structured matter/firm memory, Review Table records, SQLite persistence, record-level authorization, hash-bound `Approval`s, `AuditEvent`s, `JobService`, and `MaverickSupervisor`. | Delegate legal authority, approvals, or database writes to agents or extensions. |
| **`maverick`** (Capability, Extension & Agent Platform) | `packages/maverick-runtime` (Pi 1.7.0 SDK host), OS-level worker isolation (`WorkerIsolationProvider`), capability discovery (`LegalContextResolver`), canonical extension manifest/SDK/dependency resolver/lifecycle, MCP integration, policy orchestration (`ALLOW \| DENY \| REQUIRE_APPROVAL`), AG-UI streaming adapter, and agent execution logs. | Create a second CRM, second legal database, second CLI, or competing permission authority. |
| **Assignment Profiles** (`maverick-legal`, `maverick-creator`, `maverick-admin`, extensible) | Isolated OS worker processes running on the single `packages/maverick-runtime` Pi SDK foundation and sharing Pi SDK model provider credentials (`AuthStorage`/`ModelRegistry`), each with its own OS security identity, workspace, session directory, capability allowlist, and policy. | Share mutable sessions, raw secrets, or filesystem ACLs across profiles, or bypass `mvryks` application services. |

---

## 2. Process & Security Topology

```text
                Electron Desktop (apps/desktop/)
        Renderer (React, sandboxed) ◀──IPC──▶ Main (Controller, zero SQLite)
                                                │
                         Typed HttpApi + SSE (src/transport/)
                                                ▼
   mvryks CLI ──────────────────────▶  mvryks Daemon (src/service/Server.ts)
                                       Effect TS v4 · Capabilities · SQLite
                                                │
                         Runtime Control Contract + WorkerIsolationProvider
                                                │
           ┌────────────────────────────────────┼────────────────────────────────────┐
           ▼                                    ▼                                    ▼
   maverick-legal                       maverick-creator                     maverick-admin
 (OS-isolated worker)                 (OS-isolated worker)                 (OS-isolated worker)
 Matter workspace ACLs                Dev/staging workspace                Firm CRM services only
```

- **One backend, one CLI, separate processes:** `mvryks` runs as one long-lived Effect TS v4 daemon (`src/service/Server.ts`). `mvryks` is the sole public CLI for both CRM/application operations and agent/platform operations.
- **Single Pi 1.7.0 SDK runtime (no Codex):** `packages/maverick-runtime/` embeds Pi 1.7.0 SDK (`createAgentSession`, `AgentSessionRuntime`, `DefaultResourceLoader`, `SessionManager`, `SettingsManager`, `bindExtensions`, `codemode`, `tool_search`, `mcp`) behind the HTTP/SSE Runtime Control Contract. Do not introduce Codex App Server, Codex CLI, or a second agent framework.
- **Native Windows OS Isolation (`WorkerIsolationProvider`):** No Docker, containers, VMs, or Windows Sandbox. Workers run under restricted Windows tokens/SIDs, explicit NTFS ACLs (`evidence/` RO, `approved-context/` RO, `working-drafts/` controlled RW, `proposed-changes/` RW, `scratch/` temp RW), stripped inherited handles, Windows Job Objects (tree termination + resource limits), and controlled network restrictions.
- **Central Policy & Hash-Bound Approvals:** Host-created `TrustedAssignmentContext` (never model-supplied) is evaluated by `PolicyService` (`ALLOW | DENY | REQUIRE_APPROVAL`) at every boundary (tools, CodeMode, MCP, `FileBrokerService`, `DocumentService`, and `mvryks` services). `Approval`s bind to `{ actor, assignment, matter, resource, operation, targetDocId, targetVersion, contentHash, policyVersion }`.

---

## 3. Extensible Legal Domain, Custom Fields & Scheduling

- **All Legal Work:** One `Matter` model supports Litigation, Transactional, Contract, Compliance, Advisory, Legal Research, and Document Review. Non-litigation matters never require `Hearing` or `Proceeding` records.
- **Classifications & Context:**
  - `MatterType`: User-configurable classification (defaults: `Litigation`, `Transactional`, `Contract`, `Compliance`, `Advisory`), not a closed enum or mandatory workflow engine.
  - `PracticeArea`: Separate classification (`Corporate`, `Commercial`, `Criminal`, `Civil`, `Family`, `IP`, `Tax`, `Employment`, `Regulatory`, etc.).
  - **Composable Legal Context:** Matters declare applicable jurisdictions, governing laws, and courts/forums without assuming client location = governing law = dispute forum.
  - **`Client` vs `Party`:** Kept strictly separate, both linked to deduplicated `Contact` records; `MatterAssignment` governs `staff` access control.
- **Core Custom Field System:** `CustomFieldDefinition` and `CustomFieldValue` live in `mvryks` (working without extensions), supporting 10 typed fields (`text`, `long_text`, `number`, `currency`, `date`, `datetime`, `boolean`, `single_select`, `multi_select`, `url`), validation, provenance, audit, permissions/approvals, and extension-contributed fields (data preserved if an extension is disabled).
- **Unified Scheduling:** `Task` (matter-scoped or firm-level), `Appointment`, `Meeting`, `Hearing`, and extension-defined event types share one scheduling service—no incompatible per-practice calendars.
- **Provenance Invariant:** Retrieved external sources, unverified agent suggestions, structured memory (`accepted_fact`, `approved_decision`, `research_finding`), and `owner`-approved documents/versions (`original_evidence`, `lawyer_approved`, `agent_working`, `proposed_change`, `approved_version`) remain strictly distinct.

---

## 4. Composable Extension Platform

- **One Canonical Extension System:** Five conceptual layers (Legal foundations → Practice → Jurisdiction/Procedure → Knowledge/Execution → Firm/User customisation) compose through one YAML/JSON-Schema manifest, one SDK, one dependency resolver, one trust model (`Official | Verified | Private`), and **six public discovery categories** (`Legal`, `Knowledge`, `Research`, `Workflows`, `Agents and Tools`, `Workspace`).
- **Packages vs Extensions:** *Atomic Extensions*, *Domain Packages*, and *Practice Profiles* compose dependencies without duplicating or taking ownership of underlying capabilities.
- **`LegalContextResolver`:** Selects active capabilities per Matter/assignment using explicit precedence (`Legal records > Matter config > Firm policies > Lawyer profile > Extension defaults > Agent suggestions`), asking rather than guessing missing governing law.
- **Creator Lifecycle:** `maverick-creator` develops in an isolated workspace; candidates pass manifest/contract validation, dependency/permission review, automated tests, isolated staging, and **human approval** before versioned installation/activation (with rollback).
- **First-Party Packs:** Built on the exact same public contract as third-party packs (*Knowledge & RAG*, *Research Studio*, *India Legal Pack*, *Litigation Pack*, *Contract Practice Pack*).

---

## 5. Application Navigation, Workspaces & Interfaces

- **Persistent Global Navigation Rail:** `Home`, `Firm`, `Tasks`, `Recent threads`, `Global options` (Knowledge, Workflows, Extensions, Extension Builder / Creator Mode), `Settings / Profile`.
- **Home:** General assistant chat + Matter/Project scope selector (0 = global thread, 1 = matter-scoped, N = explicit multi-matter) + 4 authoritative dashboard cards (`Matters`, `Tasks`, `Upcoming events`, `Pending approvals`) + Continue working + Recent threads + Suggested actions.
- **Firm Workspace:** Complete CRM (`Overview`, `Firm CRM Manager` [`maverick-admin`], `Clients`, `Matters`, `Contacts`, `Parties`, `Engagements`, `Conflicts`, `Firm tasks/events`, `Settings`).
- **Adaptive Matter Workspace:** `Overview`, `CaseManager` (`maverick-legal`), `Research` (multiple independent threads), `Drafting` (multiple threads + revisions/approvals), `Review Tables`, `Other` (lightweight quick chats), `Files`, `Documents`, `Proceedings` (when relevant), `Knowledge`, `Matter settings`.
- **Shared Review Tables:** Reusable structured review capability across Research, Drafting, Litigation, Contracts, Due Diligence, and Compliance—linked to authoritative records with source provenance.
- **Multiple Restorable `WorkspaceSession`s & Right-Pane Providers:** Per-session UI state (no global `currentMatterId` security leak) with replaceable right-pane views (Browser, PDF viewer, embedded Euro-Office 9.3.8, File preview, Research/Review Tables, extension views).

---

## 6. SQLite, Local / SMB File Workspace & Euro-Office

- **SQLite Locality:** `owner` machine owns local SQLite (`@effect/sql-sqlite-node` over `node:sqlite`, WAL mode, foreign keys, `BEGIN IMMEDIATE`, `SqliteMigrator`). Multiple machines must **never** open SQLite over SMB. `staff` machines access document files over Windows SMB and records over `owner`'s LAN HTTP/MCP service, guarded by `ShareUnavailable` and `FileConflict` (SHA-256).
- **Euro-Office 9.3.8:** Reduced local embed inside Electron (`DesktopEditors` + `x2t.exe`, no `DocService`/RabbitMQ/Docker). Edits document bytes only; `mvryks` owns file references, hashes, versions, and approvals.

---

## 7. Effect TS v4 Application Boundary

- **Capabilities over generic CRUD:** Canonical definitions in `src/capabilities/` (`Schema` inputs/outputs, `Schema.TaggedError` domain errors: `Unauthorized`, `NotFound`, `ValidationFailed`, `ShareUnavailable`, `FileConflict`, `ApprovalRequired`, `StorageError`).
- **Service design:** `Context.Service` + `Layer`s with `Effect<A, E, never>` public methods, `Effect.gen` workflows, `Effect.fn` tracing, `SqlClient.withTransaction` for mutations + `AuditEvent`s, and `NodeRuntime.runMain` at entrypoints.

---

## 8. Deferred Scope

Explicitly out of scope until required by a concrete stage:
- Multi-firm / multi-tenant hosting, distributed SQLite replication, or CRDT offline database sync.
- Real-time co-editing / Euro-Office `DocService`, PostgreSQL, Docker, containers, VMs, or graph databases.
- Automated court-filing portal submission, billing/time-tracking, and full email-server ingestion.
