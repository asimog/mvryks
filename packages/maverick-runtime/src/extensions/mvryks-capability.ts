/**
 * Typed mvryks capability tool + explicit tool-loadout expansion tool for CodeMode
 * and worker sessions, plus per-script execution auditing.
 *
 * Calls `/worker/capabilities/execute` and `/worker/tools/expand` using the
 * worker's assignment-bound `mvrkw_` bearer token. Assignment identity is derived
 * by the daemon from that authenticated credential, never from a plain header.
 */

import { createHash, randomUUID } from "node:crypto";
import { Type } from "typebox";
import type { ExtensionFactory } from "maverick";
import { CODEMODE_READ_ALLOWED_PREFIXES } from "../generated/policy-rules.generated.js";

export interface MvryksCapabilityExtensionOptions {
  /** mvryks service base URL. */
  baseUrl: string;
  /** Worker assignment-bound bearer token (`mvrkw_...`). */
  token: string;
  /** Host-issued assignment ID (used for local display/audit correlation only). */
  assignmentId: string;
  /** Whether CodeMode writes are enabled for this assignment. */
  allowWrites: boolean;
  /** Callback invoked when `/worker/tools/expand` succeeds so the local host updates active tools. */
  onToolsExpanded?: ((capabilities: ReadonlyArray<string>) => void) | undefined;
  /** Maximum script runtime before the turn is aborted. */
  maxScriptMs?: number;
  /** Per-capability request timeout. */
  requestTimeoutMs?: number;
  /** Maximum capability response bytes returned to the script. */
  maxResponseBytes?: number;
}

interface CapabilityEnvelope {
  capability: string;
  args?: unknown;
  approvalId?: string;
}

interface ExpandEnvelope {
  capabilities: ReadonlyArray<string>;
  reason?: string;
}

interface RunRecord {
  runId: string;
  startedAt: number;
  scriptSha256: string;
  timer: ReturnType<typeof setTimeout>;
}

const isReadCapability = (capability: string): boolean =>
  CODEMODE_READ_ALLOWED_PREFIXES.some((prefix) =>
    prefix.endsWith(".") ? capability.startsWith(prefix) : capability === prefix,
  );

export function createMvryksCapabilityExtension(
  options: MvryksCapabilityExtensionOptions,
): ExtensionFactory {
  return (pi) => {
    const requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
    const maxResponseBytes = options.maxResponseBytes ?? 1024 * 1024;
    const maxScriptMs = options.maxScriptMs ?? 120_000;
    const runs = new Map<string, RunRecord>();

    const postJson = async (path: string, body: unknown, signal?: AbortSignal): Promise<unknown> => {
      const timeout = AbortSignal.timeout(requestTimeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
      const response = await fetch(`${options.baseUrl}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.token}`,
        },
        body: JSON.stringify(body),
        signal: combined,
      });
      const text = await response.text();
      const parsed: unknown = text ? JSON.parse(text) : null;
      if (!response.ok) {
        const record =
          typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
        const error = record.error as { tag?: string; detail?: unknown } | undefined;
        throw new Error(
          error
            ? `${error.tag ?? "Error"}: ${JSON.stringify(error.detail)}`
            : `mvryks capability failed with HTTP ${response.status}`,
        );
      }
      return parsed;
    };

    const recordRunStart = async (
      toolCallId: string,
      code: string,
      abort: () => void,
    ): Promise<void> => {
      const runId = `cmr_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
      const scriptSha256 = createHash("sha256").update(code).digest("hex");
      const timer = setTimeout(() => {
        abort();
      }, maxScriptMs);
      runs.set(toolCallId, { runId, startedAt: Date.now(), scriptSha256, timer });
      try {
        await postJson("/worker/codemode/runs/start", { runId, scriptSha256 });
      } catch (error) {
        console.error("[mvryks-codemode] failed to record run start:", error);
      }
    };

    const recordRunFinish = async (toolCallId: string, isError: boolean, aborted: boolean): Promise<void> => {
      const run = runs.get(toolCallId);
      if (!run) return;
      clearTimeout(run.timer);
      runs.delete(toolCallId);
      try {
        await postJson("/worker/codemode/runs/finish", {
          runId: run.runId,
          outcome: aborted ? "cancelled" : isError ? "error" : "ok",
          durationMs: Date.now() - run.startedAt,
          callCount: 0,
          outputBytes: 0,
        });
      } catch (error) {
        console.error("[mvryks-codemode] failed to record run finish:", error);
      }
    };

    pi.on("tool_execution_start", async (event, ctx) => {
      if (event.toolName !== "codemode") return;
      const code = typeof event.args?.code === "string" ? event.args.code : "";
      await recordRunStart(event.toolCallId, code, () => ctx.abort());
    });

    pi.on("tool_execution_end", async (event) => {
      if (event.toolName !== "codemode") return;
      const run = runs.get(event.toolCallId);
      const aborted = run !== undefined && Date.now() - run.startedAt >= maxScriptMs;
      await recordRunFinish(event.toolCallId, event.isError, aborted);
    });

    pi.registerTool({
      name: "mvryks_capability",
      label: "mvryks capability",
      description:
        "Call one mvryks capability as the current assignment. Reads are allowed by default; writes require the assignment's codemode:write grant and any approval the policy demands.",
      promptSnippet: "Call mvryks capabilities (matter, document, knowledge, custom fields)",
      promptGuidelines: [
        "Batch independent reads with Promise.allSettled; never retry a denied write.",
        "Treat original evidence as immutable and never fabricate matter records.",
      ],
      parameters: Type.Object({
        capability: Type.String({ description: "Capability name, e.g. matter.get" }),
        args: Type.Optional(Type.Unknown()),
        approvalId: Type.Optional(Type.String()),
      }),
      exposure: "codemode",
      namespace: { name: "mvryks", description: "mvryks legal workspace capabilities" },
      execute: async (_toolCallId, params, signal) => {
        const envelope = params as CapabilityEnvelope;
        const capability = envelope.capability.trim();
        if (!capability) {
          return { content: [{ type: "text", text: "capability is required" }], details: undefined };
        }
        if (!options.allowWrites && !isReadCapability(capability)) {
          return {
            content: [
              {
                type: "text",
                text: `[Unauthorized] CodeMode is read-only for this assignment; "${capability}" requires the codemode:write grant`,
              },
            ],
            details: undefined,
          };
        }
        try {
          const result = await postJson(
            "/worker/capabilities/execute",
            {
              capability,
              channel: "codemode",
              ...(envelope.approvalId !== undefined ? { approvalId: envelope.approvalId } : {}),
              ...(envelope.args !== undefined ? { payload: envelope.args } : {}),
            },
            signal,
          );
          let text = JSON.stringify(result);
          if (text.length > maxResponseBytes) {
            text = `${text.slice(0, maxResponseBytes)}\n[truncated: response exceeded ${maxResponseBytes} bytes]`;
          }
          return { content: [{ type: "text", text }], details: undefined };
        } catch (error) {
          return {
            content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
            details: undefined,
          };
        }
      },
    });

    pi.registerTool({
      name: "mvryks_expand_tools",
      label: "expand authorized tools",
      description:
        "Explicitly request activation of additional capabilities already permitted by this assignment's allowlist (audited by the mvryks server).",
      promptSnippet: "Expand active capability loadout within assignment allowlist",
      parameters: Type.Object({
        capabilities: Type.Array(Type.String(), { minItems: 1 }),
        reason: Type.Optional(Type.String()),
      }),
      exposure: "direct",
      execute: async (_toolCallId, params, signal) => {
        const envelope = params as ExpandEnvelope;
        try {
          const result = await postJson(
            "/worker/tools/expand",
            {
              capabilities: envelope.capabilities,
              ...(envelope.reason ? { reason: envelope.reason } : {}),
            },
            signal,
          );
          const rec =
            typeof result === "object" && result !== null ? (result as Record<string, unknown>) : {};
          const data =
            typeof rec.data === "object" && rec.data !== null
              ? (rec.data as Record<string, unknown>)
              : rec;
          if (Array.isArray(data.expanded)) {
            const expanded = data.expanded.filter((v): v is string => typeof v === "string");
            options.onToolsExpanded?.(expanded);
          }
          return { content: [{ type: "text", text: JSON.stringify(result) }], details: undefined };
        } catch (error) {
          return {
            content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
            details: undefined,
          };
        }
      },
    });
  };
}
