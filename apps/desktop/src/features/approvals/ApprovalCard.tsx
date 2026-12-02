import type { ConversationCard } from "@mvryks/client-framework"
import { useState } from "react"
import { useDesktopRuntime } from "../../client/context"
import { asRecord } from "../../shared/forms"
import { btn, panel } from "../../shared/Section"

export function ApprovalCard(props: { readonly card: ConversationCard }) {
  const { session } = useDesktopRuntime()
  const [rationale, setRationale] = useState("")
  const payload = asRecord(props.card.payload)
  const approvalId = typeof payload.approvalId === "string" ? payload.approvalId : null
  const capability = typeof payload.capability === "string" ? payload.capability : "protected.action"
  const action = typeof payload.action === "string" ? payload.action : "approve"
  const subjectKind = typeof payload.subjectKind === "string" ? payload.subjectKind : "Resource"
  const subjectId = typeof payload.subjectId === "string" ? payload.subjectId : ""
  const reason = typeof payload.reason === "string" ? payload.reason : "Human owner approval required"
  const status = typeof payload.status === "string" ? payload.status : "pending"

  return (
    <div
      data-testid={`approval-card-${props.card.id}`}
      style={{
        ...panel,
        marginTop: 6,
        padding: 10,
        borderColor: status === "approved" ? "#238636" : status === "rejected" ? "#da3633" : "#d29922"
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong style={{ fontSize: 12 }}>Approval required · {capability}</strong>
        <span style={{ fontSize: 11, color: "#8b949e", textTransform: "uppercase" }}>{status}</span>
      </div>
      <div style={{ fontSize: 11, color: "#8b949e", marginTop: 4 }}>
        {action} on {subjectKind} {subjectId ? `(${subjectId})` : ""}
      </div>
      <div style={{ fontSize: 12, marginTop: 4 }}>{reason}</div>
      {approvalId && (
        <div style={{ fontSize: 11, color: "#8b949e", marginTop: 2 }}>Approval ID: {approvalId}</div>
      )}
      {status === "pending" && approvalId && (
        <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            value={rationale}
            onChange={(event) => setRationale(event.target.value)}
            placeholder="Optional rationale"
            style={{ flex: 1, minWidth: 140, padding: 5, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
          />
          <button
            style={{ ...btn, background: "#238636", borderColor: "#2ea043" }}
            onClick={() =>
              void session.decideApproval({
                approvalId,
                decision: "approved",
                ...(rationale.trim() ? { rationale: rationale.trim() } : {})
              })
            }
          >
            Approve
          </button>
          <button
            style={{ ...btn, background: "#da3633", borderColor: "#f85149" }}
            onClick={() =>
              void session.decideApproval({
                approvalId,
                decision: "rejected",
                ...(rationale.trim() ? { rationale: rationale.trim() } : {})
              })
            }
          >
            Reject
          </button>
        </div>
      )}
    </div>
  )
}
