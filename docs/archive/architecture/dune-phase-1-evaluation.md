# Maverick — Phase 1 Architecture Evaluation (Dune)

**Date:** 2026-12-01  
**Repository:** `C:\dev\mvryks` (`master`)  
**Audited HEAD:** `13b5874`  
**Last code commit:** `5246c59`  
**Working tree at audit:** clean  
**Verification at audit:** `npm run typecheck` ✅ · `npm run lint` ✅ · `npm test` ✅ (6 files / 26 tests)  
**Document status:** final Phase 1 evaluation. No source code was changed.  
**Decision:** **ADOPT**.  
**Supersedes:** this document is the single Phase 1 architecture source. Deprecated legacy docs (`architecture.md` and `implementation/`) live under `docs/archive/` for history only.

> **What this document is for:** it is self-contained enough to generate implementation specifications, work packages and agent prompts directly. Every accepted decision has a stable `D` number, every implementation-status item is mapped to a phase, and every architectural rule is written as an invariant or a mechanical check.

---

## 1. Decision and invariants (ADOPT)

### 1.1 Decision

**ADOPT Dune’s architecture principles** for Maverick. Dune is not installed as a package; it is a set of rules, conventions and mechanical checks adapted to a backend-first legal application.

The adoption is deliberately scoped:

- **Adopt:** feature ownership, generated composition, one writer per durable value, typed host/client contracts, mechanical enforcement, runtime verification, feature map, progressive disclosure.
- **Do not adopt:** Dune’s Electron-specific folder names, literal transcript-card implementation, blanket `useEffect`/comment bans, or a second application framework.
- **Preserve:** the working Effect TS services, SQLite schema, Pi runtime, Electron security model, editor host, approvals and audit.

### 1.2 Invariants

These are conditions of the adoption.

1. **One application authority.** `mvryks` core owns legal records, permissions, approvals, audit and SQLite.
2. **One capability contract.** Every operation has one descriptor and one handler; HTTP, CLI, MCP, desktop and agent tools are projections of it.
3. **One persistence owner.** Only the `mvryks` daemon opens SQLite in production. CLI, MCP stdio and workers talk to it.
4. **Feature ownership.** A feature owns its contract, service, capabilities, public surface, tests and desktop UI in one folder.
5. **One writer per durable value.** Every durable record, credential, session, audit event and tool loadout has exactly one writer.
6. **Forbidden dependencies fail mechanically.** Import graph, lint, contract parity and generated-staleness checks are part of `npm run check`.
7. **Typed host and client.** The daemon is the Host; the renderer uses a typed Client. No ad-hoc channel strings.
8. **One extension registry.** One registry (`ExtensionRegistryService`) maps contracts to adapters/plugins. No second registry.
9. **No second backend or database.** No microservices, no PostgreSQL, no event store, no repository/ORM layer.
10. **Security before refactor.** Step 0 closes live authority holes before structural moves.
11. **Preserve working services.** The 43 services and 167 capabilities are the asset; refactor around them.
12. **AG-UI is transport, not authority.** Approval decisions belong to `ApprovalService`; AG-UI pauses/resumes the run.
13. **CopilotKit is OSS, headless and optional.** No Intelligence, no CopilotKit runtime/backend, no durable state in CopilotKit.
14. **Maverick owns the workflow schema.** Workflows are typed state machines; legal steps are locked adapters.
15. **Legal content is signed.** Jurisdiction/court/statute/procedure adapters are lawyer-approved, cited and effective-dated.
16. **Skills follow Agent Skills.** Every skill uses `SKILL.md` and the `agentskills.io` specification.
17. **Plugins are bundles.** “Pack” is retired. A plugin can contain skills, workflows, adapters, connectors and a profile.
18. **Derived state is computed in render.** `useEffect` is not used to synchronise state; narrow integration exceptions are allowlisted.
19. **Runtime verification is required.** Feature map + Electron E2E + screenshots, not only typechecks.
20. **One public CLI.** `mvryks`; developer commands live under `mvryks dev`/`mvryks app`.
21. **One document byte authority.** Documents owns bytes/versions/hashes; Editor is a separate feature that depends on `documents.public`.
22. **Review Inbox is a projection.** It stores only per-user read/dismiss state; it never copies records.

### 1.3 What "done" means

A capability is done when:

- it has one descriptor, one handler and one audit path;
- it is reachable from the generated HTTP/CLI/MCP/desktop surfaces;
- its feature folder contains its tests;
- its boundary is enforced by a check;
- its runtime path is covered by an E2E flow or a contract test;
- documentation/feature map is generated or updated.

### 1.4 How to use this document to generate implementation specs

Every implementation spec should start from this document, not from old stage plans. Use this template:

```text
Feature / change:
Decision IDs (D…):
Invariants that apply (§1.2):
Owning feature + folder:
Capability contracts (names, input/output schemas, permissions):
Service + transaction/audit:
Data owned (tables, hashes, versions):
Adapters/registry contracts (if any):
Desktop surface + typed commands:
Agent surface + tool loadout:
Security rules (§8):
Architecture checks that must pass (§6.10):
Tests (service, contract, E2E, screenshot):
Out of scope / deferred:
```

Do not create a new registry, a second backend, a second SQLite owner, or a capability implementation per surface. If a spec needs an exception, it must name the invariant and add a narrow, reviewed check.

---


## 2. Dune research

### 2.1 What Dune is

Dune is an internal **client framework/architecture** built for the Grok Bot Electron app, described by Lauren Tan as “Next.js for Electron apps, designed for coding agents to write.” It is not a public package; the author describes it as “a collection of ideas and principles rather than something that will open source.”

It was created because:

- the Grok Bot prototype accumulated organic architecture;
- Cursor’s Agent Window showed how main-process code leaking into the renderer causes long tasks and jank;
- agents copy the nearest pattern, so bad patterns spread.

The migration was 600+ PRs.

### 2.2 Sources and evidence tiers

- **Tier A (primary):** Lauren Tan’s launch post (2026-08-11), “All Code Is Slop (Except Mine)” (2026-11), “How I Shipped 2000 PRs Last Month” (2026-09), Cursor workshop (2026-10-28).
- **Tier B (reproduced specification):** the `Dune: Agent-friendly architecture` text (gist, 2026-08-12), quoted by independent write-ups.
- **Tier C (secondary):** reverse-engineering of the shipped `@anysphere/dune` bundle; used only for implementation detail, never as the specification.
- **Tier D (this document):** adaptations for Maverick.

### 2.3 Confirmed rules

**Five agent habits:** copy the nearest pattern; edit the open file; choose the shortest compiling path; avoid deleting code with hidden callers; follow the prompt even against invariants.

**Five rules:**

1. The conventional path requires fewer decisions than a shortcut.
2. Forbidden dependencies fail mechanically.
3. Every durable value has one obvious writer.
4. New product work adds isolated files rather than branches in shared roots.
5. Exceptions are narrow, explicit and reviewed as architecture changes.

**Five nouns:**

| Noun | Meaning |
|---|---|
| **Feature** | One owned folder; ~80% of a feature change stays inside it. |
| **Entrypoint** | A user-openable surface, discovered by reserved file convention. |
| **Transcript card** | A feature-owned UI block inside a conversation; chat owns the row. |
| **Client** | Durable renderer state with one writer behind named hooks/commands. |
| **Host** | Behaviour behind one typed contract; framework never imports app code. |

### 2.4 Enforcement and verification

Dune ranks enforcement:

1. directory topology;
2. static analysis / CI (dependency-graph import bans, banned APIs);
3. rules and automated review;
4. skills/playbooks;
5. style guide and human review.

Confirmed bans: React `useEffect` in product code (allowed in framework APIs), ~99% of comments, imperative timers, `electron-main` ↔ `electron-renderer` imports (not even types).

Verification: boot the real app over CDP, a **Feature Map**, custom CLIs, screenshots/video, property tests, and experimental formal methods (TLA+/Lean).

### 2.5 Scope of adoption

| Dune idea | Maverick decision |
|---|---|
| Feature-owned folders | Adopt |
| Entrypoints/cards discovered by convention | Adopt via generated manifests |
| Client with one writer | Adopt (typed Client) |
| Host behind one typed contract | Adopt (daemon) |
| Mechanical dependency bans | Adopt |
| Runtime verification + Feature Map | Adopt |
| `useEffect` ban | Adopt with narrow integration exceptions |
| Comment ban | Do not copy literally; ban conversational/history comments, keep legal invariants in reviewed docs |
| Electron folder names | Do not copy; keep `apps/desktop` |
| Transcript cards | Adapt as `ConversationCard`, not Dune’s chat-specific API |
| A “Dune” dependency | None exists; do not create one |

Dune has no answer for legal authority, approvals, SQLite ownership or multi-agent policy. Those remain Maverick’s design.

---

## 3. Current architecture and audit

### 3.1 Inventory (verified)

| Area | Files | Lines | Notes |
|---|---:|---:|---|
| `src/services` | 43 | 15,913 | Business logic, SQL, audit |
| `src/capabilities` | 30 | 5,273 | 26 domain modules + composer/registry + 964-line `schemas.ts` |
| `src/transport` | 5 | 1,382 | `HttpApi`, client, discovery, desktop channels |
| `src/mcp` | 2 | 938 | 35 hand-written MCP tools + stdio binary |
| `src/cli` | 5 | 3,063 | 29 root commands, ~2,300-line `main.ts` |
| `src/db` | 18 | 1,109 | 16 migrations + SQLite layer |
| `src/domain` | 9 | 581 | Models, errors, IDs, assignment, paths |
| `src/extensions` | 6 | 709 | Manifest, signature, semver, artifact, SDK |
| `src/service` | 2 | 901 | Daemon (`Server.ts` 930 lines) |
| `apps/desktop/src` | 16 | 1,935 | Renderer; `App.tsx` 947 lines |
| `apps/desktop/electron` | 3 | 522 | Main, preload, editor host |
| `packages/maverick-runtime/src` | 11 | 2,110 | Pi host + control server + extensions |
| `packages/maverick` | — | vendored | Pi 1.7.0 fork (“maverick”) |
| `tests` | 6 | — | 26 tests |

`src/` internal import graph: **121 files, 549 edges, 0 cycles**.

### 3.2 Process topology

```text
Electron renderer (React, sandboxed)
  → preload contextBridge
  → Electron main (zero SQLite)
  → HTTP + SSE (Bearer)
  → mvryks daemon (Effect services, capabilities, SQLite)

daemon → runtime control contract → maverick-runtime process (Pi SDK, sessions)
daemon → HTTP MCP + /worker/capabilities → OS-isolated workers (legal/creator/admin)
```

Also capable of opening SQLite: CLI standalone fallback and `mcp/bin.ts` stdio.  
Also owning Pi state: the daemon imports `SessionManager` and writes `auth.json`, while the runtime reads it.  
Also loaded in the daemon: the `@mvryks/maverick-runtime` barrel (`sdk-host`, `control-server`).

### 3.3 Dependency edges (verified)

| From → To | Edges | Assessment |
|---|---:|---|
| `services → domain` | 122 | Correct |
| `capabilities → services` | 45 | Capability adapters over services |
| `services → db` | 32 | Services own SQL |
| `capabilities → domain` | 23 | Correct |
| `mcp → services` | 17 | Second execution path (34/35 tools bypass `executeCapability`) |
| `services → extensions` | 14 | Manifest/signature helpers |
| `service → services` | 11 | Daemon composition |
| `cli → services` | 4 | Standalone fallback |
| `cli → service` | 1 | `runStandaloneApp` |
| `transport → db` | **0** | Good |
| `mcp → db` | **0** direct | Good; `mcp/bin.ts` imports `AppLayer` |
| `services → capabilities` | **0** | Good; no inversion |
| `packages/maverick-runtime → src/**` | **0** | Good at package level |
| `service → maverick-runtime` | 1 | `toAguiEvents` pulls the runtime graph into the daemon |
| `desktop-renderer → outside` | **0** | Good |
| `desktop-main → services` | 2 | `EuroOfficePlatform` |
| `desktop-main → transport` | 5 | Typed client |

**Conclusion:** import direction is largely healthy inside `src/` and the renderer; the problems are duplicated surfaces, persistence ownership and a few boundary leaks.

### 3.4 Where “one writer” is violated today

| Concern | Current sources of truth |
|---|---|
| Capability catalogue | 26 stage-named modules + hand-maintained composer (`catalogue.ts:50-85`) |
| Capability schemas | One 964-line `schemas.ts` |
| HTTP contract | `ApiContract.ts` + extra routes |
| MCP contract | 35 hand-written tools + `MCP_TOOL_META` |
| CLI contract | 29 roots + ~166 advertised `cliCommand`s (15+ nonexistent) |
| Desktop contract | 73 channel strings + untyped `invoke` |
| Runtime contract | Hand-rolled `node:http` + regex routes |
| SQLite | daemon + CLI standalone + stdio MCP |
| Pi sessions/auth | runtime + daemon (`SessionManager`, `AuthStorage`) |
| Document bytes | DocumentService + FileBroker + KnowledgeService + ConverterService |

### 3.5 Feature ownership today

- 26 capability files; 8 named by stage; several bundle 2–5 features.
- Matter split across `matter.ts` and `extensible-legal-domain-stage-14.ts`.
- Task split across `task.ts` and the dashboard/schedule stages file.
- Jobs split across `jobs.ts` and `supervised-heavy-worker-jobs-stage-16.ts`.
- Desktop: all state in `App.tsx`; eight presentational views; no feature owns its data flow.
- Runtime: separate package, but not a module/credential boundary.

This is the problem Dune addresses; it is not solved by renaming folders.

---

## 4. Implementation status coverage

This section covers every relevant item from `docs/implementation/implementation-status.md` and reconciles it with code. The status report is a baseline, not truth; code wins where they disagree.

### 4.1 Metadata and verification

| Claim | Reality | Verdict |
|---|---|---|
| Implementation commit `5246c59` | Code HEAD is `5246c59`; later commits only edit the status doc | Verified |
| Working tree clean | Clean | Verified |
| `npm run check` passes | typecheck + lint + 26 tests pass | Verified |
| Runtime/desktop builds pass | Not re-run; requires Electron/build execution | Requires runtime verification |
| Stage 18B deferred | No LAN/SMB test; binding `127.0.0.1` | Verified deferred |

### 4.2 Implemented baseline (verified)

**Domain/database:** 16 migrations (`0001`–`0016`); assignment profiles; context assemblies; firm policies; lawyer profiles; custom-field applicability; `thread_matters`; user tokens; nullable calendar matter; memory; review tables; threads; workspace sessions; scheduling; extensions; approvals; jobs; documents; audit.

**Services (43):** workspace/actor/client/matter/note/task/party/matter-type/practice-area/custom-field; schedule/hearing; document/version/file-broker/editor/converter/knowledge; policy/approval/audit/code-mode/heavy-worker/job; context assembler/legal-context resolver; extension registry/lifecycle/practice config; review table/thread/workspace session/structured memory; auth/dashboard.

**Capabilities/transport/MCP/CLI:** 26 modules; **167 unique capability names** (report says 141 — outdated); generic `capability_execute` and `capabilities run`; typed HTTP + desktop channel map; per-user bearer; service-token principal; MCP HTTP requires assignment; MCP stdio requires actor; `mcpExposedByDefault` enforced on unscoped paths.

**Runtime:** Pi in a separate process; per-assignment workers; OS isolation policy; creator fail-safe; skills via `skill_read`; `context_doc_read`; structured prompt sections; no Matter `AGENTS.md` for legal/admin; per-turn context push; assignment-tagged events; CodeMode guard; loopback egress policy; AG-UI adapter; RPC script-only.

**Desktop:** `App.tsx` split into views; per-scope chat routing; start payload forwards matter/profile/purpose/thread/isolation; workspace session persistence; editor closes on matter switch; document create/import/history/export; provider credentials; client/party/matter/firm task creation; review table create/add/status/approve; global threads; creator entry; rail/home/firm/tasks/settings; per-user token.

**Integrity:** workspace roots reject UNC/SMB/drive roots/install tree; SQLite rejects UNC; `thread_matters` filtering; custom-field ID/slug resolution; custom-field agent permissions; Ed25519 extension signatures; trusted fingerprint allowlist; transactional install/activate/disable; compensating seed rollback.

### 4.3 Report discrepancies

| Report claim | Code reality | Classification |
|---|---|---|
| 141 capability names | 167; test asserts `>140` | Report outdated |
| `document.register.sourcePath` allows agent/MCP host read | Agents/assignments are blocked; an authenticated **human** can still copy arbitrary host files | Partially implemented; report framing stale |
| Context assembler applied per turn | Assembled/pushed, but failures ignored and capabilities not applied | Partially |
| Extension seed rollback is diffed | Rollback activates a prior version; no inverse seed diff | Not implemented |
| Extension runtime materialisation | Registry only; no loader | Not implemented |
| WAL / `BEGIN IMMEDIATE` | Not implemented (`Sqlite.ts` only sets `foreign_keys`) | Documentation stale |
| 6 files / 26 tests | True | Verified |
| `requireOwner` checks role only | True; policy denies current callers, so latent | Verified defect |
| CLI typed parity | 15+ advertised commands do not exist | Report understates |
| Desktop `App.tsx` split into features | Split is presentational; state remains centralized | Partially |

### 4.4 Remaining master list (R1–R16)

| ID | Item | Disposition |
|---|---|---|
| R1 | Complete auth/authz (login/token UX, rotation, all agent/SSE/editor routes) | Step 0 + Auth feature |
| R2 | Remove `sourcePath` host file read | Step 0 |
| R3 | Binary PDF/DOCX extraction via Converter | Step 0 + Documents |
| R4 | Typed/generated MCP and CLI surfaces | D1/D2, Step 2 |
| R5 | Context output applied to tool loadout | Step 5 |
| R6 | Stronger legal system prompt | Step 5 (prompt feature) |
| R7 | Extension lifecycle (materialisation, seed diff, key UI, cycle proof, lockfile) | D7; external execution deferred; seed diff Phase 2 |
| R8 | Production packaging (compiled JS, deps, native paths, signed installer) | Step 7 |
| R9 | Desktop UX gaps (PDF viewer, editor refs, multi-window, thread chat, agenda, CRM, contacts, voice, extension builder, right pane) | D6 renderer rewrite + backlog |
| R10 | Structured memory completion (supersession, provenance, retention) | Workload 2 / Memory feature |
| R11 | Contact merge and first-class lawyer practice areas | Deferred (D13/D25 scope) |
| R12 | MCP/SSE hardening (filtering, rate limits, session auth) | Step 0/5 |
| R13 | RPC as selectable transport | Deferred |
| R14 | LAN/SMB two-PC acceptance | Deferred (Stage 18B) |
| R15 | Test coverage restoration | Step 7 / continuous |
| R16 | Release/CI gate (clean install, packaged run, platform CI) | Step 7 |

### 4.5 Bugs/regressions (B1–B19)

| ID | Severity | Issue | Status / disposition |
|---|---|---|---|
| B1 | Critical | `document.register.sourcePath` host file read/copy | Step 0: remove or broker; reject all performers |
| B2 | High | `requireOwner` checks role not `performerKind` | Step 0: require human owner |
| B3 | High | Agent-session/SSE/extra routes accept service principal / any user | Step 0: user + assignment scoping |
| B4 | High | PDF/DOCX decoded as UTF-8 | Step 0: Converter |
| B5 | High | Context capabilities not applied to tools | Step 5 |
| B6 | High | Extension seed rollback not diffed; no runtime materialisation | D7; seed diff Phase 2; external execution deferred |
| B7 | High | Packaging copies TS; repo-relative native paths | Step 7 |
| B8 | Medium | No typed per-capability MCP/CLI | D1/D2 |
| B9 | Medium | Editor refs not persisted | D6 |
| B10 | Medium | Thread-bound chat not implemented | D6 |
| B11 | Medium | Knowledge ignores provider config | Documents feature |
| B12 | Medium | Memory no supersession | Memory feature |
| B13 | Medium | No contact merge/dedup | Deferred |
| B14 | Medium | Lawyer practice areas not first-class | Deferred |
| B15 | Medium | SSE no filtering/rate limit | Step 0/5 |
| B16 | Medium | stdio MCP opens SQLite | Step 1: remove production path |
| B17 | Low | Discovery token plaintext | Accepted local risk; tighten |
| B18 | Low | Official unsigned allowlist | Operational |
| B19 | Low | Stale acceptance/report docs | Resolved by archival + this doc |

**Previously resolved (do not reopen):** shared bearer with asserted actor; desktop bypass of isolation; catalogue monolith; missing per-turn context refresh; missing extension signature verification; thread `LIKE`; UNC/repo workspace and SQLite paths; unreadable skills/legal docs; nested CodeMode MCP bypass; decorative `mcpExposedByDefault`; unused profile metadata; firm-policy slug bugs; custom-field ID/slug mismatch; creator SDK staging.

### 4.6 Gap themes

- **Architecture:** contacts/calendar/knowledge/agent-scope authority still split; context not tool loadout; auth transport-level not resource-level; extension runtime absent; RPC not transport.
- **Data/correctness:** seed rollback; memory supersession; knowledge provider config; sourcePath; `requireOwner`; approval bounds; CodeMode TTL; heavy-worker cleanup; ignored audit failures; custom-field nullable uniqueness; contact dedup.
- **Verification:** no renderer/Electron/visual/packaged/LAN/typed-parity/signature/per-turn/auth tests; stale acceptance docs.
- **Operational:** plaintext service token; Windows `0600` best-effort; manual staff token distribution; env-only trust keys; official unsigned allowlist; no rotation UI/revocation dashboard; LAN auth unexercised.

### 4.7 Deferred by design

LAN/SMB acceptance and LAN binding; signed installer; visual acceptance; engagements/conflicts; third-party executable extension backend; full structured memory/voice; firm-wide contact merge; first-class lawyer practice-area table; multi-window; RPC transport; per-user login UI/OAuth/passkeys; generated typed MCP/CLI; true extension seed diff; Word add-in/LibreOffice/agent-Word automation; MCP Apps; evals.

### 4.8 Stage assessment

- Stages 0–6: complete.
- Stages 7–10: implemented with auth/prompt/tool-loadout gaps.
- Stages 11–14: implemented.
- Stages 15–18: service/layout level.
- Stage 18B: deferred.
- Next: release hardening + architecture Phase 2, not a new vertical slice.

### 4.9 Runtime audit findings (all mapped)

| Finding | Status |
|---|---|
| Daemon loads runtime barrel | G13; Step 0/1 |
| Daemon reads Pi session JSONL | G13 |
| Daemon writes `auth.json` | G13 |
| Stdio MCP opens SQLite | G3/G14 |
| CWD-relative ACL/helper paths | §8.4 #18 |
| Discovery master token plaintext | Accepted local risk (B17) |
| Workers hold master token | G4 |
| Assignment is a plain header | G4 |
| Missing agent-route auth | G4 |
| Two worker-start paths | G14 |
| Policy allowlist drift | §8.4 #19 |
| Two prompt assemblers / `customPrompt` | §8.4 #20 |
| `.maverick` duplicate configs | §8.4 #21 |
| Extension code never executes | G8 / D7 |
| Unhashed evidence copies | §8.4 #15 |
| Pi event → AG-UI mismatch | G15 |
| Double event forwarding | G15 |
| Cumulative message payload | §8.4 #23 |
| Listener type cast | G15 |
| Runtime `/health` unauthenticated | §8.4 #14 |
| Arbitrary session paths | §8.4 #14 |
| Guard name blocklist / `MVRYKS_GUARD=off` | §8.4 #22 |
| `skill_read` absolute path | §8.4 #12 |
| `extension.validate` arbitrary path | §8.4 #13 |
| `startSession` empty capabilities | §8.4 #16 |
| Runtime bin path / `MVRYKS_MAVERICK_CLI` | §8.4 #24 |
| Stale `dist` assets | §8.4 #25 |
| No win-isolate build / packaging gaps | §8.4 #10/#25 |
| Extension root mismatch | §8.4 #25 |
| `agent.assign` path cannot reach capabilities | G14 |

No material runtime finding is left unresolved; each maps to Step 0, Step 1, the packaging step, or a named feature.

---

## 5. Domain model

### 5.1 Nouns

| Noun | Persistent state? | Authority | Who edits | Example |
|---|---|---|---|---|
| **Matter** | Yes | mvryks core | Owner/staff via capabilities | “Acme v Beta” |
| **Document** | Yes | Documents | Human/agent via capabilities | NDA.docx |
| **DocumentVersion** | Yes (immutable) | Documents | System on save | v3, SHA-256 |
| **EditorAdapter** | Config | Editor | First-party/plugin | Euro-Office, PDF.js |
| **EditorSession** | Ephemeral | Editor | System | One-document token |
| **Skill** | No business state | Plugin | Author | `SKILL.md` |
| **Workflow** | Yes (instance) | Workflows | Personal/firm/installed | Contract review |
| **Procedure (legal)** | Yes (instance) | Workflow engine + legal adapter | Lawyer-approved adapter | Court filing |
| **Legal rule** | Yes (versioned) | Jurisdiction/court/statute adapter | Lawyer-approved | “Two witnesses” |
| **ReviewTable** | Yes | ReviewTables | Human/agent rows | Due-diligence grid |
| **Task** | Yes | Tasks | Human/agent | “Obtain affidavit” |
| **Approval** | Yes (hash-bound) | ApprovalService | Human only | Approve v3 |
| **ConversationCard** | No (transient UI) | Owning feature | Feature renders, host displays | Document preview |
| **Plugin** | Yes (installed metadata) | Extension registry | Author/owner | Practice-area bundle |
| **Connector** | Config | Plugin platform | Owner | CourtListener MCP |
| **PracticeProfile** | Yes (context) | Firm/profile | Owner/lawyer | House style |
| **Agent** | Session state | Runtime | Configured by profile | Legal worker |

### 5.2 Documents and Editor (two features)

**Documents owns:** identity, matter link, path, title, type, bytes, versions, SHA-256, lifecycle/status, anchors data, provenance, approvals, import/broker, extraction, indexing.

**Editor owns:** view/edit adapters, editor sessions, dirty state, read-only, format conversion to/from editor formats, compare/diff display, anchors/comments UI, future presence/co-editing.

**Current model:** `EditorSessionService` keeps sessions in memory; Euro-Office is opened through the Electron editor host; `DocumentService` owns bytes/versions; `ConverterService` handles x2t/PDF export. There is no adapter registry yet.

**Editor adapter contract:**

```ts
interface EditorAdapter {
  id: string
  label: string
  formats: string[]                 // docx, xlsx, pdf, txt, md, ...
  modes: ("view" | "edit" | "annotate" | "compare")[]
  host: "embedded" | "external-app" | "addin" | "headless"
  open(input: { documentId: string; versionSha: string; readOnly: boolean }): Promise<EditorHandle>
  save?(handle: EditorHandle, bytes: Uint8Array, expectedSha: string): Promise<DocumentVersion>
  requiresConsent: boolean
  permissions: string[]
}
```

Adapter kinds: embedded (Euro-Office/PDF.js/text), external app (LibreOffice/Word desktop), add-in (Office.js), headless (soffice converter), automation (agent operates Word/Excel). Only embedded first-party adapters are in the first release; the rest are deferred.

**Contract:**

```text
Documents.openEditorSession(documentId, readOnly) -> {
  token, document, latestVersion, bytes, baseSha256, readOnly
}
Documents.saveVersion(token, documentId, expectedSha256, bytes) -> DocumentVersion
```

Rules:

- Editor imports only `documents.public`; Documents never imports Editor.
- Editor never writes SQLite or files directly.
- A document-scoped session token is bound to the actor and version.
- Approved documents are read-only unless a hash-bound approval exists.
- Adapters declare formats/modes; the UI offers only declared capabilities.

Initial adapters: **Euro-Office** (DOCX/XLSX edit), **PDF.js** (PDF view/annotate), **text/markdown**. Deferred: Word add-in, LibreOffice external editor, agent-operates-Word automation.

### 5.3 Procedures, workflows and adapters

**One workflow engine, two authorities:**

- **Workflow** — user/firm/installed state machine; editable; can contain any step.
- **Procedure** — legal state machine supplied by a lawyer-approved `ProcedureAdapter`; **locked** when embedded.

**Adapters (all in the one extension registry):**

- **JurisdictionAdapter** — execution mode, witnesses, notarization, e-signature, limitation, citation, stamp/registration.
- **CourtAdapter** — filing channels, forms, fees, service, formatting, deadlines.
- **StatuteAdapter** — statute/regulation source, sections, effective dates, amendments.
- **ProcedureAdapter** — legal states/transitions/guards/evidence.
- **PracticeAreaAdapter** — matter types, standard workflows, checklists, review schemas, skills, risk calibration.

No “pack” terminology.

**Workflow schema (Maverick-owned):**

```ts
interface WorkflowDefinition {
  id: string
  version: string
  scope: "personal" | "firm" | "installed"
  ownerId: string
  title: string
  description: string
  matterTypes?: string[]
  practiceAreas?: string[]
  states: WorkflowState[]
  transitions: WorkflowTransition[]
  steps: WorkflowStep[]
  triggers?: WorkflowTrigger[]     // manual | schedule | event
  permissions: { edit: "owner" | "firmAdmin"; run: string[] }
  status: "draft" | "published" | "retired"
}

type WorkflowStep =
  | { kind: "task"; assignee: string; title: string }
  | { kind: "skill"; skill: string; instructions?: string }
  | { kind: "capability"; capability: string; payload?: unknown }
  | { kind: "verification"; checklist: string[] }
  | { kind: "document"; documentId?: string; required: boolean }
  | { kind: "approval"; operation: string; approver: "owner" }
  | { kind: "procedure"; adapterId: string; locked: true }
  | { kind: "subworkflow"; workflowId: string }
  | { kind: "wait"; until?: string; duration?: string }
  | { kind: "notify"; channel: string }
```

**Instance:** `id, workflowId, version, matterId?, currentState, startedBy, startedAt, closedAt?, history[]`.

Rules:

- The server validates transitions; the UI renders only allowed actions.
- A legal step is locked; the adapter supplies rules.
- Verification creates a verification record; approval creates a hash-bound approval.
- Every transition writes audit with workflow version and legal adapter version.
- Workflows are personal, firm or installed; permissions and versioning follow that scope.

**Market evidence (public sources):**

- **Harvey** (Agent Builder/Workflow Builder): reusable multi-step agents with inputs, prompt blocks, branching, knowledge sources, templates, scheduling, sharing/permissions, human checkpoints, versioning.
- **Legora Workflows**: fixed sequences orchestrating capabilities (tabular review, research, translation, drafting, database search); **Skills** are Markdown know-how applied when relevant; “fixed workflow” vs “skill that adapts.”
- **Claude Cowork / Claude Code**: plugins bundle skills, subagents and connectors; skills are progressive-disclosure Markdown; scheduled tasks/subagents handle multi-step work. No public durable state-machine schema.

Maverick owns the typed schema; do not copy a vendor.

### 5.4 Skills, plugins, review tables, tasks

- **Skill:** `SKILL.md` + frontmatter; progressive disclosure; no persistent business state; no authority. Must follow `agentskills.io`:
  - directory with `SKILL.md`; optional `scripts/`, `references/`, `assets/`;
  - `name` 1–64 chars, lowercase/numbers/hyphens, matches directory;
  - `description` 1–1024 chars, says what and when;
  - optional `license`, `compatibility`, `metadata`, `allowed-tools`;
  - metadata ~100 tokens, body <5000 tokens recommended, resources on demand;
  - relative refs, one level deep; validate with `skills-ref`.
- **Plugin:** the distribution bundle. Contains skills, workflows, adapters, connectors, profile, UI contributions. “Pack” is retired; “extension” remains the technical alias until code is renamed.
- **Review table:** structured review artifact; may be produced/consumed by a workflow.
- **Task:** atomic assignment; may be a workflow step.

### 5.5 Service vs adapter vs registry

| Thing | Owns | Example |
|---|---|---|
| **Service** | Use case, validation, transaction, audit, stable API | `DocumentService`, `WorkflowService`, `ProcedureService` |
| **Adapter** | Replaceable implementation of a port | Euro-Office, India jurisdiction, CourtListener |
| **Registry** | Selects/activates adapters for a contract | `ExtensionRegistryService.selectProvider` |

One registry only. It covers `editor.engine`, `document.ocr`, `research.provider`, `knowledge.retrieval`, `jurisdiction.rules`, `court.rules`, `statute.source`, `procedure.definition`, `practiceArea.config`, `workflow.step`, `extension.runtime`.

### 5.6 Conversation cards and UI contributions

```ts
interface ConversationCard {
  id: string
  feature: string
  kind: "document-preview" | "review-table" | "approval" | "research-result" | string
  payload: unknown
  actions: ReadonlyArray<{
    id: "approve" | "reject" | "open" | "request-changes" | string
    label: string
    capability: string
    payload?: unknown
    requiresApproval?: boolean
  }>
  deepLink?: string
}
```

- Feature owns the card schema/payload/actions; chat host renders.
- Cards may carry approve/reject; the action calls `ApprovalService`/the owning capability.
- Cards are schema-validated; invalid cards render a safe fallback.
- The same UI registry can hold DocumentPreview, ReviewTableCard, ApprovalCard, CitationCard, forms. It is not only ConversationCard.

### 5.7 Derived state

Derived values are computed during render, not synchronised with effects:

```tsx
const fullName = first + " " + last
const filtered = items.filter(i => i.status === status)
```

Use:

- server data → query library/loader;
- local UI → `useState`/`useReducer`;
- shared client → `useSyncExternalStore`/Client;
- URL → router;
- durable UI → `WorkspaceSessionService`;
- forms → form library/reducer;
- subscriptions → one `client/events.ts` effect;
- imperative editor/viewer → adapter wrapper effect.

`useMemo` is for expensive computation, not copying state. Reset with `key`, not an effect.

---

## 6. Target architecture

### 6.1 Feature anatomy

```text
src/features/<feature>/
  contract.ts        # schemas + capability descriptors
  service.ts         # business logic + SQL + transaction + audit
  capabilities.ts    # handlers
  public.ts          # only cross-feature import surface
  desktop/           # React UI/hooks (or app imports public)
  <feature>.test.ts  # integration tests
```

Generated:

```text
src/contracts/index.generated.ts   # capability index
catalog/index.json                 # names/summaries/categories
catalog/<feature>.json             # full descriptors
docs/feature-map.md                # human map
docs/feature-map.json              # agent map
```

### 6.2 Target tree

```text
src/
  app/                  # Daemon, AppLayer, Runtime composition
  platform/             # db, errors, ids, policy, approvals, audit, auth, transport
  features/
    matters/ documents/ editor/ verification/ workflows/ procedures/
    review-inbox/ skills/ clients/ tasks/ scheduling/ ...
  transports/           # generated HTTP/CLI/MCP projections
  runtime/              # typed Runtime Control Contract
  plugin-host/          # manifest/SDK/lifecycle; one registry

apps/desktop/
  electron-main/
  electron-renderer/
    shell/              # layout/navigation only
    client/             # typed commands/hooks, SSE, session read model
    features/<feature>/
  shared/               # cross-process types only

packages/
  client-framework/     # D9 Option B: private workspace package
  maverick-runtime/
  maverick/
```

### 6.3 One capability contract

`contract.ts` exports:

- `name`, `category`, `description`;
- `inputSchema`, `outputSchema`, `errorTags`;
- `permissions` (`actorRequired`, `ownerOnly`, `approvalRequired`);
- `executionType` (`sync` | `job` | `runtime`);
- `mcpExposedByDefault`;
- optional `cliAlias`, `desktopChannel`, `skill`.

Adapters:

| Surface | Target |
|---|---|
| HTTP | generic `/capabilities/*`; feature-specific endpoints only for binary/SSE |
| CLI | `mvryks call` guaranteed; generated/validated aliases |
| MCP | small core + generated safe tools + search/describe/execute |
| Desktop | generated typed commands/hooks; no raw channel strings |
| Agent | same contract; assignment/policy/context loadout |

### 6.4 One extension registry

`ExtensionRegistryService.selectProvider(contract)` is the only registry. It covers:

- editor engines;
- OCR engines;
- research providers;
- knowledge retrieval;
- jurisdiction/court/statute/procedure/practice-area adapters;
- workflow step executors;
- extension runtime.

Adapters are declared by plugins/built-ins; the registry resolves by priority/routing; services use the selected adapter. No second registry.

### 6.5 One persistence owner

| Process | Target |
|---|---|
| Daemon | Sole SQLite owner; migrations; WAL; `busy_timeout`; `BEGIN IMMEDIATE` |
| CLI | HTTP client; starts daemon if absent; never opens DB |
| MCP stdio | Proxy to daemon or removed |
| Runtime | No SQLite; HTTP MCP with assignment credential |
| Tests | Temp SQLite exception |

SQLite config: `journal_mode=WAL`, `busy_timeout=5000`, `foreign_keys=ON`, `synchronous=NORMAL`.

### 6.6 Desktop client

- **D9 Option B:** `packages/client-framework` is a **private workspace package** (source-only, `main: src/index.ts`, `@mvryks/client-framework`). “Private workspace” means a local npm-workspace folder with `private: true`, not published to npm. It may import React and shared contract types only. The app imports it; it never imports `apps/desktop/src/**`, `src/features/**` or backend. A graph rule enforces the one-way dependency.
- `client/` owns typed commands/hooks, SSE, session read model.
- `shell/` owns layout/navigation only.
- Features own UI + hooks + tests.
- No Node/Electron in renderer.
- `useEffect` only in `client/events.ts` and `editor/bridge.ts`.
- Renderer typechecked in `npm run check`.
- Testing Library + Electron E2E.

### 6.7 Runtime boundary

- One typed Runtime Control Contract (`Schema`).
- Per-worker, assignment-bound credential; no master token in worker env.
- `/agent/*` user/assignment scoped; `/events` filtered.
- One worker-start path (HTTP MCP + assignment token).
- Authoritative tool loadout from `ContextAssembler`.
- One typed event contract; Pi `assistantMessageEvent.delta` mapped explicitly.
- Runtime owns sessions; daemon reads via contract; one credential writer.

### 6.8 AG-UI and approvals

- AG-UI 1.0 schema adopted at the transport boundary; one SSE channel.
- `ApprovalService` is the only approval authority.
- AG-UI interrupt is the pause/resume signal.
- Approval flow: capability → `ApprovalRequired` → run pauses → card → human decision → `ApprovalService` → re-invoke with `approvalId` → resume.

### 6.9 CopilotKit

- OSS SDK only; headless; no Intelligence; no CopilotKit runtime/backend.
- **Runtime meaning:** CopilotKit’s runtime is a request handler between UI and agent. It is not the agent or a database. We do not add it; the renderer connects directly to the Maverick AG-UI endpoint.
- **Standard catalog:** `standardUI` has 69 components; use it as a base, `omit` unused components, `override` styling, and `extend` with Maverick components. Controlled generative UI, not declarative-heavy.
- **UI contribution registry:** ConversationCard, DocumentPreview, ReviewTableCard, ApprovalCard, CitationCard, forms. It is not only ConversationCard; the owning feature defines the component + prop schema.
- **MCP Apps:** technically available, but requires the CopilotKit runtime middleware and sandboxed third-party HTML/JS. Deferred; not part of the no-runtime build.
- HITL: CopilotKit renders the pause/card; `ApprovalService` remains the authority.

### 6.10 Enforcement

| Check | Catches |
|---|---|
| `no-feature-internal-import` | Cross-feature service imports (allow `public.ts`) |
| `no-framework-to-app` | Client framework importing app/features |
| `editor-only-documents-public` | Editor importing document internals/DB |
| `no-renderer-node` | Renderer importing Electron/node/backend |
| `no-main-renderer` | Main ↔ renderer imports |
| `no-transport-db` | Transport → DB/services |
| `no-cli-db` / `no-mcp-db` | Second SQLite owners |
| `no-useeffect` | Effects outside allowlist |
| `no-hardcoded-performer` | Literal performer kinds |
| `contract-parity` | Capability ↔ CLI/MCP/desktop/HTTP drift |
| `generated-up-to-date` | Stale generated index/client |
| `single-sqlite-owner` | Non-daemon DB import |
| `no-cycles` | Import cycles |
| `feature-map` | Stale human/agent map |
| `assignments-isolation` | Cross-matter/assignment access |
| `policy-denies` | Agent-denied capability regression |

### 6.11 Adoption boundaries

No Dune package; no second backend/database; no microservices; no repository/ORM layer; no blanket React/comment bans; no cosmetic folder moves; no rewrite of working services; no external executable plugin runtime until a workload requires it.

---

## 7. Targeted workloads

### 7.1 Anchored documents

Owner: `documents` (bytes/versions/anchors) + `editor` (adapters/sessions).  
Contracts: document register/list/history/save/approve/diff/fork/proposeMerge/anchor; editor open/save/close/adapters.  
Data: documents, versions, anchors, anchor replies, merges; editor config/sessions.  
Tests: conflict, anchor survives version bump, approval binds SHA, merge/fork lineage, adapter round-trip.

### 7.2 Verification

Owner: `verification`.  
Contracts: request, submitEvidence, decide, list, get.  
Data: verification_records, verification_evidence, verification_checks; status machine (`unverified → in_review → verified | rejected | needs_more_evidence`).  
Rules: agents request/evidence only; humans decide; evidence hash/provenance; inbox integration.

### 7.3 Procedures and workflows

Owner: `workflows` (engine) + `procedures` (legal adapters/UI).  
Contracts: workflow define/start/advance; procedure define; jurisdiction/court/statute/practice-area adapters.  
Data: workflow definitions/instances/events; procedure definitions/rules/states/transitions; adapter versions.  
Rules: one engine; legal steps locked; server validates; UI renders allowed actions; audit every transition.

### 7.4 Review Inbox

Owner: `review-inbox` (projection).  
Contracts: list/count/dismiss.  
Data: per-user read/dismiss/snooze only; no record copies.  
Providers: documents, verification, approvals, workflows, reviewTables, tasks, skills, plugins.  
Views: Home (assigned to me; all I can see), Matter (filtered), Firm (firm-level).  
Tests: dedupe, ACL, provider timeout isolation, no duplication.

### 7.5 Skill runner

Owner: `skills` (catalogue/metadata/permissions) + runtime (execution).  
Contracts: list/describe/read/invoke.  
Data: skill catalogue (name/version/source/hash/path); run audit.  
Rules: Agent Skills format; `allowed-tools` advisory; capability grants/policy authoritative; progressive disclosure.

### 7.6 Cross-workload invariants

- One capability contract, not per-surface logic.
- One persistence owner.
- One document byte authority.
- Review Inbox is a projection.
- Agent loadout is authoritative.
- Legal adapters are locked and signed.

---

## 8. Security and correctness invariants

These are implementation rules, not a repeat of the ledger.

1. **Human-only authority.** Approval decisions and owner-only actions require `performerKind === "human"` and role `owner`.
2. **No host file primitives.** No `sourcePath`; imports are brokered and path-contained.
3. **Path containment.** All file access resolves under the workspace/matter root with realpath/reparse checks.
4. **One SQLite owner.** Only the daemon; WAL/busy timeout.
5. **No master token in workers.** Per-worker assignment credential; master stays in daemon.
6. **Scoped agent routes.** `/agent/*` and `/events` verify user + assignment.
7. **Hash-bound documents.** Saves validate `expectedSha256`; approved docs read-only without approval.
8. **No unverified evidence copies.** Worker copies verify recorded SHA-256.
9. **No arbitrary executable plugins.** Built-in host now; external code sandboxed later.
10. **Legal content signed.** Lawyer sign-off, citations, effective dates, version recorded.
11. **Provenance is passed, not guessed.** No literal performer kinds; `ActorContext` end to end.
12. **Audit is not ignored.** Failures surface or are explicitly accepted with a reason.
13. **Secrets are not plaintext.** Runtime discovery/token files tightened; rotation/revocation UI.
14. **One event contract.** Typed `RuntimeEvent`; no untyped casts; one channel.
15. **Prompt/context are one source.** One assembler; no second prompt that suppresses Pi sections.

Detailed findings and IDs: §4.4–§4.5 and §4.9.

---

## 9. Migration plan

### 9.1 Retain

- Effect TS services, Layer graph, `Schema.TaggedError`, transactions, audit primitives.
- SQLite schema/migrations.
- 167 capability names as external contract.
- Pi SDK, workers, OS isolation, assignment profiles.
- Typed HTTP envelope and error codecs.
- Euro-Office byte-editing model.

### 9.2 Refactor

- `requireOwner` → human owner.
- Context assembler → actor + tool loadout.
- DocumentService → sole byte authority; extraction delegation; brokered import.
- FileBroker/Knowledge → thin over Document/Extraction.
- MCP → all tools call `executeCapability`.
- Policy → rules as data; one source for runtime/server.
- Supervisor → split lifecycle/run/context; typed contract.
- Desktop → shell + Client + features.
- Extension audit → `ActorContext`.

### 9.3 Replace

- Static catalogue composer → generated index.
- 35 hand MCP tools → generated/core + search/describe.
- 29 hand CLI roots → generic + validated aliases.
- `invoke(string)` → typed client.
- CLI standalone DB → daemon client.
- stdio MCP DB → daemon proxy.
- Hand-rolled runtime router → typed contract.
- Stage plans → this document + archive.

### 9.4 Remove

- Dead desktop channels/openOs.
- Duplicated DTOs.
- False `cliCommand` strings.
- Duplicate path resolution/UTF-8 extraction.
- `AppServices` global union as capability requirement.
- Unused `editorRefs` or implement it.
- `--passWithNoTests`.

### 9.5 Defer

- External executable plugins/sandbox.
- Word add-in, LibreOffice external editor, agent-Word automation.
- MCP Apps.
- Procedure engine beyond first adapters.
- Multi-window, LAN/SMB, RPC, formal verification, evals.

### 9.6 Sequence

| Step | Goal | Status | Exit criteria |
|---|---|---|---|
| 0 | Security stop-the-bleeding | **Done** | Tests for B1–B4, G4/G13/G14/G15, path/token fixes |
| 1 | One persistence owner | **Done** | Only daemon imports DB; CLI/MCP proxy (`check:db-owner`) |
| 2 | One contract + generated composition | **Done** | `check:contracts` passes (`183` capabilities, `185` CLI commands, `51` MCP tools); `check:generated` passes (`39` artifacts) |
| 3 | Pilot features (`documents`, `matters`, `review-tables`) | **Done** | No cross-feature internal imports; cycle-free (`check:features`) |
| 4 | Desktop rewrite + Client | **Done** | 3-pane Always-Chat UI (Tailwind v4, Radix UI, `react-resizable-panels`), `@mvryks/client-framework`, `check:renderer` + Testing Library |
| 5 | Agent boundary | **Done** | Per-worker credentials, single worker-start path, typed `src/runtime/` control contract, `expandTools` role-policy loadout |
| 6 | Workload #1/#2 & Remediation | **Done** | Anchors + replies, atomic fork/diff/merge, 3-way viewer/editor split (`viewer.engine.*` vs `editor.engine.*`), `verification`, persistent SQLite D11 interrupts (`0019`) + restart recovery |
| 7 | Remaining features + CI/E2E | **Remaining** | Migrate remaining capabilities from `src/capabilities/domains/` into `src/features/*`, generate feature map, add Electron/runtime E2E CI gates |

Dependencies: Step 0 before data changes; 1/2 before feature moves; 3 before desktop; 5 before verification.

#### Current Implementation Status (post-Step 6)

- **Done:** Steps 0–6 complete on `main` (verified by `npm run check`: `typecheck`, `lint`, `check:arch`, `check:features`, `check:renderer`, `check:contracts`, `check:generated`, and 19 test files / 101 tests). Implemented feature slices under `src/features/`: `documents`, `matters`, `review-tables`, `editor`, `verification`.
- **Remaining (Step 7):**
  - Finalize and lock the remaining legal feature slice map (e.g., `workspace`/`firm`, `clients`, `parties`, `research`, `knowledge`, `tasks`/`calendar`, `threads`, `approvals`, `jobs`/`agents`) and migrate all remaining capabilities out of `src/capabilities/domains/` into `src/features/<name>/`.
  - Add generated feature map output in `tools/generate-capabilities.mjs` and extend `npm run check` / CI with live Electron + runtime E2E flows.

### 9.7 Risks

- Capability name breakage → snapshot parity.
- Generated composition complexity → one script, checked output.
- Duplicated logic during migration → strangler, delete old path in same PR.
- Desktop rewrite regression → seeded workspace + 5–8 E2E flows + screenshots.
- Security behaviour change → tests first.
- Layer graph complexity → per-feature layers, no service locator.
- Tool loadout hiding tools → allowed vs recommended + explicit expand + audit.
- Docs drift → this doc + generated feature map; archive old docs.

---

## 10. Verification strategy

### 10.1 Test levels

| Level | What | Gate |
|---|---|---|
| Unit | domain helpers, schemas, policy table, paths | `npm test` |
| Service integration | every service vs temp SQLite: auth, conflict, rollback, audit | `npm test` |
| Contract/transport | HTTP round-trip, errors, auth, SSE filtering | `npm test` |
| Runtime | fake Pi stream → typed event → AG-UI; worker paths; token scope | `npm test` |
| Architecture | imports, cycles, one DB owner, generated-stale | `check:arch` |
| Contract parity | capability ↔ CLI/MCP/desktop/HTTP | `check:contracts` |
| Renderer | hooks/panels, commands, loading/error | Testing Library |
| Electron E2E | boot, init, matter, chat, editor save, approval | Playwright |
| Visual | screenshots of Home/Matter/Inbox/editor | artefacts |
| Security | cross-matter, worker token, owner-only, sourcePath, path escapes | `npm test` |
| Packaging | clean install, daemon, CLI, MCP, editor, upgrade | release gate |

### 10.2 Architecture checks

`check:arch`, `check:contracts`, `check:db-owner`, `check:renderer`, `check:hooks`, `check:policy`, `check:provenance`, `check:feature-map`. See §6.10.

### 10.3 Runtime verification

- Generated Feature Map (human + JSON).
- Playwright Electron driver; zero console errors.
- Screenshots/video as review artefacts.
- Property tests: anchors, workflow transitions, inbox dedupe.
- Editor adapter matrix: DOCX/PDF/XLSX round-trip.
- Conversation card schema/action tests.
- Evals deferred (D17) until discovery surface exists.

### 10.4 Definition of done

- `npm run check` covers typecheck (root + runtime + renderer), lint, unit/integration/architecture/parity.
- `test:e2e` boots Electron and passes feature-map flows.
- No capability has a second business implementation.
- Only daemon opens SQLite in production.
- New capability = one feature folder + generator; no shared-root edits.
- Deleting tests cannot make the suite pass.
- Docs/feature map agree with code.

### 10.5 Commands

```bash
npm run typecheck
npm run lint
npm test
npm run check
npm run build --workspace=@mvryks/maverick-runtime
npm run build --workspace=mvryks-desktop
npm run test:e2e   # when added
```


---

## 11. Decision register (final)

All decisions are accepted. D17 is deferred.

| ID | Decision | Status | Decision detail |
|---|---|---|---|
| D1 | CLI | ACCEPTED | C+: `mvryks call` + generated aliases + search/describe + machine help + JSON/exit codes + dry-run/explain |
| D2 | MCP + progressive disclosure | ACCEPTED | Core tools + generated safe tools + search → describe → execute; catalogue split by feature, one index |
| D3 | Documents/Editor | ACCEPTED | Two features; Editor depends on `documents.public`; Documents owns bytes/versions |
| D4 | Review Inbox | ACCEPTED | Projection with provider ports; Home/Matter/Firm; per-user read/dismiss |
| D5 | Procedures/workflows | ACCEPTED | One workflow engine; legal procedure is a locked adapter/step |
| D6 | Renderer | ACCEPTED | Rewrite renderer; keep backend/runtime/editor host |
| D7 | Plugin host | ACCEPTED | Thin built-in host now; external executable plugins later |
| D8 | AG-UI | ACCEPTED | Adopt AG-UI 1.0 now |
| D9 | Client framework | **ACCEPTED — Option B** | Private workspace package `packages/client-framework`, one-way dependency, source-only |
| D10 | Preserve in rewrite | ACCEPTED | Electron security, editor host, transport/auth/SSE, init, save, visual language |
| D11 | Approvals + AG-UI | ACCEPTED | One `ApprovalService`; AG-UI is the pause signal |
| D12 | CLI binary | ACCEPTED | One `mvryks`; `mvryks dev`/`app` namespaces |
| D13 | Feature map | ACCEPTED | Human Markdown + agent JSON, generated and checked |
| D14 | Editor/research packaging | ACCEPTED | First-party features; built-in plugins later |
| D15 | Editor/adapters | ACCEPTED | One extension registry; Euro-Office/PDF/XLSX/text first; Word/LibreOffice/agent-Word deferred |
| D16 | CopilotKit | ACCEPTED | OSS SDK, headless, standard catalog + custom components; no Intelligence/runtime; MCP Apps deferred |
| D17 | Evals | DEFERRED | After discovery surface exists |
| D18 | Lawyer sign-off | ACCEPTED | Legal adapters signed, cited, effective-dated |
| D19 | Editor formats | ACCEPTED | DOCX/PDF/XLSX (+ text/markdown) |
| D20 | Review Inbox default | ACCEPTED | Assigned to me; “All I can see” toggle |
| D21 | ConversationCard | ACCEPTED | Feature-owned; approve/reject allowed; host renders |
| D22 | Skill format | ACCEPTED | Agent Skills specification |
| D23 | One registry | ACCEPTED | `ExtensionRegistryService` covers all adapters; no second registry |
| D24 | Workflow schema | ACCEPTED | Maverick owns typed state-machine schema; personal/firm/installed |
| D25 | Plugin terminology | ACCEPTED | Plugin bundle; “pack” retired |
| D26 | Derived state | ACCEPTED | Derive in render; no sync effects |

**No open decisions.** D17 is the only deferred item.

---

## Appendix A — CLI commands advertised but missing

| Capability | Advertised | Reality |
|---|---|---|
| `context.assemble` | `mvryks context assemble` | no `context` root |
| `context.setFirmPolicy` | `mvryks context policy set` | no `context` root |
| `context.setLawyerProfile` | `mvryks context profile set` | no `context` root |
| `party.create` | `mvryks party add` | no `party` root |
| `party.list` | `mvryks party list` | no `party` root |
| `party.link` | `mvryks party link` | no `party` root |
| `knowledge.indexDocument` | `mvryks knowledge index` | no `knowledge` root |
| `knowledge.query` | `mvryks knowledge query` | no `knowledge` root |
| `knowledge.removeDocument` | `mvryks knowledge remove` | no `knowledge` root |
| `knowledge.status` | `mvryks knowledge status` | no `knowledge` root |
| `authority.record` | `mvryks authority record` | no `authority` root |
| `authority.list` | `mvryks authority list` | no `authority` root |
| `authority.resolveCitation` | `mvryks authority resolve` | no `authority` root |
| `authority.compare` | `mvryks authority compare` | no `authority` root |
| `agent.profile.register` | `mvryks agent profile register` | no `profile` subcommand |

Fallback: `mvryks capabilities run <capability> --payload '<json>'`.

---

## Appendix B — Evidence index (key findings)

| Finding | Evidence |
|---|---|
| Hand-maintained catalogue | `src/capabilities/catalogue.ts:50-85` |
| 964-line schemas | `src/capabilities/schemas.ts:1-964` |
| 167 definitions/26 modules | `src/capabilities/domains/*` |
| Mutable catalogue | `src/capabilities/capability-registry.ts:17-21` |
| Unscoped agent/SSE routes | `src/service/Server.ts:447-466, 622-823` |
| CLI standalone DB | `src/cli/runtime.ts:482-510` |
| stdio MCP DB | `src/mcp/bin.ts:24` |
| No WAL/busy timeout | `src/db/Sqlite.ts:55-68` |
| `requireOwner` role-only | `src/services/Authorization.ts:36-45` |
| `sourcePath` partial guard | `src/services/DocumentService.ts:341-347` |
| UTF-8 binary decode | `FileBrokerService.ts:256,304,347`; `KnowledgeService.ts:171` |
| Context actor re-resolved human | `src/services/ContextAssembler.ts:400` |
| Loadout ignored | `ContextAssembler.ts:501-506`; `sdk-host.ts:589-598` |
| MCP direct services | `src/mcp/server.ts:678-949` |
| MCP forces agent | `src/mcp/server.ts:573` |
| Daemon loads runtime barrel | `src/service/Server.ts:17`; `packages/maverick-runtime/src/index.ts:10-24` |
| Workers get master token | `MaverickSupervisor.ts:423-437`; `Server.ts:198-200` |
| Two worker paths | `Server.ts:480-497`; `sdk-host.ts:215-224` |
| Event mismatch | `agui-adapter.ts:49-52`; `App.tsx:247` |
| Extension audit hardcoded human | `ExtensionRegistryService.ts:486,558,606,693` |
| Extension no loader | `manifest.ts:133-138`; `sdk.ts:98-102` |
| Review table matter-only | `ReviewTableService.ts:106-121` |
| Memory supersession unused | `StructuredMemoryService.ts:255-263,349-353` |
| Desktop centralized | `apps/desktop/src/App.tsx`; `lib/invoke.ts:1-2` |
| Lint rules static | `tools/oxlint-mvryks-plugin.mjs`; `.oxlintrc.json` |
| No CI | no `.github/`; `package.json:17-25` |
| `--passWithNoTests` | `package.json:20` |

---

## Appendix C - Method and evidence constraints

- **Method:** git state; directory/line inventory; capability/migration counts; custom import-graph scan (0 cycles); full reads of core files; targeted CLI/MCP/desktop/runtime audit; verification runs.
- **Not done:** no source changes; no real Electron launch; no Windows isolation execution; no Euro-Office round-trip; no packaged install; no real signed plugin install; no LAN/SMB.
- **Dune limitation:** `sand/dune` is internal; implementation detail beyond the reproduced spec is secondary.
- **Status limitation:** the implementation-status report is a baseline; code wins. Discrepancies are recorded in §4.3.
- **Archive rule:** after acceptance, old architecture/stage/status documents are archived; this document is the single Phase 1 source.

---

## Appendix D - Step 3 implementation record and deferred knowledge work (2026-12-02)

**Status:** Step 3 accepted. The three pilot features (`documents`, `matters`, `review-tables`) own 8, 22 and 6 capabilities respectively. The 167 capability names and schema fingerprints are unchanged. `npm run check` is green.

### D.1 Accepted Step 3 decisions

- **Capability list order is not part of the capability contract.** The pilot move changed the insertion order of `CAPABILITY_ENTRIES`; the capability set, names, schemas, permissions and sorted `catalog/**` files are unchanged. The order change is accepted. If a surface later needs stable presentation order, sort deliberately at that projection (for example category then name); do not encode the old stage-module order into the generator.
- **Documents owns document bytes, versions, hashes, extraction and the file broker.** The eight `document.*` capabilities live in `documents`. The file-broker implementation also lives in `documents`, while the eight `matter.*` broker contracts remain in `matters` so their matter-scoped authorization and namespace stay together. The only cross-feature edge is `matters/capabilities -> documents/public`.
- **`knowledge.*` remains legacy for Step 3.** `KnowledgeService` stays in `src/services/` and imports `DocumentService` through `documents/public.ts`. Today it is a matter-scoped, document-scoped, lexical chunk index bound to a document version SHA. It is not firm-wide knowledge, not a statute/judgment library, not procedural knowledge, and not semantic retrieval.
- **`MatterContextService` and `LegalContextResolver` live in `matters`.** They implement `matter.context`, `matter.summarize` and `matter.resolveContext`. They are a matter read model and a Configured legal-classification resolver, not Matter Intelligence or Jurisdiction Intelligence.
- **`ConverterService` remains shared.** It is a byte-conversion adapter used by Documents and the Editor host. OCR and other conversion engines should later be selected through `ExtensionRegistryService`, not hardcoded into a feature.
- **`storageErrors` moved to `src/domain/`.** Feature code does not import `src/db` or construct `AppLayer`; the SQLite owner gate is unchanged.
- **Review-tables owns six `reviewTable.*` capabilities.** Review tables remain structured review artifacts with row provenance; they are not a general knowledge store.

### D.2 Knowledge domains and proposed future ownership

This section is planning context, not implemented Step 3 scope. It records the intended separation so later work does not merge incompatible concepts.

| Knowledge domain | What it contains | Authority | Proposed owner |
|---|---|---|---|
| **Record knowledge** | Matter documents, versions, hashes, orders, evidence, correspondence | Authoritative | `documents` + `matters` |
| **Document-derived knowledge** | Extracted text, document chunks, document-level index | Derived, version-bound | `documents`; cross-source retrieval may be a separate `knowledge` feature |
| **Matter-derived knowledge** | Facts, assertions, chronology, contradictions, issues, evidence maps, intelligence reports | Derived, source-bound, never silently authoritative | Future `intelligence` feature |
| **Firm knowledge** | Templates, house style, standard clauses, checklists, precedent bank, firm playbooks | Firm-scoped, curated, versioned | Future `firm-library` (or equivalent) feature |
| **Legal-source knowledge** | Statutes, regulations, court rules, practice directions, judgments, commentary | External law; versioned and effective-dated | Future `legal-sources` feature |
| **Procedural knowledge** | Court rules, filing requirements, deadlines, proceeding state, procedural posture | Matter/proceeding-scoped; rules are effective-dated | Future `procedures` feature |
| **Operational knowledge** | Skills, prompts, capability loadout, context assemblies, audit | Operational, not legal authority | Runtime/context (Step 5) |

The four current uses of the word "knowledge" are distinct and must not be merged casually:

1. `KnowledgeService` = matter-document chunk index.
2. `StructuredMemoryService` = proposed/accepted matter and firm memory.
3. `LegalAuthorityService` = citation/authority registry.
4. `ContextAssembler` and firm/lawyer profiles = configuration, not knowledge.

### D.3 Deferred to later steps

- Harvey/NotebookLM-style vault and cross-source retrieval.
- Firm knowledge library and firm-scoped document scope.
- Legal-source library with jurisdiction, court, effective dates, versions, section text and official source references.
- Procedural knowledge, court rules and proceeding state.
- OCR, semantic/vector retrieval, page/paragraph/heading anchors and citation verification.
- Derived intelligence reports, intelligence agents and specialist delegation.
- Context Resolver integration and agent tool-loadout changes (Step 5).
- Generalizing the feature ownership checker and generating the feature map (Step 7).

### D.4 Open issues to resolve later

1. **Stable list ordering.** Decide whether any consumer requires deterministic capability list order. If yes, sort at the projection boundary; do not preserve historical module order in the generator.
2. **`knowledge.*` ownership.** Decide whether matter-document indexing stays in `documents` or moves to a separate `knowledge` feature that depends on `documents/public`.
3. **Firm/global scope.** `documents.matter_id` and `knowledge_documents.matter_id` are `NOT NULL`; firm libraries and global legal sources need a scope model and ACL before schema changes.
4. **Legal-source model.** `legal_authorities` lacks jurisdiction, effective dates, versions, sections and source text. Decide whether to extend it or introduce versioned legal sources behind the existing authority capabilities.
5. **Procedural model.** Hearings, schedule events and tasks are records, not court rules or proceeding state. Define procedural knowledge separately.
6. **Firm knowledge.** `firm_policies` and `lawyer_profiles` are configuration. Do not treat them as a firm library; define a firm-scoped knowledge owner.
7. **Derived intelligence.** `memory_entries` is the closest seed, but `source_refs_json` is untyped and not version-bound. Define a common source-reference/citation model before storing intelligence reports.
8. **Common citations.** Documents, statutes, judgments, firm templates and derived findings need one citation shape: source kind, source ID, version/effective date, page/paragraph/section, and hash where applicable.
9. **Retrieval quality.** The current index is lexical. Decide when semantic retrieval, reranking and provider adapters are required; keep them behind the one extension registry.
10. **Feature-local tests.** The Step 3 test lives in `tests/`. Moving feature tests into feature folders belongs to later coverage work.
11. **Checker scale.** The ownership checker is hardcoded to three pilot prefixes and its anatomy rule depends on `src/capabilities`. Later features need a manifest-driven ownership map.

### D.5 Step dependencies

- **No Step 3 change requires Step 4 or later to function.** The feature public surfaces, generated composition, AppLayer wiring and gates are self-contained.
- **Step 4 (desktop + Client)** consumes transport and feature public surfaces; it does not require the knowledge/vault work.
- **Step 5 (agent boundary)** owns the typed Context Resolver and tool loadout. Intelligence delegation must not be added before that boundary is settled.
- **Step 6/7** are the appropriate place for anchors/verification, the feature map, remaining feature moves, and a dedicated knowledge/intelligence slice.
- Any future knowledge work must preserve the invariants: Documents owns bytes/versions; derived knowledge is rebuildable and source-bound; intelligence agents investigate but do not decide truth; human approvals remain authoritative; one extension registry; one SQLite owner; no second backend.
