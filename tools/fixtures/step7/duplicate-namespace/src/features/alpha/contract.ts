export const alphaListContract = {
  name: "shared.list",
  category: "system",
  description: "Synthetic duplicate-namespace capability",
  permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  mcpExposedByDefault: false
}
