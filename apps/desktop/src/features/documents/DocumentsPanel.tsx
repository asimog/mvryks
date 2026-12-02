import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { Section, btn } from "../../shared/Section"

export function DocumentsPanel() {
  const { documents, editor } = useDesktopRuntime()
  const { docs, docTitle, selectedAnchorDocId, anchors, anchorQuoteInput } = useStore(documents.store)

  return (
    <Section title="Files & documents">
      <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
        <input
          value={docTitle}
          onChange={(event) => documents.setDocTitle(event.target.value)}
          placeholder="New draft title"
          style={{ flex: 1, minWidth: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
        />
        <button onClick={() => void documents.createDraft()} style={btn}>+ New draft</button>
        <button onClick={() => void documents.importDocument()} style={btn}>Import file…</button>
      </div>
      {docs.map((doc) => (
        <div key={doc.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0" }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{doc.title}</div>
            <div style={{ fontSize: 11, color: "#8b949e" }}>{doc.relativePath} · {doc.docType} · {doc.status}</div>
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            <button onClick={() => void editor.openDocument(doc.id, true)} style={btn}>View</button>
            <button onClick={() => void editor.openDocument(doc.id, false)} style={btn}>Edit</button>
            <button onClick={() => void documents.showHistory(doc.id)} style={btn}>History</button>
            <button onClick={() => void documents.loadAnchors(doc.id)} style={btn}>Anchors</button>
            <button onClick={() => void documents.exportPdf(doc.id)} style={btn}>PDF</button>
          </div>
        </div>
      ))}
      {selectedAnchorDocId && (
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid #2b333f" }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Document anchors</div>
          <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
            <input
              value={anchorQuoteInput}
              onChange={(event) => documents.setAnchorQuoteInput(event.target.value)}
              placeholder="Anchor quote text"
              style={{ flex: 1, padding: 5, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}
            />
            <button onClick={() => void documents.createAnchor(selectedAnchorDocId)} style={btn}>
              Add anchor
            </button>
          </div>
          {anchors.map((anchor) => (
            <div key={anchor.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
              <span>
                [{anchor.status}] v{anchor.versionNo} — "{anchor.quote || anchor.title}"
              </span>
              <button
                style={btn}
                onClick={() => void documents.resolveAnchor(anchor.id, anchor.status !== "resolved")}
              >
                {anchor.status === "resolved" ? "Reopen" : "Resolve"}
              </button>
            </div>
          ))}
        </div>
      )}
    </Section>
  )
}
