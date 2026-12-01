<!-- DEPRECATED: archived, not authoritative -->
> **DEPRECATED — NOT AUTHORITATIVE.**
> This document is archived and kept for history only. `docs/architecture/dune-phase-1-evaluation.md`
> is the single canonical specification; do not drive implementation, architecture, roadmap or review
> decisions from this file.

# Slice 5 — Local Documents & Versions

## Goal

Store and track ordinary local files inside Matter folders (`Pleadings/`, `Orders/`, `Notes/`, `Drafts/`, `External/`) using portable relative paths, SHA-256 content hashes, immutable `DocumentVersion` snapshots, and optimistic `FileConflict` detection.

## Schema (`0004_documents_and_versions`)

- `documents`: `id`, `matter_id REFERENCES matters(id)`, `relative_path`, `title`, `doc_type`, `status` (`draft | in_review | approved`), `created_by REFERENCES users(id)`, `created_at`, `updated_at`, `UNIQUE (matter_id, relative_path)`.
- `document_versions`: `id`, `document_id REFERENCES documents(id)`, `version_no`, `sha256`, `byte_size`, `mtime_ms`, `source`, `created_by REFERENCES users(id)`, `created_at`, `UNIQUE (document_id, version_no)`.

## Invariants

- Path traversal (`..`) or absolute path escapes outside the Matter directory fail with `ValidationFailed`.
- External file edits on disk are detected by SHA-256 comparison and recorded as new `DocumentVersion` rows without mutating prior version history.
- Updating with a stale `expectedSha256` raises `FileConflict` with expected and actual SHA-256 hashes.

## Verification

- Verify path confinement, SHA-256 hashing, external edit detection (`syncDocumentFromDisk`), `FileConflict` on stale hash, and `document_*` MCP tools & CLI commands.
