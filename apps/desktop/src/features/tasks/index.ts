import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "tasks",
  tabs: [{ id: "tasks", label: "Worklist", component: "./TasksView#TasksView", area: "tasks", order: 10 }],
  navItems: [{ id: "tasks", label: "Tasks", area: "tasks", order: 30 }]
}
