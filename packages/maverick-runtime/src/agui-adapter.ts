/**
 * Maps Pi `AgentSessionEvent`s to the AG-UI event vocabulary consumed by the desktop renderer.
 *
 * The adapter is deliberately defensive: Pi events are a trust boundary, so unrecognised shapes
 * are ignored instead of throwing into the streaming loop.
 */

export type AguiEvent =
  | { readonly type: "RUN_STARTED"; readonly runId?: string }
  | { readonly type: "TEXT_MESSAGE_CONTENT"; readonly delta: string; readonly messageId?: string }
  | { readonly type: "TOOL_CALL_START"; readonly toolCallId: string; readonly toolName: string }
  | {
      readonly type: "TOOL_CALL_RESULT"
      readonly toolCallId: string
      readonly toolName: string
      readonly isError: boolean
    }
  | { readonly type: "RUN_FINISHED"; readonly reason?: string }
  | { readonly type: "RUN_ERROR"; readonly message: string }

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

const textOf = (value: unknown): string | null => {
  if (typeof value === "string") return value
  if (Array.isArray(value)) {
    const parts = value
      .map((part) => {
        const item = record(part)
        return item && item.type === "text" && typeof item.text === "string" ? item.text : null
      })
      .filter((part): part is string => part !== null)
    return parts.length > 0 ? parts.join("") : null
  }
  return null
}

export function toAguiEvents(event: unknown): ReadonlyArray<AguiEvent> {
  const item = record(event)
  if (!item || typeof item.type !== "string") return []

  switch (item.type) {
    case "agent_start":
      return [{ type: "RUN_STARTED" }]
    case "agent_end":
      return [{ type: "RUN_FINISHED", reason: typeof item.reason === "string" ? item.reason : "stop" }]
    case "message_update": {
      const text = textOf(item.delta) ?? textOf(item.message) ?? textOf(item.content)
      return text ? [{ type: "TEXT_MESSAGE_CONTENT", delta: text }] : []
    }
    case "tool_execution_start": {
      if (typeof item.toolCallId !== "string" || typeof item.toolName !== "string") return []
      return [{ type: "TOOL_CALL_START", toolCallId: item.toolCallId, toolName: item.toolName }]
    }
    case "tool_execution_end": {
      if (typeof item.toolCallId !== "string" || typeof item.toolName !== "string") return []
      return [
        {
          type: "TOOL_CALL_RESULT",
          toolCallId: item.toolCallId,
          toolName: item.toolName,
          isError: item.isError === true
        }
      ]
    }
    case "error":
      return [{ type: "RUN_ERROR", message: typeof item.message === "string" ? item.message : "Agent error" }]
    default:
      return []
  }
}
