import type { ExtensionAPI } from "../../packages/maverick/src/core/extensions/types.ts";

/**
 * Injects the active actor identity and optional active Matter ID into Maverick's system prompt
 * so natural-language references ("this Matter") resolve unambiguously through mvryks MCP tools.
 */
export default function mvryksContextExtension(pi: ExtensionAPI): void {
	pi.on("before_agent_start", (event) => {
		const actor = process.env.MVRYKS_ACTOR || "owner";
		const matterId = process.env.MVRYKS_MATTER_ID;
		const lines = [
			`## mvryks Workspace Context`,
			`- Initiating human actor: \`${actor}\` (Maverick inherits this user's permissions and never holds implicit owner authority).`,
			matterId
				? `- Active Matter context: \`${matterId}\`. Resolve "this Matter" to \`${matterId}\` using \`mvryks\` MCP tools.`
				: `- No active Matter selected; list authorized Matters with \`matter_list\` before assuming one.`,
			`- Never fabricate legal records or external orders; commit working records only through \`mvryks\` MCP tools.`,
		];

		return {
			systemPrompt: `${event.systemPrompt}\n\n${lines.join("\n")}`,
		};
	});
}
