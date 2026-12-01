import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { Section, btn } from "../../shared/Section"

export function DocumentsPanel() {
  const { documents, editor } = useDesktopRuntime()
  const { docs, docTitle } = useStore(documents.store)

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
            <button onClick={() => void documents.exportPdf(doc.id)} style={btn}>PDF</button>
          </div>
        </div>
      ))}
    </Section>
  )
}
