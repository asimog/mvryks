import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { knowledgeIndexDocumentContract, knowledgeQueryContract, knowledgeRemoveDocumentContract, knowledgeStatusContract } from "./contract.ts"
import * as Effect from "effect/Effect"
import { KnowledgeService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(knowledgeIndexDocumentContract, ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s
          .indexDocument({
            actor: requireActor(actor, "knowledge.indexDocument"),
            matterId: input.matterId,
            documentId: input.documentId,
            ...(input.providerId !== undefined ? { providerId: input.providerId } : {})
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )),
  defineExecutable(knowledgeQueryContract, ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s.query({
          actor: requireActor(actor, "knowledge.query"),
          matterId: input.matterId,
          query: input.query,
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.providerId !== undefined ? { providerId: input.providerId } : {})
        })
      )),
  defineExecutable(knowledgeRemoveDocumentContract, ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s.removeDocument({
          actor: requireActor(actor, "knowledge.removeDocument"),
          documentId: input.documentId
        })
      )),
  defineExecutable(knowledgeStatusContract, ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s
          .status({
            actor: requireActor(actor, "knowledge.status"),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {})
          })
          .pipe(Effect.map((status) => ({ ...status })))
      )),
]

