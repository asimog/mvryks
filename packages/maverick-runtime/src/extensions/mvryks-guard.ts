/**
 * Inline extension enforcing mvryks policy & non-bypass boundaries at Pi's `tool_call`
 * hook, preventing raw filesystem/shell bypasses and untrusted context spoofing.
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

const CREATOR_ALLOWED_DEV_TOOLS = new Set([
  "bash",
  "powershell",
  "write",
  "edit",
  "read",
  "find",
  "grep",
  "ls",
]);

export interface MvryksGuardOptions {
  readonly profileId?: string | undefined;
  readonly assignmentId?: string | undefined;
}

/**
 * Creates an inline extension factory enforcing tool-level guardrails at `tool_call`.
 * In `maverick-creator` profile, dev tools remain confined to the OS-isolated
 * creator staging workspace; in all other profiles (`maverick-legal`, `maverick-admin`),
 * direct FS/shell tools are blocked so all legal/matter operations route through
 * policy-enforced `mvryks` MCP / FileBroker capabilities.
 */
export function createMvryksGuardExtension(options: MvryksGuardOptions = {}): ExtensionFactory {
  return (pi) => {
    pi.on("tool_call", (event) => {
      if (process.env.MVRYKS_GUARD === "off") return;

      const profileId = options.profileId ?? process.env.MAVERICK_PROFILE_ID ?? "maverick-legal";

      // Scripts must use the typed assignment-scoped capability client, not MCP tools, so the
      // CodeMode read-only gate and channel audit cannot be bypassed.
      if (event.parentToolCallId && event.toolName.startsWith("mcp__mvryks__")) {
        return {
          block: true,
          reason:
            "CodeMode scripts must call mvryks capabilities through `mvryks_capability`, not MCP tools.",
        };
      }

      if (BLOCKED_BYPASS_TOOLS.has(event.toolName)) {
        if (profileId === "maverick-creator" && CREATOR_ALLOWED_DEV_TOOLS.has(event.toolName)) {
          return;
        }
        return {
          block: true,
          reason: `Direct "${event.toolName}" access is disabled in ${profileId} workspaces. Use brokered mvryks MCP tools instead.`,
        };
      }

      // Never allow model-supplied TrustedAssignmentContext spoofing in tool parameters
      if (event.input && typeof event.input === "object" && !Array.isArray(event.input)) {
        const inputObj = event.input as Record<string, unknown>;
        if ("trustedAssignment" in inputObj || "policyBypass" in inputObj) {
          return {
            block: true,
            reason: "Model-supplied assignment authority or policy override fields are forbidden.",
          };
        }
      }

      return;
    });
  };
}
