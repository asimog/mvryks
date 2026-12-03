import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "matters",
  tabs: [
    { id: "overview", label: "Overview", component: "./tabs#OverviewTab", area: "matter", order: 10 },
    { id: "knowledge", label: "Knowledge", component: "./tabs#KnowledgeTab", area: "matter", order: 50 },
    { id: "settings", label: "Matter Settings", component: "./tabs#MatterSettingsTab", area: "matter", order: 90 }
  ]
}
