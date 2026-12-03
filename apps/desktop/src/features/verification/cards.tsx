import type { ConversationCard } from "@mvryks/client-framework"
import { asRecord } from "../../shared/forms"
import { panel } from "../../shared/Section"

export function VerificationSummaryCard(props: { readonly card: ConversationCard }) {
  const payload = asRecord(props.card.payload)
  const title = typeof payload.title === "string" ? payload.title : "Verification"
  const status = typeof payload.status === "string" ? payload.status : "unverified"
  return (
    <div style={{ ...panel, marginTop: 6, padding: 8, fontSize: 12 }}>
      <strong>{title}</strong> · <span style={{ color: "#8b949e" }}>{status}</span>
    </div>
  )
}
