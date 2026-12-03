import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { threadCreateContract, threadListContract, threadGetContract, threadLinkMatterContract, threadUpdateSummaryContract, threadCloseContract } from "./contract.ts"
import { ThreadService } from "./service.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(threadCreateContract, ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .create(requireActor(actor, "thread.create"), {
            title: input.title,
            purpose: input.purpose,
            scope: input.scope,
            ...(input.matterIds !== undefined ? { matterIds: input.matterIds } : {}),
            ...(input.agentProfile !== undefined ? { agentProfile: input.agentProfile } : {}),
            ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {})
          })
          .pipe(Effect.map((thread) => ({ ...thread })))
      )),
  defineExecutable(threadListContract, ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .list(requireActor(actor, "thread.list"), {
            ...(input.purpose !== undefined ? { purpose: input.purpose as never } : {}),
            ...(input.scope !== undefined ? { scope: input.scope as never } : {}),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.activeOnly !== undefined ? { activeOnly: input.activeOnly } : {})
          })
          .pipe(Effect.map((threads) => threads.map((thread) => ({ ...thread }))))
      )),
  defineExecutable(threadGetContract, ({ input, actor }) =>
      ThreadService.use((s) =>
        s.get(requireActor(actor, "thread.get"), input.threadId).pipe(Effect.map((thread) => ({ ...thread })))
      )),
  defineExecutable(threadLinkMatterContract, ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .linkMatter(requireActor(actor, "thread.linkMatter"), {
            threadId: input.threadId,
            matterId: input.matterId,
            confirmed: input.confirmed
          })
          .pipe(Effect.map((thread) => ({ ...thread })))
      )),
  defineExecutable(threadUpdateSummaryContract, ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .updateSummary(requireActor(actor, "thread.updateSummary"), {
            threadId: input.threadId,
            summary: input.summary,
            ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {})
          })
          .pipe(Effect.map((thread) => ({ ...thread })))
      )),
  defineExecutable(threadCloseContract, ({ input, actor }) =>
      ThreadService.use((s) =>
        s.close(requireActor(actor, "thread.close"), input.threadId).pipe(Effect.map((thread) => ({ ...thread })))
      )),
]

