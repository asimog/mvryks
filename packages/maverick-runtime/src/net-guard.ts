/**
 * Worker-side network socket guard loaded when MVRYKS_NETWORK_STRICT=1.
 *
 * Forces all non-loopback network traffic through the host's loopback egress
 * filter proxy (HTTP_PROXY/HTTPS_PROXY) and blocks direct outbound TCP sockets
 * to unapproved hosts/IPs.
 */
import * as net from "node:net";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost", "::ffff:127.0.0.1"]);

let installed = false;

function parseAllowedHosts(): Set<string> {
  const raw = process.env.MVRYKS_ALLOWED_EGRESS_HOSTS ?? "";
  const set = new Set<string>();
  for (const item of raw.split(",")) {
    const trimmed = item.trim().toLowerCase();
    if (trimmed) set.add(trimmed);
  }
  return set;
}

function parseLoopbackPorts(): Set<number> {
  const raw = process.env.MVRYKS_ALLOWED_LOOPBACK_PORTS ?? "";
  const set = new Set<number>();
  for (const item of raw.split(",")) {
    const parsed = Number(item.trim());
    if (Number.isInteger(parsed) && parsed > 0) set.add(parsed);
  }
  return set;
}

function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  return LOOPBACK_HOSTS.has(host.toLowerCase());
}

function extractTargetFromConnectArgs(args: unknown[]): { host?: string | undefined; port?: number | undefined } {
  if (args.length === 0) return {};
  const first = args[0];
  if (typeof first === "object" && first !== null) {
    const opts = first as { host?: string; port?: number; path?: string };
    if (typeof opts.path === "string") {
      // Allow Windows named pipes for IPC
      return { host: "127.0.0.1" };
    }
    return {
      host: typeof opts.host === "string" ? opts.host : "127.0.0.1",
      port: typeof opts.port === "number" ? opts.port : undefined,
    };
  }
  if (typeof first === "number") {
    const second = args[1];
    return {
      port: first,
      host: typeof second === "string" ? second : "127.0.0.1",
    };
  }
  if (typeof first === "string") {
    // Unix socket / named pipe path
    return { host: "127.0.0.1" };
  }
  return {};
}

export function installWorkerNetworkGuard(): void {
  if (installed || process.env.MVRYKS_NETWORK_STRICT !== "1") return;
  installed = true;

  const allowedHosts = parseAllowedHosts();
  const allowedLoopbackPorts = parseLoopbackPorts();
  const proto = net.Socket.prototype as unknown as {
    connect: (this: net.Socket, ...args: unknown[]) => net.Socket;
  };
  const originalConnect = Reflect.get(proto, "connect") as (
    this: net.Socket,
    ...args: unknown[]
  ) => net.Socket;

  proto.connect = function patchedConnect(
    this: net.Socket,
    ...args: unknown[]
  ): net.Socket {
    const { host, port } = extractTargetFromConnectArgs(args);
    const normalizedHost = host?.toLowerCase();
    const loopbackAllowed =
      isLoopbackHost(normalizedHost) &&
      (allowedLoopbackPorts.size === 0 || (port !== undefined && allowedLoopbackPorts.has(port)));
    const isAllowed =
      loopbackAllowed ||
      (normalizedHost !== undefined && allowedHosts.has(normalizedHost));

    if (!isAllowed) {
      const err = new Error(
        `[mvryks-net-guard] Outbound network connection to "${host ?? "unknown"}:${port ?? ""}" is blocked by worker network policy`,
      ) as NodeJS.ErrnoException;
      err.code = "EACCES";
      queueMicrotask(() => {
        this.destroy(err);
      });
      return this;
    }

    return originalConnect.apply(this, args);
  };
}

installWorkerNetworkGuard();
