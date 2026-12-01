/**
 * Inline extension enforcing mvryks policy & non-bypass boundaries at Pi's `tool_call`
 * hook, preventing raw filesystem/shell bypasses and untrusted context spoofing.
 */

import type { ExtensionFactory } from "maverick";
import { MCP_TOOL_CAPABILITIES } from "../generated/mcp-tools.generated.js";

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

const isCapabilityAllowed = (allowed: ReadonlyArray<string>, capability: string): boolean =>
  allowed.some(
    (pattern) =>
      pattern === "*" ||
      pattern === capability ||
      (pattern.endsWith("*") && capability.startsWith(pattern.slice(0, -1))) ||
      (pattern.endsWith(".") && capability.startsWith(pattern)),
  );

export interface MvryksGuardOptions {
  readonly profileId?: string | undefined;
  readonly assignmentId?: string | undefined;
  readonly allowedCapabilities?: ReadonlyArray<string> | undefined;
  readonly getAllowedCapabilities?: (() => ReadonlyArray<string> | undefined) | undefined;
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

      const allowed = options.getAllowedCapabilities?.() ?? options.allowedCapabilities;
      if (allowed !== undefined) {
        if (event.toolName === "mvryks_capability") {
          const inputObj =
            event.input && typeof event.input === "object" && !Array.isArray(event.input)
              ? (event.input as Record<string, unknown>)
              : null;
          const cap = typeof inputObj?.capability === "string" ? inputObj.capability.trim() : "";
          if (!cap || !isCapabilityAllowed(allowed, cap)) {
            return {
              block: true,
              reason: `Capability "${cap || "(unknown)"}" is not permitted for assignment ${options.assignmentId ?? "(unscoped)"} (${profileId}).`,
            };
          }
        } else if (event.toolName.startsWith("mcp__mvryks__")) {
          const suffix = event.toolName.slice("mcp__mvryks__".length);
          if (suffix === "capability_execute") {
            const inputObj =
              event.input && typeof event.input === "object" && !Array.isArray(event.input)
                ? (event.input as Record<string, unknown>)
                : null;
            const innerCap = typeof inputObj?.capability === "string" ? inputObj.capability.trim() : "";
            if (!innerCap || !isCapabilityAllowed(allowed, innerCap)) {
              return {
                block: true,
                reason: `Capability "${innerCap || "(unknown)"}" is not permitted for assignment ${options.assignmentId ?? "(unscoped)"} (${profileId}).`,
              };
            }
          } else {
            const cap = MCP_TOOL_CAPABILITIES[suffix] ?? suffix.replaceAll("_", ".");
            if (!isCapabilityAllowed(allowed, cap)) {
              return {
                block: true,
                reason: `Capability "${cap}" is not permitted for assignment ${options.assignmentId ?? "(unscoped)"} (${profileId}).`,
              };
            }
          }
        }
      }

      return;
    });
  };
}
