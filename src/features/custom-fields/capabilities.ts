import { defineExecutable, requireActor  } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { customFieldDefineContract, customFieldUpdateDefinitionContract, customFieldListContract, customFieldGetValuesContract, customFieldSetValueContract, customFieldSuggestDefinitionContract, customFieldSuggestionsContract, customFieldAcceptSuggestionContract } from "./contract.ts"
import * as Effect from "effect/Effect"
import { CustomFieldService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(customFieldDefineContract, ({ input, actor }) =>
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
      )),
  defineExecutable(customFieldUpdateDefinitionContract, ({ input, actor }) =>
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
      )),
  defineExecutable(customFieldListContract, ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s.listDefinitions(
          requireActor(actor, "customField.list"),
          input.entityKind !== undefined ? { entityKind: input.entityKind } : undefined
        )
      )),
  defineExecutable(customFieldGetValuesContract, ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s.getValues(requireActor(actor, "customField.getValues"), {
          entityKind: input.entityKind,
          entityId: input.entityId
        }).pipe(Effect.map((items) => items.map((item) => ({ ...item }))))
      )),
  defineExecutable(customFieldSetValueContract, ({ input, actor }) =>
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
      )),
  defineExecutable(customFieldSuggestDefinitionContract, ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s
          .suggestDefinition(requireActor(actor, "customField.suggestDefinition"), {
            payload: input.payload,
            rationale: input.rationale
          })
          .pipe(Effect.map((suggestion) => ({ ...suggestion })))
      )),
  defineExecutable(customFieldSuggestionsContract, ({ actor }) =>
      CustomFieldService.use((s) =>
        s.listSuggestions(requireActor(actor, "customField.suggestions")).pipe(
          Effect.map((items) => items.map((item) => ({ ...item })))
        )
      )),
  defineExecutable(customFieldAcceptSuggestionContract, ({ input, actor }) =>
      CustomFieldService.use((s) =>
        s
          .acceptSuggestion(requireActor(actor, "customField.acceptSuggestion"), input.definitionId)
          .pipe(Effect.map((definition) => ({ ...definition })))
      )),
]

