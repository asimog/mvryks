import type { WorkflowProvider } from "../../../../src/extensions/sdk.ts"

export const litigationWorkflow: WorkflowProvider = {
  id: "mvryks.litigation-practice.workflow",
  contract: "workflow.provider",
  steps: [
    { key: "chronology", label: "Build the fact chronology" },
    { key: "issues", label: "Frame the issues" },
    { key: "evidence", label: "Map evidence to issues" },
    { key: "arguments", label: "Draft arguments" },
    { key: "pleading", label: "Draft the pleading" }
  ]
}
