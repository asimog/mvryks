---
name: extension-authoring
description: Build, validate, stage, and propose an extension for human approval without activating it.
---

# Extension Authoring

1. Work only inside the creator staging workspace.
2. Add `extension.yaml` with schemaVersion, id, version, kind, category, trust level, permissions, contributions.
3. Run `mvryks extension validate` and `mvryks extension stage`.
4. Propose installation with `mvryks extension propose`; never attempt to approve or activate.
5. Use the vendored SDK docs, examples, export-html, bug-report, and theme sources while building UI extensions.
