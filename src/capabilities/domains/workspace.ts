/** Generated capability domain: Workspace. */
import { defineExecutable } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { InitWorkspaceInputSchema, InitWorkspaceOutputSchema, EmptyInputSchema } from "../schemas.ts";
import { WorkspaceService } from "../../services/WorkspaceService.ts";
import { Workspace } from "../../domain/models.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Workspace
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "workspace.init",
      category: "workspace",
      description: "Initialize a new mvryks workspace and owner identity",
      inputSchema: InitWorkspaceInputSchema,
      outputSchema: InitWorkspaceOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace init",
      desktopChannel: "mvryks:workspace:init",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      WorkspaceService.use((s) =>
        s.initWorkspace({
          firmName: input.firmName,
          rootPath: input.rootPath,
          ownerHandle: input.ownerHandle,
          ownerDisplayName: input.ownerDisplayName,
          ...(input.ownerEmail !== undefined ? { ownerEmail: input.ownerEmail } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "workspace.status",
      category: "workspace",
      description: "Show initialized workspace metadata",
      inputSchema: EmptyInputSchema,
      outputSchema: Workspace,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace status",
      desktopChannel: "mvryks:workspace:status",
      mcpExposedByDefault: true
    },
    () => WorkspaceService.use((s) => s.getWorkspace)
  ),





];
