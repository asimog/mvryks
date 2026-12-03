import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "browser",
  tabs: [{ id: "browser", label: "Browser", component: "./BrowserWorkbenchTab#BrowserWorkbenchTab", area: "global", order: 80 }]
}
