<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# mvryks Implementation Status, Gaps, Bugs, and Deferred Scope

**Status date:** 2026-12-01  
**Implementation commit:** `5246c59` (`master`)  
**Status-document commit:** `e5495bc` (`master`)  
**Working tree:** clean after the implementation and status-document commits.  
**Verification:** `npm run check` — typecheck, lint, 6 test files / 26 tests passing. `@mvryks/maverick-runtime` and `mvryks-desktop` builds pass.  
**Stage:** Phase 0, end of Stage 18 vertical-slice scope. Stage 18B (real LAN/SMB verification) remains deferred.

---

## 1. Executive verdict

The application/service backbone for Phase 0 Stages 7–18 is implemented: assignment isolation, policy and approvals, context assembly, extension platform, scheduling, review tables, threads, workspace sessions, desktop shell, MCP/CLI, packaging layout, and the hardening work completed in this session.

It is **not yet release-ready**. The remaining blockers are concentrated in:

- full authentication/authorization across every route;
- host file-read boundaries;
- binary document extraction;
- typed/generated MCP and CLI surfaces;
- production packaging;
- desktop UX completion and visual verification;
- test coverage restoration.

### Source reconciliation

The three reports describe different moments:

| Source | What it represents | Current status |
|---|---|---|
| Phase 1–4 report | Work completed during this session’s first four phases, verified at 3 test files / 19 tests. | Superseded by the current tree: 6 test files / 26 tests. Its “remaining” list was then addressed by the four-item hardening pass. |
| Whole-repository audit | Mostly a **pre-fix** audit (29 files / 54 tests, no auth, no catalogue split, no context assembler wiring, no signature verification). | Many critical findings are now fixed. Remaining findings are listed in §4 and §6. |
| Earlier “Applied the fixes” report | An intermediate implementation report (no tests, no catalogue split, no auth, creator no-isolation recommendation). | Stale in several places: tests now exist, catalogue is split, auth and extension trust are implemented, and creator isolation is now fail-safe by default. |

---

## 2. What is implemented now

### 2.1 Domain and database

- SQLite migrations `0001`–`0016`.
- Assignment profiles persisted in `assignment_profiles`.
- Context assemblies persisted with context hashes.
- Firm policies and lawyer profiles tables.
- Custom-field matter-type applicability and normalization migration `0014`.
- Canonical `thread_matters` join table and backfill migration `0015`.
- Per-user token table migration `0016`.
- Nullable calendar `matterId` for firm-level entries.
- Structured memory, review tables, threads, workspace sessions, scheduling events, extensions, approvals, jobs, documents, and audit records.

### 2.2 Services

- CRM: workspace, actor, client, matter, note, task, party, matter type, practice area.
- Scheduling: schedule authority plus litigation-specific hearings.
- Documents: document versions, file broker, editor sessions, converter, Euro-Office integration.
- Governance: policy, approvals, audit, Code Mode, heavy worker jobs.
- Context: `ContextAssembler`, persisted provenance, firm/lawyer tiers, `LegalContextResolver` facade.
- Extensions: registry, lifecycle, manifest parsing, artifact hashing, semver, canonical JSON, signature verification.
- Review: review tables with provenance and approval.
- Threads: purposes/scopes, join-table matter links, summaries.
- Sessions: per-matter workspace session persistence.
- Auth: per-user token issuance, resolution, revocation, listing, owner bootstrap.
- Dashboard: authoritative home counts.
- Knowledge and legal authority services.

### 2.3 Capabilities, transport, MCP, CLI

- Capability catalogue split into **26 domain modules** plus a shared core and registry.
- **141 unique capability names** preserved and covered by `tests/catalogue-split.test.ts`.
- Generic MCP tool `capability_execute` for descriptor-driven parity.
- Generic CLI command `mvryks capabilities run <capability> --payload '<json>'`.
- Typed HTTP transport and desktop channel map.
- Per-user bearer authentication on the HTTP API.
- Service-token principal separated from human principals.
- MCP HTTP requires an assignment; `x-mvryks-actor` is rejected.
- MCP stdio requires an explicit actor; unscoped restriction defaults to true.
- `mcpExposedByDefault` enforced in discovery and invocation.
- Removed dead `src/desktop/bridge.ts`, stale `contact.list`, and correct assignment audit policy versions/classifications.

### 2.4 Runtime host

- Pi SDK embedded in a separate `maverick-runtime` process.
- Worker processes per assignment for legal/admin/creator.
- OS isolation enforced by policy for legal/admin; creator isolation now fail-safe by default.
- Legacy `startSession` now applies the same isolation rule as assignment workers.
- Creator SDK docs/examples/schemas are copied into the staging workspace.
- Progressive-disclosure skills via `skill_read`.
- Context document reader via `context_doc_read`.
- Structured prompt sections instead of a forced opaque system prompt.
- Legal/admin do not receive Matter `AGENTS.md` as trusted context.
- Per-turn context reassembly before every `/agent/runs` submission.
- Assignment-tagged runtime events routed back to the correct desktop chat.
- Nested MCP calls from CodeMode blocked through `mvryks-guard`.
- Port-scoped loopback network policy.
- AG-UI event adapter; RPC remains script-only.

### 2.5 Desktop

- `App.tsx` split into `types.ts`, `lib/`, `components/`, and `features/`.
- Per-scope chat routing and assignment IDs.
- Desktop start payload forwards `matterIds`, `profileId`, `purpose`, `threadId`, and isolation settings.
- Workspace session persistence for per-matter view, right-pane tab, and browser URL.
- Editor closes on matter switch.
- Document create/import/history/export.
- Provider credential settings.
- Client, party, matter, firm/matter task creation.
- Review table create/add row/status/approve.
- Global threads list/create/summary.
- Creator staging entry point.
- Global rail, Home cards/scope, Firm CRM tabs, Tasks, Settings.
- Desktop and embedded editor use the per-user token when available.

### 2.6 Integrity and data safety

- Workspace roots reject UNC/SMB, drive roots, and install-tree paths.
- SQLite rejects UNC/SMB paths.
- Thread filtering uses `thread_matters`, not `LIKE`.
- Custom-field matter types resolve IDs or slugs to canonical IDs.
- Custom-field agent permissions:
  - owner-only visibility is never granted to agents;
  - `agents_with_approval` requires approval;
  - `owner_and_staff` is denied to agents unless explicit approval is required.
- Extension signatures:
  - Ed25519 verification over canonical manifest content;
  - trusted-key fingerprint allowlist;
  - Verified requires a trusted signature;
  - Official unsigned allowed only for known first-party extension IDs;
  - Private allows unsigned, but a present signature must verify.
- Extension install/activate/disable transactions include lockfile updates.
- Seed failure compensates by rolling back to the previous active version or disabling the extension.

### 2.7 Coverage check against the session summary

Every item in the session summary is represented in this document:

| Summary item | Covered in |
|---|---|
| Pushed `5246c59`, working tree clean | Metadata above; §1 |
| Phase 0, end of Stage 18; acceptance doc stale at 29/54 vs 6/26 | §1, §4.3, §7 |
| Generated per-capability MCP/CLI tools still missing | R4, §4.1, §4.3 |
| Auth UX, token rotation, full route enforcement missing | R1, §4.1, §4.4, B3, B15 |
| Extension key UI, runtime materialization, true seed diff missing | R7, §4.1, §4.2, B6, B18 |
| Document extraction still UTF-8; no converter/provider chunk config | R3, §4.2, B4, B11 |
| Packaging: TS copy, production deps, native paths, signed installer | R8, §4.4, B7 |
| Test coverage restoration; no UI/E2E/visual tests | R15, R16, §4.3 |
| Desktop gaps: PDF viewer, editor refs, multi-window, thread chat, agenda, CRM, contacts, voice, extension builder, right pane | R9, §6 |
| LAN/SMB verification and LAN binding deferred | R14, §6 |
| Structured-memory supersession/voice deferred | R10, §4.2, §6, B12 |
| Custom-field nullable/uniqueness edge semantics | §4.2 |
| First-class lawyer practice areas | R11, §6, B14 |
| RPC only script, not transport | R13, §4.1, §6 |
| MCP rate limits and SSE filtering | R12, §4.1, B15 |
| Extension trust keys only environment-based | §4.4, B18 |
| Deferred list: LAN, installer, visual acceptance, engagements/conflicts, memory, contact merge, RPC, auth UI, seed diffing, typed MCP/CLI | §6 |
| Phase 1: desktop payload forwarding, per-scope chat, assignment-tagged events, default isolation, creator SDK paths | §2.4, §2.5, §2.6 |
| Phase 2: firm-policy slug/specificity, custom-field ID/slug migration, legal/SDK docs, dynamic `skill_read`, seed ordering | §2.1, §2.2, §2.4, §2.6 |
| Phase 3: dead bridge removed, MCP actor rejection, `mcpExposedByDefault` enforcement, explicit stdio actor, stale `contact.list` removed, audit policy version, matter titles removed | §2.3, §2.6 |
| Phase 4: `thread_matters`, UNC/install-tree guards, custom-field agent permissions, creator SDK staging, legacy `startSession` isolation | §2.1, §2.4, §2.6 |
| Requested hardening: 26-domain split, generic MCP/CLI parity, per-turn context, per-user auth, signature/trust/atomic activation | §2.2, §2.3, §2.4, §2.6 |
| Verification: typecheck, lint, 26 tests, both builds | Metadata above; §9 |

---

## 3. One consolidated list of what is left

This is the single master list. Sections 4–7 expand specific gaps, bugs, and deferrals.

1. **Complete authentication and authorization.** Add login/token-management UX, token rotation, and per-user authorization on all agent-session, SSE, editor-binary, and extra routes. The service token must remain transport-only.
2. **Remove the host file-read primitive.** `document.register` still accepts `sourcePath`, allowing an agent/MCP caller to copy arbitrary host files into a Matter. Replace with brokered imports and realpath/reparse checks.
3. **Fix binary document handling.** `FileBrokerService` and `KnowledgeService` still decode PDF/docx bytes as UTF-8. Route extraction through `ConverterService`; return base64 for binaries; wire provider chunk/topK config.
4. **Generate typed MCP/CLI surfaces.** Generic `capability_execute`/`capabilities run` provide reachability but not per-capability schemas, help, or typed MCP tools. Generate from the catalogue descriptors.
5. **Apply context output to tool loadout.** `ContextAssembler` produces `allowedCapabilities` and `recommendedCapabilities`, but the runtime does not use them to restrict active tools/MCP visibility. The resolver remains informational rather than authoritative.
6. **Strengthen the legal system prompt.** The prompt is no longer a coding prompt and has profile sections, but still lacks full professional-conduct, confidentiality, citation/authority, approval, and review-provenance rules.
7. **Finish extension lifecycle.** Add runtime materialization, true seed diffing on activate/rollback, key enrollment/rotation UI, cycle rejection proof, and lockfile API use.
8. **Restore production packaging.** Stop copying TypeScript; bundle compiled JS and production dependencies; resolve native helper/net-guard paths from the install layout; produce a signed installer.
9. **Close desktop UX gaps.** PDF viewer; persisted editor refs; multi-window state; thread-bound chat; agenda/event creation UI; firm activity/engagements/conflicts; client details; contact merge; attachments/voice; extension builder UI; right-pane extension providers.
10. **Structured memory completion.** Implement supersession/current-entry enforcement, approver provenance, and retention/pagination.
11. **Contact and practice-area ownership.** Decide whether a firm-wide contact merge exists; make lawyer practice areas first-class or explicitly document them as matter taxonomy plus `lawyer_profiles.fields_json`.
12. **MCP/SSE hardening.** Add SSE assignment/session filtering, rate limits, per-session control authorization, and clear behavior for unscoped stdio.
13. **RPC as a selectable transport.** Currently only `npm run maverick:rpc`; worker transport remains HTTP/SSE.
14. **LAN/SMB verification.** Binding remains `127.0.0.1`; run the real two-PC Windows + SMB acceptance test.
15. **Test coverage restoration.** Rebuild broad service/transport/MCP/desktop tests; current coverage is 6 focused files / 26 tests, with no UI, Electron E2E, or visual tests.
16. **Release/CI gate.** Add a reproducible clean-install smoke test, packaged-run test, and platform-specific CI (especially Windows isolation and non-Windows skips).

---

## 4. Gaps

### 4.1 Architecture gaps

- **One authority per concern is still not complete:**
  - contacts: Client/Party own contacts; no firm-wide merge authority;
  - calendar: Schedule is intended authority, but hearing/calendar compatibility remains;
  - knowledge extraction: Document/FileBroker/Converter/Knowledge still overlap;
  - agent scope: Thread/WorkspaceSession/Assignment/Supervisor boundaries are improved but not fully unified.
- **Context assembler is not a tool loadout authority.** It returns capabilities/skills but does not call `setActiveTools` or MCP visibility.
- **Authentication is transport-level, not fully resource-level.** Agent-session and SSE routes still largely trust any accepted principal.
- **Extension runtime materialization is missing.** Installed and verified artifacts are not activated as a running extension host; third-party executable providers remain worker-only.
- **RPC is not a runtime transport option.** The RPC package exists but the supervisor uses HTTP/SSE control.

### 4.2 Data/correctness gaps

- Extension seed rollback is compensating, not a true diff of taxonomy/custom-field seeds.
- `StructuredMemoryService` lacks supersession enforcement/current-entry uniqueness.
- `KnowledgeService` ignores provider chunk/topK configuration and does its own extraction.
- `DocumentService` still supports arbitrary host `sourcePath`.
- `requireOwner` checks role only, not `performerKind`; an owner-role agent context would pass.
- `ApprovalService` still allows unbounded request creation and unbound verification paths.
- `CodeModeService` run persistence/TTL is incomplete.
- `HeavyWorkerService` still lacks guaranteed child cleanup on interruption.
- `AuditService` failures are still ignored in some broker/knowledge paths.
- Custom-field nullable uniqueness edge cases are not fully closed.
- `ContactService` removal leaves no firm-wide contact dedup/merge UI.

### 4.3 Verification gaps

- No React renderer tests.
- No Electron end-to-end test.
- No visual/screenshot acceptance.
- No real packaged-install smoke test.
- No two-PC LAN/SMB test.
- No generated-tool parity test beyond generic dispatch.
- No signature/trust test against a real staged extension install.
- No test for per-turn context update reaching the model prompt.
- No test for auth enforcement on SSE/agent-session/extra routes.
- Stage acceptance documentation is stale: it cites 29 test files / 54 tests and features that have since changed.

### 4.4 Operational gaps

- Service discovery token is still plaintext in the runtime file.
- Owner bootstrap token is `0600` best-effort on Windows.
- Staff token distribution is manual.
- Trusted extension key fingerprints are environment-variable only.
- `Official` unsigned trust is an exact first-party ID allowlist that must be maintained.
- No token rotation UI or revocation audit dashboard.
- LAN authentication/authorization is not exercised.

---

## 5. Bugs, regressions, and release risks

| ID | Severity | Issue | Status |
|---|---|---|---|
| B1 | Critical | `document.register.sourcePath` is a host file-read/copy primitive exposed through capabilities/MCP. | Open |
| B2 | High | `requireOwner` checks role but not `performerKind`; an owner-role agent can pass owner checks. | Open |
| B3 | High | Agent-session/SSE/extra routes accept the service principal without per-user/session authorization. | Partially fixed |
| B4 | High | PDF/docx “extraction” still decodes bytes as UTF-8. | Open |
| B5 | High | Context assembler capability output is informational; tools are not narrowed to the assembled loadout. | Open |
| B6 | High | Extension seed rollback is compensating, not true diffed rollback; runtime materialization is absent. | Partially fixed |
| B7 | High | Packaging still copies TypeScript and relies on repo-relative native/helper paths. | Open |
| B8 | Medium | Generic MCP/CLI parity exists, but typed per-capability schemas/tools are not generated. | Open |
| B9 | Medium | `WorkspaceSessionService` stores editor refs, but the desktop does not fully persist/restore them. | Open |
| B10 | Medium | Thread-bound chat opening is still not implemented; thread view switches to matter view. | Open |
| B11 | Medium | `KnowledgeService` ignores provider configuration and bypasses shared extraction. | Open |
| B12 | Medium | Structured memory has no supersession/current-entry enforcement. | Open |
| B13 | Medium | No firm-wide contact merge/dedup UI after ContactService removal. | Deferred |
| B14 | Medium | Lawyer practice areas are not first-class; they remain a `lawyer_profiles.fields_json` field. | Deferred |
| B15 | Medium | SSE has no assignment/session filtering or rate limiting. | Open |
| B16 | Medium | `mcp/bin` stdio mode opens SQLite directly (development-only path). | Accepted risk |
| B17 | Low | Discovery service token is plaintext in the runtime file. | Accepted local risk |
| B18 | Low | `Official` unsigned trust requires an exact first-party ID allowlist. | Operational |
| B19 | Low | Old acceptance document and report claims are stale relative to code/tests. | Documentation |

**Resolved in this session (previously critical):**

- Shared bearer token with asserted `actor` / `x-mvryks-actor`.
- Desktop bypass of assignment/OS isolation.
- Catalogue monolith.
- Missing per-turn context refresh.
- Missing extension signature verification / transactionality.
- Thread `LIKE` scope matching.
- UNC/repo workspace and SQLite paths.
- Unreadable skills and legal docs.
- Nested CodeMode MCP bypass.
- `mcpExposedByDefault` decorative behavior.
- Unused profile metadata/policy ruleset.
- Firm-policy slug/name and specificity bugs.
- Custom-field matter-type ID/slug mismatch.
- Creator SDK docs not staged.

---

## 6. Deferred by design

These are deliberate deferrals, not accidental omissions:

- Real two-PC Windows LAN + SMB verification (Stage 18B).
- LAN binding; service remains on `127.0.0.1`.
- Signed Windows installer.
- Visual/screenshot acceptance of the Electron renderer.
- Engagements/conflicts panels until extension/workflow records exist.
- Third-party executable extension backend host.
- Full structured-memory supersession and voice-command semantics.
- Firm-wide contact merge UI.
- First-class lawyer practice-area table.
- Multi-window desktop state.
- RPC as the runtime transport.
- Per-user login UI/OAuth/passkeys; token foundations exist, UX does not.
- Full generated typed MCP/CLI tools; generic parity exists.
- True extension seed diffing; compensating rollback exists.

---

## 7. Stage assessment

- **Phase 0 Stages 0–6:** complete.
- **Stages 7–10:** worker isolation, policy/approvals, assignment profiles, scoped MCP/context — implemented, with the remaining auth/prompt/tool-loadout gaps above.
- **Stages 11–14:** Code Mode, extension platform, first-party packs, extensible legal domain/custom fields — implemented.
- **Stages 15–18:** scheduling/memory, heavy workers/AG-UI, application UX/review tables/sessions, packaging layout — implemented at service/layout level.
- **Stage 18B LAN/SMB:** deferred.
- **Next real stage:** release hardening, not a new vertical slice.

---

## 8. Recommended next sequence

1. Fix B1 (`sourcePath`) and B2 (`requireOwner` performer kind).
2. Complete auth on agent-session/SSE routes.
3. Replace UTF-8 extraction with `ConverterService`.
4. Apply assembled context to tool loadout and add a fuller legal prompt.
5. Generate typed MCP/CLI from descriptors.
6. Make extension activation/materialization and seed diffing real.
7. Produce a clean packaged install and packaged smoke test.
8. Restore broad tests and CI, including Windows isolation and non-Windows behavior.
9. Only then run LAN/SMB and visual acceptance.

---

## 9. Verification commands

```bash
npm run typecheck
npm run lint
npm test
npm run build --workspace=@mvryks/maverick-runtime
npm run build --workspace=mvryks-desktop
```

Current result: all pass.
