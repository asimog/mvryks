/**
 * Maps Pi `AgentSessionEvent`s to the AG-UI event vocabulary consumed by the desktop renderer.
 *
 * The adapter is deliberately defensive: Pi events are a trust boundary, so unrecognised shapes
 * are ignored instead of throwing into the streaming loop.
 */

export type AguiEvent =
  | { readonly type: "RUN_STARTED"; readonly runId?: string; readonly assignmentId?: string }
  | {
      readonly type: "TEXT_MESSAGE_CONTENT"
      readonly delta: string
      readonly messageId?: string
      readonly assignmentId?: string
    }
  | {
      readonly type: "TOOL_CALL_START"
      readonly toolCallId: string
      readonly toolName: string
      readonly assignmentId?: string
    }
  | {
      readonly type: "TOOL_CALL_RESULT"
      readonly toolCallId: string
      readonly toolName: string
      readonly isError: boolean
      readonly assignmentId?: string
    }
  | { readonly type: "RUN_FINISHED"; readonly reason?: string; readonly assignmentId?: string }
  | { readonly type: "RUN_ERROR"; readonly message: string; readonly assignmentId?: string }

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

export function toAguiEvents(event: unknown): ReadonlyArray<AguiEvent> {
  const root = record(event)
  if (!root || typeof root.type !== "string") return []

  const assignmentId = typeof root.assignmentId === "string" ? root.assignmentId : undefined
  const item = root.type === "agent_session_event" ? record(root.data) : root
  if (!item || typeof item.type !== "string") return []

  const withAssignment = (evt: AguiEvent): AguiEvent =>
    assignmentId !== undefined ? { ...evt, assignmentId } : evt

  switch (item.type) {
    case "agent_start":
      return [withAssignment({ type: "RUN_STARTED" })]
    case "agent_end":
      return [withAssignment({ type: "RUN_FINISHED", reason: typeof item.reason === "string" ? item.reason : "stop" })]
    case "message_update": {
      const assistantMessageEvent = record(item.assistantMessageEvent)
      if (assistantMessageEvent) {
        if (
          assistantMessageEvent.type === "text_delta" &&
          typeof assistantMessageEvent.delta === "string" &&
          assistantMessageEvent.delta.length > 0
        ) {
          return [withAssignment({ type: "TEXT_MESSAGE_CONTENT", delta: assistantMessageEvent.delta })]
        }
        return []
      }
      if (typeof item.delta === "string" && item.delta.length > 0) {
        return [withAssignment({ type: "TEXT_MESSAGE_CONTENT", delta: item.delta })]
      }
      return []
    }
    case "tool_execution_start": {
      if (typeof item.toolCallId !== "string" || typeof item.toolName !== "string") return []
      return [withAssignment({ type: "TOOL_CALL_START", toolCallId: item.toolCallId, toolName: item.toolName })]
    }
    case "tool_execution_end": {
      if (typeof item.toolCallId !== "string" || typeof item.toolName !== "string") return []
      return [
        withAssignment({
          type: "TOOL_CALL_RESULT",
          toolCallId: item.toolCallId,
          toolName: item.toolName,
          isError: item.isError === true
        })
      ]
    }
    case "error":
      return [
        withAssignment({
          type: "RUN_ERROR",
          message: typeof item.message === "string" ? item.message : "Agent error"
        })
      ]
    default:
      return []
  }
}
