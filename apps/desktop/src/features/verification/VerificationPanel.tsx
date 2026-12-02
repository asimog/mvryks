import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { Section, btn, panel } from "../../shared/Section"

export function VerificationPanel() {
  const { verification } = useDesktopRuntime()
  const { items, selected, titleInput, claimInput, evidenceShaInput, rationaleInput } = useStore(verification.store)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Section title="Verification">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          <input
            value={titleInput}
            onChange={(event) => verification.setTitleInput(event.target.value)}
            placeholder="Verification title"
            style={{ flex: 1, minWidth: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
          />
          <input
            value={claimInput}
            onChange={(event) => verification.setClaimInput(event.target.value)}
            placeholder="Claim to verify"
            style={{ flex: 1, minWidth: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
          />
          <button style={btn} onClick={() => void verification.requestVerification()}>
            Request verification
          </button>
        </div>
        {items.map((item) => (
          <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0" }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{item.title}</div>
              <div style={{ fontSize: 11, color: "#8b949e" }}>
                {item.subjectKind}:{item.subjectId} · {item.status}
              </div>
            </div>
            <button style={btn} onClick={() => void verification.selectVerification(item.id)}>
              Inspect
            </button>
          </div>
        ))}
      </Section>

      {selected && (
        <div style={{ ...panel, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            {selected.record.title} ({selected.record.status})
          </div>
          {selected.record.claim && <div style={{ fontSize: 12 }}>{selected.record.claim}</div>}
          <div style={{ fontSize: 11, color: "#8b949e" }}>
            Evidence items: {selected.evidence.length} · Checks: {selected.checks.length}
          </div>
          {selected.evidence.map((ev) => (
            <div key={ev.id} style={{ fontSize: 11, color: "#8b949e" }}>
              • [{ev.sourceKind}] sha={ev.sha256.slice(0, 12)} {ev.excerpt ? `— ${ev.excerpt}` : ""}
            </div>
          ))}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input
              value={evidenceShaInput}
              onChange={(event) => verification.setEvidenceShaInput(event.target.value)}
              placeholder="Evidence SHA-256"
              style={{ flex: 1, minWidth: 180, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
            />
            <button style={btn} onClick={() => void verification.submitEvidence(selected.record.id)}>
              Submit evidence
            </button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input
              value={rationaleInput}
              onChange={(event) => verification.setRationaleInput(event.target.value)}
              placeholder="Decision rationale (owner)"
              style={{ flex: 1, minWidth: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
            />
            <button style={btn} onClick={() => void verification.decideVerification(selected.record.id, "verified")}>
              Mark verified
            </button>
            <button style={btn} onClick={() => void verification.decideVerification(selected.record.id, "needs_more_evidence")}>
              Needs more evidence
            </button>
            <button style={btn} onClick={() => void verification.decideVerification(selected.record.id, "rejected")}>
              Reject verification
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
