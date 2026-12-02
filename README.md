# mvryks

Local-first, agent-native legal workspace built on Effect TS v4, local SQLite, Electron + React, embedded Euro-Office 9.3.8, and the Maverick Pi 1.7.0 agent runtime.

## Requirements

- Node.js `>=22.19.0`

## Quick Start

```bash
npm install
npm run build --workspace=@mvryks/maverick-runtime
npm run desktop
```

## Verification

Run the full verification gate (typecheck, lint, architecture/feature/renderer/contract/generated checks, and Vitest suite):

```bash
npm run check
```

## Repository Layout

- `src/` — `mvryks` daemon, SQLite migrations, capability contracts, services, CLI, HTTP/SSE transport, and MCP server
- `src/features/` — Migrated feature slices (`documents`, `matters`, `review-tables`, `editor`, `verification`)
- `packages/maverick-runtime/` — Pi 1.7.0 SDK agent runtime sidecar and extensions
- `packages/client-framework/` — Typed client store primitives shared with desktop UI
- `apps/desktop/` — Decoupled Electron + React 3-pane desktop client
- `tools/` — Codegen (`generate-capabilities.mjs`) and mechanical boundary checkers
- `docs/architecture/` - Canonical Phase D architecture, decision register, feature map, exception register, and evidence report (entrypoint: `docs/architecture/README.md`)
