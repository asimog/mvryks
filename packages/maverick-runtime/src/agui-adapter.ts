/**
 * Typed runtime event and AG-UI event mappers.
 *
 * Pi `AgentSessionEvent`s are mapped strictly to minimal `RuntimeEvent`s:
 * `message_update` maps `assistantMessageEvent.delta` only when
 * `assistantMessageEvent.type === "text_delta"`, never forwarding cumulative
 * `partial`/`message` payloads or double-forwarding `message_end`.
 */

export type RuntimeEvent =
  | {
      readonly type: "run_started"
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }
  | {
      readonly type: "text_delta"
      readonly delta: string
      readonly messageId?: string
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }
  | {
      readonly type: "tool_call_start"
      readonly toolCallId: string
      readonly toolName: string
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }
  | {
      readonly type: "tool_call_result"
      readonly toolCallId: string
      readonly toolName: string
      readonly isError: boolean
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }
  | {
      readonly type: "run_finished"
      readonly reason?: string
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }
  | {
      readonly type: "run_error"
      readonly message: string
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }
  | {
      readonly type: "run_status"
      readonly sessionId: string
      readonly runId: string
      readonly assignmentId?: string
      readonly timestamp?: string
      readonly data: {
        readonly runId: string
        readonly sessionId: string
        readonly status: "running" | "paused" | "completed" | "aborted" | "failed"
        readonly prompt: string
        readonly error: string | null
        readonly startedAt: string
        readonly finishedAt: string | null
      }
    }
  | {
      readonly type: "approval_required"
      readonly interruptId: string
      readonly capability: string
      readonly action: string
      readonly subjectKind: string
      readonly subjectId: string
      readonly reason?: string
      readonly approvalId?: string
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }
  | {
      readonly type: "run_resumed"
      readonly interruptId?: string
      readonly approvalId: string
      readonly decision: string
      readonly sessionId?: string
      readonly runId?: string
      readonly assignmentId?: string
      readonly timestamp?: string
    }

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
  | {
      readonly type: "INTERRUPT"
      readonly interruptId: string
      readonly reason: string
      readonly capability?: string
      readonly action?: string
      readonly subjectKind?: string
      readonly subjectId?: string
      readonly approvalId?: string
      readonly assignmentId?: string
      readonly runId?: string
    }
  | {
      readonly type: "RUN_RESUMED"
      readonly interruptId?: string
      readonly approvalId: string
      readonly decision: string
      readonly assignmentId?: string
      readonly runId?: string
    }
  | { readonly type: "RUN_FINISHED"; readonly reason?: string; readonly assignmentId?: string }
  | { readonly type: "RUN_ERROR"; readonly message: string; readonly assignmentId?: string }

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

export function toRuntimeEvents(
  event: unknown,
  context?: {
    readonly sessionId?: string
    readonly runId?: string
    readonly assignmentId?: string
    readonly timestamp?: string
  },
): ReadonlyArray<RuntimeEvent> {
  const root = record(event)
  if (!root || typeof root.type !== "string") return []

  const sessionId =
    context?.sessionId ?? (typeof root.sessionId === "string" ? root.sessionId : undefined)
  const runId = context?.runId ?? (typeof root.runId === "string" ? root.runId : undefined)
  const assignmentId =
    context?.assignmentId ?? (typeof root.assignmentId === "string" ? root.assignmentId : undefined)
  const timestamp =
    context?.timestamp ?? (typeof root.timestamp === "string" ? root.timestamp : undefined)

  const baseMeta = {
    ...(sessionId !== undefined ? { sessionId } : {}),
    ...(runId !== undefined ? { runId } : {}),
    ...(assignmentId !== undefined ? { assignmentId } : {}),
    ...(timestamp !== undefined ? { timestamp } : {}),
  }

  // Already a RuntimeEvent
  switch (root.type) {
    case "run_started":
    case "text_delta":
    case "tool_call_start":
    case "tool_call_result":
    case "run_finished":
    case "run_error":
    case "run_status":
    case "approval_required":
    case "run_resumed":
      return [root as RuntimeEvent]
  }

  const item = root.type === "agent_session_event" ? record(root.data) : root
  if (!item || typeof item.type !== "string") return []

  switch (item.type) {
    case "agent_start":
      return [{ type: "run_started", ...baseMeta }]
    case "agent_end":
      return [
        {
          type: "run_finished",
          reason: typeof item.reason === "string" ? item.reason : "stop",
          ...baseMeta,
        },
      ]
    case "message_update": {
      const assistantMessageEvent = record(item.assistantMessageEvent)
      if (assistantMessageEvent) {
        if (
          assistantMessageEvent.type === "text_delta" &&
          typeof assistantMessageEvent.delta === "string" &&
          assistantMessageEvent.delta.length > 0
        ) {
          return [
            {
              type: "text_delta",
              delta: assistantMessageEvent.delta,
              ...(typeof item.messageId === "string" ? { messageId: item.messageId } : {}),
              ...baseMeta,
            },
          ]
        }
        return []
      }
      if (typeof item.delta === "string" && item.delta.length > 0) {
        return [{ type: "text_delta", delta: item.delta, ...baseMeta }]
      }
      return []
    }
    case "tool_execution_start": {
      if (typeof item.toolCallId !== "string" || typeof item.toolName !== "string") return []
      return [
        {
          type: "tool_call_start",
          toolCallId: item.toolCallId,
          toolName: item.toolName,
          ...baseMeta,
        },
      ]
    }
    case "tool_execution_end": {
      if (typeof item.toolCallId !== "string" || typeof item.toolName !== "string") return []
      return [
        {
          type: "tool_call_result",
          toolCallId: item.toolCallId,
          toolName: item.toolName,
          isError: item.isError === true,
          ...baseMeta,
        },
      ]
    }
    case "error":
      return [
        {
          type: "run_error",
          message: typeof item.message === "string" ? item.message : "Agent error",
          ...baseMeta,
        },
      ]
    default:
      return []
  }
}

export function runtimeEventToAgui(event: RuntimeEvent): ReadonlyArray<AguiEvent> {
  const assignment = event.assignmentId !== undefined ? { assignmentId: event.assignmentId } : {}
  switch (event.type) {
    case "run_started":
      return [{ type: "RUN_STARTED", ...(event.runId ? { runId: event.runId } : {}), ...assignment }]
    case "text_delta":
      return event.delta.length > 0
        ? [
            {
              type: "TEXT_MESSAGE_CONTENT",
              delta: event.delta,
              ...(event.messageId ? { messageId: event.messageId } : {}),
              ...assignment,
            },
          ]
        : []
    case "tool_call_start":
      return [{ type: "TOOL_CALL_START", toolCallId: event.toolCallId, toolName: event.toolName, ...assignment }]
    case "tool_call_result":
      return [
        {
          type: "TOOL_CALL_RESULT",
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          isError: event.isError,
          ...assignment,
        },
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
          ...(event.approvalId ? { approvalId: event.approvalId } : {}),
          ...(event.runId ? { runId: event.runId } : {}),
          ...assignment,
        },
      ]
    case "run_resumed":
      return [
        {
          type: "RUN_RESUMED",
          ...(event.interruptId ? { interruptId: event.interruptId } : {}),
          approvalId: event.approvalId,
          decision: event.decision,
          ...(event.runId ? { runId: event.runId } : {}),
          ...assignment,
        },
      ]
    case "run_finished":
      return [{ type: "RUN_FINISHED", ...(event.reason ? { reason: event.reason } : {}), ...assignment }]
    case "run_error":
      return [{ type: "RUN_ERROR", message: event.message, ...assignment }]
    case "run_status":
      if (event.data.status === "failed") {
        return [{ type: "RUN_ERROR", message: event.data.error ?? "Agent run failed", ...assignment }]
      }
      if (event.data.status === "aborted") {
        return [{ type: "RUN_FINISHED", reason: "aborted", ...assignment }]
      }
      return []
  }
}

export function toAguiEvents(event: unknown): ReadonlyArray<AguiEvent> {
  return toRuntimeEvents(event).flatMap(runtimeEventToAgui)
}
