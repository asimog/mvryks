import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "threads",
  tabs: [{ id: "threads", label: "Conversations", component: "./ThreadsView#ThreadsView", area: "threads", order: 10 }],
  navItems: [{ id: "threads", label: "Recent threads", area: "threads", order: 40 }]
}
