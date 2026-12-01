import { createStore, type Store } from "@mvryks/client-framework"
import type { DashboardSummary } from "../../../shared/ipc"

export interface HomeState {
  readonly dashboard: DashboardSummary | null
}

export interface HomeModel {
  readonly store: Store<HomeState>
  readonly setDashboard: (dashboard: DashboardSummary) => void
}

export function createHomeModel(): HomeModel {
  const store = createStore<HomeState>({ dashboard: null })
  return {
    store,
    setDashboard: (dashboard) => store.setState({ dashboard })
  }
}
