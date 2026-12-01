import { readdirSync, readFileSync, statSync } from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "dist-electron",
  "out",
  ".git",
  "repos",
  ".vite"
])

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs"])

export const FORBIDDEN_KERNELS = [
  { prefix: "src/cli/", rule: "no-cli-db" },
  { prefix: "src/mcp/bin.ts", rule: "no-mcp-db" },
  { prefix: "src/transport/", rule: "no-transport-db" },
  { prefix: "apps/desktop/", rule: "no-desktop-db" },
  { prefix: "packages/maverick-runtime/", rule: "no-runtime-db" }
]

export const FORBIDDEN_ENV_OWNERS = [
  { prefix: "src/mcp/", rule: "no-mcp-db" },
  { prefix: "src/transport/", rule: "no-transport-db" },
  { prefix: "packages/maverick-runtime/", rule: "no-runtime-db" }
]

const SQL_MODULE_RE = /^(node:sqlite|sqlite3|@effect\/sql|effect\/sql)/
const SQLITE_MODULE_RE = /^(node:sqlite|sqlite3|@effect\/sql-sqlite-node)/
const DB_DIR_RE = /(^|\/)src\/db(\/|$)/
const SQLITE_FILE_RE = /(^|\/)src\/db\/(Sqlite|migrations)(\/|\.|$)/
const APP_LAYER_RE = /(^|\/)services\/AppLayer(\.(ts|tsx|mts|cts|js|mjs|cjs))?$/
const APP_LAYER_FACTORY_RE = /\bmake(DatabaseLayer|CoreAppLayer|RuntimeAppLayer|AppLayer)\b/

const STATIC_IMPORT_RE =
  /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/g
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g
const REQUIRE_RE = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g

export const normalizePath = (value) => String(value ?? "").replaceAll("\\", "/")

const lineOf = (content, index) => content.slice(0, index).split("\n").length

const matchesKernel = (relPath) =>
  FORBIDDEN_KERNELS.find(
    (kernel) => relPath === kernel.prefix || relPath.startsWith(kernel.prefix)
  )

const matchesEnvOwner = (relPath) =>
  FORBIDDEN_ENV_OWNERS.find((kernel) => relPath.startsWith(kernel.prefix))

const isAllowedOwner = (relPath) =>
  relPath.startsWith("src/service/") ||
  relPath === "src/services/AppLayer.ts" ||
  relPath.startsWith("src/db/") ||
  relPath.startsWith("tests/")

const resolveRelative = (root, relPath, source) => {
  if (!source.startsWith(".")) return null
  const absolute = path.resolve(root, path.dirname(relPath), source)
  const resolved = normalizePath(path.relative(root, absolute))
  return resolved.startsWith("..") ? null : resolved
}

const extractImports = (content) => {
  const imports = []
  for (const pattern of [STATIC_IMPORT_RE, DYNAMIC_IMPORT_RE, REQUIRE_RE]) {
    pattern.lastIndex = 0
    let match
    while ((match = pattern.exec(content)) !== null) {
      imports.push({ source: match[1], index: match.index })
    }
  }
  return imports
}

const isSourceFile = (filePath) => SOURCE_EXTENSIONS.has(path.extname(filePath).toLowerCase())

export function collectSourceFiles(root) {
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

  for (const rootName of ["src", "tests", "apps/desktop", "packages/maverick-runtime"]) {
    const absolute = path.join(root, rootName)
    try {
      if (statSync(absolute).isDirectory()) visit(absolute)
    } catch {
      // Missing roots are fine in synthetic fixtures.
    }
  }
  return files
}

export function findDbOwnerViolations(root) {
  const violations = []
  for (const file of collectSourceFiles(root)) {
    const kernel = matchesKernel(file.rel)
    const envOwner = matchesEnvOwner(file.rel)
    const allowedOwner = isAllowedOwner(file.rel)

    for (const imported of extractImports(file.content)) {
      const target = resolveRelative(root, file.rel, imported.source)
      const importsAnySql = SQL_MODULE_RE.test(imported.source)
      const importsSqliteModule = SQLITE_MODULE_RE.test(imported.source)
      const referencesDbDir = (target !== null && DB_DIR_RE.test(target)) || APP_LAYER_RE.test(target ?? "")
      const referencesSqliteFile = target !== null && SQLITE_FILE_RE.test(target)

      if (kernel) {
        if (importsAnySql || referencesDbDir || APP_LAYER_RE.test(imported.source)) {
          violations.push({
            file: file.rel,
            line: lineOf(file.content, imported.index),
            rule: kernel.rule,
            source: imported.source,
            message: `${file.rel} is a non-daemon kernel and must not import ${imported.source}`
          })
          continue
        }
      }

      if (!kernel && !allowedOwner && (importsSqliteModule || referencesSqliteFile)) {
        violations.push({
          file: file.rel,
          line: lineOf(file.content, imported.index),
          rule: "single-sqlite-owner",
          source: imported.source,
          message: `Only the daemon (src/service), AppLayer, src/db, and tests may open SQLite; ${file.rel} imports ${imported.source}`
        })
      }
    }

    if (!kernel && !allowedOwner) {
      const factory = file.content.match(APP_LAYER_FACTORY_RE)
      if (factory) {
        violations.push({
          file: file.rel,
          line: lineOf(file.content, factory.index ?? 0),
          rule: "single-sqlite-owner",
          source: factory[0],
          message: `${file.rel} must not construct an application/database layer outside the daemon`
        })
      }
    }

    if (envOwner) {
      const match = file.content.match(/\bMVRYKS_DB\b/)
      if (match) {
        violations.push({
          file: file.rel,
          line: lineOf(file.content, match.index ?? 0),
          rule: envOwner.rule,
          source: "MVRYKS_DB",
          message: `${file.rel} must not spawn or configure a second SQLite owner via MVRYKS_DB`
        })
      }
    }

    if (file.rel.startsWith("src/cli/")) {
      const match = file.content.match(/\brunStandaloneApp\b/)
      if (match) {
        violations.push({
          file: file.rel,
          line: lineOf(file.content, match.index ?? 0),
          rule: "no-cli-db",
          source: "runStandaloneApp",
          message: `${file.rel} must call the daemon over HTTP, not run a standalone application layer`
        })
      }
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
  const violations = findDbOwnerViolations(root)

  if (json) {
    process.stdout.write(`${JSON.stringify({ ok: violations.length === 0, root, violations }, null, 2)}\n`)
  } else if (violations.length === 0) {
    process.stdout.write(`check:db-owner: OK (${normalizePath(root)})\n`)
  } else {
    for (const violation of violations) process.stdout.write(`${formatViolation(violation)}\n`)
    process.stdout.write(`check:db-owner: ${violations.length} violation(s)\n`)
  }
  process.exitCode = violations.length === 0 ? 0 : 1
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  normalizePath(path.resolve(process.argv[1])).toLowerCase() ===
    normalizePath(fileURLToPath(import.meta.url)).toLowerCase()

if (invokedDirectly) main()
