import { useStore } from "@mvryks/client-framework"
import { useDesktopRuntime } from "../../client/context"
import { formText } from "../../shared/forms"
import { Section, btn } from "../../shared/Section"

export function ReviewTablesView() {
  const { reviewTables } = useDesktopRuntime()
  const { tables, selectedTableId } = useStore(reviewTables.store)
  const selected = tables.find((table) => table.id === selectedTableId) ?? tables[0] ?? null

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <Section title="Review tables">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            void reviewTables.createTable(formText(form, "title"))
            event.currentTarget.reset()
          }}
          style={{ display: "flex", gap: 6, marginBottom: 8 }}
        >
          <input name="title" placeholder="Table title" required style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
          <button type="submit" style={btn}>Create table</button>
        </form>
        {tables.map((table) => (
          <button
            key={table.id}
            onClick={() => reviewTables.selectTable(table.id)}
            style={{ ...btn, display: "block", width: "100%", textAlign: "left", marginBottom: 4 }}
          >
            {table.title} · {table.tableKind} · {table.status} · {table.rows.length} rows
          </button>
        ))}
      </Section>
      {selected && (
        <Section title={selected.title}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr>
                {["#", "Cells", "Status", "Provenance"].map((heading) => (
                  <th key={heading} style={{ textAlign: "left", borderBottom: "1px solid #2b333f", padding: 4 }}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {selected.rows.map((row) => (
                <tr key={row.id}>
                  <td style={{ padding: 4 }}>{row.rowNo}</td>
                  <td style={{ padding: 4 }}>{JSON.stringify(row.cells)}</td>
                  <td style={{ padding: 4 }}>
                    <select value={row.status} onChange={(event) => void reviewTables.setRowStatus(row.id, event.target.value)}>
                      {["unreviewed", "in_review", "accepted", "rejected", "flagged"].map((status) => <option key={status}>{status}</option>)}
                    </select>
                  </td>
                  <td style={{ padding: 4 }}>{JSON.stringify(row.provenance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const form = new FormData(event.currentTarget)
              void reviewTables.addRow(formText(form, "row") || "{}")
              event.currentTarget.reset()
            }}
            style={{ display: "flex", gap: 6, marginTop: 8 }}
          >
            <input name="row" defaultValue='{"item":"","source":""}' style={{ flex: 1, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
            <button type="submit" style={btn}>Add row</button>
          </form>
          <button style={{ ...btn, marginTop: 6 }} onClick={() => void reviewTables.approveTable(selected.id)}>
            Approve table (owner)
          </button>
        </Section>
      )}
    </div>
  )
}
