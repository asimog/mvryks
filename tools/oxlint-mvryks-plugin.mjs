const normalizePath = (filename) => String(filename || "").replaceAll("\\", "/")

const isUnder = (filename, segment) => {
  const norm = normalizePath(filename)
  return norm.includes(`/${segment}/`) || norm.startsWith(`${segment}/`)
}

const getImportSource = (node) =>
  node && node.source && typeof node.source.value === "string" ? node.source.value : ""

export default {
  meta: {
    name: "mvryks",
  },
  rules: {
    "no-sqlite-outside-db": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid direct SQLite imports outside src/db/ (and tests/)",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        if (isUnder(filename, "src/db") || isUnder(filename, "tests")) return {}
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node)
            if (source === "node:sqlite" || source.startsWith("@effect/sql-sqlite-node") || source === "sqlite3") {
              context.report({
                node,
                message: `SQLite import "${source}" is restricted to src/db/. Call application services instead.`,
              })
            }
          },
        }
      },
    },

    "no-repos-import": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid importing from vendored repos/ reference trees in product code",
        },
        schema: [],
      },
      create(context) {
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node)
            if (source.includes("/repos/") || source.startsWith("repos/") || source.startsWith("../repos")) {
              context.report({
                node,
                message: `Cannot import from vendored reference tree "${source}".`,
              })
            }
          },
        }
      },
    },

    "no-throw-in-services": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid untyped throw statements inside src/services/ and src/features/*/service.ts (use Schema.TaggedError)",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        const isFeatureService = /(^|\/)src\/features\/[^/]+\/(service|[A-Za-z]+Service)\.ts$/.test(filename)
        if (!isUnder(filename, "src/services") && !isFeatureService) return {}
        return {
          ThrowStatement(node) {
            context.report({
              node,
              message:
                "Untyped `throw` is forbidden in services. Fail with a Schema.TaggedError in Effect.",
            })
          },
        }
      },
    },

    "thin-adapters-only": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Forbid SQL client imports inside thin adapters (src/mcp, src/cli, desktop renderer, feature capability handlers)",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        const isFeatureCapabilities = /(^|\/)src\/features\/[^/]+\/capabilities\.ts$/.test(filename)
        const isThinAdapter =
          isUnder(filename, "src/mcp") ||
          isUnder(filename, "src/cli") ||
          isUnder(filename, "apps/desktop/src") ||
          isFeatureCapabilities
        if (!isThinAdapter) return {}
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node)
            if (
              source.startsWith("@effect/sql") ||
              source.startsWith("effect/sql") ||
              source === "node:sqlite"
            ) {
              context.report({
                node,
                message: `Thin adapters must not import SQL module "${source}". Delegate to src/services/ instead.`,
              })
            }
          },
        }
      },
    },

    "no-direct-agent-in-cli": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid src/cli/ from importing maverick/pi or spawning pi/maverick directly",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        if (!isUnder(filename, "src/cli")) return {}
        const spawnFns = new Set(["spawn", "spawnSync", "exec", "execSync", "execFile", "execFileSync"])
        const isForbiddenBin = (val) => {
          if (typeof val !== "string") return false
          const norm = val.replaceAll("\\", "/").toLowerCase()
          return (
            norm === "pi" ||
            norm === "maverick" ||
            norm.endsWith("/pi") ||
            norm.endsWith("/maverick") ||
            norm.includes("packages/maverick")
          )
        }
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node)
            if (
              source === "maverick" ||
              source.startsWith("maverick/") ||
              source.includes("packages/maverick") ||
              source.startsWith("@earendil-works/pi")
            ) {
              context.report({
                node,
                message: `CLI must not import Maverick/Pi module "${source}" directly. Route through mvryks service or MaverickSupervisor.`,
              })
            }
          },
          CallExpression(node) {
            const callee = node.callee
            const fnName =
              callee && callee.type === "Identifier"
                ? callee.name
                : callee && callee.type === "MemberExpression" && callee.property && callee.property.type === "Identifier"
                  ? callee.property.name
                  : ""
            if (!spawnFns.has(fnName)) return
            const firstArg = node.arguments && node.arguments[0]
            if (firstArg && firstArg.type === "Literal" && isForbiddenBin(firstArg.value)) {
              context.report({
                node,
                message: `CLI must not spawn "${firstArg.value}" directly. Route through mvryks service.`,
              })
            }
          },
        }
      },
    },

    "no-backend-in-desktop": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid apps/desktop/** from importing backend DB, AppLayer, or application service implementations",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        if (!isUnder(filename, "apps/desktop")) return {}
        const forbiddenFragments = [
          "src/services/AppLayer",
          "src/db/",
          "src/db",
          "src/features/",
          "src/services/MaverickSupervisor",
          "src/services/ConverterService",
          "src/services/EditorSessionService",
          "src/services/ActorService",
          "src/services/JobService",
          "src/desktop/bridge",
          "src/capabilities/catalogue",
          "src/service/Server",
        ]
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node).replaceAll("\\", "/")
            if (!source) return
            const matched = forbiddenFragments.find((fragment) =>
              fragment.endsWith("/") ? source.includes(fragment) : source.includes(fragment)
            )
            if (matched) {
              context.report({
                node,
                message: `Desktop code must not import backend module "${source}" (${matched}). Communicate over src/transport/Client.ts instead.`,
              })
            }
          },
        }
      },
    },

    "no-second-sqlite-owner": {
      meta: {
        type: "problem",
        docs: {
          description:
            "Only the mvryks daemon may import SQLite, src/db, or AppLayer; CLI, MCP, transport, desktop, and the agent runtime must call the daemon over HTTP",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        const kernel =
          isUnder(filename, "src/cli") ||
          isUnder(filename, "src/transport") ||
          isUnder(filename, "apps/desktop") ||
          isUnder(filename, "packages/maverick-runtime") ||
          filename.endsWith("/src/mcp/bin.ts") ||
          filename === "src/mcp/bin.ts"
        const allowedOwner =
          isUnder(filename, "src/service") ||
          isUnder(filename, "src/db") ||
          isUnder(filename, "tests") ||
          filename.endsWith("/src/services/AppLayer.ts") ||
          filename.startsWith("src/services/AppLayer.ts")

        const isAnySqlModule = (source) => /^(node:sqlite|sqlite3|@effect\/sql|effect\/sql)/.test(source)
        const isSqliteModule = (source) => /^(node:sqlite|sqlite3|@effect\/sql-sqlite-node)/.test(source)
        const referencesDb = (source) =>
          /(^|\/)src\/db(\/|$)/.test(source) || /(^|\/)db\/(Sqlite|migrations)(\/|\.|$)/.test(source)
        const referencesAppLayer = (source) => /(^|\/)services\/AppLayer(\.(ts|tsx|mts|cts|js|mjs|cjs))?$/.test(source)
        const importsAppLayerFactory = (node) =>
          (node.specifiers ?? []).some((specifier) => {
            const imported =
              specifier.imported && typeof specifier.imported.name === "string"
                ? specifier.imported.name
                : specifier.local && typeof specifier.local.name === "string"
                  ? specifier.local.name
                  : ""
            return (
              imported === "makeAppLayer" ||
              imported === "makeCoreAppLayer" ||
              imported === "makeRuntimeAppLayer" ||
              imported === "makeDatabaseLayer"
            )
          })

        return {
          ImportDeclaration(node) {
            const source = getImportSource(node).replaceAll("\\", "/")
            if (!source) return

            if (kernel) {
              if (isAnySqlModule(source) || referencesDb(source) || referencesAppLayer(source)) {
                context.report({
                  node,
                  message: `Only the mvryks daemon may open SQLite; "${source}" is forbidden in ${filename}. Call the daemon over HTTP instead.`,
                })
              }
              return
            }

            if (!allowedOwner && (isSqliteModule(source) || referencesDb(source))) {
              context.report({
                node,
                message: `Only the daemon (src/service), AppLayer, src/db, and tests may open SQLite; "${source}" is forbidden in ${filename}.`,
              })
              return
            }

            if (!allowedOwner && referencesAppLayer(source) && importsAppLayerFactory(node)) {
              context.report({
                node,
                message: `Only the daemon may construct an application/database layer from "${source}" in ${filename}.`,
              })
            }
          },
        }
      },
    },
  },
}
