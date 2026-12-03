import type { DesktopFeatureContribution } from "@mvryks/client-framework"

export const contribution: DesktopFeatureContribution = {
  id: "settings",
  tabs: [
    { id: "options", label: "Preferences", component: "./OptionsView#OptionsView", area: "options", order: 10 },
    { id: "settings", label: "Workspace Config", component: "./SettingsView#SettingsView", area: "settings", order: 10 }
  ],
  navItems: [
    { id: "options", label: "Global options", area: "options", order: 50, short: "O" },
    { id: "settings", label: "Settings", area: "settings", order: 60, short: "S" }
  ]
}
