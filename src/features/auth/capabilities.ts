import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { authTokenCreateContract, authTokenListContract, authTokenRevokeContract } from "./contract.ts"
import { AuthService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(authTokenCreateContract, ({ input, actor }) =>
      AuthService.use((s) =>
        s.issueToken(requireActor(actor, "auth.token.create"), {
          ...(input.userHandle !== undefined ? { userHandle: input.userHandle } : {}),
          ...(input.ttlHours !== undefined ? { ttlHours: input.ttlHours } : {}),
          ...(input.name !== undefined ? { name: input.name } : {})
        })
      )),
  defineExecutable(authTokenListContract, ({ input, actor }) =>
      AuthService.use((s) =>
        s.listTokens(
          requireActor(actor, "auth.token.list"),
          input.userHandle !== undefined ? { userHandle: input.userHandle } : undefined
        )
      )),
  defineExecutable(authTokenRevokeContract, ({ input, actor }) =>
      AuthService.use((s) => s.revokeToken(requireActor(actor, "auth.token.revoke"), input.tokenId))),
]

