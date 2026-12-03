#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const result = spawnSync(
  process.execPath,
  [path.join(repoRoot, "tools/generate-capabilities.mjs"), "--check", "--only=feature-map"],
  { cwd: repoRoot, encoding: "utf8" }
)
process.stdout.write(result.stdout)
process.stderr.write(result.stderr)
process.exitCode = result.status ?? 1
