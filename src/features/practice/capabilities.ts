import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { practicePlanContract, practiceInstallContract, providerListContract, providerRouteContract } from "./contract.ts"
import { PracticeConfigService } from "./service.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(practicePlanContract, ({ input, actor }) =>
      PracticeConfigService.use((s) =>
        s.plan({ actor: requireActor(actor, "practice.plan"), description: input.description }).pipe(
          Effect.map((plan) => ({ ...plan }))
        )
      )),
  defineExecutable(practiceInstallContract, ({ input, actor }) =>
      PracticeConfigService.use((s) =>
        s
          .install({
            actor: requireActor(actor, "practice.install"),
            planJson: input.planJson,
            approvalId: input.approvalId
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )),
  defineExecutable(providerListContract, ({ input }) =>
      PracticeConfigService.use((s) =>
        s
          .providers(input.contract ? { contract: input.contract } : {})
          .pipe(
            Effect.map((entries) =>
              entries.map((entry) => ({
                ...entry,
                providers: entry.providers.map((provider) => ({ ...provider }))
              }))
            )
          )
      )),
  defineExecutable(providerRouteContract, ({ input, actor }) =>
      PracticeConfigService.use((s) =>
        s
          .routeProvider({
            actor: requireActor(actor, "provider.route"),
            contract: input.contract,
            providerId: input.providerId
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )),
]

