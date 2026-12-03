import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { contextAssembleContract, contextSetFirmPolicyContract, contextSetLawyerProfileContract } from "./contract.ts"
import { ContextAssembler } from "./service.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(contextAssembleContract, ({ input, actor, assignment }) =>
      ContextAssembler.use((s) =>
        s
          .assemble({
            actorHandle: requireActor(actor, "context.assemble").handle,
            ...(assignment !== undefined ? { assignment } : {}),
            purpose: input.purpose ?? "general",
            ...(input.matterIds !== undefined ? { matterIds: input.matterIds } : {}),
            ...(input.threadId !== undefined ? { threadId: input.threadId } : {})
          })
          .pipe(Effect.map((context) => ({ ...context })))
      )),
  defineExecutable(contextSetFirmPolicyContract, ({ input, actor }) =>
      ContextAssembler.use((s) =>
        s
          .setFirmPolicy(requireActor(actor, "context.setFirmPolicy"), {
            name: input.name,
            fields: input.fields,
            ...(input.id !== undefined ? { id: input.id } : {}),
            ...(input.jurisdiction !== undefined ? { jurisdiction: input.jurisdiction } : {}),
            ...(input.matterTypeSlug !== undefined ? { matterTypeSlug: input.matterTypeSlug } : {}),
            ...(input.practiceAreaSlug !== undefined ? { practiceAreaSlug: input.practiceAreaSlug } : {}),
            ...(input.active !== undefined ? { active: input.active } : {})
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )),
  defineExecutable(contextSetLawyerProfileContract, ({ input, actor }) =>
      ContextAssembler.use((s) =>
        s
          .setLawyerProfile(requireActor(actor, "context.setLawyerProfile"), {
            userHandle: input.userHandle,
            fields: input.fields
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )),
]

