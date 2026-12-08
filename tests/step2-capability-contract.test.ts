import { describe, expect, it } from "vitest"
import { Schema } from "effect"
import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { CAPABILITY_CATALOGUE, MCP_SAFE_TOOLS, listCapabilities } from "../src/capabilities/catalogue.ts"
import {
  CAPABILITY_CATEGORIES,
  toCapabilityDescriptor,
  toCapabilitySummary
} from "../src/capabilities/catalogue-core.ts"
import {
  CapabilityDescriptorOutputSchema,
  CapabilitySummaryOutputSchema
} from "../src/capabilities/schemas.ts"
import { mvryksCli } from "../src/cli/main.ts"
import { MCP_REGISTERED_TOOLS, MvryksToolkit } from "../src/mcp/server.ts"
import {
  AGENT_DESKTOP_CHANNELS,
  CAPABILITY_CHANNEL_MAP,
  desktopChannels
} from "../src/transport/DesktopChannels.ts"
import { buildContractModel } from "../src/contracts/contract-model.ts"
import { checkContractModel } from "../src/contracts/contract-parity.ts"
import type { ContractParityDefinition, ContractParityModel } from "../src/contracts/contract-parity.ts"
import { fingerprintNames, fingerprintSchemas } from "../src/contracts/contract-fingerprint.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const generatorPath = path.join(repoRoot, "tools/generate-capabilities.mjs")
const checkerPath = path.join(repoRoot, "tools/check-contracts.mjs")

const EXPECTED_CAPABILITY_COUNT = 187
const EXPECTED_NAMES_SHA256 = "ff28fb6772b8301ff3592ddb9ba5b7059ee10eb1c95271b1a121434896c98f83"
const EXPECTED_SCHEMAS_SHA256 = "0cb2396447b3f40f5fd63f2206b27584ca477995e63caacab7ec46103fe46f13"

const CORE_MCP_TOOLS = ["capability_search", "capability_describe", "capability_execute"]

interface CliTree {
  readonly paths: ReadonlyArray<string>
  readonly namespaces: ReadonlyArray<string>
}

const collectCli = (): CliTree => {
  const paths: Array<string> = []
  const namespaces: Array<string> = []
  const walk = (command: { readonly name: string; readonly subcommands: ReadonlyArray<{ readonly commands: ReadonlyArray<unknown> }> }, prefix: ReadonlyArray<string>): void => {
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

const runGenerator = (args: ReadonlyArray<string>) =>
  spawnSync(process.execPath, [generatorPath, ...args], { cwd: repoRoot, encoding: "utf8" })

const runChecker = () =>
  spawnSync(process.execPath, [checkerPath, "--json"], { cwd: repoRoot, encoding: "utf8" })

const copyGeneratedArtifacts = (target: string): void => {
  const relatives = [
    "src/contracts/index.generated.ts",
    "src/transport/desktop-channels.generated.ts",
    "packages/maverick-runtime/src/generated/mcp-tools.generated.ts",
    "packages/maverick-runtime/src/generated/policy-rules.generated.ts",
    "catalog"
  ]
  for (const relative of relatives) {
    fs.cpSync(path.join(repoRoot, relative), path.join(target, relative), { recursive: true })
  }
}

const syntheticDefinition = (
  overrides: Partial<ContractParityDefinition> & Pick<ContractParityDefinition, "name">
): ContractParityDefinition => ({
  name: overrides.name,
  category: overrides.category ?? "matter",
  description: overrides.description ?? "Synthetic contract used to prove the gate fails on drift",
  errorTags: overrides.errorTags ?? ["ValidationFailed"],
  permissions: overrides.permissions ?? {
    actorRequired: true,
    authority: "authenticated_actor",
    delegation: "agent_assignment",
    approvalRequired: false
  },
  executionType: overrides.executionType ?? "sync",
  mcpExposedByDefault: overrides.mcpExposedByDefault ?? false,
  ...(overrides.cliAlias !== undefined ? { cliAlias: overrides.cliAlias } : {}),
  ...(overrides.desktopChannel !== undefined ? { desktopChannel: overrides.desktopChannel } : {}),
  ...(overrides.mcpTool !== undefined ? { mcpTool: overrides.mcpTool } : {})
})

describe("Step 2: one capability contract", () => {
  it("keeps 181 unique capability names and pinned name/schema fingerprints", () => {
    expect(CAPABILITY_CATALOGUE).toHaveLength(EXPECTED_CAPABILITY_COUNT)
    const names = CAPABILITY_CATALOGUE.map((definition) => definition.name)
    expect(new Set(names).size).toBe(EXPECTED_CAPABILITY_COUNT)
    expect(listCapabilities()).toHaveLength(EXPECTED_CAPABILITY_COUNT)
    expect(fingerprintNames(CAPABILITY_CATALOGUE)).toBe(EXPECTED_NAMES_SHA256)
    expect(fingerprintSchemas(CAPABILITY_CATALOGUE)).toBe(EXPECTED_SCHEMAS_SHA256)
  })

  it("declares the full contract surface for every capability", () => {
    for (const definition of CAPABILITY_CATALOGUE) {
      expect(definition.name.length, definition.name).toBeGreaterThan(0)
      expect(CAPABILITY_CATEGORIES, definition.name).toContain(definition.category)
      expect(definition.description.length, definition.name).toBeGreaterThan(0)
      expect(definition.errorTags.length, definition.name).toBeGreaterThan(0)
      expect(["sync", "job", "runtime"], definition.name).toContain(definition.executionType)
      expect(typeof definition.mcpExposedByDefault, definition.name).toBe("boolean")
      if (definition.permissions.authority !== "public") {
        expect(definition.permissions.actorRequired, definition.name).toBe(true)
      }
      if (definition.cliAlias !== undefined) {
        expect(definition.cliAlias.startsWith("mvryks "), definition.name).toBe(true)
      } else {
        expect(
          definition.executionType === "runtime" ||
            ["codemode.run.start", "codemode.run.finish"].includes(definition.name),
          `${definition.name} must advertise a CLI alias or be an assignment-only surface`
        ).toBe(true)
      }
    }
  })

  it("advertises only CLI aliases that resolve in the real command tree", () => {
    const cli = collectCli()
    const aliases = CAPABILITY_CATALOGUE.flatMap((definition) =>
      definition.cliAlias !== undefined ? [definition.cliAlias] : []
    )
    expect(new Set(aliases).size).toBe(aliases.length)

    for (const definition of CAPABILITY_CATALOGUE) {
      if (definition.cliAlias === undefined) continue
      const command = definition.cliAlias.replace(/^mvryks /, "")
      if (command.startsWith("call ")) {
        expect(cli.paths, definition.name).toContain("call")
        const capability = command.slice("call ".length)
        expect(
          CAPABILITY_CATALOGUE.some((candidate) => candidate.name === capability),
          capability
        ).toBe(true)
        expect(definition.executionType, definition.name).not.toBe("runtime")
      } else {
        expect(cli.paths, definition.name).toContain(command)
      }
    }
  })

  it("projects every CLI leaf command or lists it as a reviewed exemption", () => {
    const model = buildContractModel(repoRoot)
    const cliViolations = checkContractModel(model).filter((violation) => violation.rule.startsWith("cli-"))
    expect(cliViolations).toEqual([])
  })
})

describe("Step 2: generated composition", () => {
  it("regenerates deterministic, committed artifacts", () => {
    const first = runGenerator(["--check"])
    expect(first.status).toBe(0)
    expect(first.stdout).toContain("check:generated: OK")

    const second = runGenerator(["--check"])
    expect(second.status).toBe(0)
    expect(second.stdout).toBe(first.stdout)
  })

  it("fails the generated-up-to-date gate on a stale artifact", () => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-step2-generated-"))
    try {
      copyGeneratedArtifacts(fixture)
      const catalogIndex = path.join(fixture, "catalog/index.json")
      const content = fs.readFileSync(catalogIndex, "utf8")
      fs.writeFileSync(catalogIndex, content.replace('"capabilityCount": 187', '"capabilityCount": 1'), "utf8")

      const result = runGenerator(["--check", "--out", fixture, "--only=capabilities"])
      expect(result.status).toBe(1)
      expect(result.stdout).toContain("STALE catalog/index.json")
    } finally {
      fs.rmSync(fixture, { recursive: true, force: true })
    }
  })

  it("accepts CRLF line endings in committed artifacts", () => {
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-step2-crlf-"))
    try {
      copyGeneratedArtifacts(fixture)
      const target = path.join(fixture, "src/contracts/index.generated.ts")
      const content = fs.readFileSync(target, "utf8").replace(/\r?\n/g, "\r\n")
      fs.writeFileSync(target, content, "utf8")

      const result = runGenerator(["--check", "--out", fixture, "--only=capabilities"])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain("check:generated: OK")
    } finally {
      fs.rmSync(fixture, { recursive: true, force: true })
    }
  })
})

describe("Step 2: MCP projection", () => {
  it("registers core plus generated safe tools and routes through the canonical executor", () => {
    expect(MCP_REGISTERED_TOOLS).toHaveLength(54)
    expect(MCP_REGISTERED_TOOLS).toEqual(
      expect.arrayContaining([...CORE_MCP_TOOLS, "matter_list", "document_save_bytes", "approval_list"])
    )
    expect([...MCP_REGISTERED_TOOLS].sort()).toEqual(Object.keys(MvryksToolkit.tools).sort())

    for (const tool of MCP_REGISTERED_TOOLS) {
      if (CORE_MCP_TOOLS.includes(tool)) continue
      const projection = MCP_SAFE_TOOLS.find((entry) => entry.tool === tool)
      expect(projection, tool).toBeTruthy()
      const definition = CAPABILITY_CATALOGUE.find((candidate) => candidate.name === projection?.capability)
      expect(definition, tool).toBeTruthy()
      expect(definition?.mcpExposedByDefault, tool).toBe(true)
      expect(definition?.executionType, tool).toBe("sync")
      expect(["public", "authenticated_actor"], tool).toContain(definition?.permissions.authority)
      expect(["agent_assignment", "agent_with_approval"], tool).toContain(definition?.permissions.delegation)
    }

    const source = fs.readFileSync(path.join(repoRoot, "src/mcp/server.ts"), "utf8")
    expect(source).toContain("executeCapability(")
    expect(source).not.toMatch(/\b(searchCapabilities|describeCapability|listCapabilities)\s*\(/)
    const serviceImports = [...source.matchAll(/from "([^"]*(?:\/services|\/features)\/[^"]+)"/g)].map(
      (match) => match[1]
    )
    expect(new Set(serviceImports)).toEqual(
      new Set([
        "../features/actors/public.ts",
        "../services/AppLayer.ts",
        "../features/auth/public.ts",
        "../services/PolicyService.ts"
      ])
    )
  })
})

describe("Step 2: HTTP and desktop projections", () => {
  it("keeps the HTTP summary and descriptor schemas in sync with the contract", () => {
    const summaryKeys = new Set(CAPABILITY_CATALOGUE.flatMap((definition) => Object.keys(toCapabilitySummary(definition))))
    const summarySchema = Schema.toJsonSchemaDocument(CapabilitySummaryOutputSchema).schema
    expect(Object.keys(summarySchema.properties ?? {}).sort()).toEqual([...summaryKeys].sort())

    const descriptorKeys = new Set(
      CAPABILITY_CATALOGUE.flatMap((definition) => Object.keys(toCapabilityDescriptor(definition)))
    )
    const descriptorSchema = Schema.toJsonSchemaDocument(CapabilityDescriptorOutputSchema).schema
    expect(Object.keys(descriptorSchema.properties ?? {}).sort()).toEqual([...descriptorKeys].sort())

    const sample = toCapabilityDescriptor(CAPABILITY_CATALOGUE[0]!)
    const decoded = Schema.decodeSync(CapabilityDescriptorOutputSchema)(sample)
    expect(decoded.name).toBe(sample.name)
    expect(decoded.inputJsonSchema.draft2020_12.dialect).toBe(sample.inputJsonSchema.draft2020_12.dialect)
  })

  it("keeps the desktop channel map a bijection and covers renderer channels", () => {
    for (const [channel, mapping] of Object.entries(CAPABILITY_CHANNEL_MAP)) {
      const definition = CAPABILITY_CATALOGUE.find((candidate) => candidate.name === mapping.capability)
      expect(definition, channel).toBeTruthy()
      expect(definition?.desktopChannel, channel).toBe(channel)
    }
    for (const definition of CAPABILITY_CATALOGUE) {
      if (definition.desktopChannel === undefined) continue
      const mapping = CAPABILITY_CHANNEL_MAP[definition.desktopChannel as keyof typeof CAPABILITY_CHANNEL_MAP]
      expect(mapping?.capability, definition.name).toBe(definition.name)
    }
    const agentChannels = new Set<string>(AGENT_DESKTOP_CHANNELS)
    for (const channel of desktopChannels) {
      expect(
        Object.hasOwn(CAPABILITY_CHANNEL_MAP, channel) || agentChannels.has(channel),
        channel
      ).toBe(true)
    }
    expect(Object.hasOwn(CAPABILITY_CHANNEL_MAP, "mvryks:party:create")).toBe(true)

    const model = buildContractModel(repoRoot)
    for (const channel of model.rendererChannels) {
      expect(desktopChannels as ReadonlyArray<string>, channel).toContain(channel)
    }
  })
})

describe("Step 2: mechanical contract gate", () => {
  it("passes on the clean repository", () => {
    const result = runChecker()
    expect(result.status).toBe(0)
    const report = JSON.parse(result.stdout) as { readonly ok: boolean; readonly violations: ReadonlyArray<unknown> }
    expect(report.ok).toBe(true)
    expect(report.violations).toEqual([])
  })

  it("catches synthetic CLI, desktop, MCP and runtime-map drift", () => {
    const model = buildContractModel(repoRoot)
    expect(checkContractModel(model)).toEqual([])

    const duplicateAlias = model.definitions.find((definition) => definition.cliAlias !== undefined)?.cliAlias
    const drift: ContractParityModel = {
      ...model,
      definitions: [
        ...model.definitions,
        syntheticDefinition({ name: "synthetic.unresolved", cliAlias: "mvryks synthetic nope" }),
        syntheticDefinition({
          name: "synthetic.duplicate-alias",
          ...(duplicateAlias !== undefined ? { cliAlias: duplicateAlias } : {})
        }),
        syntheticDefinition({ name: "synthetic.flag", mcpExposedByDefault: true, executionType: "job" }),
        syntheticDefinition({ name: "synthetic.channel", desktopChannel: "bad-channel" }),
        syntheticDefinition({ name: "synthetic.alias-format", cliAlias: "not a mvryks command" })
      ],
      channelMap: {
        ...model.channelMap,
        "mvryks:synthetic:ghost": {
          capability: "synthetic.missing",
          actorRequired: true,
          emptyPayload: false
        },
        "mvryks:maverick:start": {
          capability: "matter.list",
          actorRequired: true,
          emptyPayload: true
        }
      },
      rendererChannels: [...model.rendererChannels, "mvryks:synthetic:unknown"],
      mcpTools: [...model.mcpTools, { tool: "synthetic_tool", capability: "synthetic.missing" }],
      registeredTools: [...model.registeredTools, "synthetic_unregistered"],
      runtimeMcpMap: { ...model.runtimeMcpMap, synthetic_drift: "synthetic.missing" }
    }

    const rules = new Set(checkContractModel(drift).map((violation) => violation.rule))
    expect(rules.has("cli-alias-unresolved")).toBe(true)
    expect(rules.has("cli-alias-duplicate")).toBe(true)
    expect(rules.has("cli-alias-format")).toBe(true)
    expect(rules.has("desktop-channel-unknown-capability")).toBe(true)
    expect(rules.has("desktop-channel-format")).toBe(true)
    expect(rules.has("desktop-channel-collision")).toBe(true)
    expect(rules.has("renderer-channel-unknown")).toBe(true)
    expect(rules.has("mcp-flag-not-projectable")).toBe(true)
    expect(rules.has("mcp-tool-unknown-capability")).toBe(true)
    expect(rules.has("mcp-tool-unregistered")).toBe(true)
    expect(rules.has("mcp-runtime-map-drift")).toBe(true)
  })
})
