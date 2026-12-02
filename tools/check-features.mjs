#!/usr/bin/env node
/**
 * Feature boundary gate:
 *   - no-feature-internal-import: only public.ts crosses a feature boundary
 *   - no-cycles: runtime value imports under src/ form a DAG
 *   - feature-capability-ownership: pilot capability namespaces live in one feature
 *   - feature-anatomy: every pilot exposes contract/service/capabilities/public
 *   - no-feature-db: features never import src/db or construct the app layer
 *
 *   node tools/check-features.mjs
 *   node tools/check-features.mjs --json
 *   node tools/check-features.mjs --root <dir>
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const SKIP_DIRS = new Set(["node_modules", "dist", "dist-electron", "out", ".git", "repos", ".vite"])
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs"])
const SCAN_ROOTS = ["src", "tests", "apps/desktop", "packages/maverick-runtime"]

export const PILOT_FEATURES = {
  documents: ["document."],
  editor: ["editor."],
  matters: ["matter."],
  "review-tables": ["reviewTable."],
  verification: ["verification."]
}
const PILOT_FILES = ["contract.ts", "service.ts", "capabilities.ts", "public.ts"]

/** The generated composition root is the one place allowed to import feature capability handlers. */
const COMPOSITION_MODULES = new Set(["src/contracts/index.generated.ts"])

const STATIC_IMPORT_RE =
  /(?:^|\n)[ \t]*(import|export)\s+(type\s+)?(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/g
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g
const CAPABILITY_NAME_RE = /\bname:\s*"([^"]+)"/g
const APP_LAYER_FACTORY_RE = /\bmake(DatabaseLayer|CoreAppLayer|RuntimeAppLayer|AppLayer)\b/

export const normalizePath = (value) => String(value ?? "").replaceAll("\\", "/")

const isSourceFile = (filePath) => SOURCE_EXTENSIONS.has(path.extname(filePath).toLowerCase())
const lineOf = (content, index) => content.slice(0, index).split("\n").length

export function collectSourceFiles(root, roots = SCAN_ROOTS) {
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
  for (const rootName of roots) {
    const absolute = path.join(root, rootName)
    try {
      if (statSync(absolute).isDirectory()) visit(absolute)
    } catch {
      // Missing roots are valid in synthetic fixtures.
    }
  }
  return files.sort((left, right) => left.rel.localeCompare(right.rel))
}

const resolveRelative = (root, relPath, source) => {
  if (!source.startsWith(".")) return null
  const base = path.resolve(root, path.dirname(relPath), source)
  const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) {
        const resolved = normalizePath(path.relative(root, candidate))
        return resolved.startsWith("..") ? null : resolved
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null
}

export function extractImports(content) {
  const imports = []
  STATIC_IMPORT_RE.lastIndex = 0
  let match
  while ((match = STATIC_IMPORT_RE.exec(content)) !== null) {
    imports.push({
      source: match[3],
      index: match.index,
      typeOnly: match[2] !== undefined,
      kind: match[1]
    })
  }
  DYNAMIC_IMPORT_RE.lastIndex = 0
  while ((match = DYNAMIC_IMPORT_RE.exec(content)) !== null) {
    imports.push({ source: match[1], index: match.index, typeOnly: false, kind: "import" })
  }
  return imports
}

const featureOf = (relPath) => {
  const match = /^src\/features\/([^/]+)\//.exec(relPath)
  return match ? match[1] : null
}

const isPublicSurface = (relPath) => path.posix.basename(relPath) === "public.ts"

const capabilityNamesIn = (content) =>
  [...content.matchAll(CAPABILITY_NAME_RE)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]))

export function findFeatureViolations(root) {
  const violations = []
  const push = (file, line, rule, source, message) => {
    violations.push({ file, line, rule, source, message })
  }

  const files = collectSourceFiles(root)
  const srcFiles = files.filter((file) => file.rel.startsWith("src/"))

  for (const file of files) {
    const imports = extractImports(file.content)
    const ownFeature = featureOf(file.rel)

    for (const imported of imports) {
      const target = resolveRelative(root, file.rel, imported.source)

      if (target !== null) {
        const targetFeature = featureOf(target)
        if (
          targetFeature !== null &&
          targetFeature !== ownFeature &&
          !isPublicSurface(target) &&
          !COMPOSITION_MODULES.has(file.rel)
        ) {
          const rule =
            ownFeature === "editor" && targetFeature === "documents"
              ? "editor-only-documents-public"
              : "no-feature-internal-import"
          push(
            file.rel,
            lineOf(file.content, imported.index),
            rule,
            imported.source,
            `${file.rel} imports ${target}; cross-feature imports must target src/features/${targetFeature}/public.ts`
          )
        }
      }

      if (ownFeature === "editor") {
        const referencesDocInternal =
          (target !== null &&
            target.startsWith("src/features/documents/") &&
            target !== "src/features/documents/public.ts") ||
          /(^|\/)services\/DocumentService(\.(ts|tsx|mts|cts|js|mjs|cjs))?$/.test(target ?? imported.source) ||
          /(^|\/)services\/FileBrokerService(\.(ts|tsx|mts|cts|js|mjs|cjs))?$/.test(target ?? imported.source)
        if (referencesDocInternal) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "editor-only-documents-public",
            imported.source,
            `${file.rel} must import documents only through src/features/documents/public.ts`
          )
        }
      }

      if (ownFeature !== null) {
        const referencesDb =
          (target !== null && (target === "src/db" || target.startsWith("src/db/"))) ||
          /(^|\/)db(\/|$)/.test(imported.source) ||
          /(^|\/)src\/db(\/|$)/.test(imported.source)
        const referencesAppLayer = /(^|\/)services\/AppLayer(\.(ts|tsx|mts|cts|js|mjs|cjs))?$/.test(
          target ?? imported.source
        )
        if (referencesDb) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "no-feature-db",
            imported.source,
            `${file.rel} must not import src/db; features own SQL through shared platform helpers only`
          )
        }
        if (referencesAppLayer) {
          push(
            file.rel,
            lineOf(file.content, imported.index),
            "no-feature-app-layer",
            imported.source,
            `${file.rel} must not import AppLayer; composition belongs to src/services/AppLayer.ts`
          )
        }
      }
    }

    const ownFeatureForFactory = featureOf(file.rel)
    if (ownFeatureForFactory !== null) {
      const factory = file.content.match(APP_LAYER_FACTORY_RE)
      if (factory) {
        push(
          file.rel,
          lineOf(file.content, factory.index ?? 0),
          "no-feature-app-layer",
          factory[0],
          `${file.rel} must not construct an application/database layer`
        )
      }
    }
  }

  // Runtime value-import cycles across src/**.
  const nodes = new Set(srcFiles.map((file) => file.rel))
  const edges = new Map()
  for (const file of srcFiles) {
    const targets = new Set()
    for (const imported of extractImports(file.content)) {
      if (imported.typeOnly) continue
      const target = resolveRelative(root, file.rel, imported.source)
      if (target !== null && nodes.has(target)) targets.add(target)
    }
    edges.set(file.rel, [...targets].sort((left, right) => left.localeCompare(right)))
  }
  const state = new Map()
  const stack = []
  const reportedCycles = new Set()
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
        const key = cycle.slice(0, -1).sort((left, right) => left.localeCompare(right)).join("|")
        if (!reportedCycles.has(key)) {
          reportedCycles.add(key)
          push(cycle[0], 0, "no-cycles", cycle.join(" -> "), `Runtime import cycle: ${cycle.join(" -> ")}`)
        }
      }
    }
    stack.pop()
    state.set(node, 2)
  }
  for (const node of [...nodes].sort((left, right) => left.localeCompare(right))) {
    if ((state.get(node) ?? 0) === 0) visit(node)
  }

  // Feature anatomy and capability ownership.
  const enforcePilotAnatomy = existsSync(path.join(root, "src/capabilities"))
  for (const [feature, prefixes] of Object.entries(PILOT_FEATURES)) {
    if (!enforcePilotAnatomy) break
    const featureDir = path.join(root, "src/features", feature)
    if (!existsSync(featureDir)) {
      push(`src/features/${feature}`, 0, "feature-anatomy", feature, `Missing pilot feature directory ${feature}`)
      continue
    }
    for (const file of PILOT_FILES) {
      if (!existsSync(path.join(featureDir, file))) {
        push(
          `src/features/${feature}/${file}`,
          0,
          "feature-anatomy",
          file,
          `Pilot feature ${feature} must expose ${file}`
        )
      }
    }
    const contractPath = path.join(featureDir, "contract.ts")
    if (!existsSync(contractPath)) continue
    const contractRel = normalizePath(path.relative(root, contractPath))
    const contractContent = readFileSync(contractPath, "utf8")
    for (const name of capabilityNamesIn(contractContent)) {
      if (!prefixes.some((prefix) => name.startsWith(prefix))) {
        push(
          contractRel,
          lineOf(contractContent, contractContent.indexOf(`"${name}"`)),
          "feature-capability-ownership",
          name,
          `Capability ${name} does not belong to ${feature}`
        )
      }
    }
  }

  const pilotPrefixes = Object.values(PILOT_FEATURES).flat()
  const legacyDir = path.join(root, "src/capabilities/domains")
  if (existsSync(legacyDir)) {
    const legacyFiles = readdirSync(legacyDir)
      .filter((file) => file.endsWith(".ts"))
      .sort()
    for (const file of legacyFiles) {
      const relative = `src/capabilities/domains/${file}`
      const content = readFileSync(path.join(legacyDir, file), "utf8")
      for (const name of capabilityNamesIn(content)) {
        if (pilotPrefixes.some((prefix) => name.startsWith(prefix))) {
          push(
            relative,
            lineOf(content, content.indexOf(`"${name}"`)),
            "feature-capability-ownership",
            name,
            `Capability ${name} must live in its pilot feature, not a legacy module`
          )
        }
      }
    }
  }

  const featureNames = new Map()
  for (const feature of Object.keys(PILOT_FEATURES)) {
    const contractPath = path.join(root, "src/features", feature, "contract.ts")
    if (!existsSync(contractPath)) continue
    for (const name of capabilityNamesIn(readFileSync(contractPath, "utf8"))) {
      const previous = featureNames.get(name)
      if (previous !== undefined && previous !== feature) {
        push(
          `src/features/${feature}/contract.ts`,
          0,
          "feature-capability-duplicate",
          name,
          `Capability ${name} is owned by both ${previous} and ${feature}`
        )
      }
      featureNames.set(name, feature)
    }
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
  const violations = findFeatureViolations(root)

  if (json) {
    process.stdout.write(`${JSON.stringify({ ok: violations.length === 0, root, violations }, null, 2)}\n`)
  } else if (violations.length === 0) {
    process.stdout.write(`check:features: OK (${normalizePath(root)})\n`)
  } else {
    for (const violation of violations) process.stdout.write(`${formatViolation(violation)}\n`)
    process.stdout.write(`check:features: ${violations.length} violation(s)\n`)
  }
  process.exitCode = violations.length === 0 ? 0 : 1
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  normalizePath(path.resolve(process.argv[1])).toLowerCase() ===
    normalizePath(fileURLToPath(import.meta.url)).toLowerCase()

if (invokedDirectly) main()
