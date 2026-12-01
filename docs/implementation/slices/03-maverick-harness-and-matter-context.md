<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Slice 3 — Maverick Harness & Matter Context

## Goal

Rebrand Pi 1.7.0 as `maverick` (`packages/maverick/`, pure Pi TypeScript without Effect TS), expose `mvryks` capabilities via `effect/ai/McpServer` over stdio, enforce `MVRYKS_ACTOR` identity inheritance (`performerKind: "agent"`), and add `.maverick/` guardrails, context injection, and legal skills.

## Components

- `packages/maverick/`: pure Pi 1.7.0 fork (`bin: { "maverick": "./dist/cli.js" }`, `piConfig: { "name": "maverick", "configDir": ".maverick" }`), preserving TUI, `--print`, `--mode json`, `--mode rpc`, sessions, and built-in MCP client (`@earendil-works/pi-mcp`).
- `src/services/MatterContextService.ts`: `getMatterContext(actor, matterId)` and `summarizeMatter(actor, matterId)` aggregating Matter metadata, linked client, assigned staff, and structured brief.
- `src/mcp/server.ts` & `src/mcp/bin.ts`: `effect/ai/McpServer` (`McpServer.layerStdio` + `Toolkit` + `Schema`) exposing `workspace_status`, `client_list`, `client_create`, `matter_list`, `matter_open`, `matter_get_context`, `matter_summarize`.
- `.maverick/`:
  - `mcp.json`: stdio registration for `mvryks` MCP server.
  - `extensions/mvryks-guard.ts`: `tool_call` hook blocking unrestricted shell/FS tools (`bash`, `powershell`, `read`, `write`, `edit`, `find`, `grep`, `ls`) when legal workspace guard is active.
  - `extensions/mvryks-context.ts`: `before_agent_start` hook injecting active `MVRYKS_ACTOR` and `MVRYKS_MATTER_ID` context.
  - `skills/matter-intake/SKILL.md` & `skills/matter-briefing/SKILL.md`.

## Verification

- `McpTest.makeClient` integration tests verifying `listTools`, `matter_open`, `matter_list`, `matter_get_context`, `matter_summarize`, `performerKind: "agent"` audit recording, and `staff` access denial on unassigned Matters.
- `maverick --mode rpc` (`maverick/rpc-client`) process smoke test (`get_state`, clean `stop()`).
