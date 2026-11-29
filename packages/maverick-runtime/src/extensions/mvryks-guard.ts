/**
 * Inline extension that blocks raw filesystem/shell tool calls,
 * preventing Maverick from bypassing mvryks legal workspace permissions.
 *
 * This is a factory-based version of `.maverick/extensions/mvryks-guard.ts`
 * so it works both in source and packaged installs without repo-relative imports.
 */

import type { ExtensionFactory } from "maverick";

const BLOCKED_BYPASS_TOOLS = new Set([
  "bash",
  "powershell",
  "write",
  "edit",
  "read",
  "find",
  "grep",
  "ls",
]);

/**
 * Creates an inline extension factory that blocks direct filesystem/shell tool
 * calls at the `tool_call` event. Can be disabled at runtime via
 * `MVRYKS_GUARD=off` environment variable.
 */
export function createMvryksGuardExtension(): ExtensionFactory {
  return (pi) => {
    pi.on("tool_call", (event) => {
      if (process.env.MVRYKS_GUARD === "off") return;
      if (BLOCKED_BYPASS_TOOLS.has(event.toolName)) {
        return {
          block: true,
          reason: `Direct "${event.toolName}" access is disabled in mvryks legal workspaces. Use mvryks_* MCP tools instead.`,
        };
      }
      return;
    });
  };
}
