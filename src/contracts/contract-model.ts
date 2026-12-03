/**
 * Builds the contract parity model from the real projections. Used by the
 * `check:contracts` gate and by the Step 2 contract tests.
 */
import { readdirSync, readFileSync } from "node:fs"
import * as path from "node:path"
import { CAPABILITY_CATEGORIES } from "../capabilities/catalogue-core.ts"
import { CAPABILITY_DEFINITIONS, MCP_CORE_TOOLS } from "./index.generated.ts"
import { mvryksCli } from "../cli/main.ts"
import { AGENT_DESKTOP_CHANNELS, CAPABILITY_CHANNEL_MAP, desktopChannels } from "../transport/DesktopChannels.ts"
import { MCP_REGISTERED_TOOLS, MCP_TOOL_CAPABILITIES } from "../mcp/server.ts"
import { MCP_TOOL_CAPABILITIES as runtimeMcpMap } from "../../packages/maverick-runtime/src/generated/mcp-tools.generated.ts"
import type { ContractParityModel } from "./contract-parity.ts"

/**
 * Leaf CLI commands that are deliberately not the canonical target of a capability
 * alias: alternate spellings, the generic runner, and inverse operations.
 */
export const CLI_EXTRAS = ["agent worker kill", "capabilities run", "hearing update", "staff deactivate"]

/** Assignment-only worker surfaces cannot be invoked from the CLI at all. */
export const CLI_NO_ALIAS_ALLOWED = ["codemode.run.start", "codemode.run.finish"]

/** Session/auth/policy services needed to resolve an MCP caller; no business service. */
export const ALLOWED_MCP_SERVICE_IMPORTS = [
  "../features/actors/public.ts",
  "../services/AppLayer.ts",
  "../features/auth/public.ts",
  "../services/PolicyService.ts"
]

interface CliNode {
  readonly name: string
  readonly subcommands: ReadonlyArray<{ readonly commands: ReadonlyArray<CliNode> }>
}

const collectCli = (): { readonly paths: ReadonlyArray<string>; readonly namespaces: ReadonlyArray<string> } => {
  const paths: Array<string> = []
  const namespaces: Array<string> = []
  const walk = (command: CliNode, prefix: ReadonlyArray<string>): void => {
    const current = [...prefix, command.name]
    const joined = current.join(" ")
    paths.push(joined)
    if (command.subcommands.length > 0) {
      namespaces.push(joined)
    }
    for (const group of command.subcommands) {
      for (const subcommand of group.commands) {
        walk(subcommand, current)
      }
    }
  }
  for (const group of mvryksCli.subcommands) {
    for (const subcommand of group.commands) {
      walk(subcommand, [])
    }
  }
  return { paths, namespaces }
}

const readSourceFiles = (dir: string, extensionPattern: RegExp): ReadonlyArray<string> => {
  const files: Array<string> = []
  const visit = (absolute: string): void => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const next = path.join(absolute, entry.name)
      if (entry.isDirectory()) {
        visit(next)
        continue
      }
      if (extensionPattern.test(entry.name)) files.push(next)
    }
  }
  visit(dir)
  return files
}

const collectRendererChannels = (root: string): ReadonlyArray<string> => {
  const channels = new Set<string>()
  let files: ReadonlyArray<string> = []
  try {
    files = readSourceFiles(path.join(root, "apps/desktop/src"), /\.(ts|tsx)$/)
  } catch {
    return []
  }
  for (const file of files) {
    const content = readFileSync(file, "utf8")
    for (const match of content.matchAll(/"mvryks:[A-Za-z0-9:_-]+"/g)) {
      const literal = match[0]
      if (literal === undefined) continue
      channels.add(literal.slice(1, -1))
    }
  }
  return [...channels].sort()
}

const collectMcpServiceImports = (root: string): ReadonlyArray<string> => {
  const sources = new Set<string>()
  let files: ReadonlyArray<string> = []
  try {
    files = readSourceFiles(path.join(root, "src/mcp"), /\.ts$/)
  } catch {
    return []
  }
  for (const file of files) {
    const content = readFileSync(file, "utf8")
    for (const match of content.matchAll(/from\s+['"]([^'"]*\/services\/[^'"]+)['"]/g)) {
      const source = match[1]
      if (source === undefined) continue
      sources.add(source)
    }
  }
  return [...sources].sort()
}

export const buildContractModel = (root: string): ContractParityModel => {
  const cli = collectCli()
  return {
    categories: CAPABILITY_CATEGORIES,
    definitions: CAPABILITY_DEFINITIONS,
    cliPaths: cli.paths,
    cliNamespacePaths: cli.namespaces,
    cliExtras: CLI_EXTRAS,
    cliNoAliasAllowed: CLI_NO_ALIAS_ALLOWED,
    channelMap: CAPABILITY_CHANNEL_MAP,
    desktopChannels,
    agentDesktopChannels: AGENT_DESKTOP_CHANNELS,
    rendererChannels: collectRendererChannels(root),
    mcpTools: Object.entries(MCP_TOOL_CAPABILITIES).map(([tool, capability]) => ({ tool, capability })),
    coreMcpTools: MCP_CORE_TOOLS.map((projection) => projection.tool),
    registeredTools: MCP_REGISTERED_TOOLS,
    runtimeMcpMap,
    mcpServiceImports: collectMcpServiceImports(root),
    allowedMcpServiceImports: ALLOWED_MCP_SERVICE_IMPORTS
  }
}
