import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { CodemodeRunFinishInputSchema, CodemodeRunOutputSchema, CodemodeRunStartInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["codemode"] as const

export const codemodeRunStartContract: CapabilityContract<typeof CodemodeRunStartInputSchema, typeof CodemodeRunOutputSchema> = {
      name: "codemode.run.start",
      category: "codemode",
      description: "Record the start of a CodeMode script execution for correlated audit",
      inputSchema: CodemodeRunStartInputSchema,
      outputSchema: CodemodeRunOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      mcpExposedByDefault: false
    }

export const codemodeRunFinishContract: CapabilityContract<typeof CodemodeRunFinishInputSchema, typeof CodemodeRunOutputSchema> = {
      name: "codemode.run.finish",
      category: "codemode",
      description: "Record the outcome of a CodeMode script execution (ok, error, timeout, cancelled)",
      inputSchema: CodemodeRunFinishInputSchema,
      outputSchema: CodemodeRunOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      mcpExposedByDefault: false
    }

