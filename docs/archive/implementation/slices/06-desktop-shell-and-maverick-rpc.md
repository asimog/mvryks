<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Slice 6 — Desktop Shell & Maverick RPC

## Goal

Deliver the hardened Electron + React visual workspace (`apps/desktop/`) backed by the in-process Effect TS v4 capability runtime, a Schema-validated IPC bridge (`src/desktop/bridge.ts`), and `MaverickSupervisor` (`src/services/MaverickSupervisor.ts`) running `maverick --mode rpc` via Pi's `RpcClient`.

## Security & Architectural Boundaries

- `BrowserWindow` enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- `preload.cts` compiles to CommonJS (`dist-electron/preload.cjs`) and exposes a narrow `window.mvryks` IPC surface with zero Node/FS access.
- Electron Main runs Effect TS services over local SQLite and `MaverickSupervisor` over `maverick --mode rpc`; React renderer contains zero legal business rules.
- `MaverickSupervisor` binds `MVRYKS_ACTOR`, `MVRYKS_DB`, and active `MVRYKS_MATTER_ID`, loads `.maverick/extensions/mvryks-guard.ts` & `mvryks-context.ts`, passes `--no-builtin-tools`, and streams `JsonAgentSessionEvent`s to the Maverick Dock UI.

## Verification

- `tests/slice6-desktop-and-rpc.test.ts`: tests `DesktopBridge` IPC actions, `staff` isolation, Today queue, and live `MaverickSupervisor` (`maverick --mode rpc` start/state/stop) against real SQLite + Matter files.
- Build `apps/desktop` renderer + Electron TypeScript cleanly (`npm run build --workspace=mvryks-desktop`).
