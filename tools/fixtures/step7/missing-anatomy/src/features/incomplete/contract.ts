export const incompleteListContract = {
  name: "incomplete.list",
  category: "system",
  description: "Synthetic missing-anatomy capability",
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  mcpExposedByDefault: false
}
