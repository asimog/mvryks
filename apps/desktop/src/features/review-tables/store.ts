import { createStore, type Store } from "@mvryks/client-framework"
import type { ReviewTableItem } from "../../../shared/ipc"
import type { DesktopCommands } from "../../client/desktopCommands"
import type { SessionModel } from "../../client/session"

export interface ReviewTablesState {
  readonly tables: ReadonlyArray<ReviewTableItem>
  readonly selectedTableId: string | null
}

export interface ReviewTablesModel {
  readonly store: Store<ReviewTablesState>
  readonly selectTable: (tableId: string) => void
  readonly refresh: (actor: string, matterId: string) => Promise<void>
  readonly createTable: (title: string) => Promise<void>
  readonly addRow: (rowJson: string) => Promise<void>
  readonly setRowStatus: (rowId: string, status: string) => Promise<void>
  readonly approveTable: (tableId: string) => Promise<void>
}

export function createReviewTablesModel(commands: DesktopCommands, session: SessionModel): ReviewTablesModel {
  const store = createStore<ReviewTablesState>({
    tables: [],
    selectedTableId: null
  })

  const refresh = async (actor: string, matterId: string) => {
    try {
      const tables = await commands.call<ReadonlyArray<ReviewTableItem>>("reviewTable.list", { actor, matterId })
      store.setState((prev) => ({ ...prev, tables }))
    } catch (err) {
      session.setError(err)
    }
  }

  const createTable = async (title: string) => {
    const state = session.store.getSnapshot()
    if (!state.activeMatterId) return
    try {
      const table = await commands.call<ReviewTableItem>("reviewTable.create", {
        actor: state.actor,
        matterId: state.activeMatterId,
        title: title || "Review table",
        tableKind: "general",
        schema: { columns: ["item", "source", "status"] }
      })
      store.setState((prev) => ({
        tables: [table, ...prev.tables],
        selectedTableId: table.id
      }))
    } catch (err) {
      session.setError(err)
    }
  }

  const addRow = async (rowJson: string) => {
    const state = session.store.getSnapshot()
    const tableState = store.getSnapshot()
    const table = tableState.tables.find((candidate) => candidate.id === tableState.selectedTableId) ?? tableState.tables[0]
    if (!table) return
    try {
      const cells = JSON.parse(rowJson) as Record<string, unknown>
      await commands.call("reviewTable.addRow", {
        actor: state.actor,
        tableId: table.id,
        cells,
        provenance: [{ note: `manual entry by ${state.actor}` }]
      })
      if (state.activeMatterId) await refresh(state.actor, state.activeMatterId)
    } catch (err) {
      session.setError(err)
    }
  }

  const setRowStatus = async (rowId: string, status: string) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("reviewTable.updateRow", { actor: state.actor, rowId, status })
      if (state.activeMatterId) await refresh(state.actor, state.activeMatterId)
    } catch (err) {
      session.setError(err)
    }
  }

  const approveTable = async (tableId: string) => {
    const state = session.store.getSnapshot()
    try {
      await commands.call("reviewTable.approve", { actor: state.actor, tableId })
      if (state.activeMatterId) await refresh(state.actor, state.activeMatterId)
    } catch (err) {
      session.setError(err)
    }
  }

  return {
    store,
    selectTable: (selectedTableId) => store.setState((prev) => ({ ...prev, selectedTableId })),
    refresh,
    createTable,
    addRow,
    setRowStatus,
    approveTable
  }
}
