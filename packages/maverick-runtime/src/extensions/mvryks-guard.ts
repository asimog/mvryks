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

const MCP_TOOL_CAPABILITIES: Readonly<Record<string, string>> = {
  workspace_status: "workspace.status",
  client_list: "client.list",
  client_create: "client.create",
  matter_list: "matter.list",
  matter_open: "matter.open",
  matter_get_context: "matter.context",
  matter_resolve_context: "matter.resolveContext",
  matter_summarize: "matter.summarize",
  note_add: "note.add",
  note_list: "note.list",
  task_assign: "task.assign",
  task_update_status: "task.status",
  task_reschedule: "task.reschedule",
  task_list: "task.list",
  hearing_upsert: "hearing.upsert",
  hearing_list: "hearing.list",
  calendar_upcoming: "calendar.upcoming",
  document_register: "document.register",
  document_list: "document.list",
  document_history: "document.history",
  document_sync: "document.sync",
  document_save_bytes: "document.saveBytes",
  document_export_pdf_job: "document.exportPdf",
  matter_list_assigned_files: "matter.list_assigned_files",
  matter_read_evidence: "matter.read_evidence",
  matter_read_document: "matter.read_document",
  matter_extract_text: "matter.extract_text",
  matter_create_draft: "matter.create_draft",
  matter_edit_own_draft: "matter.edit_own_draft",
  matter_propose_document_change: "matter.propose_document_change",
  matter_submit_for_approval: "matter.submit_for_approval",
  approval_request: "approval.request",
  approval_list: "approval.list",
  approval_decide: "approval.decide",
  capability_execute: "capabilities.list",
};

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
