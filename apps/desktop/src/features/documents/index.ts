import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "documents",
  tabs: [
    { id: "documents", label: "Files & Documents", component: "./DocumentsPanel#DocumentsPanel", area: "matter", order: 20 },
    { id: "firmLibrary", label: "Firm library", component: "./DocumentsPanel#DocumentsPanel", area: "firm", order: 20 },
    { id: "personalLibrary", label: "Personal library", component: "./DocumentsPanel#DocumentsPanel", area: "personal", order: 10 }
  ],
  navItems: [{ id: "personal", label: "Personal", area: "personal", order: 70 }],
  cards: [{ kind: "document-preview", component: "./cards#DocumentPreviewCard" }],
  commands: ["document.list", "document.history"]
}
