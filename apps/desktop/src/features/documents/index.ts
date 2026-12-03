import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "documents",
  tabs: [
    { id: "documents", label: "Files & Documents", component: "./DocumentsPanel#DocumentsPanel", area: "matter", order: 20 }
  ],
  cards: [{ kind: "document-preview", component: "./cards#DocumentPreviewCard" }],
  commands: ["document.list", "document.history"]
}
