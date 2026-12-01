/** Generated capability domain: Extensible Legal Domain (Stage 14). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { EmptyInputSchema, GenericArrayOutputSchema, MatterTypeCreateInputSchema, GenericRecordOutputSchema, MatterTypeUpdateInputSchema, PracticeAreaCreateInputSchema, PracticeAreaUpdateInputSchema, MatterIdInputSchema, MatterLegalContextSetInputSchema, PartyCreateInputSchema, PartyListInputSchema, PartyLinkInputSchema, CustomFieldDefineInputSchema, CustomFieldUpdateInputSchema, CustomFieldListInputSchema, CustomFieldValuesInputSchema, CustomFieldSetValueInputSchema, CustomFieldSuggestInputSchema, CustomFieldIdInputSchema } from "../schemas.ts";
import { MatterTypeService } from "../../services/MatterTypeService.ts";
import * as Effect from "effect/Effect";
import { PracticeAreaService } from "../../services/PracticeAreaService.ts";
import { MatterService } from "../../services/MatterService.ts";
import { PartyService } from "../../services/PartyService.ts";
import { CustomFieldService } from "../../services/CustomFieldService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Extensible Legal Domain (Stage 14)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "matterType.list",
      category: "matterType",
      description: "List configurable matter types",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter-type list",
      desktopChannel: "mvryks:matterType:list",
      mcpExposedByDefault: false
    },
    () => MatterTypeService.use((s) => s.list)
  ),
  defineExecutable(
    {
      name: "matterType.create",
      category: "matterType",
      description: "Create a configurable matter type without a schema change (owner only)",
      inputSchema: MatterTypeCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter-type add",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterTypeService.use((s) =>
        s
          .create(requireActor(actor, "matterType.create"), {
            slug: input.slug,
            name: input.name,
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {})
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "matterType.update",
      category: "matterType",
      description: "Rename, reorder, or deactivate a matter type (owner only)",
      inputSchema: MatterTypeUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matterType.update",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterTypeService.use((s) =>
        s
          .update(requireActor(actor, "matterType.update"), {
            matterTypeId: input.matterTypeId,
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            ...(input.active !== undefined ? { active: input.active } : {})
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "practiceArea.list",
      category: "practiceArea",
      description: "List configurable practice areas",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice-area list",
      desktopChannel: "mvryks:practiceArea:list",
      mcpExposedByDefault: false
    },
    () => PracticeAreaService.use((s) => s.list)
  ),
  defineExecutable(
    {
      name: "practiceArea.create",
      category: "practiceArea",
      description: "Create a configurable practice area (owner only)",
      inputSchema: PracticeAreaCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks practice-area add",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PracticeAreaService.use((s) =>
        s
          .create(requireActor(actor, "practiceArea.create"), {
            slug: input.slug,
            name: input.name,
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {})
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "practiceArea.update",
      category: "practiceArea",
      description: "Rename or deactivate a practice area (owner only)",
      inputSchema: PracticeAreaUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call practiceArea.update",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PracticeAreaService.use((s) =>
        s
          .update(requireActor(actor, "practiceArea.update"), {
            practiceAreaId: input.practiceAreaId,
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            ...(input.active !== undefined ? { active: input.active } : {})
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "matter.legalContext.get",
      category: "matter",
      description: "Get a Matter's matter type, practice areas, jurisdictions, governing laws, and forums",
      inputSchema: MatterIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.legalContext.get",
      desktopChannel: "mvryks:matter:legalContext",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) =>
        s
          .getLegalContext(requireActor(actor, "matter.legalContext.get"), input.matterId)
          .pipe(Effect.map((context) => ({ ...context })))
      )
  ),
  defineExecutable(
    {
      name: "matter.setLegalContext",
      category: "matter",
      description: "Set a Matter's matter type, practice areas, jurisdictions, governing laws, and forums",
      inputSchema: MatterLegalContextSetInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.setLegalContext",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) =>
        s
          .setLegalContext(requireActor(actor, "matter.setLegalContext"), {
            matterId: input.matterId,
            ...(input.jurisdictions !== undefined ? { jurisdictions: input.jurisdictions } : {}),
            ...(input.governingLaws !== undefined ? { governingLaws: input.governingLaws } : {}),
            ...(input.forums !== undefined ? { forums: input.forums } : {}),
            ...(input.matterTypeId !== undefined ? { matterTypeId: input.matterTypeId } : {}),
            ...(input.practiceAreaIds !== undefined ? { practiceAreaIds: input.practiceAreaIds } : {})
          })
          .pipe(Effect.map((context) => ({ ...context })))
      )
  ),
  defineExecutable(
    {
      name: "party.create",
      category: "party",
      description: "Create a party (distinct from clients) linked to a deduplicated contact",
      inputSchema: PartyCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks party add",
      desktopChannel: "mvryks:party:create",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PartyService.use((s) =>
        s
          .create(requireActor(actor, "party.create"), {
            name: input.name,
            role: input.role,
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.email !== undefined ? { email: input.email } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {})
          })
          .pipe(Effect.map((party) => ({ ...party })))
      )
  ),
  defineExecutable(
    {
      name: "party.list",
      category: "party",
      description: "List parties visible to the actor, optionally filtered by matter",
      inputSchema: PartyListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks party list",
      desktopChannel: "mvryks:party:list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PartyService.use((s) =>
        s.list(
          requireActor(actor, "party.list"),
          input.matterId !== undefined ? { matterId: input.matterId } : undefined
        )
      )
  ),
  defineExecutable(
    {
      name: "party.linkToMatter",
      category: "party",
      description: "Link a party to a Matter with a litigation or transaction role",
      inputSchema: PartyLinkInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks party link",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      PartyService.use((s) =>
        s
          .linkToMatter(requireActor(actor, "party.linkToMatter"), {
            partyId: input.partyId,
            matterId: input.matterId,
            ...(input.role !== undefined ? { role: input.role } : {})
          })
          .pipe(Effect.map((party) => ({ ...party })))
      )
  ),
  defineExecutable(
    {
      name: "customField.define",
      category: "customField",
      description: "Define a typed custom field for core records, matter types, users, or extensions",
      inputSchema: CustomFieldDefineInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field define",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s
          .define(requireActor(actor, "customField.define"), {
            name: input.name,
            label: input.label,
            dataType: input.dataType,
            entityKind: input.entityKind,
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.required !== undefined ? { required: input.required } : {}),
            ...(input.defaultValue !== undefined ? { defaultValue: input.defaultValue } : {}),
            ...(input.validationJson !== undefined ? { validationJson: input.validationJson } : {}),
            ...(input.allowedValues !== undefined ? { allowedValues: input.allowedValues } : {}),
            ...(input.matterTypes !== undefined ? { matterTypes: input.matterTypes } : {}),
            ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
            ...(input.editPermission !== undefined ? { editPermission: input.editPermission } : {}),
            ...(input.approvalRequired !== undefined ? { approvalRequired: input.approvalRequired } : {}),
            ...(input.sourceKind !== undefined ? { sourceKind: input.sourceKind } : {}),
            ...(input.sourceRef !== undefined ? { sourceRef: input.sourceRef } : {})
          })
          .pipe(Effect.map((definition) => ({ ...definition })))
      )
  ),
  defineExecutable(
    {
      name: "customField.updateDefinition",
      category: "customField",
      description: "Update a custom field definition (owner only; agents may only suggest)",
      inputSchema: CustomFieldUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call customField.updateDefinition",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s
          .updateDefinition(requireActor(actor, "customField.updateDefinition"), {
            definitionId: input.definitionId,
            ...(input.label !== undefined ? { label: input.label } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.required !== undefined ? { required: input.required } : {}),
            ...(input.validationJson !== undefined ? { validationJson: input.validationJson } : {}),
            ...(input.allowedValues !== undefined ? { allowedValues: input.allowedValues } : {}),
            ...(input.matterTypes !== undefined ? { matterTypes: input.matterTypes } : {}),
            ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
            ...(input.editPermission !== undefined ? { editPermission: input.editPermission } : {}),
            ...(input.approvalRequired !== undefined ? { approvalRequired: input.approvalRequired } : {}),
            ...(input.active !== undefined ? { active: input.active } : {})
          })
          .pipe(Effect.map((definition) => ({ ...definition })))
      )
  ),
  defineExecutable(
    {
      name: "customField.list",
      category: "customField",
      description: "List custom field definitions visible to the actor",
      inputSchema: CustomFieldListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field list",
      desktopChannel: "mvryks:customField:list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s.listDefinitions(
          requireActor(actor, "customField.list"),
          input.entityKind !== undefined ? { entityKind: input.entityKind } : undefined
        )
      )
  ),
  defineExecutable(
    {
      name: "customField.getValues",
      category: "customField",
      description: "Read custom field values for a matter, client, party, document, task, or hearing",
      inputSchema: CustomFieldValuesInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field values",
      desktopChannel: "mvryks:customField:values",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s.getValues(requireActor(actor, "customField.getValues"), {
          entityKind: input.entityKind,
          entityId: input.entityId
        }).pipe(Effect.map((items) => items.map((item) => ({ ...item }))))
      )
  ),
  defineExecutable(
    {
      name: "customField.setValue",
      category: "customField",
      description: "Set a validated custom field value subject to field permissions and approvals",
      inputSchema: CustomFieldSetValueInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field set",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s
          .setValue(requireActor(actor, "customField.setValue"), {
            definitionId: input.definitionId,
            entityKind: input.entityKind,
            entityId: input.entityId,
            value: input.value,
            ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
          })
          .pipe(Effect.map((value) => ({ ...value })))
      )
  ),
  defineExecutable(
    {
      name: "customField.suggestDefinition",
      category: "customField",
      description: "Propose a custom field definition without altering the authoritative definition",
      inputSchema: CustomFieldSuggestInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field suggest",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s
          .suggestDefinition(requireActor(actor, "customField.suggestDefinition"), {
            payload: input.payload,
            rationale: input.rationale
          })
          .pipe(Effect.map((suggestion) => ({ ...suggestion })))
      )
  ),
  defineExecutable(
    {
      name: "customField.suggestions",
      category: "customField",
      description: "List proposed custom field definitions (owner only)",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field suggestions",
      mcpExposedByDefault: false
    },
    ({ actor }) =>
      CustomFieldService.use((s) =>
        s.listSuggestions(requireActor(actor, "customField.suggestions")).pipe(
          Effect.map((items) => items.map((item) => ({ ...item })))
        )
      )
  ),
  defineExecutable(
    {
      name: "customField.acceptSuggestion",
      category: "customField",
      description: "Accept a proposed custom field definition (owner only)",
      inputSchema: CustomFieldIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks field accept-suggestion",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s
          .acceptSuggestion(requireActor(actor, "customField.acceptSuggestion"), input.definitionId)
          .pipe(Effect.map((definition) => ({ ...definition })))
      )
  ),





];
