/** Generated capability domain: Context assembly (Stage 10/15). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { ContextAssembleInputSchema, GenericRecordOutputSchema, ContextSetFirmPolicyInputSchema, ContextSetLawyerProfileInputSchema } from "../schemas.ts";
import { ContextAssembler } from "../../services/ContextAssembler.ts";
import * as Effect from "effect/Effect";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Context assembly (Stage 10/15)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "context.assemble",
      category: "context",
      description: "Assemble authorized legal context (tiers, matter config, firm/lawyer profile, extensions) before a turn",
      inputSchema: ContextAssembleInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks context assemble",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      ContextAssembler.use((s) =>
        s
          .assemble({
            actorHandle: requireActor(actor, "context.assemble").handle,
            ...(assignment !== undefined ? { assignment } : {}),
            purpose: input.purpose ?? "general",
            ...(input.matterIds !== undefined ? { matterIds: input.matterIds } : {}),
            ...(input.threadId !== undefined ? { threadId: input.threadId } : {})
          })
          .pipe(Effect.map((context) => ({ ...context })))
      )
  ),
  defineExecutable(
    {
      name: "context.setFirmPolicy",
      category: "context",
      description: "Set firm legal context policy (jurisdiction/law defaults) for assembly",
      inputSchema: ContextSetFirmPolicyInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks context policy set",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ContextAssembler.use((s) =>
        s
          .setFirmPolicy(requireActor(actor, "context.setFirmPolicy"), {
            name: input.name,
            fields: input.fields,
            ...(input.id !== undefined ? { id: input.id } : {}),
            ...(input.jurisdiction !== undefined ? { jurisdiction: input.jurisdiction } : {}),
            ...(input.matterTypeSlug !== undefined ? { matterTypeSlug: input.matterTypeSlug } : {}),
            ...(input.practiceAreaSlug !== undefined ? { practiceAreaSlug: input.practiceAreaSlug } : {}),
            ...(input.active !== undefined ? { active: input.active } : {})
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )
  ),
  defineExecutable(
    {
      name: "context.setLawyerProfile",
      category: "context",
      description: "Set a lawyer profile's legal context defaults",
      inputSchema: ContextSetLawyerProfileInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks context profile set",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ContextAssembler.use((s) =>
        s
          .setLawyerProfile(requireActor(actor, "context.setLawyerProfile"), {
            userHandle: input.userHandle,
            fields: input.fields
          })
          .pipe(Effect.map((result) => ({ ...result })))
      )
  ),





];
