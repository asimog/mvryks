import { findDbOwnerViolations, formatViolation, normalizePath } from "./check-db-owner.mjs"
import * as path from "node:path"

const root = path.resolve(process.cwd())
const violations = findDbOwnerViolations(root)

if (violations.length === 0) {
  process.stdout.write(`check:arch: OK (${normalizePath(root)})\n`)
} else {
  for (const violation of violations) process.stdout.write(`${formatViolation(violation)}\n`)
  process.stdout.write(`check:arch: ${violations.length} violation(s)\n`)
  process.exitCode = 1
}
