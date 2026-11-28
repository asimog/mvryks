import type { ExtensionAPI } from "../../packages/maverick/src/core/extensions/types.ts";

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
 * Prevents Maverick from bypassing mvryks legal workspace permissions via raw shell/filesystem tools.
 */
export default function mvryksGuardExtension(pi: ExtensionAPI): void {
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
}
