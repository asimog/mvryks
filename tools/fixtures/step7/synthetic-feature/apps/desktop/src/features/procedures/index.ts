import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "procedures",
  tabs: [
    {
      id: "procedures",
      label: "Procedures",
      component: "./ProceduresPanel#ProceduresPanel",
      area: "matter",
      order: 55
    }
  ],
  commands: ["procedure.list"]
}
