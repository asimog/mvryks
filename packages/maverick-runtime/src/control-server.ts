/**
 * Maverick Runtime Control HTTP + SSE Server (Stage 6A).
 *
 * Separate TypeScript process built on Node `http` and the Pi SDK.
 * Bound to 127.0.0.1 with bearer token authentication so `mvryks`
 * (`MaverickSupervisor`) owns its lifecycle and communicates strictly
 * over the typed runtime control contract.
 */

import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import * as http from "node:http";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { type AgentSessionEvent, type RpcSessionState, SessionManager } from "maverick";
import {
  createMaverickSessionHost,
  type AssembledAgentContext,
  type MaverickSessionHost,
  resolveDefaultAgentDir,
} from "./sdk-host.js";

export type AgentRunStatusValue = "running" | "completed" | "aborted" | "failed";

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
  readonly dbPath: string;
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
  readonly mcpServerEntrypoint?: string | undefined;
  readonly mcpServerUrl?: string | undefined;
  readonly mcpServerHeaders?: Record<string, string> | undefined;
  readonly assembledContext?: unknown;
  readonly allowedCapabilities?: ReadonlyArray<string> | undefined;
  readonly sdkDocsDir?: string | undefined;
}

export interface MaverickControlServerOptions {
  readonly port?: number | undefined;
  readonly token?: string | undefined;
  readonly agentDir?: string | undefined;
  readonly mcpServerEntrypoint?: string | undefined;
}

export interface MaverickControlServerHandle {
  readonly port: number;
  readonly baseUrl: string;
  readonly token: string;
  readonly close: () => Promise<void>;
}

interface ManagedSessionEntry {
  readonly host: MaverickSessionHost;
  readonly unsub: () => void;
}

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
  const allowedAgentRoots = new Set<string>([defaultAgentDir]);
  const allowedCwdRoots = new Set<string>();
  const startedAt = new Date().toISOString();

  const isAllowedUnder = (roots: ReadonlySet<string>, candidate: string): boolean => {
    for (const root of roots) {
      if (isPathContained(root, candidate)) return true;
    }
    return false;
  };

  const sessions = new Map<string, ManagedSessionEntry>();
  let primarySessionId: string | null = null;
  const runs = new Map<string, AgentRunRecord>();
  const activeRunAbort = new Map<string, () => Promise<void>>();
  const sseClients = new Set<http.ServerResponse>();

  const broadcastEvent = (payload: {
    readonly type: string;
    readonly sessionId?: string | undefined;
    readonly runId?: string | undefined;
    readonly data: unknown;
  }): void => {
    const line = `data: ${JSON.stringify({
      ...payload,
      timestamp: new Date().toISOString(),
    })}\n\n`;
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

      if (method === "GET" && pathname === "/health") {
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

      try {
        if (method === "POST" && pathname === "/shutdown") {
          sendJson(res, 200, { ok: true, shuttingDown: true });
          setTimeout(() => {
            void closeAll();
          }, 15);
          return;
        }

        if (method === "GET" && pathname === "/events") {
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

        if (method === "GET" && pathname === "/sessions") {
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
            active: true,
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

        if (method === "POST" && pathname === "/sessions") {
          const body = await readJsonBody(req);
          const actorHandle = typeof body.actorHandle === "string" ? body.actorHandle.trim() : "";
          const dbPath = typeof body.dbPath === "string" ? body.dbPath.trim() : "";
          const workspaceCwd = typeof body.workspaceCwd === "string" ? body.workspaceCwd.trim() : "";
          if (!actorHandle || !dbPath || !workspaceCwd) {
            sendJson(res, 400, {
              ok: false,
              error: {
                tag: "ValidationFailed",
                reason: "actorHandle, dbPath, and workspaceCwd are required",
              },
            });
            return;
          }

          const actorRole = body.actorRole === "staff" ? "staff" : "owner";
          const matterId = typeof body.matterId === "string" ? body.matterId : undefined;
          const assignmentId = typeof body.assignmentId === "string" ? body.assignmentId : undefined;
          const workerId = typeof body.workerId === "string" ? body.workerId : undefined;
          const profileId = typeof body.profileId === "string" ? body.profileId : undefined;
          const agentDir = typeof body.agentDir === "string" ? body.agentDir : defaultAgentDir;
          if (options.agentDir && !isPathContained(defaultAgentDir, agentDir)) {
            sendJson(res, 403, {
              ok: false,
              error: { tag: "Unauthorized", reason: "agentDir escapes configured worker agentDir" },
            });
            return;
          }
          allowedAgentRoots.add(resolve(agentDir));
          allowedCwdRoots.add(resolve(workspaceCwd));
          const sharedAgentDir = typeof body.sharedAgentDir === "string" ? body.sharedAgentDir : undefined;
          const sessionId = typeof body.sessionId === "string" ? body.sessionId : undefined;
          const noExtensions = typeof body.noExtensions === "boolean" ? body.noExtensions : false;
          const noSession = typeof body.noSession === "boolean" ? body.noSession : false;
          const mcpExposure =
            body.mcpExposure === "direct" ||
            body.mcpExposure === "deferred" ||
            body.mcpExposure === "codemode"
              ? body.mcpExposure
              : "codemode";
          const mcpServerUrl = typeof body.mcpServerUrl === "string" ? body.mcpServerUrl : undefined;
          const mcpServerHeaders =
            typeof body.mcpServerHeaders === "object" &&
            body.mcpServerHeaders !== null &&
            !Array.isArray(body.mcpServerHeaders)
              ? (body.mcpServerHeaders as Record<string, string>)
              : undefined;
          const assembledContext =
            typeof body.assembledContext === "object" && body.assembledContext !== null
              ? (body.assembledContext as AssembledAgentContext)
              : undefined;
          const allowedCapabilities = Array.isArray(body.allowedCapabilities)
            ? body.allowedCapabilities.filter((c): c is string => typeof c === "string")
            : undefined;
          const sdkDocsDir =
            typeof body.sdkDocsDir === "string" && body.sdkDocsDir.trim().length > 0
              ? body.sdkDocsDir
              : undefined;

          if (body.replacePrimary === true && primarySessionId) {
            await disposeManagedSession(primarySessionId);
          }

          const host = await createMaverickSessionHost({
            actorHandle,
            actorRole,
            dbPath,
            workspaceCwd,
            matterId,
            assignmentId,
            workerId,
            profileId,
            agentDir,
            sharedAgentDir,
            sessionId,
            noExtensions,
            noSession,
            mcpExposure,
            mcpServerEntrypoint: options.mcpServerEntrypoint,
            mcpServerUrl,
            mcpServerHeaders,
            assembledContext,
            allowedCapabilities,
            sdkDocsDir,
          });

          const sid = host.session.sessionId;
          const unsub = host.subscribe((event: AgentSessionEvent) => {
            broadcastEvent({
              type: "agent_session_event",
              sessionId: host.session.sessionId,
              data: event,
            });
          });
          sessions.set(sid, { host, unsub });
          primarySessionId = sid;

          const state: RpcSessionState = host.getSessionState();
          sendJson(res, 200, {
            ok: true,
            data: {
              sessionId: sid,
              state,
              loadedExtensions: host.getLoadedExtensionNames(),
              activeTools: host.getActiveToolNames(),
            },
          });
          return;
        }

        const sessionMatch = /^\/sessions\/([^/]+)(?:\/(fork|runs|steer|follow-up|abort|new-session|context))?$/.exec(
          pathname,
        );
        if (sessionMatch) {
          const targetId = decodeURIComponent(sessionMatch[1]!);
          const action = sessionMatch[2];

          if (!action && method === "GET") {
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

          if (!action && method === "DELETE") {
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

          if (action === "context" && method === "POST") {
            const entry = resolveManagedSession(targetId);
            if (!entry) {
              sendJson(res, 404, {
                ok: false,
                error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
              });
              return;
            }
            const body = await readJsonBody(req);
            const assembledContext =
              typeof body.assembledContext === "object" && body.assembledContext !== null
                ? (body.assembledContext as AssembledAgentContext)
                : undefined;
            entry.host.updateAssembledContext(assembledContext);
            sendJson(res, 200, { ok: true, data: { updated: true } });
            return;
          }

          const entry = resolveManagedSession(targetId);
          if (!entry) {
            sendJson(res, 404, {
              ok: false,
              error: { tag: "NotFound", reason: `Active session "${targetId}" not found` },
            });
            return;
          }

          if (action === "new-session" && method === "POST") {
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

          if (action === "fork" && method === "POST") {
            const body = await readJsonBody(req);
            const entryId = typeof body.entryId === "string" ? body.entryId : undefined;
            const oldKey = entry.host.session.sessionId;
            const forked = await entry.host.forkSession(entryId);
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

          if (action === "runs" && method === "POST") {
            const body = await readJsonBody(req);
            const promptText =
              typeof body.prompt === "string"
                ? body.prompt
                : typeof body.message === "string"
                  ? body.message
                  : "";
            if (!promptText.trim()) {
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
            broadcastEvent({
              type: "run_status",
              sessionId: sid,
              runId,
              data: initialRun,
            });

            const streamingBehavior =
              body.streamingBehavior === "steer" || body.streamingBehavior === "followUp"
                ? body.streamingBehavior
                : entry.host.session.isStreaming
                  ? "followUp"
                  : undefined;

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
                broadcastEvent({ type: "run_status", sessionId: sid, runId, data: done });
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
                broadcastEvent({ type: "run_status", sessionId: sid, runId, data: failed });
              });

            if (body.wait === true) {
              await runPromise;
              sendJson(res, 200, { ok: true, data: runs.get(runId) });
              return;
            }

            sendJson(res, 202, { ok: true, data: initialRun });
            return;
          }

          if (action === "steer" && method === "POST") {
            const body = await readJsonBody(req);
            const text = typeof body.message === "string" ? body.message : typeof body.text === "string" ? body.text : "";
            if (!text.trim()) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: "message is required" },
              });
              return;
            }
            const disposition = await entry.host.session.steer(text);
            sendJson(res, 200, { ok: true, data: { disposition } });
            return;
          }

          if (action === "follow-up" && method === "POST") {
            const body = await readJsonBody(req);
            const text = typeof body.message === "string" ? body.message : typeof body.text === "string" ? body.text : "";
            if (!text.trim()) {
              sendJson(res, 400, {
                ok: false,
                error: { tag: "ValidationFailed", reason: "message is required" },
              });
              return;
            }
            const disposition = await entry.host.session.followUp(text);
            sendJson(res, 200, { ok: true, data: { disposition } });
            return;
          }

          if (action === "abort" && method === "POST") {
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
                broadcastEvent({ type: "run_status", sessionId: sid, runId: rid, data: aborted });
              }
            }
            sendJson(res, 200, { ok: true, data: { aborted: true, sessionId: sid } });
            return;
          }
        }

        const runMatch = /^\/runs\/([^/]+)(?:\/(abort))?$/.exec(pathname);
        if (runMatch) {
          const runId = decodeURIComponent(runMatch[1]!);
          const action = runMatch[2];
          const run = runs.get(runId);
          if (!run) {
            sendJson(res, 404, {
              ok: false,
              error: { tag: "NotFound", reason: `Run "${runId}" not found` },
            });
            return;
          }
          if (!action && method === "GET") {
            sendJson(res, 200, { ok: true, data: run });
            return;
          }
          if (action === "abort" && method === "POST") {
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
            broadcastEvent({
              type: "run_status",
              sessionId: run.sessionId,
              runId,
              data: updated,
            });
            sendJson(res, 200, { ok: true, data: updated });
            return;
          }
        }

        sendJson(res, 404, {
          ok: false,
          error: { tag: "NotFound", reason: `Unknown route ${method} ${pathname}` },
        });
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
