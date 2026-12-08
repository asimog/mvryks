import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { WorkspaceSessionCreateInputSchema, WorkspaceSessionIdInputSchema, WorkspaceSessionListInputSchema, WorkspaceSessionUpdateInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["workspaceSession"] as const

export const workspaceSessionCreateContract: CapabilityContract<typeof WorkspaceSessionCreateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "workspaceSession.create",
      category: "workspaceSession",
      description: "Create a restorable workspace session for a matter",
      inputSchema: WorkspaceSessionCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session create",
      desktopChannel: "mvryks:workspaceSession:create",
      mcpExposedByDefault: false
    }

export const workspaceSessionListContract: CapabilityContract<typeof WorkspaceSessionListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "workspaceSession.list",
      category: "workspaceSession",
      description: "List restorable workspace sessions",
      inputSchema: WorkspaceSessionListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session list",
      desktopChannel: "mvryks:workspaceSession:list",
      mcpExposedByDefault: false
    }

export const workspaceSessionGetContract: CapabilityContract<typeof WorkspaceSessionIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "workspaceSession.get",
      category: "workspaceSession",
      description: "Get a workspace session's view, tabs, browser and editor state",
      inputSchema: WorkspaceSessionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session get",
      desktopChannel: "mvryks:workspaceSession:get",
      mcpExposedByDefault: false
    }

export const workspaceSessionUpdateContract: CapabilityContract<typeof WorkspaceSessionUpdateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "workspaceSession.update",
      category: "workspaceSession",
      description: "Persist workspace view, tabs, browser navigation and document/editor references",
      inputSchema: WorkspaceSessionUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session update",
      desktopChannel: "mvryks:workspaceSession:update",
      mcpExposedByDefault: false
    }

export const workspaceSessionCloseContract: CapabilityContract<typeof WorkspaceSessionIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "workspaceSession.close",
      category: "workspaceSession",
      description: "Close a workspace session without deleting its matter, threads, or documents",
      inputSchema: WorkspaceSessionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session close",
      mcpExposedByDefault: false
    }

