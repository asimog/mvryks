import { existsSync, readdirSync, readFileSync } from "node:fs"
import * as path from "node:path"
import { findDbOwnerViolations, formatViolation, normalizePath } from "./check-db-owner.mjs"

const collectTsFiles = (dir) => {
  const results = []
  if (!existsSync(dir)) return results
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full))
    } else if (entry.isFile() && /\.(ts|tsx|mts|cts)$/.test(entry.name)) {
      results.push(full)
    }
  }
  return results
}

const IMPORT_RE = /(?:import|export)\s+(?:[^"'`]*?\s+from\s+)?["']([^"']+)["']/g

const findSrcCycles = (root) => {
  const srcRoot = path.join(root, "src")
  const files = collectTsFiles(srcRoot)
  const fileSet = new Set(files.map((f) => normalizePath(f)))
  const adj = new Map()

  for (const file of files) {
    const norm = normalizePath(file)
    const content = readFileSync(file, "utf8")
    const edges = []
    for (const match of content.matchAll(IMPORT_RE)) {
      const spec = match[1]
      if (!spec || !spec.startsWith(".")) continue
      const resolved = normalizePath(path.resolve(path.dirname(file), spec))
      if (fileSet.has(resolved)) {
        edges.push(resolved)
      }
    }
    adj.set(norm, edges)
  }

  const state = new Map()
  const stack = []
  const cycles = []

  const dfs = (node) => {
    state.set(node, 1)
    stack.push(node)
    for (const next of adj.get(node) ?? []) {
      const nextState = state.get(next) ?? 0
      if (nextState === 1) {
        const idx = stack.indexOf(next)
        cycles.push([...stack.slice(idx), next].map((p) => path.relative(root, p).replaceAll("\\", "/")))
      } else if (nextState === 0) {
        dfs(next)
      }
    }
    stack.pop()
    state.set(node, 2)
  }

  for (const file of fileSet) {
    if ((state.get(file) ?? 0) === 0) dfs(file)
  }
  return cycles
}

const root = path.resolve(process.cwd())
const violations = findDbOwnerViolations(root)
const cycles = findSrcCycles(root)

if (violations.length === 0 && cycles.length === 0) {
  process.stdout.write(`check:arch: OK (${normalizePath(root)})\n`)
} else {
  for (const violation of violations) process.stdout.write(`${formatViolation(violation)}\n`)
  for (const cycle of cycles) {
    process.stdout.write(`CYCLE src-import-cycle: ${cycle.join(" -> ")}\n`)
  }
  process.stdout.write(`check:arch: ${violations.length + cycles.length} violation(s)\n`)
  process.exitCode = 1
}
