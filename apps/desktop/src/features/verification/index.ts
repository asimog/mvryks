import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "verification",
  tabs: [
    {
      id: "verification",
      label: "Verification",
      component: "./VerificationPanel#VerificationPanel",
      area: "matter",
      order: 40
    }
  ],
  cards: [{ kind: "verification", component: "./cards#VerificationSummaryCard" }]
}
