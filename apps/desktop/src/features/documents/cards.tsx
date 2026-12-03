import type { ConversationCard } from "@mvryks/client-framework"
import { asRecord } from "../../shared/forms"
import { panel } from "../../shared/Section"

export function DocumentPreviewCard(props: { readonly card: ConversationCard }) {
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
