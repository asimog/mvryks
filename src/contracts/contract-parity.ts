/**
 * Capability contract parity model.
 *
 * Pure checks over a projected model so the gate can be exercised with synthetic
 * drift fixtures as well as the real repository.
 */

export interface ContractParityDefinition {
  readonly name: string
  readonly category: string
  readonly description: string
  readonly errorTags: ReadonlyArray<string>
  readonly permissions: {
    readonly actorRequired: boolean
    readonly authority: "public" | "authenticated_actor" | "matter_authority" | "workspace_owner"
    readonly delegation: "none" | "human_delegate" | "trusted_provider" | "agent_assignment" | "agent_with_approval"
    readonly approvalRequired: boolean
  }
  readonly executionType: "sync" | "job" | "runtime"
  readonly mcpExposedByDefault: boolean
  readonly cliAlias?: string
  readonly desktopChannel?: string
  readonly mcpTool?: string
}

export interface ContractParityModel {
  readonly categories: ReadonlyArray<string>
  readonly definitions: ReadonlyArray<ContractParityDefinition>
  readonly cliPaths: ReadonlyArray<string>
  readonly cliNamespacePaths: ReadonlyArray<string>
  /** Leaf commands that are legitimately not a capability alias. */
  readonly cliExtras: ReadonlyArray<string>
  /** Capabilities that must not advertise a CLI alias (assignment-only surfaces). */
  readonly cliNoAliasAllowed: ReadonlyArray<string>
  readonly channelMap: Readonly<Record<string, {
    readonly capability: string
    readonly actorRequired: boolean
    readonly emptyPayload: boolean
  }>>
  readonly desktopChannels: ReadonlyArray<string>
  readonly agentDesktopChannels: ReadonlyArray<string>
  readonly rendererChannels: ReadonlyArray<string>
  readonly mcpTools: ReadonlyArray<{ readonly tool: string; readonly capability: string }>
  readonly coreMcpTools: ReadonlyArray<string>
  readonly registeredTools: ReadonlyArray<string>
  readonly runtimeMcpMap: Readonly<Record<string, string>>
  readonly mcpServiceImports: ReadonlyArray<string>
  readonly allowedMcpServiceImports: ReadonlyArray<string>
}

export interface ContractViolation {
  readonly rule: string
  readonly subject: string
  readonly message: string
}

const CLI_PREFIX = "mvryks "

const stripPrefix = (alias: string): string => (alias.startsWith(CLI_PREFIX) ? alias.slice(CLI_PREFIX.length) : alias)

const uniqueDuplicates = (values: ReadonlyArray<string>): ReadonlyArray<string> => {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value)
    seen.add(value)
  }
  return [...duplicates]
}

export const checkContractModel = (model: ContractParityModel): ReadonlyArray<ContractViolation> => {
  const violations: Array<ContractViolation> = []
  const add = (rule: string, subject: string, message: string): void => {
    violations.push({ rule, subject, message })
  }

  const categories = new Set(model.categories)
  const byName = new Map(model.definitions.map((definition) => [definition.name, definition] as const))
  const cliPathSet = new Set(model.cliPaths)
  const cliNamespaceSet = new Set(model.cliNamespacePaths)
  const extras = new Set(model.cliExtras)
  const noAliasAllowed = new Set(model.cliNoAliasAllowed)

  for (const duplicate of uniqueDuplicates(model.definitions.map((definition) => definition.name))) {
    add("capability-duplicate-name", duplicate, `Capability name "${duplicate}" is declared more than once`)
  }

  for (const definition of model.definitions) {
    if (definition.name.trim().length === 0) add("capability-missing-field", definition.name, "name is required")
    if (!categories.has(definition.category)) {
      add("capability-invalid-category", definition.name, `Unknown category "${definition.category}"`)
    }
    if (definition.description.trim().length === 0) {
      add("capability-missing-field", definition.name, "description is required")
    }
    if (!Array.isArray(definition.errorTags) || definition.errorTags.length === 0) {
      add("capability-missing-field", definition.name, "errorTags must be a non-empty array")
    }
    if (
      definition.executionType !== "sync" &&
      definition.executionType !== "job" &&
      definition.executionType !== "runtime"
    ) {
      add(
        "capability-invalid-execution-type",
        definition.name,
        `Unknown executionType "${String(definition.executionType)}"`
      )
    }
    if (definition.permissions.authority !== "public" && !definition.permissions.actorRequired) {
      add("authority-requires-actor", definition.name, "Non-public authority capabilities must require an actor")
    }
    if (
      definition.mcpExposedByDefault &&
      (definition.executionType !== "sync" ||
        (definition.permissions.authority !== "public" && definition.permissions.authority !== "authenticated_actor") ||
        (definition.permissions.delegation !== "agent_assignment" &&
          definition.permissions.delegation !== "agent_with_approval"))
    ) {
      add(
        "mcp-flag-not-projectable",
        definition.name,
        "mcpExposedByDefault is only honoured for synchronous capabilities whose authority and delegation permit agent execution"
      )
    }
    if (definition.cliAlias !== undefined && !definition.cliAlias.startsWith(CLI_PREFIX)) {
      add("cli-alias-format", definition.name, `CLI alias "${definition.cliAlias}" must start with "${CLI_PREFIX}"`)
    }
    if (
      definition.desktopChannel !== undefined &&
      !/^mvryks:[A-Za-z0-9]+(?::[A-Za-z0-9]+)+$/.test(definition.desktopChannel)
    ) {
      add(
        "desktop-channel-format",
        definition.name,
        `Desktop channel "${definition.desktopChannel}" must match mvryks:<area>:<action>`
      )
    }
  }

  for (const duplicate of uniqueDuplicates(
    model.definitions.flatMap((definition) => (definition.cliAlias === undefined ? [] : [definition.cliAlias]))
  )) {
    add("cli-alias-duplicate", duplicate, `CLI alias "${duplicate}" is advertised by more than one capability`)
  }

  const claimedPaths = new Set<string>()
  for (const definition of model.definitions) {
    if (definition.cliAlias === undefined) {
      if (definition.executionType !== "runtime" && !noAliasAllowed.has(definition.name)) {
        add(
          "cli-alias-missing",
          definition.name,
          "A non-runtime capability must advertise a resolving CLI alias or be listed as assignment-only"
        )
      }
      continue
    }
    const path = stripPrefix(definition.cliAlias)
    if (path.startsWith("call ")) {
      claimedPaths.add("call")
      const capability = path.slice("call ".length).trim()
      if (!byName.has(capability)) {
        add("cli-alias-unresolved", definition.name, `Generic alias references unknown capability "${capability}"`)
      }
      if (definition.executionType === "runtime") {
        add(
          "cli-alias-runtime",
          definition.name,
          "Runtime capabilities cannot be advertised through `mvryks call`; the call would fail"
        )
      }
      continue
    }
    if (!cliPathSet.has(path)) {
      add("cli-alias-unresolved", definition.name, `CLI alias "${path}" does not resolve`)
      continue
    }
    claimedPaths.add(path)
  }

  for (const path of model.cliPaths) {
    if (cliNamespaceSet.has(path)) continue
    if (claimedPaths.has(path)) continue
    if (extras.has(path)) continue
    add("cli-command-unclaimed", path, `CLI command "${path}" is not projected from any capability alias`)
  }

  const channelCapabilities = new Set<string>()
  for (const [channel, mapping] of Object.entries(model.channelMap)) {
    if (channelCapabilities.has(mapping.capability)) {
      add("desktop-channel-duplicate", channel, `Capability "${mapping.capability}" has more than one desktop channel`)
    }
    channelCapabilities.add(mapping.capability)
    const definition = byName.get(mapping.capability)
    if (!definition) {
      add("desktop-channel-unknown-capability", channel, `Channel maps to unknown capability "${mapping.capability}"`)
      continue
    }
    if (definition.desktopChannel !== channel) {
      add(
        "desktop-channel-unmapped",
        channel,
        `Capability "${mapping.capability}" does not declare desktopChannel "${channel}"`
      )
    }
  }

  for (const definition of model.definitions) {
    if (definition.desktopChannel === undefined) continue
    const mapping = model.channelMap[definition.desktopChannel]
    if (mapping === undefined) {
      add(
        "desktop-channel-unmapped",
        definition.name,
        `Declared desktopChannel "${definition.desktopChannel}" is missing from the generated map`
      )
      continue
    }
    if (mapping.capability !== definition.name) {
      add(
        "desktop-channel-unmapped",
        definition.desktopChannel,
        `Channel maps to "${mapping.capability}" but is declared on "${definition.name}"`
      )
    }
  }

  const desktopChannels = new Set(model.desktopChannels)
  const agentChannels = new Set(model.agentDesktopChannels)
  for (const channel of Object.keys(model.channelMap)) {
    if (!desktopChannels.has(channel)) {
      add("desktop-channel-unknown", channel, "Capability channel is missing from desktopChannels")
    }
    if (agentChannels.has(channel)) {
      add("desktop-channel-collision", channel, "Capability channel collides with an agent runtime channel")
    }
  }
  for (const channel of model.desktopChannels) {
    if (Object.hasOwn(model.channelMap, channel)) continue
    if (agentChannels.has(channel)) continue
    add("desktop-channel-unknown", channel, "Desktop channel is neither capability-projected nor an agent channel")
  }
  for (const channel of model.rendererChannels) {
    if (!desktopChannels.has(channel)) {
      add("renderer-channel-unknown", channel, `Renderer invokes unknown desktop channel "${channel}"`)
    }
  }

  for (const duplicate of uniqueDuplicates(model.mcpTools.map((entry) => entry.tool))) {
    add("mcp-tool-duplicate", duplicate, `MCP tool "${duplicate}" is registered more than once`)
  }
  for (const entry of model.mcpTools) {
    const isCore = model.coreMcpTools.includes(entry.tool)
    const definition = byName.get(entry.capability)
    if (!definition) {
      add("mcp-tool-unknown-capability", entry.tool, `MCP tool maps to unknown capability "${entry.capability}"`)
      continue
    }
    if (!isCore && !definition.mcpExposedByDefault) {
      add("mcp-tool-not-exposed", entry.tool, `Capability "${entry.capability}" is not exposed by default`)
    }
    if (!isCore && definition.executionType !== "sync") {
      add("mcp-tool-not-executable", entry.tool, `Capability "${entry.capability}" is not executable`)
    }
    if (
      !isCore &&
      ((definition.permissions.authority !== "public" && definition.permissions.authority !== "authenticated_actor") ||
        (definition.permissions.delegation !== "agent_assignment" &&
          definition.permissions.delegation !== "agent_with_approval"))
    ) {
      add(
        "mcp-tool-authority-not-delegable",
        entry.tool,
        `Non-agent-delegable capability "${entry.capability}" must not be a safe tool`
      )
    }
    if (!/^[a-z][a-z0-9_]*$/.test(entry.tool)) {
      add("mcp-tool-name", entry.tool, "MCP tool names must be lower snake case")
    }
    if (!isCore && definition.mcpTool !== undefined && definition.mcpTool !== entry.tool) {
      add("mcp-tool-name", entry.tool, `Tool name must match the contract override "${definition.mcpTool}"`)
    }
  }
  for (const definition of model.definitions) {
    if (!definition.mcpExposedByDefault) continue
    if (
      definition.executionType !== "sync" ||
      (definition.permissions.authority !== "public" && definition.permissions.authority !== "authenticated_actor") ||
      (definition.permissions.delegation !== "agent_assignment" &&
        definition.permissions.delegation !== "agent_with_approval")
    ) {
      continue
    }
    const projected = model.mcpTools.filter((entry) => entry.capability === definition.name)
    if (projected.length !== 1) {
      add(
        "mcp-tool-missing",
        definition.name,
        `Exposed capability must project exactly one MCP tool (found ${projected.length})`
      )
    }
  }

  const projectedToolNames = new Set(model.mcpTools.map((entry) => entry.tool))
  const registeredToolNames = new Set(model.registeredTools)
  for (const tool of projectedToolNames) {
    if (!registeredToolNames.has(tool)) {
      add("mcp-tool-not-registered", tool, "Projected MCP tool is missing from the registered toolkit")
    }
  }
  for (const tool of registeredToolNames) {
    if (!projectedToolNames.has(tool)) {
      add("mcp-tool-unregistered", tool, "Registered MCP tool is missing from the capability projection")
    }
  }

  const runtimeMapEntries = Object.entries(model.runtimeMcpMap)
  const expectedRuntimeMap = new Map(model.mcpTools.map((entry) => [entry.tool, entry.capability] as const))
  if (runtimeMapEntries.length !== expectedRuntimeMap.size) {
    add("mcp-runtime-map-drift", "runtime", "Runtime guard MCP tool map is out of sync with the generated projection")
  }
  for (const [tool, capability] of expectedRuntimeMap) {
    if (model.runtimeMcpMap[tool] !== capability) {
      add("mcp-runtime-map-drift", tool, `Runtime guard maps "${tool}" incorrectly`)
    }
  }
  for (const [tool] of runtimeMapEntries) {
    if (!expectedRuntimeMap.has(tool)) {
      add("mcp-runtime-map-drift", tool, `Runtime guard map has unexpected tool "${tool}"`)
    }
  }

  const allowedImports = new Set(model.allowedMcpServiceImports)
  for (const source of model.mcpServiceImports) {
    if (!allowedImports.has(source)) {
      add(
        "mcp-service-import",
        source,
        `src/mcp must not import application service "${source}"; route through executeCapability`
      )
    }
  }

  return violations
}

export const formatContractViolation = (violation: ContractViolation): string =>
  `${violation.rule}: ${violation.subject}: ${violation.message}`
