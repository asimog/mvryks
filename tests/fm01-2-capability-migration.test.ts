import { describe, expect, it } from "vitest"
import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { CAPABILITY_CATALOGUE } from "../src/capabilities/catalogue.ts"
import { mvryksCli } from "../src/cli/main.ts"
import { fingerprintNames, fingerprintSchemas } from "../src/contracts/contract-fingerprint.ts"
import { MCP_REGISTERED_TOOLS } from "../src/mcp/server.ts"
import { CAPABILITY_DESKTOP_CHANNELS } from "../src/transport/desktop-channels.generated.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const featureRoot = path.join(repoRoot, "src/features")
const checkerPath = path.join(repoRoot, "tools/check-features.mjs")
const generatorPath = path.join(repoRoot, "tools/generate-capabilities.mjs")

const EXPECTED_NAMES_SHA256 = "ff28fb6772b8301ff3592ddb9ba5b7059ee10eb1c95271b1a121434896c98f83"
const EXPECTED_SCHEMAS_SHA256 = "cb5a719d4d0173556c8639c5e151a461955ea7f26cda61b41c6a67ddcbf1087b"

const FEATURE_FILES = ["contract.ts", "service.ts", "capabilities.ts", "public.ts"] as const

const CAPABILITY_FEATURES = [
  "actors",
  "agents",
  "approvals",
  "audit",
  "auth",
  "capabilities",
  "clients",
  "codemode",
  "context",
  "custom-fields",
  "dashboard",
  "documents",
  "editor",
  "extensions",
  "jobs",
  "knowledge",
  "legal-sources",
  "matters",
  "memory",
  "notes",
  "parties",
  "practice",
  "review-tables",
  "scheduling",
  "system",
  "tasks",
  "threads",
  "verification",
  "workspace",
  "workspace-sessions"
] as const

const collectSourceFiles = (directory: string): ReadonlyArray<string> => {
  const files: Array<string> = []
  const visit = (absolute: string): void => {
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      const next = path.join(absolute, entry.name)
      if (entry.isDirectory()) {
        visit(next)
      } else if (entry.isFile() && entry.name.endsWith(".ts")) {
        files.push(next)
      }
    }
  }
  visit(directory)
  return files
}

const read = (relative: string): string => fs.readFileSync(path.join(repoRoot, relative), "utf8")

const declaredNamespaces = (content: string): ReadonlyArray<string> | null => {
  const match = /export\s+const\s+capabilityNamespaces\s*=\s*\[([\s\S]*?)\]\s*as\s+const/.exec(content)
  if (match === null) return null
  return [...match[1]!.matchAll(/["']([^"']+)["']/g)].flatMap((entry) => entry[1] === undefined ? [] : [entry[1]])
}

const capabilityNamesIn = (content: string): ReadonlyArray<string> =>
  [...content.matchAll(/\bname:\s*"([^"]+)"/g)].flatMap((match) => match[1] === undefined ? [] : [match[1]])

const featureDirs = fs.readdirSync(featureRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()

const contracts = new Map(
  featureDirs.map((feature) => [feature, read(`src/features/${feature}/contract.ts`)])
)

const declared = new Map(
  featureDirs.map((feature) => [feature, declaredNamespaces(contracts.get(feature) ?? "")])
)

const ownerOf = (name: string): string | null => {
  let match: { readonly prefix: string; readonly feature: string } | null = null
  for (const [feature, prefixes] of declared.entries()) {
    for (const prefix of prefixes ?? []) {
      if ((name === prefix || name.startsWith(`${prefix}.`)) && (match === null || prefix.length > match.prefix.length)) {
        match = { prefix, feature }
      }
    }
  }
  return match?.feature ?? null
}

interface CliTree {
  readonly paths: ReadonlyArray<string>
  readonly namespaces: ReadonlyArray<string>
}

const collectCli = (): CliTree => {
  const paths: Array<string> = []
  const namespaces: Array<string> = []
  const walk = (
    command: { readonly name: string; readonly subcommands: ReadonlyArray<{ readonly commands: ReadonlyArray<unknown> }> },
    prefix: ReadonlyArray<string>
  ): void => {
    const current = [...prefix, command.name]
    paths.push(current.join(" "))
    if (command.subcommands.length > 0) namespaces.push(current.join(" "))
    for (const group of command.subcommands) {
      for (const subcommand of group.commands) {
        walk(subcommand as Parameters<typeof walk>[0], current)
      }
    }
  }
  for (const group of mvryksCli.subcommands) {
    for (const subcommand of group.commands) {
      walk(subcommand as Parameters<typeof walk>[0], [])
    }
  }
  return { paths, namespaces }
}

const run = (script: string, args: ReadonlyArray<string>) =>
  spawnSync(process.execPath, [script, ...args], { cwd: repoRoot, encoding: "utf8" })

const writesTo = (files: ReadonlyArray<string>, table: string): ReadonlyArray<string> =>
  files.filter((file) =>
    new RegExp(`(INSERT\\s+(OR\\s+\\w+\\s+)?INTO|UPDATE|DELETE\\s+FROM)\\s+${table}\\b`, "i").test(
      fs.readFileSync(file, "utf8")
    )
  )

describe("FM-01.2 capability inventory", () => {
  it("preserves the capability count, names, schemas, MCP tools, desktop channels, and CLI tree", () => {
    expect(CAPABILITY_CATALOGUE).toHaveLength(187)
    expect(new Set(CAPABILITY_CATALOGUE.map((definition) => definition.name)).size).toBe(187)
    expect(fingerprintNames(CAPABILITY_CATALOGUE)).toBe(EXPECTED_NAMES_SHA256)
    expect(fingerprintSchemas(CAPABILITY_CATALOGUE)).toBe(EXPECTED_SCHEMAS_SHA256)
    expect(MCP_REGISTERED_TOOLS).toHaveLength(54)
    expect(CAPABILITY_DESKTOP_CHANNELS).toHaveLength(85)
    const cli = collectCli()
    expect(cli.paths).toHaveLength(185)
    expect(cli.paths.length - cli.namespaces.length).toBe(148)
  })

  it("leaves no legacy capability modules", () => {
    const domains = path.join(repoRoot, "src/capabilities/domains")
    const files = fs.existsSync(domains) ? fs.readdirSync(domains).filter((file) => file.endsWith(".ts")) : []
    expect(files).toEqual([])
  })
})

describe("FM-01.2 feature anatomy and ownership", () => {
  it("gives every feature the four anatomy files", () => {
    for (const feature of featureDirs) {
      for (const file of FEATURE_FILES) {
        expect(fs.existsSync(path.join(featureRoot, feature, file)), `${feature}/${file}`).toBe(true)
      }
    }
  })

  it("declares unique non-empty capability prefixes", () => {
    const owners = new Map<string, string>()
    for (const feature of featureDirs) {
      const prefixes = declared.get(feature)
      expect(prefixes, feature).not.toBeNull()
      if (feature === "contacts") {
        expect(prefixes).toEqual([])
        continue
      }
      for (const prefix of prefixes ?? []) {
        expect(prefix.length, feature).toBeGreaterThan(0)
        const previous = owners.get(prefix)
        expect(previous, `${prefix} must have one owner`).toBeUndefined()
        owners.set(prefix, feature)
      }
    }
  })

  it("resolves every capability to exactly one owning feature", () => {
    let total = 0
    for (const [feature, content] of contracts.entries()) {
      for (const name of capabilityNamesIn(content)) {
        expect(ownerOf(name), name).toBe(feature)
        total += 1
      }
    }
    expect(total).toBe(187)
  })

  it("lists exactly the capability-bearing features in the runtime index", () => {
    const generated = JSON.parse(read("docs/architecture/feature-map.json")) as {
      readonly runtimeFeatures: ReadonlyArray<{ readonly id: string }>
    }
    expect(generated.runtimeFeatures.map((feature) => feature.id)).toEqual([...CAPABILITY_FEATURES])
    expect(generated.runtimeFeatures.some((feature) => feature.id === "contacts")).toBe(false)
    const markdown = read("docs/architecture/feature-map.md")
    for (const feature of CAPABILITY_FEATURES) {
      expect(markdown, feature).toContain(`| ${feature} |`)
    }
  })

  it("passes the feature checker on the real repository", () => {
    const result = run(checkerPath, ["--json"])
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, violations: [] })
  })
})

describe("FM-01.2 ownership negatives", () => {
  const sourceFiles = collectSourceFiles(path.join(repoRoot, "src"))
  const outside = (feature: string) =>
    sourceFiles.filter(
      (file) => {
        const normalized = file.replaceAll("\\", "/")
        return !normalized.includes(`/src/features/${feature}/`) && !normalized.includes("/src/db/")
      }
    )

  it("keeps contact identity writes inside contacts only", () => {
    expect(writesTo(outside("contacts"), "contacts")).toEqual([])
  })

  it("keeps clients and parties from joining contacts or matter assignments", () => {
    for (const relative of ["src/features/clients/service.ts", "src/features/parties/service.ts"]) {
      const content = read(relative)
      expect(content).not.toMatch(/\b(FROM|JOIN)\s+contacts\b/i)
    }
    expect(read("src/features/parties/service.ts")).not.toMatch(/\bFROM\s+matter_assignments\b/i)
  })

  it("keeps user writes inside actors and bootstraps the owner through the public contract", () => {
    expect(writesTo(outside("actors"), "users")).toEqual([])
    const workspace = read("src/features/workspace/service.ts")
    expect(workspace).not.toMatch(/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+users\b/i)
    expect(workspace).toContain("actors.createOwner")
  })

  it("keeps taxonomy writes inside matters", () => {
    const files = outside("matters")
    expect(writesTo(files, "matter_types")).toEqual([])
    expect(writesTo(files, "practice_areas")).toEqual([])
  })

  it("keeps extension record writes inside extensions", () => {
    expect(writesTo(outside("extensions"), "extension_records")).toEqual([])
    expect(read("src/features/practice/service.ts")).toContain("registry.recordInstallation")
  })

  it("keeps context state writes inside context", () => {
    const files = outside("context")
    expect(writesTo(files, "context_assemblies")).toEqual([])
    expect(writesTo(files, "firm_policies")).toEqual([])
    expect(writesTo(files, "lawyer_profiles")).toEqual([])
  })

  it("keeps projection queries out of dashboard and hearings", () => {
    for (const relative of [
      "src/features/dashboard/service.ts",
      "src/features/scheduling/HearingService.ts",
      "src/features/scheduling/service.ts"
    ]) {
      const content = read(relative)
      for (const table of ["matters", "tasks", "clients", "contacts", "parties"]) {
        expect(content, `${relative} ${table}`).not.toMatch(new RegExp(`\\bFROM\\s+${table}\\b`, "i"))
      }
    }
  })

  it("keeps context reads on public contracts", () => {
    const content = read("src/features/context/service.ts")
    for (const table of [
      "matters",
      "matter_assignments",
      "matter_legal_context",
      "matter_practice_areas",
      "custom_field_values",
      "assignment_profiles"
    ]) {
      expect(content, table).not.toMatch(new RegExp(`\\bFROM\\s+${table}\\b`, "i"))
    }
  })

  it("keeps features off another feature's internal modules", () => {
    const result = run(checkerPath, ["--json"])
    const report = JSON.parse(result.stdout) as { readonly violations: ReadonlyArray<{ readonly rule: string }> }
    expect(report.violations.some((violation) => violation.rule === "no-feature-internal-import")).toBe(false)
  })
})

describe("FM-01.2 generated artifacts", () => {
  it("reports every generated artifact current", () => {
    const result = run(generatorPath, ["--check"])
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain("check:generated: OK (44 artifacts)")
  })
})