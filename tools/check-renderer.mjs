#!/usr/bin/env node
/**
 * Desktop renderer & client-framework boundary gate (§6.6, §6.10):
 *   - no-framework-to-app: packages/client-framework imports React + relative framework only
 *   - no-renderer-node: apps/desktop/src never imports electron, node:*, or backend src/**
 *   - no-main-renderer: apps/desktop/electron <-> apps/desktop/src imports forbidden
 *   - no-useeffect: useEffect/useLayoutEffect restricted to allowlist
 *   - no-raw-channel-in-renderer: no raw "mvryks:..." literals or direct invoke() outside client/commands.ts
 *   - no-cycles: runtime value imports in renderer and client-framework form a DAG
 */
import { readdirSync, readFileSync, statSync } from "node:fs"
import { builtinModules } from "node:module"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const NODE_BUILTINS = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]))
const ALLOWED_SHARED_TRANSPORT = new Set([
  "src/transport/desktop-channels.generated.ts",
  "src/transport/DesktopChannels.ts"
])

const SKIP_DIRS = new Set(["node_modules", "dist", "dist-electron", "dist-renderer", "out", ".git", "repos", ".vite"])
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs"])
const SCAN_ROOTS = ["packages/client-framework", "apps/desktop/src", "apps/desktop/shared", "apps/desktop/electron"]

export const USE_EFFECT_ALLOWLIST = new Set([
  "apps/desktop/src/client/events.ts",
  "apps/desktop/src/features/editor/bridge.ts"
])

const STATIC_IMPORT_RE =
  /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/g
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g
const REQUIRE_RE = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g
const RAW_CHANNEL_RE = /["']mvryks:[A-Za-z0-9:_-]+["']/g
const DIRECT_INVOKE_RE = /\bwindow\.mvryks\.invoke\s*\(/g
const USE_EFFECT_RE = /\b(useEffect|useLayoutEffect)\b/g

export const normalizePath = (value) => String(value ?? "").replaceAll("\\", "/")
const isSourceFile = (filePath) => SOURCE_EXTENSIONS.has(path.extname(filePath).toLowerCase())
const lineOf = (content, index) => content.slice(0, index).split("\n").length

const stripComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, "")

export function collectRendererFiles(root) {
  const files = []
  const visit = (absoluteDir) => {
    let entries
    try {
      entries = readdirSync(absoluteDir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const absolute = path.join(absoluteDir, entry.name)
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) visit(absolute)
        continue
      }
      if (!entry.isFile() || !isSourceFile(absolute)) continue
      files.push({
        rel: normalizePath(path.relative(root, absolute)),
        content: readFileSync(absolute, "utf8")
      })
    }
  }
  for (const rootName of SCAN_ROOTS) {
    const absolute = path.join(root, rootName)
    try {
      if (statSync(absolute).isDirectory()) visit(absolute)
    } catch {
      // Missing roots are allowed in synthetic fixtures.
    }
  }
  return files.sort((a, b) => a.rel.localeCompare(b.rel))
}

const resolveRelative = (root, relPath, source) => {
  if (!source.startsWith(".")) return null
  const base = path.resolve(root, path.dirname(relPath), source)
  const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) {
        const resolved = normalizePath(path.relative(root, candidate))
        return resolved.startsWith("..") ? null : resolved
      }
    } catch {
      // Try next candidate.
    }
  }
  const fallback = normalizePath(path.relative(root, base))
  return fallback.startsWith("..") ? null : fallback
}

const extractImports = (content) => {
  const imports = []
  for (const pattern of [STATIC_IMPORT_RE, DYNAMIC_IMPORT_RE, REQUIRE_RE]) {
    pattern.lastIndex = 0
    let match
    while ((match = pattern.exec(content)) !== null) {
      const hasTypeGroup = pattern === STATIC_IMPORT_RE
      imports.push({
        source: hasTypeGroup ? match[2] : match[1],
        index: match.index,
        typeOnly: hasTypeGroup ? match[1] !== undefined : false
      })
    }
  }
  return imports
}

export function findRendererViolations(root) {
  const violations = []
  const push = (file, line, rule, source, message) => {
    violations.push({ file, line, rule, source, message })
  }

  const files = collectRendererFiles(root)
  const fileMap = new Map(files.map((file) => [file.rel, file]))

  for (const file of files) {
    const clean = stripComments(file.content)
    const imports = extractImports(file.content)
    const isFramework = file.rel.startsWith("packages/client-framework/")
    const isRenderer = file.rel.startsWith("apps/desktop/src/")
    const isShared = file.rel.startsWith("apps/desktop/shared/")
    const isElectronMain = file.rel.startsWith("apps/desktop/electron/")

    for (const imported of imports) {
      const src = imported.source
      const target = resolveRelative(root, file.rel, src)

      if (isFramework) {
        const allowedPkg = src === "react" || src.startsWith("react/") || src === "react/jsx-runtime"
        const allowedRel =
          src.startsWith(".") &&
          target !== null &&
          target.startsWith("packages/client-framework/")
        if (!allowedPkg && !allowedRel) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "no-framework-to-app",
            src,
            `packages/client-framework may only import React and internal framework files (found "${src}")`
          )
        }
      }

      if (isRenderer || isShared) {
        if (src === "electron" || src.startsWith("electron/") || NODE_BUILTINS.has(src) || src.startsWith("node:")) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "no-renderer-node",
            src,
            `Renderer/shared must not import Node/Electron module "${src}"`
          )
        }
        const sharedAllowedBackend = isShared && target !== null && ALLOWED_SHARED_TRANSPORT.has(target)
        if (
          !sharedAllowedBackend &&
          ((target !== null && target.startsWith("src/")) ||
            /(^|\/)src\/(db|services|features|service|capabilities|mcp|cli|contracts|extensions|domain|transport)(\/|$)/.test(
              src
            ))
        ) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "no-renderer-node",
            src,
            `Renderer/shared must not import backend module "${src}"`
          )
        }
        if (
          (target !== null && target.startsWith("apps/desktop/electron/")) ||
          /(^|\/)electron\//.test(src)
        ) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "no-main-renderer",
            src,
            `Renderer/shared must not import Electron main module "${src}"`
          )
        }
      }

      if (isShared && target !== null && target.startsWith("apps/desktop/src/")) {
        push(
          file.rel,
          lineOf(file.content, imported.index),
          "no-main-renderer",
          src,
          `apps/desktop/shared must not import renderer module "${src}"`
        )
      }

      if (isElectronMain) {
        if (
          (target !== null && target.startsWith("apps/desktop/src/")) ||
          /(^|\/)src\/(shell|client|features|shared|App|main)(\/|\.|$)/.test(src)
        ) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "no-main-renderer",
            src,
            `Electron main must not import renderer module "${src}"`
          )
        }
      }

      const shellFeatureBoundary =
        file.rel.startsWith("apps/desktop/src/shell/") ||
        file.rel === "apps/desktop/src/shared/ConversationCardHost.tsx"
      if (
        shellFeatureBoundary &&
        ((target !== null && target.startsWith("apps/desktop/src/features/")) ||
          /(^|\/)features\/[^/]+(\/|$)/.test(src))
      ) {
        push(
          file.rel,
          lineOf(file.content, imported.index),
          "no-shell-feature-import",
          src,
          `Shell/card host must consume generated desktop contributions, not feature module "${src}"`
        )
      }
    }

    if ((isRenderer || isFramework || isShared) && !USE_EFFECT_ALLOWLIST.has(file.rel)) {
      USE_EFFECT_RE.lastIndex = 0
      let match
      while ((match = USE_EFFECT_RE.exec(clean)) !== null) {
        push(
          file.rel,
          lineOf(file.content, match.index),
          "no-useeffect",
          match[1],
          `${match[1]} is forbidden outside the allowlist (${[...USE_EFFECT_ALLOWLIST].join(", ")})`
        )
      }
    }

    if (isRenderer) {
      RAW_CHANNEL_RE.lastIndex = 0
      let match
      while ((match = RAW_CHANNEL_RE.exec(clean)) !== null) {
        push(
          file.rel,
          lineOf(file.content, match.index),
          "no-raw-channel-in-renderer",
          match[0],
          `Raw desktop channel literal ${match[0]} is forbidden in renderer; use typed client/commands.ts`
        )
      }
      if (file.rel !== "apps/desktop/src/client/commands.ts") {
        DIRECT_INVOKE_RE.lastIndex = 0
        while ((match = DIRECT_INVOKE_RE.exec(clean)) !== null) {
          push(
            file.rel,
            lineOf(file.content, match.index),
            "no-raw-channel-in-renderer",
            "window.mvryks.invoke",
            `Direct window.mvryks.invoke() is forbidden outside client/commands.ts`
          )
        }
      }
    }
  }

  // Runtime value-import cycles across renderer + client-framework.
  const graphNodes = files.filter(
    (file) => file.rel.startsWith("apps/desktop/src/") || file.rel.startsWith("packages/client-framework/")
  )
  const nodeSet = new Set(graphNodes.map((file) => file.rel))
  const edges = new Map()
  for (const file of graphNodes) {
    const targets = new Set()
    for (const imported of extractImports(file.content)) {
      if (imported.typeOnly) continue
      const target = resolveRelative(root, file.rel, imported.source)
      if (target !== null && nodeSet.has(target) && fileMap.has(target)) {
        targets.add(target)
      }
    }
    edges.set(file.rel, [...targets].sort((a, b) => a.localeCompare(b)))
  }
  const state = new Map()
  const stack = []
  const reported = new Set()
  const visit = (node) => {
    state.set(node, 1)
    stack.push(node)
    for (const next of edges.get(node) ?? []) {
      const nextState = state.get(next) ?? 0
      if (nextState === 0) {
        visit(next)
      } else if (nextState === 1) {
        const start = stack.indexOf(next)
        const cycle = [...stack.slice(start), next]
        const key = cycle.slice(0, -1).sort((a, b) => a.localeCompare(b)).join("|")
        if (!reported.has(key)) {
          reported.add(key)
          push(cycle[0], 0, "no-cycles", cycle.join(" -> "), `Runtime import cycle: ${cycle.join(" -> ")}`)
        }
      }
    }
    stack.pop()
    state.set(node, 2)
  }
  for (const node of [...nodeSet].sort((a, b) => a.localeCompare(b))) {
    if ((state.get(node) ?? 0) === 0) visit(node)
  }

  return violations
}

export const formatViolation = (violation) =>
  `${violation.file}:${violation.line} ${violation.rule}: ${violation.message}`

const main = () => {
  const args = process.argv.slice(2)
  const rootFlag = args.indexOf("--root")
  const root = path.resolve(rootFlag >= 0 && args[rootFlag + 1] ? args[rootFlag + 1] : process.cwd())
  const json = args.includes("--json")
  const violations = findRendererViolations(root)

  if (json) {
    process.stdout.write(`${JSON.stringify({ ok: violations.length === 0, root, violations }, null, 2)}\n`)
  } else if (violations.length === 0) {
    process.stdout.write(`check:renderer: OK (${normalizePath(root)})\n`)
  } else {
    for (const violation of violations) process.stdout.write(`${formatViolation(violation)}\n`)
    process.stdout.write(`check:renderer: ${violations.length} violation(s)\n`)
  }
  process.exitCode = violations.length === 0 ? 0 : 1
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  normalizePath(path.resolve(process.argv[1])).toLowerCase() ===
    normalizePath(fileURLToPath(import.meta.url)).toLowerCase()

if (invokedDirectly) main()
