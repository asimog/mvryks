import { defineExecutable, requireActor } from "../catalogue-core.ts"
import type { CapabilityEntry } from "../catalogue-core.ts"
import {
  GenericArrayOutputSchema,
  GenericRecordOutputSchema,
  ProviderListInputSchema,
  ProviderRouteInputSchema
} from "../schemas.ts"
import { PracticeConfigService } from "../../services/PracticeConfigService.ts"
import * as Effect from "effect/Effect"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(
    {
      name: "provider.list",
      category: "practice",
      description: "List provider contracts, contributing providers, routing, and selection state",
      inputSchema: ProviderListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call provider.list",
      desktopChannel: "mvryks:provider:registry:list",
      mcpExposedByDefault: true
    },
    ({ input }) =>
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
      )
  ),
  defineExecutable(
    {
      name: "provider.route",
      category: "practice",
      description: "Route one provider contract to a specific provider (owner only)",
      inputSchema: ProviderRouteInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call provider.route",
      desktopChannel: "mvryks:provider:registry:route",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PracticeConfigService.use((s) =>
        s
          .routeProvider({
            actor: requireActor(actor, "provider.route"),
            contract: input.contract,
            providerId: input.providerId
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )
  )
]
