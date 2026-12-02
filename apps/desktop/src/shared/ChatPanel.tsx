import type { RefObject } from "react"
import type { ChatMessage } from "../../shared/ipc"
import type { ContextAttachment } from "../client/session"
import { ConversationCardHost } from "./ConversationCardHost"
import { Badge } from "./ui/Badge"
import { Button } from "./ui/Button"

export function ChatPanel(props: {
  readonly chat: ReadonlyArray<ChatMessage>
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onSend: () => void
  readonly contextChips?: ReadonlyArray<ContextAttachment>
  readonly onRemoveChip?: (id: string) => void
  readonly endRef?: RefObject<HTMLDivElement | null>
  readonly placeholder?: string
}) {
  return (
    <div className="flex flex-col gap-2 flex-1 min-h-0">
      <div className="flex-1 min-h-[180px] overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs space-y-2">
        {props.chat.length === 0 ? (
          <span className="text-slate-400">
            {props.placeholder ?? "Ask Maverick anything. The scope is shown above."}
          </span>
        ) : (
          props.chat.map((message, index) => (
            <div
              key={index}
              className={`rounded px-2.5 py-2 ${
                message.role === "user"
                  ? "bg-blue-950/35 border border-blue-800/40 text-slate-100"
                  : message.role === "system"
                    ? "bg-slate-900/70 border border-slate-800/80 text-slate-400"
                    : "bg-slate-900/40 border border-slate-800/50 text-slate-100"
              }`}
            >
              <div className="whitespace-pre-wrap leading-relaxed">
                <strong className="uppercase text-[10px] tracking-wider text-slate-400 mr-1.5">
                  {message.role}:
                </strong>
                {message.text}
              </div>
              {message.cards?.map((card) => (
                <ConversationCardHost key={card.id} card={card} />
              ))}
            </div>
          ))
        )}
        <div ref={props.endRef} />
      </div>

      {props.contextChips && props.contextChips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded border border-slate-800 bg-slate-900/70 px-2 py-1.5">
          {props.contextChips.map((chip) => (
            <Badge key={chip.id} tone="info" className="gap-1">
              <span>
                {chip.label}
                {chip.pageNumber !== undefined ? ` p.${chip.pageNumber}` : ""}: &ldquo;{chip.quote.slice(0, 32)}&rdquo;
              </span>
              {props.onRemoveChip && (
                <button
                  type="button"
                  onClick={() => props.onRemoveChip?.(chip.id)}
                  className="ml-1 text-slate-300 hover:text-white cursor-pointer"
                  aria-label="Remove context"
                >
                  ×
                </button>
              )}
            </Badge>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") props.onSend()
          }}
          placeholder="Ask Maverick..."
          className="flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500/70 focus:outline-none"
        />
        <Button variant="primary" onClick={props.onSend}>
          Send
        </Button>
      </div>
    </div>
  )
}
