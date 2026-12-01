import type { TaskItem } from "../types"
import { Section, btn, panel } from "../components/Section"
import { formText } from "../lib/invoke"

export function TasksView(props: {
  readonly tasks: ReadonlyArray<TaskItem>
  readonly onCreate: (input: { title: string; matterId?: string; dueAt?: string; priority?: string }) => void
  readonly onStatus: (taskId: string, status: string) => void
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Section title="Create task">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            const matterId = formText(form, "matterId")
            const dueAt = formText(form, "dueAt")
            props.onCreate({
              title: formText(form, "title"),
              ...(matterId ? { matterId } : {}),
              ...(dueAt ? { dueAt } : {}),
              priority: formText(form, "priority") || "normal"
            })
            event.currentTarget.reset()
          }}
          style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
        >
          <input name="title" placeholder="Task title" required style={{ flex: 1, minWidth: 160, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
          <input name="matterId" placeholder="Matter ID (optional)" style={{ width: 180, padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
          <input name="dueAt" type="datetime-local" style={{ padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }} />
          <select name="priority" defaultValue="normal" style={{ padding: 6, background: "#0d1117", color: "#e6edf3", border: "1px solid #2b333f" }}>
            {["low", "normal", "high", "urgent"].map((value) => <option key={value}>{value}</option>)}
          </select>
          <button type="submit" style={btn}>Create</button>
        </form>
      </Section>
      <Section title={`All tasks (${props.tasks.length})`}>
        {props.tasks.map((task) => (
          <div key={task.id} style={{ ...panel, marginBottom: 8, display: "flex", justifyContent: "space-between", gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{task.title}</div>
              <div style={{ fontSize: 11, color: "#8b949e" }}>
                {task.scope ?? "matter"} · {task.status} · {task.priority ?? "normal"} {task.dueAt ? `· due ${task.dueAt}` : ""}
              </div>
            </div>
            <select value={task.status} onChange={(event) => props.onStatus(task.id, event.target.value)} style={{ padding: 4 }}>
              {["open", "in_progress", "done", "cancelled"].map((status) => <option key={status}>{status}</option>)}
            </select>
          </div>
        ))}
      </Section>
    </div>
  )
}
