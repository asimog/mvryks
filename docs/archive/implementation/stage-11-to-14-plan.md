<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Detailed Implementation Plan — Stages 11 to 14
## Controlled Code Mode, Composable Extensions, First-Party Packs & Extensible Legal Domain

> **Scope:** Stage 11 (Controlled Code Mode), Stage 12 (Composable Extension Platform & Creator Lifecycle), Stage 13 (First-Party Packs & Natural-Language Practice Configuration), Stage 14 (Extensible Legal Domain & Core Custom Field System).
> **Prerequisite:** Stages 7–10 complete (Windows worker isolation, central policy, assignment profiles, scoped MCP & `LegalContextResolver`).
> **Reference:** [Reconciled Mega Prompt](maverick-mega-prompt.md) | [Stage 7–10 Plan](stage-7-to-10-plan.md)

## Session Execution Checklist (For Each Stage)
1. **Inspect first:** Read the referenced existing files in `src/`, `packages/maverick-runtime/src/`, and `src/db/migrations/` before editing.
2. **Wire through canonical seams:** Register new Effect services in `src/services/AppLayer.ts`, schemas in `src/capabilities/schemas.ts`, capabilities in `src/capabilities/catalogue.ts`, HTTP routes in `src/transport/ApiContract.ts` + `src/service/Server.ts`, client helpers in `src/transport/Client.ts`, and CLI commands in `src/cli/main.ts`.
3. **Verify:** Run `npm run check` (`npm run typecheck`, `npm run lint`, `npm test`) plus the stage's dedicated test file.

---

## Stage 11 — Controlled Code Mode

**Objective:** Enable Pi's `codemode` against an approved typed capability client inside the OS-isolated worker, starting read-only and gating writes behind `PolicyService` + `ApprovalService`.

### Slice 11A — Typed Capability Client & Execution Guardrails
- **Files:** `packages/maverick-runtime/src/sdk-host.ts`, `packages/maverick-runtime/src/extensions/mvryks-guard.ts`, `src/capabilities/catalogue.ts`, `src/services/PolicyService.ts`.
- Wire `createCodemodeExtension()` to a generated typed `mvryks` capability client bound to `TrustedAssignmentContext`.
- Enforce execution timeouts, memory/output limits, cancellation (`abort`), and correlated `AuditEvent` logging for every CodeMode script execution.
- Enforce `PolicyService` inside every capability call invoked from CodeMode (read-only capabilities allowed by default; write/mutate capabilities require `ALLOW` or `ApprovalService` hash-bound approval).
- **Verification (`tests/stage11-controlled-codemode.test.ts` + `npm run check`):**
  - Multi-capability read workflow executes cleanly; CodeMode script attempting unauthorized write, `Original evidence` mutation, cross-matter read, or OS escape is blocked by both `PolicyService` and Stage 7 OS isolation; cancellation aborts mid-run cleanly.

---

## Stage 12 — Composable Extension Platform & Creator Lifecycle

**Objective:** Build the single canonical extension system (manifest, SDK, dependency resolver, trust levels, 6 public categories) and the protected `maverick-creator` lifecycle (dev → validation → staging → human approval → versioned install → activation & rollback).

### Slice 12A — Canonical Manifest, Contribution Contracts & Dependency Resolver
- **Files:** `src/extensions/manifest.ts` (new), `src/extensions/sdk.ts` (new), `src/db/migrations/0007_extensions_and_packages.ts` (new), `src/services/ExtensionRegistryService.ts` (new), `src/services/AppLayer.ts`.
- Declarative YAML + Effect `Schema` / JSON Schema manifest: `{ id, version, kind: "atomic" | "domain-package" | "practice-profile", publicCategory: "Legal" | "Knowledge" | "Research" | "Workflows" | "Agents and Tools" | "Workspace", trustLevel: "Official" | "Verified" | "Private", requires, provides, conflicts, permissions, contributions, legalScope }`.
- Contribution interfaces: `JurisdictionProvider`, `CourtAdapter`, `LegalSourceProvider`, `CitationResolver`, `ProcedureProvider`, `ContractTypeProvider`, `WorkflowProvider`, `DocumentProcessor`, plus Pi-style tools/skills/commands/hooks/UI panels/custom fields/event types/Review Table schemas.
- Migration `0007`: `extensions`, `extension_versions`, `extension_lockfile`, `extension_staging`.
- Implement `ExtensionRegistryService`: dependency resolver (version compatibility, duplicate capability/conflict detection, explicit routing policy when multiple providers exist, reproducible lockfile); disabling/uninstalling preserves all extension-contributed data.

### Slice 12B — Creator Lifecycle, Staging & Approval Gate
- **Files:** `src/services/ExtensionLifecycleService.ts` (new), `src/capabilities/schemas.ts`, `src/capabilities/catalogue.ts`, `src/cli/main.ts`.
- Enforce: `Development workspace -> Candidate -> Manifest/Contract Validation -> Permission/Dependency Review -> Automated Tests -> Isolated Staging -> Human Approval -> Versioned Install -> Trusted Runtime Activation` + `rollback(extensionId, targetVersion)`.
- `maverick-creator` can write only to its dev/staging workspace and submit installation proposals; it **cannot** activate into the trusted runtime without human `Approval`.
- Expose via `mvryks extension list|inspect|validate|stage|approve|install|disable|rollback`.
- **Verification (`tests/stage12-extension-platform.test.ts` + `npm run check`):**
  - Dependency resolution + conflict detection; `maverick-creator` cannot self-approve or alter active trusted runtime; rollback restores prior version; disabling an extension preserves its contributed records/fields.

---

## Stage 13 — First-Party Packs & Natural-Language Practice Configuration

**Objective:** Prove the extension architecture by building initial first-party packs on the exact public extension contract, plus natural-language practice configuration.

### Slice 13A — First-Party Packs (`packages/extensions/`)
Build five initial packs obeying the exact same manifest, permission, and lifecycle contracts as third-party packs:
1. `packages/extensions/knowledge-rag/`: Document ingestion, OCR/text extraction hook, chunking/embeddings, hybrid retrieval, source-linked answers, index management (reusable by other extensions).
2. `packages/extensions/research-studio/`: Legal search orchestration, research tables, citation verification, authority analysis, research memoranda (consumes `knowledge-rag` via contract, owns no separate RAG engine).
3. `packages/extensions/india-legal/`: Indian legal taxonomy, legislation/judgment sources, Supreme Court adapter, citation conventions, initial procedural pack, legal-source authority metadata (older pack never outranks newer binding statute/judgment).
4. `packages/extensions/litigation-practice/`: Facts/chronology, issues/arguments, evidence/document refs, research-to-draft workflow, litigation templates & Review Table schemas.
5. `packages/extensions/contract-practice/`: Contract drafting/review, clause libraries, redlining/comparison, risk registers, obligation extraction, contract workspace template & Review Table schemas.

### Slice 13B — Natural-Language Practice Configuration
- **Files:** `src/services/PracticeConfigService.ts` (new), `src/capabilities/catalogue.ts`, `src/cli/main.ts`.
- Accepts natural-language practice description → extracts requirements → discovers matching packages → runs dependency/conflict/permission check → presents `PracticeInstallationPlan` for lawyer approval → installs declarative configuration.
- **Verification (`tests/stage13-first-party-packs.test.ts` + `npm run check`):**
  - Disable `research-studio` without breaking `mvryks`; swap `knowledge-rag` provider without rewriting `research-studio`; install `litigation-practice` + `contract-practice` together without conflict; add new court adapter without core changes; NL configuration produces a valid approved installation plan.

---

## Stage 14 — Extensible Legal Domain & Core Custom Field System

**Objective:** Generalize `mvryks` from litigation-only to **all legal work** and implement the core `CustomFieldDefinition` / `CustomFieldValue` system.

### Slice 14A — Generalized Legal Domain (`Matter`, `MatterType`, `PracticeArea`, `Client`/`Party`)
- **Files:** `src/db/migrations/0008_extensible_legal_domain.ts` (new), `src/domain/models.ts`, `src/domain/ids.ts`, `src/services/MatterService.ts`, `src/services/ClientService.ts`, `src/services/PartyService.ts` (new), `src/capabilities/catalogue.ts`, `src/cli/main.ts`.
- Migration `0008`:
  - `matter_types` table (user-configurable; seeded defaults: `Litigation`, `Transactional`, `Contract`, `Compliance`, `Advisory`; add/rename/deactivate without schema changes).
  - `practice_areas` table (seeded defaults: `Corporate`, `Commercial`, `Criminal`, `Civil`, `Family`, `Employment`, `Intellectual Property`, `Tax`, `Constitutional`, `Regulatory`).
  - `parties` table (distinct from `clients`, both linked to deduplicated `contacts`) and `matter_legal_context` (applicable jurisdictions, governing laws, courts/forums).
  - Add `matterTypeId` to `matters` and `matter_practice_areas` join table while preserving `MatterAssignment` access control and nullable `clientId`.
  - Ensure non-litigation matters never require `Hearing` or `Proceeding` records.

### Slice 14B — Core Custom Field System (`src/services/CustomFieldService.ts`)
- **Files:** `src/db/migrations/0009_custom_fields.ts` (new), `src/services/CustomFieldService.ts` (new), `src/services/AppLayer.ts`, `src/capabilities/schemas.ts`, `src/capabilities/catalogue.ts`, `src/cli/main.ts`.
- Migration `0009`:
  - `custom_field_definitions`: `id`, `name`, `label`, `description`, `dataType` (`text | long_text | number | currency | date | datetime | boolean | single_select | multi_select | url`), `entityKind`, `required`, `defaultValueJson`, `validationJson`, `allowedValuesJson`, `visibility`, `editPermission`, `approvalRequired`, `sourceKind` (`core | matter_type | extension | user_firm`), `sourceRef`, `active`, timestamps.
  - `custom_field_values`: `id`, `definitionId`, `entityKind`, `entityId`, `valueJson`, `provenance`, `updatedBy`, `performerKind`, timestamps, plus audit history.
- Implement `CustomFieldService` with type validation, provenance, audit, permission/approval enforcement (`maverick-legal` can read permitted fields, update permitted values subject to approval, and suggest definitions—never silently alter definitions).
- Extension-contributed fields use the exact same tables; disabling an extension marks its definitions read-only/preserved without deleting values.
- **Verification (`tests/stage14-domain-and-custom-fields.test.ts` + `npm run check`):**
  - Create non-litigation Contract/Advisory/Compliance matters without hearings; configure `MatterType` without schema change; create/validate custom fields without extensions; contribute & disable extension fields while preserving data; agent updates permitted value, is blocked from altering protected definition, and triggers `ApprovalRequired` on approval-gated fields; `Client` and `Party` remain distinct.
