import type { RefObject } from "react"
import type { ChatMessage } from "../../shared/ipc"
import { ConversationCardHost } from "./ConversationCardHost"
import { btn } from "./Section"

export function ChatPanel(props: {
  readonly chat: ReadonlyArray<ChatMessage>
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onSend: () => void
  readonly endRef?: RefObject<HTMLDivElement | null>
  readonly placeholder?: string
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div
        style={{
          maxHeight: 260,
          overflowY: "auto",
          background: "#0d1117",
          border: "1px solid #2b333f",
          borderRadius: 6,
          padding: 8,
          fontSize: 12
        }}
      >
        {props.chat.length === 0 ? (
          <span style={{ color: "#8b949e" }}>{props.placeholder ?? "Ask Maverick anything. The scope is shown above."}</span>
        ) : (
          props.chat.map((message, index) => (
            <div key={index} style={{ marginBottom: 6, color: message.role === "system" ? "#8b949e" : "#e6edf3" }}>
              <div>
                <strong>{message.role}:</strong> {message.text}
              </div>
              {message.cards?.map((card) => (
                <ConversationCardHost key={card.id} card={card} />
              ))}
            </div>
          ))
        )}
        <div ref={props.endRef} />
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <input
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") props.onSend()
          }}
          placeholder="Ask Maverick..."
          style={{ flex: 1, padding: 8, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
        />
        <button onClick={props.onSend} style={btn}>
          Send
        </button>
      </div>
    </div>
  )
}
