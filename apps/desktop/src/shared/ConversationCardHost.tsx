import { createCardRegistry, type ConversationCard } from "@mvryks/client-framework"
import { ApprovalCard } from "../features/approvals/ApprovalCard"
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

function DocumentPreviewCard(props: { readonly card: ConversationCard }) {
  const payload = asRecord(props.card.payload)
  const title = typeof payload.title === "string" ? payload.title : "Document"
  const sha = typeof payload.sha256 === "string" ? payload.sha256.slice(0, 12) : ""
  return (
    <div style={{ ...panel, marginTop: 6, padding: 8, fontSize: 12 }}>
      <strong>{title}</strong>
      {sha && <span style={{ color: "#8b949e", marginLeft: 6 }}>SHA {sha}</span>}
    </div>
  )
}

function VerificationSummaryCard(props: { readonly card: ConversationCard }) {
  const payload = asRecord(props.card.payload)
  const title = typeof payload.title === "string" ? payload.title : "Verification"
  const status = typeof payload.status === "string" ? payload.status : "unverified"
  return (
    <div style={{ ...panel, marginTop: 6, padding: 8, fontSize: 12 }}>
      <strong>{title}</strong> · <span style={{ color: "#8b949e" }}>{status}</span>
    </div>
  )
}

const registry = createCardRegistry()
registry.register("approval", (card) => <ApprovalCard card={card} />)
registry.register("document-preview", (card) => <DocumentPreviewCard card={card} />)
registry.register("verification", (card) => <VerificationSummaryCard card={card} />)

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
