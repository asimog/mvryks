import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "editor",
  tabs: [
    { id: "viewer", label: "Viewer", component: "./ViewerPane#ViewerPane", area: "global", order: 60 },
    { id: "editor", label: "Editor", component: "./EditorPane#EditorPane", area: "matter", order: 70 }
  ]
}
