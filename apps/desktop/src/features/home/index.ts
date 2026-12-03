import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "home",
  tabs: [{ id: "overview", label: "Overview", component: "./HomeView#HomeView", area: "home", order: 10 }],
  navItems: [{ id: "home", label: "Home", area: "home", order: 10 }]
}
