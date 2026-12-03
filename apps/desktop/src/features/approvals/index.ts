import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "approvals",
  cards: [{ kind: "approval", component: "./ApprovalCard#ApprovalCard" }]
}
