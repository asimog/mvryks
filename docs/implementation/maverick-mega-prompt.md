<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# MAVERICK & MVRYKS — RECONCILED MEGA IMPLEMENTATION PROMPT
## Unified Local-First Legal Platform, Single Maverick (Pi SDK) Runtime, OS Worker Isolation, Composable Extensions, Extensible Legal Domain & Adaptive Application UX

> **Baseline Status (Completed):** Phase 0 **Stages 0–6** (and Phase 1 Slices 1–7) are already implemented on `master` (`58cfe5f`, `9d59dbd`, `4be5665`):
> - `mvryks` long-lived Effect TS v4 daemon (`src/service/Server.ts`), `JobService`, and SQLite authority (`src/db/`).
> - Single canonical capability catalogue (`src/capabilities/catalogue.ts`, `src/capabilities/schemas.ts`) and typed `HttpApi` + SSE transport (`src/transport/`).
> - Decoupled Electron + React shell (`apps/desktop/`) and embedded Euro-Office 9.3.8 (`4be5665`).
> - Dedicated `packages/maverick-runtime/` process embedding Pi 1.7.0 SDK (`DefaultResourceLoader`, `AgentSessionRuntime`, `SessionManager`, `SettingsManager`, `codemode`, `tool_search`, `mcp`, `mvryks-context`, `mvryks-guard`) supervised by `MaverickSupervisor` over the Runtime Control Contract.
> - **This mega prompt reconciles all subsequent architectural, security, extension, domain, and UI/UX specifications and defines Phase 0 Stages 7–18 from this baseline.**

---

## Objective

Inspect and evolve the existing `asimog/mvryks` repository into one integrated, local-first legal work platform that supports **all legal work**—litigation, transactions, contracts, compliance, advisory, legal research, document review, and due diligence—without imposing one fixed workflow.

The platform must allow lawyers and firm staff to use AI agents and composable extensions **without giving agents unrestricted access to client records, unrelated matters, documents, the filesystem, or application internals**.

Non-negotiable invariants:
- **One desktop application** (`apps/desktop/`, Electron + React).
- **One authoritative backend** (`mvryks` Effect TS v4 service).
- **One database authority** (local SQLite on the `owner` machine; never accessed directly by agents, extensions, or over SMB).
- **One canonical capability layer** (`src/capabilities/` + `src/services/`).
- **One public CLI** (`mvryks`, operating both application and agent/platform capabilities over the single backend).
- **Two distinct runtime processes** (`mvryks` application backend + `maverick` agent platform/runtime), plus **a separate OS-isolated worker process for each agent assignment profile** (`maverick-legal`, `maverick-creator`, `maverick-admin`, extensible to future profiles).
- **One agent runtime foundation** (`packages/maverick-runtime` built on Pi 1.7.0 SDK — **no Codex App Server, no Codex CLI, no second agent framework**).
- **One canonical extension contract** (manifest, SDK, dependency resolver, lifecycle, and trust model).
- **OS-enforced Windows process and filesystem isolation** (`WorkerIsolationProvider`).
- **Centralised policy, hash-bound approvals, and correlated audit**.
- **Modular, jurisdiction-neutral legal domain with core custom fields, unified scheduling, and shared Review Tables**.

Do not begin with a wholesale rewrite. Inspect working code first, preserve Stages 1–6 contracts, and implement one narrow, tested vertical slice per stage.

---

# PART I — RECONCILED ARCHITECTURAL BOUNDARIES & OWNERSHIP

## 1. Three-Way Boundary Separation

Every component belongs to one of three clear responsibilities. Never blur or duplicate them:

### A. `mvryks` — Authoritative CRM & Legal System of Record
`mvryks` owns all authoritative data, legal business rules, and record persistence:
- Workspace and firm identity.
- Users (`owner`, `staff`) and actor authentication.
- Contacts, Clients, and Parties (kept distinct).
- Matters, Matter relationships, `MatterType`, `PracticeArea`, and composable legal context (jurisdictions, governing laws, courts/forums).
- Tasks, Appointments, Meetings, Hearings, and extension-contributed events.
- Documents, `DocumentVersion`s, SHA-256 hashes, provenance, and `ExternalSource` records.
- Core `CustomFieldDefinition` and `CustomFieldValue` records (definitions, validation, provenance, audit).
- Structured matter memory & firm memory records (accepted facts, chronology, lawyer decisions, issues — distinct from agent transcripts).
- Review Table authoritative records (linked to matters, documents, or workflow records with source provenance).
- Authoritative business rules, SQLite schema/migrations, explicit `SqlClient.withTransaction` scopes, record-level authorization, hash-bound `Approval`s, and application `AuditEvent`s.
- Application lifecycle, `JobService`, and process supervision (`MaverickSupervisor`).

**Rule:** Agents and extensions **never** access SQLite directly. All authoritative mutations pass through `mvryks` application services.

### B. `maverick` — Capability, Extension & Agent Platform
Maverick owns the agent runtime, extensibility ecosystem, and security orchestration:
- Agent runtime integration (`packages/maverick-runtime` embedding Pi 1.7.0 SDK).
- Agent assignment profiles and lifecycle management.
- OS-level worker process supervision & isolation (`WorkerIsolationProvider`).
- Capability registry, discovery, and scoped tool exposure (`Legal Context Resolver`).
- Canonical extension manifest, SDK, dependency resolver, staging, validation, versioned installation, and rollback.
- MCP server/client integration, workflow execution, and skills/progressive disclosure.
- Policy enforcement orchestration (`ALLOW | DENY | REQUIRE_APPROVAL`) and approval coordination.
- Agent execution logs, session management, and security audit coordination (linked via correlation IDs).

**Rule:** Maverick **never** creates a second CRM, second legal database, or competing permission authority.

### C. Isolated Assignment Profiles (One Runtime, Shared Model Credentials, Separate Security Contexts)
All agent work runs on the single `packages/maverick-runtime` Pi SDK foundation, instantiated as **separate OS-isolated worker processes** per assignment.

- **Shared Model Provider Credentials:** `maverick-legal`, `maverick-creator`, and `maverick-admin` **share model provider credentials through the same Pi SDK model provider** (`AuthStorage` / `ModelRegistry`). Do not duplicate provider credential management across profiles, while ensuring arbitrary agent scripts/tools cannot exfiltrate raw credentials.
- **Strictly Separate Security Contexts:** Each assignment profile runs in its own OS process with its own workspace, session directory, task/compaction state, file access ACLs, capability allowlist, execution logs, and policy:

1. **`maverick-legal` (Legal):**
   - **Purpose:** Lawyer-directed work on **assigned matters only** (legal research, document analysis, evidence extraction, chronology, fact/issue analysis, drafting, document review, Review Tables, legal calculations, matter-specific workflows, proposed record updates).
   - **Isolation:** Runs in an OS-restricted worker process scoped strictly to its assigned matter workspace (`evidence/` read-only, `approved-context/` read-only, `working-drafts/` controlled RW, `proposed-changes/` RW, `scratch/` temp RW). May use approved coding/document-processing capabilities when needed without gaining unrestricted shell/FS access.
   - **Forbidden:** Reading other matters, searching all firm files without explicit scope, reading personal Windows files, reading the `mvryks` source repo or SQLite DB/secrets, modifying trusted extensions, changing permissions/policy, modifying original evidence, or approving its own protected actions.
2. **`maverick-creator` (Extension Creator):**
   - **Purpose:** Develops, modifies, tests, validates, and packages Maverick extensions, plugins, skills, MCP integrations, document/OCR/editor/browser tools, workflows, and UI components.
   - **Isolation:** Runs in an isolated development and staging workspace with dev tools (source editing, Git, PowerShell/build/test tools, approved dev APIs).
   - **Forbidden:** Default access to client matter workspaces or confidential legal documents, modifying live legal sessions, changing legal agent permissions, writing directly to `mvryks` authoritative records or production SQLite, or silently installing/activating unapproved extensions into the trusted runtime.
3. **`maverick-admin` (Firm Administrator):**
   - **Purpose:** Firm-wide operational and CRM assistance (client intake, contacts/parties management, matter creation proposals, engagement administration, conflicts-check preparation, firm tasks/scheduling, CRM data quality, operational reporting).
   - **Isolation:** Operates exclusively through `mvryks` application services with firm-level CRM scope.
   - **Forbidden:** Bypassing client/matter permissions, accessing confidential matter documents without explicit permission, silently approving conflicts or engagements, altering accepted legal facts/positions, or modifying extensions/runtime config.
4. **Extensible Profiles:** The assignment model must not hard-code these three; future profiles (e.g., dedicated Research, Drafting, Document Review, Data Analysis, Integration Development) must reuse the exact same runtime and isolation architecture.

## 2. One Backend, One Public CLI (`mvryks`), Separate Processes

- **One public CLI (`mvryks`):** Expose all CRM, legal, capability, extension, workflow, worker, approval, diagnostics, and agent operations through the single `mvryks` CLI (calling `src/capabilities/` and `src/transport/`). Do not expose separate public CLIs for Maverick, Legal, Creator, or Admin.
- **Process topology:** One `mvryks` backend daemon process + one `maverick` runtime/platform coordination + one OS-isolated worker process per active assignment profile.

## 3. Single Agent Runtime (Pi 1.7.0 SDK — No Codex)

- Pi 1.7.0 has been forked and rebranded as Maverick (`packages/maverick/` and `packages/maverick-runtime/`).
- **Do not** introduce Codex App Server, Codex CLI, a separate Legal agent framework, or a separate Creator agent framework.
- Reuse `packages/maverick-runtime/` (`createAgentSession` / `AgentSessionRuntime`, `DefaultResourceLoader`, `SessionManager`, `SettingsManager`, `bindExtensions`, `codemode`, `tool_search`, `mcp`).

---

# PART II — ELECTRON ARCHITECTURE & OS-LEVEL WORKER ISOLATION

## 4. Electron Process Separation

- **Electron Main Process:** Trusted desktop controller (lifecycle, windows, IPC, assignment/approval UI coordination, daemon startup/shutdown). Connects to `mvryks` via typed HTTP/SSE (`src/transport/Client.ts`). Owns zero SQLite connections and executes zero untrusted extension code directly.
- **Electron Renderer:** React UI with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and narrow typed preload IPC. Never receives unrestricted filesystem or process access.
- **Maverick Agent Worker:** Each assignment runs in its own OS-isolated worker process supervised via `WorkerIsolationProvider` and `MaverickSupervisor`.

## 5. Native Windows Worker Isolation (`WorkerIsolationProvider`)

UI visibility, prompts, and agent instructions are **not** security controls. `maverick-legal` must be unable to escape its assigned matter workspace at the OS level, even under malicious extension code, arbitrary generated code, path traversal (`..`), symbolic links / Windows reparse points, or child-process spawning.

- **No containers/VMs:** Do not use Docker, containers, VMs, or Windows Sandbox. Use native Windows security primitives behind a small `WorkerIsolationProvider` abstraction:
  1. **Restricted Process Identity:** Non-admin Windows restricted token / restricted SIDs (investigate AppContainer / LPAC as an optional stronger mode where Node.js compatible).
  2. **NTFS ACLs & Workspace Layout:** Per-assignment matter workspace:
     ```text
     MaverickData/matters/<matter-id>/
       evidence/          (Read-Only)
       approved-context/  (Read-Only)
       working-drafts/    (Controlled Read/Write)
       proposed-changes/  (Read/Write)
       scratch/           (Temporary Read/Write)
     ```
     Workers receive zero ACL access to other matters, firm root, SQLite DB/backups, app secrets, personal user folders, source repo, trusted extension install dirs, or other workers' session dirs.
  3. **Explicit Handle Inheritance & Environment:** Strip privileged inherited handles and secrets from worker env vars.
  4. **Windows Job Objects:** Enforce process lifetime, resource limits, child-process inheritance of the restricted token, and full tree termination on worker kill.
  5. **Controlled Network Access:** Restrict Legal network access via a controlled broker or Windows network restrictions (allowing only approved legal research, model APIs, and authorised services).
  6. **Separate Mutable State:** Every worker has its own OS process, session directory, task history, compaction state, workspace, execution logs, and recovery state.

---

# PART III — CENTRAL POLICY ENGINE, FILE BROKER & APPROVAL BINDING

## 6. Trusted Assignment Context & Policy Decisions

- **Trusted Assignment Context:** Host-created (never model-supplied): `{ actorId, assignmentId, workerId, workspaceId, matterIds, capabilities, policyVersion }`. Never use a single global `currentMatterId` as security scope.
- **Typed Policy Decisions:** Effect TS policy service returning `ALLOW | DENY | REQUIRE_APPROVAL` with reason and `policyVersion`.
- **Initial Legal Permissions:**
  - `ALLOW`: Read assigned matter metadata, read assigned evidence, extract text from evidence, read approved context, search approved legal sources, create research notes, create new draft, edit own working draft, create Review Tables, propose a change to an existing document.
  - `REQUIRE_APPROVAL`: Change or replace a lawyer-approved document, delete documents, change accepted facts, change accepted legal positions, send external communications, file documents in court.
  - `DENY`: Modify original evidence, modify trusted extension code, modify agent permissions, access another matter.
- **Enforcement at All 10 Boundaries:** Agent tool invocation, CodeMode execution, underlying capability, MCP server operations, file-access broker, document mutation service, `mvryks` application services, external integrations, extension installation/activation, and approval/filing operations.

## 7. File-Access Broker, Document States & Approval Binding

- **File-Access Broker:** Legal has no unrestricted filesystem tools. Provide explicit brokered operations (`matter.list_assigned_files`, `matter.read_evidence`, `matter.read_document`, `matter.extract_text`, `matter.create_draft`, `matter.edit_own_draft`, `matter.propose_document_change`, `matter.submit_for_approval`) with canonical path resolution, reparse-point/symlink escape rejection, and correlated audit logging.
- **Explicit Document States:**
  1. `Original evidence` (immutable after ingestion; SHA-256 preserved; text extraction produces derived artifacts).
  2. `Lawyer-approved document` (never silently overwritten; changes require proposal + approval).
  3. `Agent working document` (editable within assignment workspace; clearly marked).
  4. `Proposed change` (diff/patch linked to source doc/version, assignment, and agent).
  5. `Approved version` (created only upon valid human approval; preserves full version history).
- **Hash-Bound Approvals:** Every `Approval` binds to `{ actor, assignment, matter, resource, operation, targetDocId, targetVersion, contentHash, policyVersion, approvingUser, timestamp, decision }`. Any post-approval change to content, target, or operation invalidates the approval and requires a new one.
- **Durability & Idempotency:** Reuse Pi `SessionManager` persistence/resume/branching/recovery. Never blindly replay external side effects (filing, communications, DB mutations); require idempotency or reconciliation.

---

# PART IV — COMPOSABLE EXTENSION PLATFORM & CREATOR LIFECYCLE

## 8. Five-Layer Composable Legal Extension Architecture

Do **not** create separate plugin managers for jurisdictions, courts, contracts, search, or RAG. Build **one canonical extension system** (one YAML/JSON Schema manifest, one SDK, one dependency resolver, one lifecycle manager, one trust model) supporting five conceptual layers:
1. **Legal foundations** (shared core contracts in `mvryks` + invariant legal concepts).
2. **Practice specialisations** (Litigation, Contract drafting, Corporate advisory, M&A, Arbitration, Employment, Regulatory compliance).
3. **Jurisdiction & procedural specialisations** (India, Canada, US, Supreme Court of India, Ontario Superior Court, etc.).
4. **Knowledge & execution** (statutes, case law, citation systems, search providers, RAG/retrieval, clause libraries, procedural packs, workflows).
5. **Firm & user customisation** (firm precedents, drafting preferences, risk policies, instructions, approval rules).

### Packaging, Contracts & Discovery
- **Terminology:** Distinguish *Atomic Extensions* (e.g., `citation.canada`, `search.canlii`), *Domain Packages* (e.g., `jurisdiction.canada.ontario`, `practice.commercial-contracts`), and *Practice Profiles* (complete firm/lawyer compositions), alongside Knowledge Packs, Procedural Packs, Court/Forum Adapters, Search Providers, and Workflows. Packages compose dependencies without duplicating or taking ownership of underlying capabilities.
- **Contribution Contracts:** Support Pi-style contributions (tools, skills, commands, hooks, providers, context providers, UI panels) plus legal contracts (`JurisdictionProvider`, `CourtAdapter`, `LegalSourceProvider`, `CitationResolver`, `ProcedureProvider`, `ContractTypeProvider`, `WorkflowProvider`, `DocumentProcessor`, Review Table schemas, custom field definitions, event types).
- **Six Public Discovery Categories:** `Legal`, `Knowledge`, `Research`, `Workflows`, `Agents and Tools`, `Workspace`.
- **Legal Context Resolver:** Determines which installed capabilities activate for a given Matter/assignment using explicit precedence (`Legal records > Matter config > Firm policies > Lawyer profile > Extension defaults > Agent suggestions`); never guesses missing governing law; asks the user on conflict or omission.
- **Trust Levels & Legal-Source Integrity:** `Official` | `Verified` | `Private`. An extension never grants itself permissions or declares its knowledge legally authoritative over newer binding law; retain authority metadata, court hierarchy, date, subsequent treatment, and provenance.

## 9. Creator Lifecycle, First-Party Packs & NL Configuration

- **Protected Lifecycle:** `Development workspace -> Extension candidate -> Manifest & contract validation -> Dependency & permission review -> Automated tests -> Isolated staging execution -> Human approval -> Versioned installation -> Trusted runtime activation` (with rollback support).
- **First-Party Packs (Built on the Public Contract):** Build initial packs (*Knowledge & RAG*, *Research Studio*, *India Legal Pack*, *Litigation Pack*, *Contract Practice Pack*) obeying the exact same public extension contracts as third-party packs, before exposing **Extension Builder / Creator Mode** to users.
- **Natural-Language Practice Configuration:** Lawyers describe their practice in natural language; Maverick extracts requirements, resolves package dependencies/conflicts/permissions, presents an installation plan for lawyer approval, and generates declarative configuration (not arbitrary code).

---

# PART V — EXTENSIBLE LEGAL DOMAIN, CUSTOM FIELDS & SCHEDULING

## 10. Shared Domain Model (All Legal Work)

Generalize the V1 litigation-only domain to support **all legal work** without creating separate Matter implementations per practice area:
- **Core Entities:** `Workspace`, `User`, `Contact`, `Client`, `Matter`, `MatterType`, `PracticeArea`, `MatterAssignment` (preserve/inspect access-control semantics), `Party`, `Document`, `DocumentVersion`, `ExternalSource`, `Note`, `Task`, `Appointment`/`Meeting`/`Hearing` (composable scheduling), `Approval`, `AuditEvent`.
- **General `Matter`:** Works across Litigation, Transactional, Contract, Compliance, Advisory, Research, and Document Review. Supports **composable legal context** (applicable jurisdictions, governing laws, courts/forums, practice areas, transaction/proceeding types). Non-litigation matters **never** require court proceedings or hearings.
- **`MatterType` & `PracticeArea`:** `MatterType` (initial defaults: Litigation, Transactional, Contract, Compliance, Advisory) is user-configurable without schema changes and is **not** a closed enum or mandatory workflow engine. `PracticeArea` (Corporate, Commercial, Criminal, Civil, Family, IP, Tax, Employment, Regulatory, etc.) is separate from `MatterType`, jurisdiction, and court.
- **`Client` vs `Party`:** Kept strictly separate (preserving deduplicated `Contact` relationships).
- **No Generic `SubMatter`/`WorkItem`:** Use specialised extension-owned records (`Proceeding`, `Transaction`, `Contract`, `ComplianceProgramme`) where legally distinct.

## 11. Core Custom Field System & Unified Scheduling

- **Custom Fields (`mvryks` Core Capability):**
  - Works without extensions; one `CustomFieldDefinition` + `CustomFieldValue` system shared by core records, Matter Types, extensions, users, and firms.
  - Typed definitions (`Text`, `Long text`, `Number`, `Currency`, `Date`, `Date and time`, `Boolean`, `Single select`, `Multi-select`, `URL`) with validation rules, visibility, edit permissions, approval requirement, and explicit ownership source (`Core | MatterType | Extension | User/Firm`).
  - Typed, provenance-aware values with audit history—no opaque JSON mega-blob.
  - Disabling an extension preserves its field definitions and values (read-only/migration safe).
  - Agents can read permitted fields, update permitted values (subject to approval rules), and suggest definitions—never silently alter definitions.
- **Unified Scheduling:** Distinguish `Task`, `Appointment`, `Meeting`, `Hearing`, and extension-defined event types under one shared scheduling & notification service (never separate per-practice calendars).

---

# PART VI — APPLICATION NAVIGATION, WORKSPACES, MEMORY & REVIEW TABLES

## 12. Global Navigation, Home, Firm & Matter Workspaces

- **Persistent Global Navigation Rail:** `Home`, `Firm`, `Tasks`, `Recent threads`, `Global options` (Knowledge, Workflows, Extensions, Extension Builder / Creator Mode), `Settings / Profile`. Always visible when a Firm or Matter workspace is open. Global navigation selects an application area; contextual navigation selects an area inside a Firm or Matter.
- **Home:** Combines (1) general assistant chat, (2) Matter/Project scope selector (no matter = global thread; one matter = matter-scoped; multiple matters = explicitly scoped cross-matter work; visible scope before sending), (3) four authoritative dashboard cards (`Matters`, `Tasks`, `Upcoming events`, `Pending approvals`), (4) Continue working, and (5) Recent threads / Suggested actions.
- **Firm Workspace (Complete CRM):** Overview, **Firm CRM Manager** (persistent `maverick-admin` conversation with structured firm memory over `mvryks` services), Clients, Matters, Contacts, Parties, Engagements, Conflicts, Firm tasks/events, Activity, Settings.
- **Tasks:** Global view (`My tasks`, `Firm tasks`, `Matter tasks`, `Assigned tasks`, due dates, priority, status, pending approvals, completed work).
- **Adaptive Matter Workspace:** Overview, **CaseManager** (persistent `maverick-legal` matter coordinator with structured, provenance-aware matter memory: summary, accepted facts, chronology, instructions, lawyer decisions, issues, outstanding questions, tasks/deadlines, research findings, authorities, drafting progress, pending approvals, activity summaries), **Research** (multiple independent threads, research plans, shared RAG, authority/conflict analysis, fact-to-law, citation verification, memos), **Drafting** (multiple threads, pleadings/contracts/opinions/notices, redlining, versions, approvals), **Review Tables**, **Other** (lightweight quick chats/suggestions), Files, Documents, Proceedings (where relevant), Knowledge, Matter settings.
- **Shared Review Tables:** Reusable capability across Research, Drafting, Litigation, Contracts, Due Diligence, and Compliance. Configurable typed columns, filters/sorting/grouping, row status, assignments, comments, source citations & page/paragraph links, provenance, confidence/review state, export, human approval, and extension schemas/actions. Linked to authoritative records—never a separate DB authority.
- **Threads, `WorkspaceSession`s & Right-Pane Providers:** Purpose (`General | Research | Drafting | Review | Planning | Other`) is distinct from Scope (`global | single-matter | multi-matter`). Global threads can link to a matter after confirmation; never silently copy full transcripts between threads. Support multiple restorable Matter `WorkspaceSession`s (isolated `workspaceSessionId`, `matterId`, `activeThread`, `selectedView`, `rightPaneTabs`, `activeTab`, `browserState`, `document/editorRefs`; no global `currentMatterId` security leak) and replaceable right-pane views (Browser, PDF viewer, embedded Euro-Office Document editor, File preview, Research/Review Table, extension views).

---

# PART VII — REMAINING PHASE 0 IMPLEMENTATION STAGES (STAGES 7–18)

Stages 0–6 are complete. Execute **Stages 7–18** sequentially in narrow, verified vertical slices. Before each stage, inspect the relevant code and report gaps; after each stage, run `npm run check` (`typecheck`, `lint`, `vitest`) plus stage-specific integration/process/OS tests.

### Stage 7 — Windows Worker Isolation & Trusted Assignment Identity
- Implement `WorkerIsolationProvider` (Windows restricted process token/SIDs, NTFS ACLs on per-assignment workspaces `evidence/`, `approved-context/`, `working-drafts/`, `proposed-changes/`, `scratch/`, explicit handle inheritance stripping, Windows Job Objects, controlled network broker/restrictions, separate session/credential/log dirs).
- Introduce host-created `TrustedAssignmentContext` (`actorId`, `assignmentId`, `workerId`, `workspaceId`, `matterIds`, `capabilities`, `policyVersion`).
- Share model provider credentials across assignments via Pi SDK `AuthStorage`/`ModelRegistry` without exposing raw secrets to agent scripts.
- **Verify:** Real Windows OS isolation tests (cross-matter read denied, personal files/SQLite/secrets/source repo/trusted extensions denied, `..` traversal & symlink/reparse escape denied, inherited handle denied, child process inherits restriction, Job Object kills tree, unapproved network blocked).

### Stage 8 — Policy Engine, File-Access Broker, Document States & Approval Binding
- Implement typed Effect TS policy service (`ALLOW | DENY | REQUIRE_APPROVAL` with `policyVersion` & correlated audit).
- Implement brokered `matter.*` file-access operations (no unrestricted FS tools for Legal).
- Implement explicit document states (`Original evidence`, `Lawyer-approved`, `Agent working`, `Proposed change`, `Approved version`) and hash-bound `Approval`s.
- Enforce policy across tool invocation, CodeMode, MCP, file broker, document mutation, and `mvryks` application services.
- **Verify:** Policy & approval tests (working draft edits allowed, original evidence immutable, approved doc requires approval, approval bound to doc/version/hash, expired/revoked approval rejected, CodeMode & MCP cannot bypass).

### Stage 9 — Extensible Assignment Profiles & Unified `mvryks` CLI Coverage
- Configure `maverick-legal`, `maverick-creator`, and `maverick-admin` (plus extensible profile registry) on `packages/maverick-runtime`, each running in its own isolated worker process with distinct workspace, identity, permissions, capabilities, and session storage while sharing Pi SDK model provider credentials.
- Ensure all assignment, capability, extension, approval, and worker operations are exposed through the single public `mvryks` CLI over `src/transport/`.
- **Verify:** Profile isolation tests (`maverick-creator` cannot read matters; `maverick-admin` cannot read confidential matter docs; `maverick-legal` cannot modify extensions) and single-CLI parity tests.

### Stage 10 — Standard MCP Interoperability, Legal Context Resolver & Progressive Disclosure
- Expose scoped `mvryks` capabilities via standard MCP (`effect/ai` `McpServer` over stdio & LAN HTTP) enforcing assignment permissions.
- Implement `Legal Context Resolver` (explicit precedence hierarchy) + progressive disclosure (small core prompt, capability discovery, on-demand skills, prompt templates, matter/role instructions).
- **Verify:** Independent MCP client test, progressive disclosure token/tool scoping test, and `Legal Context Resolver` precedence tests.

### Stage 11 — Controlled Code Mode
- Enable Pi's existing `codemode` against an approved typed capability client with execution limits, cancellation, authorization enforcement, and audit logging.
- Start read-only; enable controlled writes only behind approval gates.
- **Verify:** Multi-capability workflow tests, resource/timeout limits, cancellation, and CodeMode permission-bypass denial tests.

### Stage 12 — Composable Extension Platform & Creator Lifecycle
- Implement canonical extension manifest (YAML/JSON Schema), SDK/contribution contracts, dependency resolver, trust levels (`Official | Verified | Private`), and 6 public library categories.
- Implement Creator lifecycle (dev workspace → validation → dependency/permission review → tests → isolated staging → human approval → versioned install → activation & rollback).
- **Verify:** Add-jurisdiction/add-practice without core changes, dependency conflict detection, disable-extension data preservation, rollback, and Creator-cannot-auto-activate tests.

### Stage 13 — First-Party Packs & Natural-Language Practice Configuration
- Build initial first-party packs on the exact public extension contract (*Knowledge & RAG*, *Research Studio*, *India Legal Pack*, *Litigation Pack*, *Contract Practice Pack*).
- Implement natural-language practice configuration (requirements → discovery → dependency/conflict/permission plan → lawyer approval → declarative install).
- **Verify:** Disable Research Studio without breaking `mvryks`; swap RAG provider; install Litigation + Contract together without conflict; third-party SDK test.

### Stage 14 — Extensible Legal Domain & Core Custom Field System
- Generalize `Matter` for all legal work; add user-configurable `MatterType`, separate `PracticeArea`, composable legal context (jurisdictions, governing laws, courts/forums), and `Client`/`Party` separation.
- Implement core `CustomFieldDefinition` & `CustomFieldValue` system (10 types, validation, provenance, audit, permissions, approvals, extension-contributed fields, data preservation on disable).
- **Verify:** Non-litigation matter works without proceedings/hearings; custom fields work without extensions; extension field disable preserves data; agent cannot alter protected definitions.

### Stage 15 — Unified Scheduling & Structured Provenance-Aware Memory
- Unify scheduling (`Task`, `Appointment`, `Meeting`, `Hearing`, extension-defined events) under one shared service.
- Persist structured, provenance-aware matter memory and firm memory in `mvryks` (keeping accepted facts, approved decisions, research findings, and unverified suggestions distinct from Pi transcripts).
- **Verify:** Extension-contributed event types work in shared scheduling; structured memory provenance & approval tests.

### Stage 16 — Worker Coordination & AG-UI / CopilotKit Streaming
- Coordinate resource-heavy workers (OCR, document conversion, browser automation) via `JobService` + Effect TS with crash isolation, cancellation, and restart recovery.
- Build Pi-to-AG-UI adapter and CopilotKit React integration with streaming, interruption, and disconnect recovery.
- **Verify:** Worker crash does not crash `mvryks`; AG-UI stream ordering & disconnect recovery tests.

### Stage 17 — Application Navigation, Firm CRM, Matter Workspaces, Review Tables & Multi-Session UX
- Implement persistent Global Navigation Rail, Home (general chat + 0/1/multi-matter scope selector + 4 authoritative cards), Firm Workspace + Firm CRM Manager (`maverick-admin`), and global Tasks view.
- Implement adaptive Matter Workspace + CaseManager (`maverick-legal`) + Research + Drafting, shared reusable `Review Tables` with source provenance, multiple restorable `WorkspaceSession`s, and replaceable right-pane providers (including embedded Euro-Office).
- **Verify:** Home scope modes (0/1/multi-matter), independent Research/Drafting threads, Review Tables in litigation & commercial scenarios, independent `WorkspaceSession` restoration with zero cross-matter leakage.

### Stage 18 — Clean Windows Packaging, LAN/SMB Verification & Full Acceptance
- Package `mvryks` + `maverick-runtime` + `apps/desktop` for clean Windows installation (no source repo required, user-selected Matter workspace).
- Verify two-PC Windows LAN workflow (`owner` SQLite + LAN HTTP/MCP + SMB share, `staff` client with `ShareUnavailable` & `FileConflict` handling).
- Run full security, OS isolation, policy, domain, process-failure, and UI/CLI acceptance suite.

---

# PART VIII — REQUIRED REPORTING & FINAL ACCEPTANCE

- **Before each stage:** Report existing owners, concrete gaps, affected contracts/migrations, and smallest vertical slice.
- **After each stage:** Report changed/reused/added files, exact commands run (`npm run check` + stage tests), what passed/failed/remains unverified (never claim unrun Windows OS tests as passing), and migration/compatibility risks.
- **Final Rule:** `mvryks` owns authoritative CRM & legal data. `maverick` owns the agent platform, extensions, capability orchestration, and worker supervision. One `mvryks` CLI and one backend serve all operations. One Pi-SDK runtime foundation serves `maverick-legal`, `maverick-creator`, and `maverick-admin` in separate OS-isolated processes, sharing model provider credentials while isolating workspaces, sessions, file access, and permissions.
