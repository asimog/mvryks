import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { actorCreateStaffContract, actorListContract, actorSetUserActiveContract } from "./contract.ts"
import { ActorService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(actorCreateStaffContract, ({ input, actor }) =>
      ActorService.use((s) =>
        s.createStaffUser(requireActor(actor, "actor.createStaff"), {
          handle: input.handle,
          displayName: input.displayName,
          ...(input.email !== undefined ? { email: input.email } : {})
        })
      )),
  defineExecutable(actorListContract, ({ actor }) => ActorService.use((s) => s.listUsers(requireActor(actor, "actor.list")))),
  defineExecutable(actorSetUserActiveContract, ({ input, actor }) =>
      ActorService.use((s) =>
        s.setUserActive(requireActor(actor, "actor.setUserActive"), input.userIdOrHandle, input.active)
      )),
]

