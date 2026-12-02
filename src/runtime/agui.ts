/**
 * Pure typed mapper from `RuntimeEvent` to AG-UI 1.0 events (`AguiEvent`).
 * No imports from `maverick` or `@mvryks/maverick-runtime`, and zero untyped casts.
 */
import type { AguiEvent, RuntimeEvent } from "./contract.ts"

export function runtimeEventToAguiEvents(event: RuntimeEvent): ReadonlyArray<AguiEvent> {
  const assignment = event.assignmentId !== undefined ? { assignmentId: event.assignmentId } : {}

  switch (event.type) {
    case "run_started":
      return [
        {
          type: "RUN_STARTED",
          ...(event.runId !== undefined ? { runId: event.runId } : {}),
          ...assignment
        }
      ]
    case "text_delta":
      if (event.delta.length === 0) return []
      return [
        {
          type: "TEXT_MESSAGE_CONTENT",
          delta: event.delta,
          ...(event.messageId !== undefined ? { messageId: event.messageId } : {}),
          ...assignment
        }
      ]
    case "tool_call_start":
      return [
        {
          type: "TOOL_CALL_START",
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          ...assignment
        }
      ]
    case "tool_call_result":
      return [
        {
          type: "TOOL_CALL_RESULT",
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          isError: event.isError,
          ...assignment
        }
      ]
    case "approval_required":
      return [
        {
          type: "INTERRUPT",
          interruptId: event.interruptId,
          reason: event.reason ?? `Approval required for ${event.capability} (${event.action})`,
          capability: event.capability,
          action: event.action,
          subjectKind: event.subjectKind,
          subjectId: event.subjectId,
          ...(event.approvalId !== undefined ? { approvalId: event.approvalId } : {}),
          ...(event.runId !== undefined ? { runId: event.runId } : {}),
          ...assignment
        }
      ]
    case "run_resumed":
      return [
        {
          type: "RUN_RESUMED",
          ...(event.interruptId !== undefined ? { interruptId: event.interruptId } : {}),
          approvalId: event.approvalId,
          decision: event.decision,
          ...(event.runId !== undefined ? { runId: event.runId } : {}),
          ...assignment
        }
      ]
    case "run_finished":
      return [
        {
          type: "RUN_FINISHED",
          ...(event.reason !== undefined ? { reason: event.reason } : {}),
          ...assignment
        }
      ]
    case "run_error":
      return [
        {
          type: "RUN_ERROR",
          message: event.message,
          ...assignment
        }
      ]
    case "run_status":
      if (event.data.status === "failed") {
        return [
          {
            type: "RUN_ERROR",
            message: event.data.error ?? "Agent run failed",
            ...assignment
          }
        ]
      }
      if (event.data.status === "aborted") {
        return [
          {
            type: "RUN_FINISHED",
            reason: "aborted",
            ...assignment
          }
        ]
      }
      return []
  }
}
