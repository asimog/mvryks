# Legal Context Instructions

Place firm- or jurisdiction-specific legal context instructions in this folder. Maverick points the
agent at this directory in the `<legal_docs>` prompt section. Files are read on demand, never injected
into the system prompt at trust level. Suggested layout:

- `firm/` — firm drafting and review conventions.
- `jurisdictions/<name>/` — jurisdiction-specific guidance.
- `practice-areas/<name>/` — practice-area guidance.
