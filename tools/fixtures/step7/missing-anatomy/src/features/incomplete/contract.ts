export const incompleteListContract = {
  name: "incomplete.list",
  category: "system",
  description: "Synthetic missing-anatomy capability",
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  mcpExposedByDefault: false
}
