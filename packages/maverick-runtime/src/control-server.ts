/**
 * Maverick Runtime Control HTTP + SSE Server.
 *
 * Separate TypeScript process built on Node `http` and the Pi SDK.
 * Bound to 127.0.0.1 with bearer token authentication so `mvryks`
 * (`MaverickSupervisor`) owns its lifecycle and communicates strictly
 * over the typed runtime control contract (`control-contract.ts`).
 */

import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import * as http from "node:http";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { AuthStorage, type AgentSessionEvent, type RpcSessionState, SessionManager } from "maverick";
import { toRuntimeEvents, type RuntimeEvent } from "./agui-adapter.js";
import {
  CreateSessionBodySchema,
  ExpandToolsBodySchema,
  ForkSessionBodySchema,
  matchControlRoute,
  MessageBodySchema,
  SetCredentialBodySchema,
  SubmitRunBodySchema,
  UpdateContextBodySchema,
  validateBody,
} from "./control-contract.js";
import {
  createMaverickSessionHost,
  type AssembledAgentContext,
  type MaverickSessionHost,
  resolveDefaultAgentDir,
} from "./sdk-host.js";

export type AgentRunStatusValue = "running" | "paused" | "completed" | "aborted" | "failed";

export interface AgentRunRecord {
  readonly runId: string;
  readonly sessionId: string;
  readonly status: AgentRunStatusValue;
  readonly prompt: string;
  readonly error: string | null;
  readonly startedAt: string;
  readonly finishedAt: string | null;
}

export interface CreateSessionRequest {
  readonly actorHandle: string;
  readonly actorRole?: "owner" | "staff" | undefined;
  readonly workspaceCwd: string;
  readonly matterId?: string | undefined;
  readonly assignmentId?: string | undefined;
  readonly workerId?: string | undefined;
  readonly profileId?: string | undefined;
  readonly agentDir?: string | undefined;
  readonly sharedAgentDir?: string | undefined;
  readonly sessionId?: string | undefined;
  readonly noExtensions?: boolean | undefined;
  readonly noSession?: boolean | undefined;
  readonly mcpExposure?: "codemode" | "deferred" | "direct" | undefined;
  readonly mcpServerUrl?: string | undefined;
  readonly mcpServerHeaders?: Record<string, string> | undefined;
  readonly assembledContext?: AssembledAgentContext | undefined;
  readonly allowedCapabilities?: ReadonlyArray<string> | undefined;
  readonly recommendedCapabilities?: ReadonlyArray<string> | undefined;
  readonly sdkDocsDir?: string | undefined;
  readonly replacePrimary?: boolean | undefined;
}

export interface MaverickControlServerOptions {
  readonly port?: number | undefined;
  readonly token?: string | undefined;
  readonly agentDir?: string | undefined;
  readonly sharedAgentDir?: string | undefined;
  /**
   * Only true for daemon-owned utility/credential runtimes.
   * Isolated assignment workers must keep this false so they can never write `auth.json`.
   */
  readonly allowCredentialWrite?: boolean | undefined;
}

export interface MaverickControlServerHandle {
  readonly port: number;
  readonly baseUrl: string;
  readonly token: string;
  readonly close: () => Promise<void>;
}

interface ManagedSessionEntry {
  readonly host: MaverickSessionHost;
  readonly assignmentId: string | undefined;
  readonly unsub: () => void;
}

const KNOWN_PROVIDERS: ReadonlyArray<{ readonly providerId: string; readonly envVars: ReadonlyArray<string> }> = [
  { providerId: "anthropic", envVars: ["ANTHROPIC_API_KEY"] },
  { providerId: "openai", envVars: ["OPENAI_API_KEY"] },
  { providerId: "google", envVars: ["GEMINI_API_KEY", "GOOGLE_API_KEY"] },
  { providerId: "openrouter", envVars: ["OPENROUTER_API_KEY"] },
  { providerId: "groq", envVars: ["GROQ_API_KEY"] },
  { providerId: "mistral", envVars: ["MISTRAL_API_KEY"] },
  { providerId: "xai", envVars: ["XAI_API_KEY"] },
];

const sendJson = (
  res: http.ServerResponse,
  statusCode: number,
  body: unknown,
): void => {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
};

const readJsonBody = async (req: http.IncomingMessage): Promise<Record<string, unknown>> => {
  const chunks: Array<Buffer> = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Request body must be a JSON object");
  }
  return parsed as Record<string, unknown>;
};

const verifyBearer = (req: http.IncomingMessage, expectedToken: string): boolean => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return false;
  const candidate = header.slice("Bearer ".length).trim();
  const a = Buffer.from(expectedToken, "utf8");
  const b = Buffer.from(candidate, "utf8");
  if (a.byteLength !== b.byteLength) return false;
  return timingSafeEqual(a, b);
};

const normalizePathForCompare = (value: string): string => {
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
  const rootCanonical = normalizePathForCompare(canonicalizePath(rootPath));
  const candCanonical = normalizePathForCompare(canonicalizePath(candidatePath));
  const rel = relative(rootCanonical, candCanonical);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

export async function startMaverickControlServer(
  options: MaverickControlServerOptions = {},
): Promise<MaverickControlServerHandle> {
  const token = options.token?.trim() || randomBytes(24).toString("hex");
  const defaultAgentDir = options.agentDir
    ? resolve(options.agentDir)
    : resolveDefaultAgentDir();
  const defaultSharedAgentDir = options.sharedAgentDir
    ? resolve(options.sharedAgentDir)
    : process.env.MAVERICK_SHARED_AGENT_DIR
      ? resolve(process.env.MAVERICK_SHARED_AGENT_DIR)
      : defaultAgentDir;
  const allowCredentialWrite = options.allowCredentialWrite === true;
  const allowedAgentRoots = new Set<string>([defaultAgentDir]);
  const allowedCwdRoots = new Set<string>();
  const startedAt = new Date().toISOString();

  const isAllowedUnder = (roots: ReadonlySet<string>, candidate: string): boolean => {
    for (const root of roots) {
      if (isPathContained(root, candidate)) return true;
    }
    return false;
  };

  const resolveSharedDirForRequest = (override?: string): string => {
    if (!override || !override.trim()) return defaultSharedAgentDir;
    const resolved = resolve(override.trim());
    mkdirSync(resolved, { recursive: true });
    return resolved;
  };

  const sessions = new Map<string, ManagedSessionEntry>();
  let primarySessionId: string | null = null;
  const runs = new Map<string, AgentRunRecord>();
  const activeRunAbort = new Map<string, () => Promise<void>>();
  const sseClients = new Set<http.ServerResponse>();

  const broadcastRuntimeEvent = (event: RuntimeEvent): void => {
    const withTs: RuntimeEvent = {
      ...event,
      timestamp: event.timestamp ?? new Date().toISOString(),
    };
    const line = `data: ${JSON.stringify(withTs)}\n\n`;
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(line);
      }
    }
  };

  const resolveManagedSession = (idOrAlias: string): ManagedSessionEntry | null => {
    if (idOrAlias === "current" && primarySessionId) {
      return sessions.get(primarySessionId) ?? null;
    }
    const direct = sessions.get(idOrAlias);
    if (direct) return direct;
    for (const entry of sessions.values()) {
      if (entry.host.session.sessionId === idOrAlias) {
        return entry;
      }
    }
    return null;
  };

  const disposeManagedSession = async (id: string): Promise<boolean> => {
    const entry = resolveManagedSession(id);
    if (!entry) return false;
    const key = entry.host.session.sessionId;
    entry.unsub();
    sessions.delete(key);
    if (primarySessionId === key) {
      const next = sessions.keys().next();
      primarySessionId = next.done ? null : next.value;
    }
    await entry.host.dispose();
    return true;
  };

  const disposeAllSessions = async (): Promise<void> => {
    const entries = [...sessions.values()];
    sessions.clear();
    primarySessionId = null;
    for (const entry of entries) {
      entry.unsub();
      await entry.host.dispose();
    }
  };

  let closing = false;
  let server: http.Server;

  const closeAll = async (): Promise<void> => {
    if (closing) return;
    closing = true;
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.end();
      }
    }
    sseClients.clear();
    await disposeAllSessions();
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
    });
  };

  server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = url.pathname;
      const method = req.method || "GET";

      if (!verifyBearer(req, token)) {
        sendJson(res, 401, {
          ok: false,
          error: { tag: "Unauthorized", reason: "Missing or invalid bearer token" },
        });
        return;
      }

      const route = matchControlRoute(method, pathname);
      if (!route) {
        sendJson(res, 404, {
          ok: false,
          error: { tag: "NotFound", reason: `Unknown route ${method} ${pathname}` },
        });
        return;
      }

      try {
        switch (route.name) {
          case "health": {
            const primary = primarySessionId ? sessions.get(primarySessionId) : undefined;
            const activeRuns = [...runs.values()].filter((r) => r.status === "running").length;
            sendJson(res, 200, {
              ok: true,
              pid: process.pid,
              startedAt,
              sessionCount: sessions.size,
              primarySessionId,
              activeRuns,
              loadedExtensions: primary ? primary.host.getLoadedExtensionNames() : [],
              session: primary ? primary.host.getSessionState() : null,
            });
            return;
          }

          case "shutdown": {
            sendJson(res, 200, { ok: true, shuttingDown: true });
            setTimeout(() => {
              void closeAll();
            }, 15);
            return;
          }

          case "events": {
            res.writeHead(200, {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
            });
            res.write(": connected\n\n");
            sseClients.add(res);
            req.on("close", () => {
              sseClients.delete(res);
            });
            return;
          }

          case "credentials.list": {
            if (!allowCredentialWrite) {
              sendJson(res, 403, {
                ok: false,
                error: {
                  tag: "Unauthorized",
                  reason: "Credential inspection is disabled in isolated worker runtimes",
                },
              });
              return;
            }
            const sharedDir = resolveSharedDirForRequest(url.searchParams.get("sharedAgentDir") ?? undefined);
            const authPath = join(sharedDir, "auth.json");
            const stored = await AuthStorage.create(authPath).list();
            const storedById = new Map(stored.map((entry) => [entry.providerId, entry]));
            const seen = new Set<string>();
            const credentials: Array<{
              readonly providerId: string;
              readonly type: string;
              readonly configured: boolean;
              readonly source: "auth.json" | "env" | "unconfigured";
            }> = [];

            for (const known of KNOWN_PROVIDERS) {
              seen.add(known.providerId);
              const fileEntry = storedById.get(known.providerId);
              if (fileEntry) {
                credentials.push({
                  providerId: known.providerId,
                  type: fileEntry.type,
                  configured: true,
                  source: "auth.json",
                });
              } else {
                const envHit = known.envVars.some((name) => Boolean(process.env[name]?.trim()));
                credentials.push({
                  providerId: known.providerId,
                  type: "api_key",
                  configured: envHit,
                  source: envHit ? "env" : "unconfigured",
                });
              }
            }

            for (const extra of stored) {
              if (seen.has(extra.providerId)) continue;
              credentials.push({
                providerId: extra.providerId,
                type: extra.type,
                configured: true,
                source: "auth.json",
              });
            }

            sendJson(res, 200, {
              ok: true,
              data: { sharedAgentDir: sharedDir, credentials },
            });
            return;
          }

          case "credentials.set": {
            if (!allowCredentialWrite) {
              sendJson(res, 403, {
                ok: false,
                error: {
                  tag: "Unauthorized",
                  reason: "Credential mutation is forbidden in isolated worker runtimes",
                },
              });
              return;
            }
            const providerId = (route.params.providerId ?? "").trim().toLowerCase();
            if (!providerId) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: "providerId is required" },
              });
              return;
            }
            const rawBody = await readJsonBody(req);
            const check = validateBody(SetCredentialBodySchema, rawBody);
            if (!check.ok) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: check.reason },
              });
              return;
            }
            const sharedDir = resolveSharedDirForRequest(check.value.sharedAgentDir);
            const authPath = join(sharedDir, "auth.json");
            const authStorage = AuthStorage.create(authPath);
            await authStorage.modify(providerId, async () => ({
              type: "api_key" as const,
              key: check.value.apiKey.trim(),
            }));
            sendJson(res, 200, {
              ok: true,
              data: {
                sharedAgentDir: sharedDir,
                providerId,
                configured: true,
              },
            });
            return;
          }

          case "credentials.remove": {
            if (!allowCredentialWrite) {
              sendJson(res, 403, {
                ok: false,
                error: {
                  tag: "Unauthorized",
                  reason: "Credential mutation is forbidden in isolated worker runtimes",
                },
              });
              return;
            }
            const providerId = (route.params.providerId ?? "").trim().toLowerCase();
            if (!providerId) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: "providerId is required" },
              });
              return;
            }
            const sharedDir = resolveSharedDirForRequest(url.searchParams.get("sharedAgentDir") ?? undefined);
            const authPath = join(sharedDir, "auth.json");
            const authStorage = AuthStorage.create(authPath);
            await authStorage.delete(providerId);
            sendJson(res, 200, {
              ok: true,
              data: {
                sharedAgentDir: sharedDir,
                providerId,
                removed: true,
              },
            });
            return;
          }

          case "sessions.list": {
            const cwdParam = url.searchParams.get("cwd") ?? undefined;
            const requestedAgentDir = url.searchParams.get("agentDir");
            const agentDirParam = requestedAgentDir ?? defaultAgentDir;
            if (requestedAgentDir !== null && !isAllowedUnder(allowedAgentRoots, agentDirParam)) {
              sendJson(res, 403, {
                ok: false,
                error: { tag: "Unauthorized", reason: "agentDir parameter escapes allowed agent directory" },
              });
              return;
            }
            if (
              cwdParam !== undefined &&
              allowedCwdRoots.size > 0 &&
              !isAllowedUnder(allowedCwdRoots, cwdParam) &&
              !isAllowedUnder(allowedAgentRoots, cwdParam)
            ) {
              sendJson(res, 403, {
                ok: false,
                error: { tag: "Unauthorized", reason: "cwd parameter escapes allowed workspace directory" },
              });
              return;
            }
            const allParam = url.searchParams.get("all") === "true";
            const sessionDir = join(resolve(agentDirParam), "sessions");
            const diskSessions =
              allParam || !cwdParam
                ? await SessionManager.listAll(sessionDir)
                : await SessionManager.list(resolve(cwdParam), sessionDir);

            const activeList = [...sessions.values()].map((entry) => ({
              id: entry.host.session.sessionId,
              active: true as const,
              actorHandle: entry.host.actorHandle,
              actorRole: entry.host.actorRole,
              matterId: entry.host.matterId ?? null,
              workspaceCwd: entry.host.workspaceCwd,
              state: entry.host.getSessionState(),
            }));

            sendJson(res, 200, {
              ok: true,
              data: {
                active: activeList,
                persisted: diskSessions.map((info) => ({
                  id: info.id,
                  path: info.path,
                  cwd: info.cwd,
                  name: info.name ?? null,
                  parentSessionPath: info.parentSessionPath ?? null,
                  createdAt: info.created.toISOString(),
                  modifiedAt: info.modified.toISOString(),
                  messageCount: info.messageCount,
                  firstMessage: info.firstMessage,
                })),
              },
            });
            return;
          }

          case "sessions.create": {
            const rawBody = await readJsonBody(req);
            const check = validateBody(CreateSessionBodySchema, rawBody);
            if (!check.ok) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: check.reason },
              });
              return;
            }
            const body = check.value;
            const actorHandle = body.actorHandle.trim();
            const workspaceCwd = body.workspaceCwd.trim();
            if (!actorHandle || !workspaceCwd) {
              sendJson(res, 400, {
                ok: false,
                error: {
                  tag: "ValidationFailed",
                  reason: "actorHandle and workspaceCwd are required",
                },
              });
              return;
            }

            const agentDir = body.agentDir ?? defaultAgentDir;
            if (options.agentDir && !isPathContained(defaultAgentDir, agentDir)) {
              sendJson(res, 403, {
                ok: false,
                error: { tag: "Unauthorized", reason: "agentDir escapes configured worker agentDir" },
              });
              return;
            }
            allowedAgentRoots.add(resolve(agentDir));
            allowedCwdRoots.add(resolve(workspaceCwd));

            if (body.replacePrimary === true && primarySessionId) {
              await disposeManagedSession(primarySessionId);
            }

            const host = await createMaverickSessionHost({
              actorHandle,
              actorRole: body.actorRole ?? "owner",
              workspaceCwd,
              matterId: body.matterId,
              assignmentId: body.assignmentId,
              workerId: body.workerId,
              profileId: body.profileId,
              agentDir,
              sharedAgentDir: body.sharedAgentDir,
              sessionId: body.sessionId,
              noExtensions: body.noExtensions,
              noSession: body.noSession,
              mcpExposure: body.mcpExposure ?? "codemode",
              mcpServerUrl: body.mcpServerUrl,
              mcpServerHeaders: body.mcpServerHeaders,
              assembledContext: body.assembledContext,
              allowedCapabilities: body.allowedCapabilities,
              recommendedCapabilities: body.recommendedCapabilities,
              sdkDocsDir: body.sdkDocsDir,
            });

            const sid = host.session.sessionId;
            const unsub = host.subscribe((event: AgentSessionEvent) => {
              const mapped = toRuntimeEvents(event, {
                sessionId: host.session.sessionId,
                ...(body.assignmentId !== undefined ? { assignmentId: body.assignmentId } : {}),
              });
              for (const rtEvent of mapped) {
                broadcastRuntimeEvent(rtEvent);
              }
            });
            sessions.set(sid, { host, assignmentId: body.assignmentId, unsub });
            primarySessionId = sid;

            const state: RpcSessionState = host.getSessionState();
            sendJson(res, 200, {
              ok: true,
              data: {
                sessionId: sid,
                state,
                loadedExtensions: host.getLoadedExtensionNames(),
                activeTools: host.getActiveToolNames(),
                activeCapabilities: [...(host.getActiveCapabilities() ?? [])],
                allowedCapabilities: [...(host.getAllowedCapabilities() ?? [])],
              },
            });
            return;
          }

          case "sessions.get": {
            const targetId = route.params.id!;
            const entry = resolveManagedSession(targetId);
            if (entry) {
              sendJson(res, 200, {
                ok: true,
                data: {
                  id: entry.host.session.sessionId,
                  active: true,
                  actorHandle: entry.host.actorHandle,
                  actorRole: entry.host.actorRole,
                  matterId: entry.host.matterId ?? null,
                  details: entry.host.getSessionDetails(),
                  state: entry.host.getSessionState(),
                  loadedExtensions: entry.host.getLoadedExtensionNames(),
                  activeTools: entry.host.getActiveToolNames(),
                  registeredTools: entry.host.getRegisteredTools().map((t) => t.name),
                  entries: entry.host.session.sessionManager.getEntries(),
                },
              });
              return;
            }

            const cwdParam = url.searchParams.get("cwd") ?? process.cwd();
            const requestedAgentDir = url.searchParams.get("agentDir");
            const agentDirParam = requestedAgentDir ?? defaultAgentDir;
            if (requestedAgentDir !== null && !isAllowedUnder(allowedAgentRoots, agentDirParam)) {
              sendJson(res, 403, {
                ok: false,
                error: { tag: "Unauthorized", reason: "agentDir parameter escapes allowed agent directory" },
              });
              return;
            }
            const sessionDir = join(resolve(agentDirParam), "sessions");
            let foundPath: string | undefined;
            if (targetId.endsWith(".jsonl") || targetId.includes("/") || targetId.includes("\\") || targetId.includes("..")) {
              const candidateFile = resolve(cwdParam, targetId);
              if (!isPathContained(sessionDir, candidateFile)) {
                sendJson(res, 403, {
                  ok: false,
                  error: { tag: "Unauthorized", reason: `Session path "${targetId}" escapes allowed sessions directory` },
                });
                return;
              }
              if (existsSync(candidateFile) && !lstatSync(candidateFile).isSymbolicLink()) {
                foundPath = canonicalizePath(candidateFile);
              }
            } else {
              foundPath =
                SessionManager.findById(resolve(cwdParam), targetId, sessionDir) ??
                (await SessionManager.listAll(sessionDir)).find(
                  (s) => s.id === targetId || s.id.startsWith(targetId),
                )?.path;
            }
            if (!foundPath) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Session "${targetId}" not found` },
              });
              return;
            }
            const sm = SessionManager.open(foundPath, sessionDir, resolve(cwdParam));
            sendJson(res, 200, {
              ok: true,
              data: {
                id: sm.getSessionId(),
                active: false,
                sessionFile: sm.getSessionFile() ?? null,
                cwd: sm.getCwd(),
                name: sm.getSessionName() ?? null,
                header: sm.getHeader(),
                entries: sm.getEntries(),
              },
            });
            return;
          }

          case "sessions.delete": {
            const targetId = route.params.id!;
            const removed = await disposeManagedSession(targetId);
            if (!removed) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            sendJson(res, 200, { ok: true, data: { disposed: true, sessionId: targetId } });
            return;
          }

          case "sessions.context": {
            const targetId = route.params.id!;
            const entry = resolveManagedSession(targetId);
            if (!entry) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            const rawBody = await readJsonBody(req);
            const check = validateBody(UpdateContextBodySchema, rawBody);
            if (!check.ok) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: check.reason },
              });
              return;
            }
            const updated = entry.host.updateAssembledContext(check.value.assembledContext);
            sendJson(res, 200, {
              ok: true,
              data: {
                updated: true,
                ...updated,
              },
            });
            return;
          }

          case "sessions.tools.expand": {
            const targetId = route.params.id!;
            const entry = resolveManagedSession(targetId);
            if (!entry) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            const rawBody = await readJsonBody(req);
            const check = validateBody(ExpandToolsBodySchema, rawBody);
            if (!check.ok) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: check.reason },
              });
              return;
            }
            const result = entry.host.expandCapabilities(check.value.capabilities);
            sendJson(res, 200, { ok: true, data: result });
            return;
          }

          case "sessions.new": {
            const targetId = route.params.id!;
            const entry = resolveManagedSession(targetId);
            if (!entry) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            const oldKey = entry.host.session.sessionId;
            const result = await entry.host.newSession();
            const newKey = entry.host.session.sessionId;
            if (!result.cancelled && newKey !== oldKey) {
              sessions.delete(oldKey);
              sessions.set(newKey, entry);
              if (primarySessionId === oldKey) primarySessionId = newKey;
            }
            sendJson(res, 200, {
              ok: true,
              data: {
                cancelled: result.cancelled,
                sessionId: entry.host.session.sessionId,
                state: entry.host.getSessionState(),
              },
            });
            return;
          }

          case "sessions.fork": {
            const targetId = route.params.id!;
            const rawBody = await readJsonBody(req);
            const check = validateBody(ForkSessionBodySchema, rawBody);
            if (!check.ok) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: check.reason },
              });
              return;
            }
            const body = check.value;
            const entry = resolveManagedSession(targetId);
            if (entry) {
              const oldKey = entry.host.session.sessionId;
              const forked = await entry.host.forkSession(body.entryId);
              const newKey = entry.host.session.sessionId;
              if (newKey !== oldKey) {
                sessions.delete(oldKey);
                sessions.set(newKey, entry);
                if (primarySessionId === oldKey) primarySessionId = newKey;
              }
              sendJson(res, 200, {
                ok: true,
                data: {
                  sourceSessionId: oldKey,
                  ...forked,
                },
              });
              return;
            }

            const requestedAgentDir = body.agentDir ?? null;
            const agentDirParam = requestedAgentDir ?? defaultAgentDir;
            if (requestedAgentDir !== null && !isAllowedUnder(allowedAgentRoots, agentDirParam)) {
              sendJson(res, 403, {
                ok: false,
                error: { tag: "Unauthorized", reason: "agentDir escapes allowed agent directory" },
              });
              return;
            }
            const cwdParam = resolve(body.cwd ?? process.cwd());
            const targetCwd = resolve(body.targetCwd ?? cwdParam);
            const sessionDir = join(resolve(agentDirParam), "sessions");
            let sourcePath: string | undefined;
            if (targetId.endsWith(".jsonl") || targetId.includes("/") || targetId.includes("\\") || targetId.includes("..")) {
              const candidateFile = resolve(cwdParam, targetId);
              if (!isPathContained(sessionDir, candidateFile)) {
                sendJson(res, 403, {
                  ok: false,
                  error: { tag: "Unauthorized", reason: `Session path "${targetId}" escapes allowed sessions directory` },
                });
                return;
              }
              if (existsSync(candidateFile) && !lstatSync(candidateFile).isSymbolicLink()) {
                sourcePath = canonicalizePath(candidateFile);
              }
            } else {
              sourcePath =
                SessionManager.findById(cwdParam, targetId, sessionDir) ??
                (await SessionManager.listAll(sessionDir)).find(
                  (s) => s.id === targetId || s.id.startsWith(targetId),
                )?.path;
            }
            if (!sourcePath) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Session "${targetId}" not found` },
              });
              return;
            }
            const forked = SessionManager.forkFrom(sourcePath, targetCwd, sessionDir);
            sendJson(res, 200, {
              ok: true,
              data: {
                sourceSessionId: targetId,
                id: forked.getSessionId(),
                file: forked.getSessionFile() ?? null,
                cwd: forked.getCwd(),
                cancelled: false,
              },
            });
            return;
          }

          case "sessions.runs.submit": {
            const targetId = route.params.id!;
            const entry = resolveManagedSession(targetId);
            if (!entry) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            const rawBody = await readJsonBody(req);
            const check = validateBody(SubmitRunBodySchema, rawBody);
            if (!check.ok) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: check.reason },
              });
              return;
            }
            const body = check.value;
            const promptText = (body.prompt ?? body.message ?? "").trim();
            if (!promptText) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: "prompt is required" },
              });
              return;
            }

            const runId = `run_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
            const sid = entry.host.session.sessionId;
            const initialRun: AgentRunRecord = {
              runId,
              sessionId: sid,
              status: "running",
              prompt: promptText,
              error: null,
              startedAt: new Date().toISOString(),
              finishedAt: null,
            };
            runs.set(runId, initialRun);
            activeRunAbort.set(runId, () => entry.host.session.abort());
            broadcastRuntimeEvent({
              type: "run_status",
              sessionId: sid,
              runId,
              ...(entry.assignmentId !== undefined ? { assignmentId: entry.assignmentId } : {}),
              data: initialRun,
            });

            const streamingBehavior =
              body.streamingBehavior ?? (entry.host.session.isStreaming ? "followUp" : undefined);

            const runPromise = entry.host.session
              .prompt(
                promptText,
                streamingBehavior ? { streamingBehavior } : undefined,
              )
              .then(() => {
                const current = runs.get(runId);
                if (!current || current.status !== "running") return;
                const done: AgentRunRecord = {
                  ...current,
                  status: "completed",
                  finishedAt: new Date().toISOString(),
                };
                runs.set(runId, done);
                activeRunAbort.delete(runId);
                broadcastRuntimeEvent({
                  type: "run_status",
                  sessionId: sid,
                  runId,
                  ...(entry.assignmentId !== undefined ? { assignmentId: entry.assignmentId } : {}),
                  data: done,
                });
              })
              .catch((err: unknown) => {
                const current = runs.get(runId);
                if (!current || current.status !== "running") return;
                const failed: AgentRunRecord = {
                  ...current,
                  status: "failed",
                  error: err instanceof Error ? err.message : String(err),
                  finishedAt: new Date().toISOString(),
                };
                runs.set(runId, failed);
                activeRunAbort.delete(runId);
                broadcastRuntimeEvent({
                  type: "run_status",
                  sessionId: sid,
                  runId,
                  ...(entry.assignmentId !== undefined ? { assignmentId: entry.assignmentId } : {}),
                  data: failed,
                });
              });

            if (body.wait === true) {
              await runPromise;
              sendJson(res, 200, { ok: true, data: runs.get(runId) });
              return;
            }

            sendJson(res, 202, { ok: true, data: initialRun });
            return;
          }

          case "sessions.steer":
          case "sessions.followUp": {
            const targetId = route.params.id!;
            const entry = resolveManagedSession(targetId);
            if (!entry) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            const rawBody = await readJsonBody(req);
            const check = validateBody(MessageBodySchema, rawBody);
            if (!check.ok) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: check.reason },
              });
              return;
            }
            const text = (check.value.message ?? check.value.text ?? "").trim();
            if (!text) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: "message is required" },
              });
              return;
            }
            const disposition =
              route.name === "sessions.steer"
                ? await entry.host.session.steer(text)
                : await entry.host.session.followUp(text);
            sendJson(res, 200, { ok: true, data: { disposition } });
            return;
          }

          case "sessions.abort": {
            const targetId = route.params.id!;
            const entry = resolveManagedSession(targetId);
            if (!entry) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            await entry.host.session.abort();
            const sid = entry.host.session.sessionId;
            for (const [rid, run] of runs.entries()) {
              if (run.sessionId === sid && run.status === "running") {
                const aborted: AgentRunRecord = {
                  ...run,
                  status: "aborted",
                  finishedAt: new Date().toISOString(),
                };
                runs.set(rid, aborted);
                activeRunAbort.delete(rid);
                broadcastRuntimeEvent({
                  type: "run_status",
                  sessionId: sid,
                  runId: rid,
                  ...(entry.assignmentId !== undefined ? { assignmentId: entry.assignmentId } : {}),
                  data: aborted,
                });
              }
            }
            sendJson(res, 200, { ok: true, data: { aborted: true, sessionId: sid } });
            return;
          }

          case "runs.get":
          case "runs.pause":
          case "runs.abort": {
            const runId = route.params.runId!;
            const run = runs.get(runId);
            if (!run) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Run "${runId}" not found` },
              });
              return;
            }
            if (route.name === "runs.get") {
              sendJson(res, 200, { ok: true, data: run });
              return;
            }
            if (route.name === "runs.pause") {
              const paused: AgentRunRecord =
                run.status === "running"
                  ? { ...run, status: "paused" }
                  : run;
              runs.set(runId, paused);
              const abortFn = activeRunAbort.get(runId);
              if (abortFn && run.status === "running") {
                await abortFn().catch(() => undefined);
              }
              const sessEntry = resolveManagedSession(run.sessionId);
              broadcastRuntimeEvent({
                type: "run_status",
                sessionId: run.sessionId,
                runId,
                ...(sessEntry?.assignmentId !== undefined ? { assignmentId: sessEntry.assignmentId } : {}),
                data: paused,
              });
              sendJson(res, 200, { ok: true, data: paused });
              return;
            }
            const abortFn = activeRunAbort.get(runId);
            if (abortFn) {
              await abortFn();
            }
            const updated: AgentRunRecord =
              run.status === "running"
                ? { ...run, status: "aborted", finishedAt: new Date().toISOString() }
                : run;
            runs.set(runId, updated);
            activeRunAbort.delete(runId);
            const sessEntry = resolveManagedSession(run.sessionId);
            broadcastRuntimeEvent({
              type: "run_status",
              sessionId: run.sessionId,
              runId,
              ...(sessEntry?.assignmentId !== undefined ? { assignmentId: sessEntry.assignmentId } : {}),
              data: updated,
            });
            sendJson(res, 200, { ok: true, data: updated });
            return;
          }
        }
      } catch (err: unknown) {
        sendJson(res, 500, {
          ok: false,
          error: {
            tag: "StorageError",
            reason: err instanceof Error ? err.message : String(err),
          },
        });
      }
    })();
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(options.port ?? 0, "127.0.0.1", () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });

  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;

  return {
    port,
    baseUrl: `http://127.0.0.1:${port}`,
    token,
    close: closeAll,
  };
}
