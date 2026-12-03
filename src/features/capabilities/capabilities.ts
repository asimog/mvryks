import { defineExecutable } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { capabilitiesListContract, capabilitiesSearchContract, capabilitiesDescribeContract } from "./contract.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(capabilitiesListContract, ({ input, actor, catalogue }) =>
      Effect.sync(() =>
        catalogue.list({
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(actor ? { actorRole: actor.role } : {})
        })
      )),
  defineExecutable(capabilitiesSearchContract, ({ input, actor, catalogue }) =>
      Effect.sync(() =>
        catalogue.search(input.query, actor ? { actorRole: actor.role } : undefined)
      )),
  defineExecutable(capabilitiesDescribeContract, ({ input, actor, catalogue }) => catalogue.describeEffect(input.name, actor)),
]

