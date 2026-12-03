import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { clientCreateContract, clientGetContract, clientListContract } from "./contract.ts"
import { ClientService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(clientCreateContract, ({ input, actor }) =>
      ClientService.use((s) =>
        s.createClient(requireActor(actor, "client.create"), {
          name: input.name,
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.referenceCode !== undefined ? { referenceCode: input.referenceCode } : {})
        })
      )),
  defineExecutable(clientGetContract, ({ input, actor }) =>
      ClientService.use((s) => s.getClient(requireActor(actor, "client.get"), input.clientId))),
  defineExecutable(clientListContract, ({ actor }) => ClientService.use((s) => s.listClients(requireActor(actor, "client.list")))),
]

