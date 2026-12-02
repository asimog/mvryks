/**
 * Embeds the Pi SDK (maverick 1.7.0) to create in-process Maverick sessions.
 *
 * Uses `AgentSessionRuntime`, `DefaultResourceLoader`, `SettingsManager`, and
 * `SessionManager`, and binds `codemode`, `tool_search`, `mcp`, `mvryks-context`,
 * and `mvryks-guard` without spawning a Pi CLI subprocess.
 */

import { existsSync, lstatSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

import {
  type AgentSession,
  type AgentSessionEvent,
  type AgentSessionEventListener,
  type AgentSessionRuntime,
  type CreateAgentSessionRuntimeFactory,
  createAgentSessionFromServices,
  createAgentSessionRuntime,
  createAgentSessionServices,
  createCodemodeExtension,
  createMcpExtension,
  createToolSearchExtension,
  type ExtensionContext,
  type ExtensionUIContext,
  type InlineExtension,
  type LoadedMcpConfig,
  type McpExposure,
  type McpServerConfig,
  ModelRuntime,
  ReadOnlyAuthStorage,
  type RpcSessionState,
  type SessionInfo,
  SessionManager,
  SettingsManager,
  type Skill,
  type ToolInfo,
} from "maverick";

import {
  createMvryksContextExtension,
  type MvryksContextProvider,
} from "./extensions/mvryks-context.js";
import { createMvryksGuardExtension, isCapabilityAllowed } from "./extensions/mvryks-guard.js";
import { createMvryksCapabilityExtension } from "./extensions/mvryks-capability.js";
import {
  createMvryksSkillsExtension,
  discoverMvryksSkills,
  type MvryksSkillDescriptor,
} from "./extensions/mvryks-skills.js";
import { MCP_TOOL_CAPABILITIES } from "./generated/mcp-tools.generated.js";
import {
  ALWAYS_DENIED_FOR_AGENTS,
  BLOCKED_BYPASS_TOOLS,
} from "./generated/policy-rules.generated.js";
import {
  resolveBundledSkillsDir,
  resolveLegalDocsDir,
  resolveSdkDocRoots,
  resolveSkillDirs,
} from "./resources.js";

export interface AssembledAgentContext {
  readonly profileId?: string;
  readonly instructions?: string;
  readonly skills?: ReadonlyArray<MvryksSkillDescriptor>;
  readonly promptSections?: Readonly<Record<string, string>>;
  readonly clarifications?: ReadonlyArray<{ readonly question: string; readonly reason: string }>;
  readonly allowedCapabilities?: ReadonlyArray<string> | undefined;
  readonly recommendedCapabilities?: ReadonlyArray<string> | undefined;
  readonly activeCapabilities?: ReadonlyArray<string> | undefined;
}

export interface MaverickSessionHostOptions {
  /** Human actor handle (e.g., "owner", "asha") */
  actorHandle: string;
  /** Actor role */
  actorRole: "owner" | "staff";
  /** Matter folder or workspace root (CWD for resource discovery) */
  workspaceCwd: string;
  /** Active Matter ID, if any */
  matterId?: string | undefined;
  /** Host-issued assignment ID, worker ID, and profile ID */
  assignmentId?: string | undefined;
  workerId?: string | undefined;
  profileId?: string | undefined;
  /**
   * Per-worker agent config directory (sessions, logs, settings).
   * Defaults to `~/.maverick/agent` or `MAVERICK_CODING_AGENT_DIR`.
   * Never inside a Matter folder.
   */
  agentDir?: string | undefined;
  /**
   * Shared model credential/registry directory (`auth.json`, `models.json`).
   * Allows maverick-legal, maverick-creator, and maverick-admin to share Pi SDK
   * `AuthStorage` / `ModelRegistry` settings while keeping worker sessions isolated.
   */
  sharedAgentDir?: string | undefined;
  /** Existing session ID or file path to resume */
  sessionId?: string | undefined;
  /** Disable on-disk extensions (keep inline factories) */
  noExtensions?: boolean | undefined;
  /** Use in-memory session (no JSONL persistence) */
  noSession?: boolean | undefined;
  /** MCP tool exposure mode */
  mcpExposure?: McpExposure | undefined;
  /** How long to wait for MCP servers with direct tools at startup (ms) */
  mcpStartupWaitMs?: number | undefined;
  /** Scoped Streamable HTTP MCP server URL (preferred in isolated worker mode) */
  mcpServerUrl?: string | undefined;
  /** Optional headers (e.g. Bearer worker credential) for HTTP MCP mode */
  mcpServerHeaders?: Record<string, string> | undefined;
  /**
   * Capability transport for CodeMode scripts. `typed` (default for assigned workers) calls the
   * assignment-scoped `/worker/capabilities/execute` endpoint; `mcp` keeps MCP-only routing.
   */
  capabilityTransport?: "typed" | "mcp" | undefined;
  /** Enable CodeMode writes for this worker (the server still enforces policy/approvals). */
  allowCodemodeWrites?: boolean | undefined;
  /** Host-assembled context (legal fields, instructions, skills, prompt sections). */
  assembledContext?: AssembledAgentContext | undefined;
  /** Assignment capability allowlist enforced by the Pi tool_call guard and active tool loadout. */
  allowedCapabilities?: ReadonlyArray<string> | undefined;
  /** Purpose-recommended capability subset applied as initial active loadout when provided. */
  recommendedCapabilities?: ReadonlyArray<string> | undefined;
  /** Staged SDK documentation root for creator workers. */
  sdkDocsDir?: string | undefined;
}

export interface MaverickSessionHost {
  readonly runtime: AgentSessionRuntime;
  readonly session: AgentSession;
  readonly actorHandle: string;
  readonly actorRole: "owner" | "staff";
  readonly matterId: string | undefined;
  readonly workspaceCwd: string;
  readonly agentDir: string;
  subscribe: (listener: AgentSessionEventListener) => () => void;
  listSessions: () => Promise<SessionInfo[]>;
  getSessionDetails: () => {
    id: string;
    file: string | undefined;
    cwd: string;
    messageCount: number;
  };
  getSessionState: () => RpcSessionState;
  newSession: () => Promise<{ cancelled: boolean }>;
  forkSession: (entryId?: string) => Promise<{
    id: string;
    file: string | undefined;
    cwd: string;
    cancelled: boolean;
  }>;
  dispose: () => Promise<void>;
  getLoadedExtensionNames: () => string[];
  getActiveToolNames: () => string[];
  getActiveCapabilities: () => ReadonlyArray<string> | undefined;
  getAllowedCapabilities: () => ReadonlyArray<string> | undefined;
  expandCapabilities: (capabilities: ReadonlyArray<string>) => {
    readonly expanded: ReadonlyArray<string>;
    readonly activeCapabilities: ReadonlyArray<string>;
    readonly allowedCapabilities: ReadonlyArray<string>;
    readonly activeTools: ReadonlyArray<string>;
  };
  getRegisteredTools: () => ToolInfo[];
  getContextFiles: () => Array<{ path: string; content: string }>;
  getSkills: () => Skill[];
  updateAssembledContext: (context?: AssembledAgentContext) => {
    readonly activeTools: ReadonlyArray<string>;
    readonly activeCapabilities: ReadonlyArray<string>;
    readonly allowedCapabilities: ReadonlyArray<string>;
  };
}

const createHeadlessUiContext = (): ExtensionUIContext => {
  const noop = () => {};
  return {
    select: async () => undefined,
    confirm: async () => false,
    input: async () => undefined,
    notify: noop,
    onTerminalInput: () => noop,
    setStatus: noop,
    setWorkingMessage: noop,
    setWorkingVisible: noop,
    setWorkingIndicator: noop,
    setHiddenThinkingLabel: noop,
    setWidget: noop,
    setFooter: noop,
    setHeader: noop,
    setTitle: noop,
    custom: async () => undefined as never,
    pasteToEditor: noop,
    setEditorText: noop,
    getEditorText: () => "",
    editor: async () => undefined,
    setEditorComponent: noop,
    getEditorComponent: () => undefined,
    addAutocompleteProvider: noop,
    get theme(): ExtensionUIContext["theme"] {
      return undefined as unknown as ExtensionUIContext["theme"];
    },
    getAllThemes: () => [],
    getTheme: () => undefined,
    setTheme: () => ({ success: false, error: "Headless Maverick runtime has no TUI" }),
    getToolsExpanded: () => false,
    setToolsExpanded: noop,
  };
};

export function resolveDefaultAgentDir(): string {
  if (process.env.MAVERICK_CODING_AGENT_DIR) {
    return resolve(process.env.MAVERICK_CODING_AGENT_DIR);
  }
  return join(homedir(), ".maverick", "agent");
}

export function makeScopedMcpServerConfig(options: {
  readonly mcpServerUrl?: string | undefined;
  readonly mcpServerHeaders?: Record<string, string> | undefined;
  readonly exposure: McpExposure;
}): McpServerConfig | null {
  const url = options.mcpServerUrl?.trim();
  if (!url) return null;
  return {
    url,
    ...(options.mcpServerHeaders ? { headers: options.mcpServerHeaders } : {}),
    exposure: options.exposure,
  } as McpServerConfig;
}

function buildMcpConfig(options: {
  readonly exposure: McpExposure;
  readonly mcpServerUrl?: string | undefined;
  readonly mcpServerHeaders?: Record<string, string> | undefined;
}): (ctx: ExtensionContext) => LoadedMcpConfig {
  const serverConfig = makeScopedMcpServerConfig(options);

  return () => ({
    servers: serverConfig
      ? [
          {
            name: "mvryks",
            config: serverConfig,
            source: "maverick-runtime",
            scope: "extension" as const,
          },
        ]
      : [],
    autoEnableCodemode: options.exposure === "codemode",
    errors: [],
  });
}

const normalizeForCompare = (value: string): string => {
  const resolved = resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
};

const canonicalizePath = (target: string): string => {
  const resolved = resolve(target);
  try {
    return realpathSync.native(resolved);
  } catch {
    const parent = dirname(resolved);
    if (parent !== resolved) {
      return join(canonicalizePath(parent), resolved.slice(parent.length).replace(/^[/\\]+/, ""));
    }
    return resolved;
  }
};

const isPathContained = (rootPath: string, candidatePath: string): boolean => {
  const rootCanonical = normalizeForCompare(canonicalizePath(rootPath));
  const candCanonical = normalizeForCompare(canonicalizePath(candidatePath));
  const rel = relative(rootCanonical, candCanonical);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

async function resolveSessionManager(options: {
  cwd: string;
  agentDir: string;
  sessionId?: string | undefined;
  noSession?: boolean | undefined;
}): Promise<SessionManager> {
  if (options.noSession) {
    return SessionManager.inMemory(options.cwd);
  }

  const sessionDir = join(options.agentDir, "sessions");
  const sessionId = options.sessionId?.trim();
  if (!sessionId) {
    return SessionManager.create(options.cwd, sessionDir);
  }

  if (sessionId.endsWith(".jsonl") || sessionId.includes("/") || sessionId.includes("\\") || sessionId.includes("..")) {
    const candidate = resolve(options.cwd, sessionId);
    if (!isPathContained(sessionDir, candidate)) {
      throw new Error(`Session path "${sessionId}" escapes sessions directory "${sessionDir}"`);
    }
    if (!existsSync(candidate) || lstatSync(candidate).isSymbolicLink() || !sessionId.endsWith(".jsonl")) {
      throw new Error(`Session "${sessionId}" not found in ${sessionDir}`);
    }
    return SessionManager.open(canonicalizePath(candidate), sessionDir, options.cwd);
  }

  const exactPath = SessionManager.findById(options.cwd, sessionId, sessionDir);
  if (exactPath) {
    return SessionManager.open(exactPath, sessionDir, options.cwd);
  }

  const all = await SessionManager.listAll(sessionDir);
  const match =
    all.find((item) => item.id === sessionId) ??
    all.find((item) => item.id.startsWith(sessionId));
  if (!match) {
    throw new Error(`Session "${sessionId}" not found in ${sessionDir}`);
  }
  return SessionManager.open(match.path, sessionDir, options.cwd);
}

/**
 * Creates an in-process Maverick session host backed by the Pi SDK.
 *
 * No Pi CLI child process is spawned. The session runs entirely in-process
 * with `AgentSessionRuntime`, `DefaultResourceLoader`, `SessionManager`, and
 * all five extensions (`codemode`, `tool_search`, `mcp`, `mvryks-context`,
 * `mvryks-guard`).
 */
export async function createMaverickSessionHost(
  options: MaverickSessionHostOptions,
): Promise<MaverickSessionHost> {
  const cwd = resolve(options.workspaceCwd);
  const agentDir = options.agentDir
    ? resolve(options.agentDir)
    : resolveDefaultAgentDir();
  const mcpExposure = options.mcpExposure ?? "codemode";
  const headlessUiContext = createHeadlessUiContext();

  const sharedAgentDir = options.sharedAgentDir
    ? resolve(options.sharedAgentDir)
    : process.env.MAVERICK_SHARED_AGENT_DIR
      ? resolve(process.env.MAVERICK_SHARED_AGENT_DIR)
      : undefined;
  const sharedModelRuntime = sharedAgentDir
    ? await ModelRuntime.create({
        credentials: new ReadOnlyAuthStorage(join(sharedAgentDir, "auth.json")),
        modelsPath: join(sharedAgentDir, "models.json"),
        modelsStorePath: join(agentDir, "models-store.json"),
        refreshOnCreate: false,
      })
    : undefined;

  const BLOCKED_BYPASS_TOOL_SET = new Set<string>(BLOCKED_BYPASS_TOOLS);
  const ALWAYS_DENIED_SET = new Set<string>(ALWAYS_DENIED_FOR_AGENTS);

  let allowedCapabilities: ReadonlyArray<string> | undefined =
    options.assembledContext?.allowedCapabilities ?? options.allowedCapabilities;
  let recommendedCapabilities: ReadonlyArray<string> =
    options.assembledContext?.recommendedCapabilities ?? options.recommendedCapabilities ?? [];

  const computeInitialActiveCapabilities = (
    allowed: ReadonlyArray<string> | undefined,
    recommended: ReadonlyArray<string>,
    explicitActive?: ReadonlyArray<string>,
  ): ReadonlyArray<string> | undefined => {
    const filterPermitted = (list: ReadonlyArray<string>) =>
      list.filter(
        (cap) =>
          !ALWAYS_DENIED_SET.has(cap) &&
          (allowed === undefined || isCapabilityAllowed(allowed, cap)),
      );
    if (explicitActive !== undefined) {
      const base = filterPermitted(explicitActive);
      return base.includes("capabilities.*") ? base : [...base, "capabilities.*"];
    }
    if (recommended.length > 0) {
      const base = filterPermitted(recommended);
      return Array.from(new Set([...base, "capabilities.*"]));
    }
    return allowed;
  };

  let activeCapabilities: ReadonlyArray<string> | undefined = computeInitialActiveCapabilities(
    allowedCapabilities,
    recommendedCapabilities,
    options.assembledContext?.activeCapabilities,
  );

  const profileId = options.profileId ?? process.env.MAVERICK_PROFILE_ID ?? "maverick-legal";
  const effectiveAssignmentId = options.assignmentId ?? process.env.MAVERICK_ASSIGNMENT_ID;
  const sdkDocRoots =
    profileId === "maverick-creator"
      ? options.sdkDocsDir
        ? [options.sdkDocsDir]
        : resolveSdkDocRoots()
      : [];
  const sdkDocsDir = sdkDocRoots[0];
  const skillRoots = resolveSkillDirs(profileId);
  const bundledSkills = discoverMvryksSkills(skillRoots.length > 0 ? skillRoots : [resolveBundledSkillsDir()]);
  const assembledSkills = options.assembledContext?.skills ?? [];
  let availableSkills = [
    ...bundledSkills,
    ...assembledSkills.filter((skill) => !bundledSkills.some((existing) => existing.name === skill.name)),
  ];

  const computeSelectedTools = (session: AgentSession): ReadonlyArray<string> => {
    const allNames = session.getAllTools().map((tool) => tool.name);
    const effectiveCapList = activeCapabilities ?? allowedCapabilities;
    return allNames.filter((name) => {
      if (profileId !== "maverick-creator" && BLOCKED_BYPASS_TOOL_SET.has(name)) {
        return false;
      }
      if (name.startsWith("mcp__mvryks__")) {
        const suffix = name.slice("mcp__mvryks__".length);
        if (
          suffix === "capability_search" ||
          suffix === "capability_describe" ||
          suffix === "capability_execute"
        ) {
          return true;
        }
        const cap = MCP_TOOL_CAPABILITIES[suffix] ?? suffix.replaceAll("_", ".");
        if (ALWAYS_DENIED_SET.has(cap)) return false;
        if (allowedCapabilities !== undefined && !isCapabilityAllowed(allowedCapabilities, cap)) {
          return false;
        }
        if (effectiveCapList !== undefined && !isCapabilityAllowed(effectiveCapList, cap)) {
          return false;
        }
      }
      return true;
    });
  };

  let activeRuntimeRef: AgentSessionRuntime | undefined;

  const applyToolLoadout = (session?: AgentSession): ReadonlyArray<string> => {
    const target = session ?? activeRuntimeRef?.session;
    if (!target) return [];
    const selected = computeSelectedTools(target);
    target.setActiveToolsByName([...selected]);
    return selected;
  };

  const expandCapabilities = (capabilities: ReadonlyArray<string>) => {
    const expanded: Array<string> = [];
    const current = new Set(activeCapabilities ?? allowedCapabilities ?? []);
    for (const rawCap of capabilities) {
      const cap = rawCap.trim();
      if (!cap || ALWAYS_DENIED_SET.has(cap)) continue;
      if (allowedCapabilities !== undefined && !isCapabilityAllowed(allowedCapabilities, cap)) {
        continue;
      }
      if (!current.has(cap)) {
        current.add(cap);
        expanded.push(cap);
      }
    }
    if (activeCapabilities !== undefined || expanded.length > 0) {
      activeCapabilities = Array.from(current);
    }
    const activeTools = applyToolLoadout();
    return {
      expanded,
      activeCapabilities: [...(activeCapabilities ?? allowedCapabilities ?? [])],
      allowedCapabilities: [...(allowedCapabilities ?? [])],
      activeTools: [...activeTools],
    };
  };

  const contextProvider: MvryksContextProvider = {
    actorHandle: options.actorHandle,
    actorRole: options.actorRole,
    matterId: options.matterId,
    profileId,
    assignmentId: options.assignmentId ?? process.env.MAVERICK_ASSIGNMENT_ID,
    instructions: options.assembledContext?.instructions,
    skills: availableSkills,
    promptSections: options.assembledContext?.promptSections,
    legalDocsDir: resolveLegalDocsDir(),
    sdkDocsDir,
    getSelectedToolNames: () => (activeRuntimeRef ? computeSelectedTools(activeRuntimeRef.session) : undefined),
  };

  const mcpUrl = options.mcpServerUrl ?? process.env.MVRYKS_MCP_URL;
  const authHeader =
    options.mcpServerHeaders?.Authorization ??
    (process.env.MVRYKS_MCP_TOKEN ? `Bearer ${process.env.MVRYKS_MCP_TOKEN}` : undefined);
  const serviceToken = authHeader?.replace(/^Bearer\s+/i, "");
  const serviceBaseUrl = mcpUrl ? new URL(mcpUrl).origin : undefined;
  const capabilityTransport =
    options.capabilityTransport ??
    (effectiveAssignmentId && serviceBaseUrl && serviceToken ? "typed" : "mcp");
  const allowCodemodeWrites =
    options.allowCodemodeWrites ?? process.env.MVRYKS_CODEMODE_WRITE === "1";

  const resolvedMcpHeaders =
    options.mcpServerHeaders ??
    (process.env.MVRYKS_MCP_TOKEN
      ? { Authorization: `Bearer ${process.env.MVRYKS_MCP_TOKEN}` }
      : undefined);

  const extensionFactories: InlineExtension[] = [
    {
      name: "codemode",
      factory: createCodemodeExtension({ models: profileId === "maverick-creator" }),
    },
    { name: "tool-search", factory: createToolSearchExtension() },
    {
      name: "mcp",
      factory: createMcpExtension({
        loadConfig: buildMcpConfig({
          exposure: mcpExposure,
          mcpServerUrl: options.mcpServerUrl ?? process.env.MVRYKS_MCP_URL,
          mcpServerHeaders: resolvedMcpHeaders,
        }),
        startupWaitMs: options.mcpStartupWaitMs ?? 10_000,
      }),
    },
    ...(capabilityTransport === "typed" && serviceBaseUrl && serviceToken && effectiveAssignmentId
      ? [
          {
            name: "mvryks-capability",
            factory: createMvryksCapabilityExtension({
              baseUrl: serviceBaseUrl,
              token: serviceToken,
              assignmentId: effectiveAssignmentId,
              allowWrites: allowCodemodeWrites,
              onToolsExpanded: (expanded) => {
                expandCapabilities(expanded);
              },
            }),
          } satisfies InlineExtension,
        ]
      : []),
    {
      name: "mvryks-skills",
      factory: createMvryksSkillsExtension({
        roots: skillRoots.length > 0 ? skillRoots : [resolveBundledSkillsDir()],
        getSkills: () => availableSkills,
        docsRoots: [
          resolveLegalDocsDir(),
          ...(profileId === "maverick-creator" ? sdkDocRoots : [])
        ]
      }),
    },
    { name: "mvryks-context", factory: createMvryksContextExtension(() => contextProvider) },
    {
      name: "mvryks-guard",
      factory: createMvryksGuardExtension({
        profileId,
        assignmentId: effectiveAssignmentId,
        getAllowedCapabilities: () => allowedCapabilities,
        getActiveCapabilities: () => activeCapabilities,
      }),
    },
  ];

  const bundledSkillsDir = resolveBundledSkillsDir();
  const initialSettingsManager = SettingsManager.create(cwd, agentDir);
  const initialSessionManager = await resolveSessionManager({
    cwd,
    agentDir,
    sessionId: options.sessionId,
    noSession: options.noSession,
  });

  const listeners = new Set<AgentSessionEventListener>();
  let currentUnsub: (() => void) | undefined;

  const bindAndSubscribe = async (session: AgentSession): Promise<void> => {
    currentUnsub?.();
    currentUnsub = session.subscribe((event: AgentSessionEvent) => {
      for (const listener of listeners) {
        listener(event);
      }
    });
    await session.bindExtensions({
      uiContext: headlessUiContext,
      onError: (error) => {
        console.error("[maverick-runtime] extension error:", error);
      },
    });
  };

  const createRuntime: CreateAgentSessionRuntimeFactory = async ({
    cwd: targetCwd,
    agentDir: targetAgentDir,
    sessionManager,
    sessionStartEvent,
  }) => {
    const settingsManager =
      targetCwd === cwd && targetAgentDir === agentDir
        ? initialSettingsManager
        : SettingsManager.create(targetCwd, targetAgentDir);
    const services = await createAgentSessionServices({
      cwd: targetCwd,
      agentDir: targetAgentDir,
      settingsManager,
      ...(sharedModelRuntime !== undefined ? { modelRuntime: sharedModelRuntime } : {}),
      resourceLoaderOptions: {
        extensionFactories,
        additionalSkillPaths: skillRoots.length > 0 ? skillRoots : [bundledSkillsDir],
        noSkills: true,
        noExtensions: options.noExtensions ?? false,
        noContextFiles: profileId !== "maverick-creator",
      },
    });
    const sessionResult = await createAgentSessionFromServices({
      services,
      sessionManager,
      ...(sessionStartEvent !== undefined ? { sessionStartEvent } : {}),
    });
    return {
      ...sessionResult,
      services,
      diagnostics: services.diagnostics,
    };
  };

  const runtime = await createAgentSessionRuntime(createRuntime, {
    cwd,
    agentDir,
    sessionManager: initialSessionManager,
  });
  activeRuntimeRef = runtime;

  runtime.setRebindSession(async (session) => {
    await bindAndSubscribe(session);
    applyToolLoadout(session);
  });
  await bindAndSubscribe(runtime.session);
  applyToolLoadout(runtime.session);

  const subscribe = (listener: AgentSessionEventListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const listSessions = async (): Promise<SessionInfo[]> => {
    const sessionDir = join(agentDir, "sessions");
    return SessionManager.listAll(sessionDir);
  };

  const getSessionDetails = () => ({
    id: runtime.session.sessionId,
    file: runtime.session.sessionFile,
    cwd: runtime.cwd,
    messageCount: runtime.session.messages.length,
  });

  const getSessionState = (): RpcSessionState => ({
    ...(runtime.session.model !== undefined ? { model: runtime.session.model } : {}),
    thinkingLevel: runtime.session.thinkingLevel,
    isStreaming: runtime.session.isStreaming,
    isCompacting: runtime.session.isCompacting,
    steeringMode: runtime.session.steeringMode,
    followUpMode: runtime.session.followUpMode,
    ...(runtime.session.sessionFile !== undefined ? { sessionFile: runtime.session.sessionFile } : {}),
    sessionId: runtime.session.sessionId,
    ...(runtime.session.sessionName !== undefined ? { sessionName: runtime.session.sessionName } : {}),
    autoCompactionEnabled: runtime.session.autoCompactionEnabled,
    messageCount: runtime.session.messages.length,
    pendingMessageCount: runtime.session.pendingMessageCount,
  });

  const newSession = async (): Promise<{ cancelled: boolean }> => {
    return runtime.newSession();
  };

  const forkSession = async (
    entryId?: string,
  ): Promise<{
    id: string;
    file: string | undefined;
    cwd: string;
    cancelled: boolean;
  }> => {
    if (entryId) {
      const result = await runtime.fork(entryId);
      return {
        id: runtime.session.sessionId,
        file: runtime.session.sessionFile,
        cwd: runtime.cwd,
        cancelled: result.cancelled,
      };
    }

    const sessionFile = runtime.session.sessionFile;
    if (sessionFile && existsSync(sessionFile)) {
      const forked = SessionManager.forkFrom(
        sessionFile,
        runtime.cwd,
        join(agentDir, "sessions"),
      );
      return {
        id: forked.getSessionId(),
        file: forked.getSessionFile(),
        cwd: forked.getCwd(),
        cancelled: false,
      };
    }

    const forked = SessionManager.create(runtime.cwd, join(agentDir, "sessions"));
    return {
      id: forked.getSessionId(),
      file: forked.getSessionFile(),
      cwd: forked.getCwd(),
      cancelled: false,
    };
  };

  const dispose = async (): Promise<void> => {
    currentUnsub?.();
    currentUnsub = undefined;
    listeners.clear();
    await runtime.dispose();
  };

  const getLoadedExtensionNames = (): string[] => {
    const result = runtime.services.resourceLoader.getExtensions();
    return result.extensions.map((ext) => ext.path);
  };

  const getActiveToolNames = (): string[] => {
    return runtime.session.getActiveToolNames();
  };

  const getRegisteredTools = (): ToolInfo[] => {
    return runtime.session.getAllTools();
  };

  const getContextFiles = (): Array<{ path: string; content: string }> => {
    return runtime.services.resourceLoader.getAgentsFiles().agentsFiles;
  };

  const getSkills = (): Skill[] => {
    return runtime.services.resourceLoader.getSkills().skills;
  };

  const updateAssembledContext = (next?: AssembledAgentContext) => {
    contextProvider.instructions = next?.instructions;
    contextProvider.promptSections = next?.promptSections;
    if (next?.allowedCapabilities !== undefined) {
      allowedCapabilities = next.allowedCapabilities;
    }
    if (next?.recommendedCapabilities !== undefined) {
      recommendedCapabilities = next.recommendedCapabilities;
    }
    if (
      next?.allowedCapabilities !== undefined ||
      next?.recommendedCapabilities !== undefined ||
      next?.activeCapabilities !== undefined
    ) {
      activeCapabilities = computeInitialActiveCapabilities(
        allowedCapabilities,
        recommendedCapabilities,
        next?.activeCapabilities,
      );
    }
    const nextSkills = next?.skills ?? [];
    availableSkills = [
      ...bundledSkills,
      ...nextSkills.filter((skill) => !bundledSkills.some((existing) => existing.name === skill.name)),
    ];
    contextProvider.skills = availableSkills;
    const activeTools = applyToolLoadout();
    return {
      activeTools: [...activeTools],
      activeCapabilities: [...(activeCapabilities ?? allowedCapabilities ?? [])],
      allowedCapabilities: [...(allowedCapabilities ?? [])],
    };
  };

  return {
    get runtime() {
      return runtime;
    },
    get session() {
      return runtime.session;
    },
    actorHandle: options.actorHandle,
    actorRole: options.actorRole,
    matterId: options.matterId,
    workspaceCwd: cwd,
    agentDir,
    subscribe,
    listSessions,
    getSessionDetails,
    getSessionState,
    newSession,
    forkSession,
    dispose,
    getLoadedExtensionNames,
    getActiveToolNames,
    getActiveCapabilities: () => activeCapabilities,
    getAllowedCapabilities: () => allowedCapabilities,
    expandCapabilities,
    getRegisteredTools,
    getContextFiles,
    getSkills,
    updateAssembledContext,
  };
}
