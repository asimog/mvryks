import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema } from "../../capabilities/schemas.ts"
import { InitWorkspaceInputSchema, InitWorkspaceOutputSchema } from "./schemas.ts"
import { Workspace } from "../../domain/models.ts"

export const capabilityNamespaces = ["workspace"] as const

export const workspaceInitContract: CapabilityContract<typeof InitWorkspaceInputSchema, typeof InitWorkspaceOutputSchema> = {
      name: "workspace.init",
      category: "workspace",
      description: "Initialize a new mvryks workspace and owner identity",
      inputSchema: InitWorkspaceInputSchema,
      outputSchema: InitWorkspaceOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace init",
      desktopChannel: "mvryks:workspace:init",
      mcpExposedByDefault: false
    }

export const workspaceStatusContract: CapabilityContract<typeof EmptyInputSchema, typeof Workspace> = {
      name: "workspace.status",
      category: "workspace",
      description: "Show initialized workspace metadata",
      inputSchema: EmptyInputSchema,
      outputSchema: Workspace,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: false, authority: "public", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace status",
      desktopChannel: "mvryks:workspace:status",
      mcpExposedByDefault: true
    }

