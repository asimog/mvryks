#!/usr/bin/env node
/**
 * Entrypoint for the separate Maverick runtime process.
 *
 * Prints a single JSON handshake line to stdout once listening:
 *   {"type":"maverick_control_ready","port":12345,"baseUrl":"http://127.0.0.1:12345","pid":...}
 * so `mvryks` (`MaverickSupervisor`) can connect using the bearer token supplied
 * via `MAVERICK_CONTROL_TOKEN`.
 */

import "./net-guard.js";
import { startMaverickControlServer } from "./control-server.js";

const parsedPort = process.env.MAVERICK_CONTROL_PORT
  ? Number(process.env.MAVERICK_CONTROL_PORT)
  : 0;

const handle = await startMaverickControlServer({
  port: Number.isFinite(parsedPort) ? parsedPort : 0,
  token: process.env.MAVERICK_CONTROL_TOKEN,
  agentDir: process.env.MAVERICK_CODING_AGENT_DIR,
  sharedAgentDir: process.env.MAVERICK_SHARED_AGENT_DIR,
  allowCredentialWrite: process.env.MAVERICK_ALLOW_CREDENTIAL_WRITE === "1",
});

process.stdout.write(
  `${JSON.stringify({
    type: "maverick_control_ready",
    pid: process.pid,
    port: handle.port,
    baseUrl: handle.baseUrl,
  })}\n`,
);

let exiting = false;
const shutdown = async () => {
  if (exiting) return;
  exiting = true;
  await handle.close();
  process.exit(0);
};

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});
