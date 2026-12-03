import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { workspaceSessionCreateContract, workspaceSessionListContract, workspaceSessionGetContract, workspaceSessionUpdateContract, workspaceSessionCloseContract } from "./contract.ts"
import * as Effect from "effect/Effect"
import { WorkspaceSessionService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(workspaceSessionCreateContract, ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .create(requireActor(actor, "workspaceSession.create"), {
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.activeThreadId !== undefined ? { activeThreadId: input.activeThreadId } : {}),
            ...(input.selectedView !== undefined ? { selectedView: input.selectedView } : {})
          })
          .pipe(Effect.map((session) => ({ ...session })))
      )),
  defineExecutable(workspaceSessionListContract, ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .list(requireActor(actor, "workspaceSession.list"), {
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.includeClosed !== undefined ? { includeClosed: input.includeClosed } : {})
          })
          .pipe(Effect.map((sessions) => sessions.map((session) => ({ ...session }))))
      )),
  defineExecutable(workspaceSessionGetContract, ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .get(requireActor(actor, "workspaceSession.get"), input.sessionId)
          .pipe(Effect.map((session) => ({ ...session })))
      )),
  defineExecutable(workspaceSessionUpdateContract, ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .update(requireActor(actor, "workspaceSession.update"), {
            sessionId: input.sessionId,
            ...(input.activeThreadId !== undefined ? { activeThreadId: input.activeThreadId } : {}),
            ...(input.selectedView !== undefined ? { selectedView: input.selectedView } : {}),
            ...(input.rightPaneTabs !== undefined ? { rightPaneTabs: input.rightPaneTabs } : {}),
            ...(input.activeTab !== undefined ? { activeTab: input.activeTab } : {}),
            ...(input.browserState !== undefined ? { browserState: input.browserState } : {}),
            ...(input.editorRefs !== undefined ? { editorRefs: input.editorRefs } : {})
          })
          .pipe(Effect.map((session) => ({ ...session })))
      )),
  defineExecutable(workspaceSessionCloseContract, ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .close(requireActor(actor, "workspaceSession.close"), input.sessionId)
          .pipe(Effect.map((session) => ({ ...session })))
      )),
]

