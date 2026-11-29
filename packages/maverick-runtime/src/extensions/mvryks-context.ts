/**
 * Inline extension that injects actor identity, role, active Matter ID,
 * and legal non-fabrication boundary into Maverick's system prompt.
 *
 * This is a factory-based version of `.maverick/extensions/mvryks-context.ts`
 * so it works both in source and packaged installs without repo-relative imports.
 */

import type { ExtensionFactory } from "maverick";

export interface MvryksContextProvider {
  actorHandle: string;
  actorRole: "owner" | "staff";
  matterId?: string | undefined;
  profileId?: string | undefined;
  assignmentId?: string | undefined;
}

/**
 * Creates an inline extension factory that injects a minimal core mvryks context
 * into the agent's system prompt at `before_agent_start` (progressive disclosure).
 */
export function createMvryksContextExtension(
  getContext: () => MvryksContextProvider,
): ExtensionFactory {
  return (pi) => {
    pi.on("before_agent_start", (event) => {
      const ctx = getContext();
      const profile = ctx.profileId ?? "maverick-legal";
      const lines = [
        `## mvryks Core Workspace Context`,
        `- Actor: \`${ctx.actorHandle}\` (\`${ctx.actorRole}\`), profile: \`${profile}\`${ctx.assignmentId ? `, assignment: \`${ctx.assignmentId}\`` : ""}.`,
        ctx.matterId
          ? `- Active Matter: \`${ctx.matterId}\`. Call \`matter_resolve_context\` first; if governing law is missing or conflicting, ask the lawyer instead of guessing.`
          : `- Progressive disclosure: use \`tool_search\` and on-demand skills only when needed; do not load unrelated jurisdiction tools.`,
        `- Never fabricate legal records or mutate protected evidence; broker writes through \`mvryks\` MCP tools.`,
      ];

      return {
        systemPrompt: `${event.systemPrompt}\n\n${lines.join("\n")}`,
      };
    });
  };
}
