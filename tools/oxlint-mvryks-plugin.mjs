import { builtinModules } from "node:module"

const NODE_BUILTINS = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]))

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

    "no-framework-to-app": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid packages/client-framework/** from importing app, desktop, Node, or backend modules",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        if (!isUnder(filename, "packages/client-framework")) return {}
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node)
            const allowedPkg = source === "react" || source.startsWith("react/")
            const allowedRel = source.startsWith("./") || source.startsWith("../")
            const escapesFramework = source.includes("apps/desktop") || source.includes("/src/features") || source.startsWith("node:") || source === "electron"
            if ((!allowedPkg && !allowedRel) || escapesFramework) {
              context.report({
                node,
                message: `packages/client-framework must not import "${source}". Only React and internal framework files are allowed.`,
              })
            }
          },
        }
      },
    },

    "no-renderer-node": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid apps/desktop/src/** from importing Node, Electron, or backend src/** modules",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        if (!isUnder(filename, "apps/desktop/src")) return {}
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node).replaceAll("\\", "/")
            if (
              source === "electron" ||
              source.startsWith("electron/") ||
              NODE_BUILTINS.has(source) ||
              source.startsWith("node:") ||
              /(^|\/)src\/(db|services|features|service|capabilities|mcp|cli|contracts|extensions|domain|transport)(\/|$)/.test(source)
            ) {
              context.report({
                node,
                message: `Renderer must not import Node, Electron, or backend module "${source}".`,
              })
            }
          },
        }
      },
    },

    "no-main-renderer": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid imports between apps/desktop/electron/** and apps/desktop/src/**",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        const isElectron = isUnder(filename, "apps/desktop/electron")
        const isRenderer = isUnder(filename, "apps/desktop/src")
        if (!isElectron && !isRenderer) return {}
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node).replaceAll("\\", "/")
            if (isElectron && /(^|\/)src\/(shell|client|features|shared|App|main)(\/|\.|$)/.test(source)) {
              context.report({
                node,
                message: `Electron main must not import renderer module "${source}".`,
              })
            }
            if (isRenderer && /(^|\/)electron(\/|$)/.test(source)) {
              context.report({
                node,
                message: `Renderer must not import Electron main module "${source}".`,
              })
            }
          },
        }
      },
    },

    "no-useeffect": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid useEffect/useLayoutEffect outside the reviewed renderer allowlist",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        const inScope = isUnder(filename, "apps/desktop/src") || isUnder(filename, "packages/client-framework")
        const allowlisted =
          filename.endsWith("/apps/desktop/src/client/events.ts") ||
          filename === "apps/desktop/src/client/events.ts" ||
          filename.endsWith("/apps/desktop/src/features/editor/bridge.ts") ||
          filename === "apps/desktop/src/features/editor/bridge.ts"
        if (!inScope || allowlisted) return {}
        return {
          Identifier(node) {
            if (node.name === "useEffect" || node.name === "useLayoutEffect") {
              context.report({
                node,
                message: `${node.name} is forbidden outside client/events.ts and features/editor/bridge.ts.`,
              })
            }
          },
        }
      },
    },

    "no-raw-channel-in-renderer": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid raw mvryks: channel strings and direct window.mvryks.invoke calls in renderer",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        if (!isUnder(filename, "apps/desktop/src")) return {}
        const allowDirectInvoke =
          filename.endsWith("/apps/desktop/src/client/commands.ts") || filename === "apps/desktop/src/client/commands.ts"
        return {
          Literal(node) {
            if (typeof node.value === "string" && /^mvryks:[A-Za-z0-9:_-]+$/.test(node.value)) {
              context.report({
                node,
                message: `Raw desktop channel string "${node.value}" is forbidden in renderer; use typed client/commands.ts.`,
              })
            }
          },
          MemberExpression(node) {
            if (allowDirectInvoke) return
            if (
              node.object &&
              node.object.type === "MemberExpression" &&
              node.object.object &&
              node.object.object.type === "Identifier" &&
              node.object.object.name === "window" &&
              node.object.property &&
              node.object.property.type === "Identifier" &&
              node.object.property.name === "mvryks" &&
              node.property &&
              node.property.type === "Identifier" &&
              node.property.name === "invoke"
            ) {
              context.report({
                node,
                message: "Direct window.mvryks.invoke is forbidden outside client/commands.ts.",
              })
            }
          },
        }
      },
    },

    "no-daemon-maverick-import": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid src/** from importing Pi SDK (maverick) or @mvryks/maverick-runtime",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        const isBackendSrc =
          isUnder(filename, "src") && !isUnder(filename, "packages") && !isUnder(filename, "apps")
        if (!isBackendSrc) return {}
        return {
          ImportDeclaration(node) {
            const source = getImportSource(node)
            if (
              source === "maverick" ||
              source.startsWith("maverick/") ||
              source === "@mvryks/maverick-runtime" ||
              source.startsWith("@mvryks/maverick-runtime/")
            ) {
              context.report({
                node,
                message: `Daemon/application code must not import "${source}". Communicate over src/runtime/ Control Contract instead.`,
              })
            }
          },
        }
      },
    },

    "no-hardcoded-performer": {
      meta: {
        type: "problem",
        docs: {
          description: "Forbid hardcoded performerKind literals outside designated provenance boundaries",
        },
        schema: [],
      },
      create(context) {
        const filename = normalizePath(context.filename)
        const isBackendSrc =
          isUnder(filename, "src") && !isUnder(filename, "packages") && !isUnder(filename, "apps")
        if (!isBackendSrc) return {}
        const allowlisted =
          filename.endsWith("/src/services/ActorService.ts") ||
          filename === "src/services/ActorService.ts" ||
          filename.endsWith("/src/features/actors/service.ts") ||
          filename === "src/features/actors/service.ts" ||
          filename.endsWith("/src/services/WorkspaceService.ts") ||
          filename === "src/services/WorkspaceService.ts" ||
          filename.endsWith("/src/features/workspace/service.ts") ||
          filename === "src/features/workspace/service.ts" ||
          filename.endsWith("/src/services/WorkerWorkspaceService.ts") ||
          filename === "src/services/WorkerWorkspaceService.ts" ||
          filename.endsWith("/src/services/ApprovalService.ts") ||
          filename === "src/services/ApprovalService.ts"
        if (allowlisted) return {}
        const performerValues = new Set(["human", "agent", "system"])
        return {
          Property(node) {
            if (
              node.key &&
              node.key.type === "Identifier" &&
              node.key.name === "performerKind" &&
              node.value &&
              node.value.type === "Literal" &&
              typeof node.value.value === "string" &&
              performerValues.has(node.value.value)
            ) {
              context.report({
                node,
                message: `Hardcoded performerKind: "${node.value.value}" is forbidden; pass ActorContext end-to-end.`,
              })
            }
          },
          CallExpression(node) {
            const callee = node.callee
            const isResolveActor =
              (callee?.type === "Identifier" && callee.name === "resolveActor") ||
              (callee?.type === "MemberExpression" &&
                callee.property?.type === "Identifier" &&
                callee.property.name === "resolveActor")
            if (!isResolveActor) return
            const secondArg = node.arguments?.[1]
            if (
              secondArg &&
              secondArg.type === "Literal" &&
              typeof secondArg.value === "string" &&
              performerValues.has(secondArg.value)
            ) {
              context.report({
                node,
                message: `Hardcoded resolveActor(..., "${secondArg.value}") is forbidden outside ActorService; pass ActorContext or use resolveAssignmentActor.`,
              })
            }
          },
        }
      },
    },
  },
}
