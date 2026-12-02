/**
 * @mvryks/maverick-runtime — In-process Pi SDK host and runtime control server
 * for the mvryks legal workspace.
 *
 * Embeds the Pi SDK (maverick 1.7.0) directly, loading codemode, tool_search,
 * mcp, mvryks-context, and mvryks-guard extensions plus bundled legal skills,
 * without spawning a Pi CLI subprocess.
 */

export {
  createMaverickSessionHost,
  resolveDefaultAgentDir,
  type AssembledAgentContext,
  type MaverickSessionHost,
  type MaverickSessionHostOptions,
} from "./sdk-host.js";

export {
  startMaverickControlServer,
  type AgentRunRecord,
  type AgentRunStatusValue,
  type CreateSessionRequest,
  type MaverickControlServerHandle,
  type MaverickControlServerOptions,
} from "./control-server.js";

export { resolveBundledSkillsDir } from "./resources.js";

export {
  createMvryksContextExtension,
  type MvryksContextProvider,
} from "./extensions/mvryks-context.js";

export { createMvryksGuardExtension, isCapabilityAllowed } from "./extensions/mvryks-guard.js";

export {
  runtimeEventToAgui,
  toAguiEvents,
  toRuntimeEvents,
  type AguiEvent,
  type RuntimeEvent,
} from "./agui-adapter.js";
