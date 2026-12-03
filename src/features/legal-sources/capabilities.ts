import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { authorityRecordContract, authorityListContract, authorityResolveCitationContract, authorityCompareContract } from "./contract.ts"
import * as Effect from "effect/Effect"
import { LegalAuthorityService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(authorityRecordContract, ({ input, actor }) =>
      LegalAuthorityService.use((s) =>
        s
          .record(requireActor(actor, "authority.record"), {
            citation: input.citation,
            title: input.title,
            ...(input.court !== undefined ? { court: input.court } : {}),
            ...(input.decidedAt !== undefined ? { decidedAt: input.decidedAt } : {}),
            ...(input.hierarchyRank !== undefined ? { hierarchyRank: input.hierarchyRank } : {}),
            ...(input.authorityKind !== undefined ? { authorityKind: input.authorityKind } : {}),
            ...(input.binding !== undefined ? { binding: input.binding } : {}),
            ...(input.treatment !== undefined ? { treatment: input.treatment } : {}),
            ...(input.sourceRef !== undefined ? { sourceRef: input.sourceRef } : {}),
            ...(input.extensionId !== undefined ? { extensionId: input.extensionId } : {})
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )),
  defineExecutable(authorityListContract, () => LegalAuthorityService.use((s) => s.list)),
  defineExecutable(authorityResolveCitationContract, ({ input, actor }) =>
      LegalAuthorityService.use((s) =>
        s.resolveCitation(requireActor(actor, "authority.resolveCitation"), input.citation).pipe(
          Effect.map((record) => ({ ...record }))
        )
      )),
  defineExecutable(authorityCompareContract, ({ input, actor }) =>
      LegalAuthorityService.use((s) =>
        s.compare(requireActor(actor, "authority.compare"), { leftId: input.leftId, rightId: input.rightId })
      )),
]

