import { createCardRegistry, type ConversationCard } from "@mvryks/client-framework"
import { CARDS } from "../generated/desktop-cards.generated"
import { asRecord } from "./forms"
import { panel } from "./Section"

const isValidCard = (card: unknown): card is ConversationCard => {
  if (typeof card !== "object" || card === null || Array.isArray(card)) return false
  const rec = card as Record<string, unknown>
  return (
    typeof rec.id === "string" &&
    rec.id.length > 0 &&
    typeof rec.feature === "string" &&
    rec.feature.length > 0 &&
    typeof rec.kind === "string" &&
    rec.kind.length > 0 &&
    typeof rec.payload === "object" &&
    rec.payload !== null &&
    !Array.isArray(rec.payload) &&
    Array.isArray(rec.actions)
  )
}

function SafeFallbackCard(props: { readonly card: unknown }) {
  const rec = asRecord(props.card)
  const kind = typeof rec.kind === "string" ? rec.kind : "unknown"
  return (
    <div data-testid="card-safe-fallback" style={{ ...panel, marginTop: 6, padding: 8, fontSize: 11, color: "#8b949e" }}>
      Unsupported or invalid card ({kind})
    </div>
  )
}

const registry = createCardRegistry()
for (const card of CARDS) {
  registry.register(card.kind, (value) => {
    const CardComponent = card.component
    return <CardComponent card={value} />
  })
}

export const cardRegistry = registry

export function ConversationCardHost(props: { readonly card: unknown }) {
  if (!isValidCard(props.card)) {
    return <SafeFallbackCard card={props.card} />
  }
  return (
    <>
      {registry.render(props.card, (unhandled) => (
        <SafeFallbackCard card={unhandled} />
      ))}
    </>
  )
}
