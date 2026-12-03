import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "review-tables",
  tabs: [
    {
      id: "reviewTables",
      label: "Review Tables",
      component: "./ReviewTablesView#ReviewTablesView",
      area: "matter",
      order: 30
    }
  ]
}
