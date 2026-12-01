import type { WorkflowProvider } from "../../../../src/extensions/sdk.ts"

/** Declarative research workflow. Retrieval is consumed from the `knowledge.retrieval` contract. */
export const researchStudioWorkflow: WorkflowProvider = {
  id: "mvryks.research-studio.workflow",
  contract: "workflow.provider",
  steps: [
    { key: "plan", label: "Frame the research question" },
    { key: "retrieve", label: "Retrieve source-linked knowledge" },
    { key: "verify", label: "Verify citations and treatment" },
    { key: "memo", label: "Draft the research memorandum" }
  ]
}
