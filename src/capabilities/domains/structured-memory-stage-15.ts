/** Generated capability domain: Structured memory (Stage 15). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { MemoryProposeInputSchema, GenericRecordOutputSchema, MemoryListInputSchema, GenericArrayOutputSchema, MemoryPromoteInputSchema } from "../schemas.ts";
import { StructuredMemoryService } from "../../services/StructuredMemoryService.ts";
import * as Effect from "effect/Effect";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Structured memory (Stage 15)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "memory.propose",
      category: "memory",
      description: "Propose a structured matter or firm memory entry with provenance",
      inputSchema: MemoryProposeInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks memory propose",
      desktopChannel: "mvryks:memory:propose",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      StructuredMemoryService.use((s) =>
        s
          .propose(requireActor(actor, "memory.propose"), {
            scopeKind: input.scopeKind,
            category: input.category,
            content: input.content,
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.sourceRefs !== undefined ? { sourceRefs: input.sourceRefs } : {}),
            ...(input.verificationState !== undefined ? { verificationState: input.verificationState } : {}),
            ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
          })
          .pipe(Effect.map((entry) => ({ ...entry })))
      )
  ),
  defineExecutable(
    {
      name: "memory.list",
      category: "memory",
      description: "List structured memory entries with verification state and provenance",
      inputSchema: MemoryListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks memory list",
      desktopChannel: "mvryks:memory:list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      StructuredMemoryService.use((s) =>
        s
          .list(requireActor(actor, "memory.list"), {
            ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.category !== undefined ? { category: input.category as never } : {}),
            ...(input.verificationState !== undefined
              ? { verificationState: input.verificationState as never }
              : {})
          })
          .pipe(Effect.map((entries) => entries.map((entry) => ({ ...entry }))))
      )
  ),
  defineExecutable(
    {
      name: "memory.promote",
      category: "memory",
      description: "Promote a memory entry; accepted facts and decisions require human approval for agents",
      inputSchema: MemoryPromoteInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks memory promote",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      StructuredMemoryService.use((s) =>
        s
          .promote(requireActor(actor, "memory.promote"), {
            entryId: input.entryId,
            verificationState: input.verificationState,
            ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
          })
          .pipe(Effect.map((entry) => ({ ...entry })))
      )
  ),





];
