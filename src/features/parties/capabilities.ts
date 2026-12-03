import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { partyCreateContract, partyListContract, partyLinkToMatterContract } from "./contract.ts"
import * as Effect from "effect/Effect"
import { PartyService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(partyCreateContract, ({ input, actor }) =>
      PartyService.use((s) =>
        s
          .create(requireActor(actor, "party.create"), {
            name: input.name,
            role: input.role,
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.email !== undefined ? { email: input.email } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {})
          })
          .pipe(Effect.map((party) => ({ ...party })))
      )),
  defineExecutable(partyListContract, ({ input, actor }) =>
      PartyService.use((s) =>
        s.list(
          requireActor(actor, "party.list"),
          input.matterId !== undefined ? { matterId: input.matterId } : undefined
        )
      )),
  defineExecutable(partyLinkToMatterContract, ({ input, actor }) =>
      PartyService.use((s) =>
        s
          .linkToMatter(requireActor(actor, "party.linkToMatter"), {
            partyId: input.partyId,
            matterId: input.matterId,
            ...(input.role !== undefined ? { role: input.role } : {})
          })
          .pipe(Effect.map((party) => ({ ...party })))
      )),
]

