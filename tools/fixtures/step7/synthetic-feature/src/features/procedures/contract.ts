import { Schema } from "effect"

export const capabilityNamespaces = ["procedure"] as const

export const procedureListContract = {
  name: "procedure.list",
  category: "matter",
  description: "Synthetic procedure list used by the FM-01.1 generator test",
  inputSchema: Schema.Struct({ actor: Schema.String }),
  outputSchema: Schema.Array(Schema.String),
  errorTags: ["ValidationFailed"],
  permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
  executionType: "sync",
  supportsCancellation: false,
  mcpExposedByDefault: true,
  cliAlias: "mvryks call procedure.list",
  desktopChannel: "mvryks:procedure:list"
}
