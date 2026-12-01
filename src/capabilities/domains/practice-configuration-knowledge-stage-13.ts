/** Generated capability domain: Practice Configuration & Knowledge (Stage 13). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { PracticePlanInputSchema, GenericRecordOutputSchema, PracticeInstallInputSchema, KnowledgeIndexInputSchema, KnowledgeQueryInputSchema, GenericArrayOutputSchema, KnowledgeRemoveInputSchema, KnowledgeStatusInputSchema, AuthorityRecordInputSchema, EmptyInputSchema, AuthorityCitationInputSchema, AuthorityCompareInputSchema } from "../schemas.ts";
import { PracticeConfigService } from "../../services/PracticeConfigService.ts";
import * as Effect from "effect/Effect";
import { KnowledgeService } from "../../services/KnowledgeService.ts";
import { LegalAuthorityService } from "../../services/LegalAuthorityService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Practice Configuration & Knowledge (Stage 13)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "practice.plan",
      category: "practice",
      description: "Turn a natural-language practice description into an approvable installation plan",
      inputSchema: PracticePlanInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice plan",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PracticeConfigService.use((s) =>
        s.plan({ actor: requireActor(actor, "practice.plan"), description: input.description }).pipe(
          Effect.map((plan) => ({ ...plan }))
        )
      )
  ),
  defineExecutable(
    {
      name: "practice.install",
      category: "practice",
      description: "Install an approved practice configuration plan (owner-only hash-bound approval)",
      inputSchema: PracticeInstallInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: true },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice install",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PracticeConfigService.use((s) =>
        s
          .install({
            actor: requireActor(actor, "practice.install"),
            planJson: input.planJson,
            approvalId: input.approvalId
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )
  ),
  defineExecutable(
    {
      name: "knowledge.indexDocument",
      category: "knowledge",
      description: "Index a tracked matter document for hybrid retrieval",
      inputSchema: KnowledgeIndexInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge index",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s
          .indexDocument({
            actor: requireActor(actor, "knowledge.indexDocument"),
            matterId: input.matterId,
            documentId: input.documentId,
            ...(input.providerId !== undefined ? { providerId: input.providerId } : {})
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )
  ),
  defineExecutable(
    {
      name: "knowledge.query",
      category: "knowledge",
      description: "Query the matter knowledge index with source-linked retrieval hits",
      inputSchema: KnowledgeQueryInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge query",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s.query({
          actor: requireActor(actor, "knowledge.query"),
          matterId: input.matterId,
          query: input.query,
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.providerId !== undefined ? { providerId: input.providerId } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "knowledge.removeDocument",
      category: "knowledge",
      description: "Remove a document from the matter knowledge index",
      inputSchema: KnowledgeRemoveInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge remove",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s.removeDocument({
          actor: requireActor(actor, "knowledge.removeDocument"),
          documentId: input.documentId
        })
      )
  ),
  defineExecutable(
    {
      name: "knowledge.status",
      category: "knowledge",
      description: "Show knowledge index status for a matter or the firm",
      inputSchema: KnowledgeStatusInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks knowledge status",
      desktopChannel: "mvryks:knowledge:status",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      KnowledgeService.use((s) =>
        s
          .status({
            actor: requireActor(actor, "knowledge.status"),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {})
          })
          .pipe(Effect.map((status) => ({ ...status })))
      )
  ),
  defineExecutable(
    {
      name: "authority.record",
      category: "authority",
      description: "Record legal authority metadata (binding status, court, hierarchy, treatment)",
      inputSchema: AuthorityRecordInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority record",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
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
      )
  ),
  defineExecutable(
    {
      name: "authority.list",
      category: "authority",
      description: "List recorded legal authorities",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority list",
      mcpExposedByDefault: false
    },
    () => LegalAuthorityService.use((s) => s.list)
  ),
  defineExecutable(
    {
      name: "authority.resolveCitation",
      category: "authority",
      description: "Resolve a citation against recorded legal authority metadata",
      inputSchema: AuthorityCitationInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority resolve",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      LegalAuthorityService.use((s) =>
        s.resolveCitation(requireActor(actor, "authority.resolveCitation"), input.citation).pipe(
          Effect.map((record) => ({ ...record }))
        )
      )
  ),
  defineExecutable(
    {
      name: "authority.compare",
      category: "authority",
      description: "Compare two authorities: binding/newer/higher court outranks older pack material",
      inputSchema: AuthorityCompareInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks authority compare",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      LegalAuthorityService.use((s) =>
        s.compare(requireActor(actor, "authority.compare"), { leftId: input.leftId, rightId: input.rightId })
      )
  ),





];
