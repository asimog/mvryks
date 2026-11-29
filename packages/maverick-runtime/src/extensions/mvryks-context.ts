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
}

/**
 * Creates an inline extension factory that injects mvryks workspace context
 * into the agent's system prompt at `before_agent_start`.
 */
export function createMvryksContextExtension(
  getContext: () => MvryksContextProvider,
): ExtensionFactory {
  return (pi) => {
    pi.on("before_agent_start", (event) => {
      const ctx = getContext();
      const lines = [
        `## mvryks Workspace Context`,
        `- Initiating human actor: \`${ctx.actorHandle}\` (role: \`${ctx.actorRole}\`). Maverick inherits this user's permissions and never holds implicit owner authority.`,
        ctx.matterId
          ? `- Active Matter context: \`${ctx.matterId}\`. Resolve "this Matter" to \`${ctx.matterId}\` using \`mvryks\` MCP tools.`
          : `- No active Matter selected; list authorized Matters with \`matter_list\` before assuming one.`,
        `- Never fabricate legal records or external orders; commit working records only through \`mvryks\` MCP tools.`,
      ];

      return {
        systemPrompt: `${event.systemPrompt}\n\n${lines.join("\n")}`,
      };
    });
  };
}
