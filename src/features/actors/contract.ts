import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { EmptyInputSchema } from "../../capabilities/schemas.ts"
import { CreateStaffInputSchema, SetUserActiveInputSchema, UserListOutputSchema } from "./schemas.ts"
import { User } from "../../domain/models.ts"

export const capabilityNamespaces = ["actor"] as const

export const actorCreateStaffContract: CapabilityContract<typeof CreateStaffInputSchema, typeof User> = {
      name: "actor.createStaff",
      category: "staff",
      description: "Create a new staff identity (workspace owner authority)",
      inputSchema: CreateStaffInputSchema,
      outputSchema: User,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks staff add",
      mcpExposedByDefault: false
    }

export const actorListContract: CapabilityContract<typeof EmptyInputSchema, typeof UserListOutputSchema> = {
      name: "actor.list",
      category: "staff",
      description: "List workspace users",
      inputSchema: EmptyInputSchema,
      outputSchema: UserListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks staff list",
      desktopChannel: "mvryks:actor:list",
      mcpExposedByDefault: false
    }

export const actorSetUserActiveContract: CapabilityContract<typeof SetUserActiveInputSchema, typeof User> = {
      name: "actor.setUserActive",
      category: "staff",
      description: "Activate or deactivate a staff user (workspace owner authority)",
      inputSchema: SetUserActiveInputSchema,
      outputSchema: User,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "workspace_owner", delegation: "none", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks staff activate",
      mcpExposedByDefault: false
    }

