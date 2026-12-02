/**
 * Inline extension enforcing mvryks policy & non-bypass boundaries at Pi's `tool_call`
 * hook, preventing raw filesystem/shell bypasses, untrusted context spoofing, and
 * calls outside the authoritative assignment/loadout allowlist.
 *
 * Imports rule sets from `../generated/policy-rules.generated.js` (generated from
 * `src/domain/policyRules.ts`) so server and runtime never drift.
 */

import type { ExtensionFactory } from "maverick";
import { MCP_TOOL_CAPABILITIES } from "../generated/mcp-tools.generated.js";
import {
  ALWAYS_DENIED_FOR_AGENTS,
  BLOCKED_BYPASS_TOOLS,
  CREATOR_ALLOWED_DEV_TOOLS,
} from "../generated/policy-rules.generated.js";

const BLOCKED_BYPASS_TOOL_SET = new Set<string>(BLOCKED_BYPASS_TOOLS);
const CREATOR_ALLOWED_DEV_TOOL_SET = new Set<string>(CREATOR_ALLOWED_DEV_TOOLS);
const ALWAYS_DENIED_FOR_AGENTS_SET = new Set<string>(ALWAYS_DENIED_FOR_AGENTS);

export const isCapabilityAllowed = (allowed: ReadonlyArray<string>, capability: string): boolean => {
  if (ALWAYS_DENIED_FOR_AGENTS_SET.has(capability)) {
    return false;
  }
  return allowed.some(
    (pattern) =>
      pattern === "*" ||
      pattern === capability ||
      (pattern.endsWith("*") && capability.startsWith(pattern.slice(0, -1))) ||
      (pattern.endsWith(".") && capability.startsWith(pattern)),
  );
};

export interface MvryksGuardOptions {
  readonly profileId?: string | undefined;
  readonly assignmentId?: string | undefined;
  readonly allowedCapabilities?: ReadonlyArray<string> | undefined;
  readonly getAllowedCapabilities?: (() => ReadonlyArray<string> | undefined) | undefined;
  readonly getActiveCapabilities?: (() => ReadonlyArray<string> | undefined) | undefined;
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

      if (BLOCKED_BYPASS_TOOL_SET.has(event.toolName)) {
        if (profileId === "maverick-creator" && CREATOR_ALLOWED_DEV_TOOL_SET.has(event.toolName)) {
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
      const active = options.getActiveCapabilities?.();
      const enforceCapability = (cap: string) => {
        if (!cap || ALWAYS_DENIED_FOR_AGENTS_SET.has(cap)) {
          return {
            block: true as const,
            reason: `Capability "${cap || "(unknown)"}" is denied for agent assignment ${options.assignmentId ?? "(unscoped)"} (${profileId}).`,
          };
        }
        if (allowed !== undefined && !isCapabilityAllowed(allowed, cap)) {
          return {
            block: true as const,
            reason: `Capability "${cap}" is not permitted for assignment ${options.assignmentId ?? "(unscoped)"} (${profileId}).`,
          };
        }
        if (
          active !== undefined &&
          !cap.startsWith("capabilities.") &&
          !isCapabilityAllowed(active, cap)
        ) {
          return {
            block: true as const,
            reason: `Capability "${cap}" is outside the active tool loadout for this turn; call mvryks_expand_tools first if permitted.`,
          };
        }
        return undefined;
      };

      if (event.toolName === "mvryks_capability") {
        const inputObj =
          event.input && typeof event.input === "object" && !Array.isArray(event.input)
            ? (event.input as Record<string, unknown>)
            : null;
        const cap = typeof inputObj?.capability === "string" ? inputObj.capability.trim() : "";
        const denied = enforceCapability(cap);
        if (denied) return denied;
      } else if (event.toolName.startsWith("mcp__mvryks__")) {
        const suffix = event.toolName.slice("mcp__mvryks__".length);
        if (suffix === "capability_execute") {
          const inputObj =
            event.input && typeof event.input === "object" && !Array.isArray(event.input)
              ? (event.input as Record<string, unknown>)
              : null;
          const innerCap = typeof inputObj?.capability === "string" ? inputObj.capability.trim() : "";
          const denied = enforceCapability(innerCap);
          if (denied) return denied;
        } else {
          const cap = MCP_TOOL_CAPABILITIES[suffix] ?? suffix.replaceAll("_", ".");
          const denied = enforceCapability(cap);
          if (denied) return denied;
        }
      }

      return;
    });
  };
}
