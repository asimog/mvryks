import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { memoryProposeContract, memoryListContract, memoryPromoteContract } from "./contract.ts"
import { StructuredMemoryService } from "./service.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(memoryProposeContract, ({ input, actor }) =>
      StructuredMemoryService.use((s) =>
        s
          .propose(requireActor(actor, "memory.propose"), {
            scopeKind: input.scopeKind,
            category: input.category,
            content: input.content,
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.sourceRefs !== undefined ? { sourceRefs: input.sourceRefs } : {}),
            ...(input.verificationState !== undefined ? { verificationState: input.verificationState } : {}),
            ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
          })
          .pipe(Effect.map((entry) => ({ ...entry })))
      )),
  defineExecutable(memoryListContract, ({ input, actor }) =>
      StructuredMemoryService.use((s) =>
        s
          .list(requireActor(actor, "memory.list"), {
            ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.category !== undefined ? { category: input.category as never } : {}),
            ...(input.verificationState !== undefined
              ? { verificationState: input.verificationState as never }
              : {})
          })
          .pipe(Effect.map((entries) => entries.map((entry) => ({ ...entry }))))
      )),
  defineExecutable(memoryPromoteContract, ({ input, actor }) =>
      StructuredMemoryService.use((s) =>
        s
          .promote(requireActor(actor, "memory.promote"), {
            entryId: input.entryId,
            verificationState: input.verificationState,
            ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
          })
          .pipe(Effect.map((entry) => ({ ...entry })))
      )),
]

