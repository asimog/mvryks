<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Slice 7 — Euro-Office 9.3.8 Reduction & Electron Embed

## Goal

Reduce Euro-Office 9.3.8 (`DesktopEditors` tag `v9.3.8`, commit `e681296d8173`) to an English-only local Word, Spreadsheet, and PDF runtime (`editors/`, `converter/x2t.exe`, `dictionaries/en_*`, `fonts/`, ~346 MB from ~1.73 GB) with AGPL-3.0 attribution, and embed it directly inside Electron (`apps/desktop/`) for viewing and editing Matter files (`.docx`, `.xlsx`, `.pdf`, `.txt`).

## Architectural Boundaries

- **Euro-Office edits/renders bytes only:** No SQLite access, no direct filesystem writes outside `DocumentService` / `ConverterService` temp workspaces.
- **Custom Protocol (`mvryks-eo://app/`):** Serves reduced `editors/`, generated `AllFonts.js`, allowlisted fonts, `/host/*` bridge (`host.html`, `shim.js`, `boot.js`), and token-scoped `/api/info` + `/api/bin`.
- **Conversion (`ConverterService`):** Serialized `x2t.exe` queue (`Effect.Semaphore(1)`) converting `.docx`/`.xlsx`/`.txt` ↔ `.bin` (`FORMAT_BIN = 8192`) and exporting `.pdf` (`FORMAT_PDF = 513`). PDFs load and save directly (`bSerFormat = false`).
- **SHA-256 & Approval Guards (`DocumentService`):**
  - `approved` documents open read-only by default in the viewer; saving new edits through `commitNewVersionBytes` checks `expectedSha256` (raising `FileConflict` on stale hash), writes atomically, records a new immutable `DocumentVersion`, and transitions `approved` documents back to `draft` with `document.reopened_from_approved`.
  - Both viewing (read-only mode) and editing inside `apps/desktop` use embedded Euro-Office for `.docx`, `.xlsx`, and `.pdf`.

## Verification

- `node scripts/vendor-euro-office.ts --verify` passes against `resources/euro-office/win-x64/`.
- `tests/slice7-euro-office.test.ts` tests `ConverterService` (`AllFonts.js`, DOCX ↔ BIN round-trip, DOCX → PDF export) and `DocumentService.commitNewVersionBytes` (`FileConflict`, version history, reopen from `approved`).
- `npm run build --workspace=mvryks-desktop` and `npm run check` pass.
