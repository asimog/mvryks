import { defineExecutable } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { workspaceInitContract, workspaceStatusContract } from "./contract.ts"
import { WorkspaceService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(workspaceInitContract, ({ input }) =>
      WorkspaceService.use((s) =>
        s.initWorkspace({
          firmName: input.firmName,
          rootPath: input.rootPath,
          ownerHandle: input.ownerHandle,
          ownerDisplayName: input.ownerDisplayName,
          ...(input.ownerEmail !== undefined ? { ownerEmail: input.ownerEmail } : {})
        })
      )),
  defineExecutable(workspaceStatusContract, () => WorkspaceService.use((s) => s.getWorkspace)),
]

