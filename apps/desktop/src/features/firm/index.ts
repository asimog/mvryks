import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "firm",
  tabs: [{ id: "firm", label: "Directory", component: "./FirmView#FirmView", area: "firm", order: 10 }],
  navItems: [{ id: "firm", label: "Firm", area: "firm", order: 20 }]
}
