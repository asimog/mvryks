import { createHash } from "node:crypto"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { ApprovalRequired, NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import { canViewCustomField, customFieldEditDecision } from "../../domain/customFieldPermissions.ts"
import { normalizeMatterTypeSelection } from "../../domain/matterTypeRefs.ts"
import type { ActorContext, PerformerKind } from "../../domain/models.ts"
import type { CustomFieldSeed } from "../../extensions/manifest.ts"
import { ApprovalService } from "../../services/ApprovalService.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"

export type CustomFieldDataType =
  | "text"
  | "long_text"
  | "number"
  | "currency"
  | "date"
  | "datetime"
  | "boolean"
  | "single_select"
  | "multi_select"
  | "url"

export type CustomFieldVisibility = "all" | "owner" | "staff"
export type CustomFieldEditPermission = "owner" | "owner_and_staff" | "agents_with_approval"

export interface CustomFieldDefinitionRecord {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly description: string
  readonly dataType: CustomFieldDataType
  readonly entityKind: string
  readonly required: boolean
  readonly defaultValue: unknown
  readonly validation: Readonly<Record<string, unknown>>
  readonly allowedValues: ReadonlyArray<string>
  readonly matterTypes: ReadonlyArray<string>
  readonly visibility: CustomFieldVisibility
  readonly editPermission: CustomFieldEditPermission
  readonly approvalRequired: boolean
  readonly readOnly: boolean
  readonly sourceKind: "core" | "matter_type" | "extension" | "user_firm"
  readonly sourceRef: string | null
  readonly active: boolean
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CustomFieldValueRecord {
  readonly id: string
  readonly definitionId: string
  readonly entityKind: string
  readonly entityId: string
  readonly value: unknown
  readonly provenance: Readonly<Record<string, unknown>>
  readonly updatedBy: string
  readonly performerKind: PerformerKind
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CustomFieldSuggestionRecord {
  readonly id: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly rationale: string
  readonly suggestedBy: string
  readonly status: string
  readonly createdAt: string
  readonly decidedBy: string | null
  readonly decidedAt: string | null
}

export interface DefineCustomFieldInput {
  readonly name: string
  readonly label: string
  readonly description?: string
  readonly dataType: CustomFieldDataType
  readonly entityKind: string
  readonly required?: boolean
  readonly defaultValue?: unknown
  readonly validationJson?: Readonly<Record<string, unknown>>
  readonly allowedValues?: ReadonlyArray<string>
  readonly matterTypes?: ReadonlyArray<string>
  readonly visibility?: CustomFieldVisibility
  readonly editPermission?: CustomFieldEditPermission
  readonly approvalRequired?: boolean
  readonly sourceKind?: "core" | "user_firm"
  readonly sourceRef?: string
}

export interface MatterConfigValueRecord {
  readonly name: string
  readonly value: unknown
  readonly matterTypes: ReadonlyArray<string>
}

interface DefinitionRow {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly description: string
  readonly data_type: CustomFieldDataType
  readonly entity_kind: string
  readonly required: number
  readonly default_value_json: string | null
  readonly validation_json: string
  readonly allowed_values_json: string
  readonly matter_types_json: string
  readonly visibility: CustomFieldVisibility
  readonly edit_permission: CustomFieldEditPermission
  readonly approval_required: number
  readonly read_only: number
  readonly source_kind: "core" | "matter_type" | "extension" | "user_firm"
  readonly source_ref: string | null
  readonly active: number
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

interface ValueRow {
  readonly id: string
  readonly definition_id: string
  readonly entity_kind: string
  readonly entity_id: string
  readonly value_json: string
  readonly provenance_json: string
  readonly updated_by: string
  readonly performer_kind: PerformerKind
  readonly created_at: string
  readonly updated_at: string
}

interface SuggestionRow {
  readonly id: string
  readonly payload_json: string
  readonly rationale: string
  readonly suggested_by: string
  readonly status: string
  readonly created_at: string
  readonly decided_by: string | null
  readonly decided_at: string | null
}

const mapDefinition = (row: DefinitionRow): CustomFieldDefinitionRecord => ({
  id: row.id,
  name: row.name,
  label: row.label,
  description: row.description,
  dataType: row.data_type,
  entityKind: row.entity_kind,
  required: row.required === 1,
  defaultValue: row.default_value_json === null ? null : (JSON.parse(row.default_value_json) as unknown),
  validation: JSON.parse(row.validation_json) as Readonly<Record<string, unknown>>,
  allowedValues: JSON.parse(row.allowed_values_json) as ReadonlyArray<string>,
  matterTypes: JSON.parse(row.matter_types_json) as ReadonlyArray<string>,
  visibility: row.visibility,
  editPermission: row.edit_permission,
  approvalRequired: row.approval_required === 1,
  readOnly: row.read_only === 1,
  sourceKind: row.source_kind,
  sourceRef: row.source_ref,
  active: row.active === 1,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const mapValue = (row: ValueRow): CustomFieldValueRecord => ({
  id: row.id,
  definitionId: row.definition_id,
  entityKind: row.entity_kind,
  entityId: row.entity_id,
  value: JSON.parse(row.value_json) as unknown,
  provenance: JSON.parse(row.provenance_json) as Readonly<Record<string, unknown>>,
  updatedBy: row.updated_by,
  performerKind: row.performer_kind,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const mapSuggestion = (row: SuggestionRow): CustomFieldSuggestionRecord => ({
  id: row.id,
  payload: JSON.parse(row.payload_json) as Readonly<Record<string, unknown>>,
  rationale: row.rationale,
  suggestedBy: row.suggested_by,
  status: row.status,
  createdAt: row.created_at,
  decidedBy: row.decided_by,
  decidedAt: row.decided_at
})

const NAME_PATTERN = /^[a-z][a-z0-9_]*$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const isValidDate = (value: string): boolean => {
  if (!DATE_PATTERN.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export const validateCustomFieldValue = (
  definition: Pick<CustomFieldDefinitionRecord, "dataType" | "validation" | "allowedValues">,
  value: unknown
): { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly reason: string } => {
  const validation = definition.validation
  const minLength = typeof validation.minLength === "number" ? validation.minLength : undefined
  const maxLength = typeof validation.maxLength === "number" ? validation.maxLength : undefined
  const min = typeof validation.min === "number" ? validation.min : undefined
  const max = typeof validation.max === "number" ? validation.max : undefined

  switch (definition.dataType) {
    case "text":
    case "long_text": {
      if (typeof value !== "string") return { ok: false, reason: "expected a string" }
      if (minLength !== undefined && value.length < minLength) return { ok: false, reason: `minimum length is ${minLength}` }
      if (maxLength !== undefined && value.length > maxLength) return { ok: false, reason: `maximum length is ${maxLength}` }
      return { ok: true, value }
    }
    case "number":
    case "currency": {
      if (typeof value !== "number" || !Number.isFinite(value)) return { ok: false, reason: "expected a finite number" }
      if (min !== undefined && value < min) return { ok: false, reason: `minimum is ${min}` }
      if (max !== undefined && value > max) return { ok: false, reason: `maximum is ${max}` }
      if (definition.dataType === "currency") {
        const currency = typeof validation.currency === "string" ? validation.currency : undefined
        if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) {
          return { ok: false, reason: "validation.currency must be an ISO 4217 code" }
        }
      }
      return { ok: true, value }
    }
    case "date":
      return typeof value === "string" && isValidDate(value)
        ? { ok: true, value }
        : { ok: false, reason: "expected a YYYY-MM-DD date" }
    case "datetime": {
      if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
        return { ok: false, reason: "expected an ISO 8601 datetime" }
      }
      return { ok: true, value }
    }
    case "boolean":
      return typeof value === "boolean" ? { ok: true, value } : { ok: false, reason: "expected a boolean" }
    case "single_select":
      return typeof value === "string" && definition.allowedValues.includes(value)
        ? { ok: true, value }
        : { ok: false, reason: `expected one of: ${definition.allowedValues.join(", ")}` }
    case "multi_select": {
      if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string")) {
        return { ok: false, reason: "expected an array of strings" }
      }
      const unique = Array.from(new Set(value as ReadonlyArray<string>))
      const invalid = unique.filter((entry) => !definition.allowedValues.includes(entry))
      return invalid.length > 0
        ? { ok: false, reason: `values outside allowed set: ${invalid.join(", ")}` }
        : { ok: true, value: unique }
    }
    case "url": {
      if (typeof value !== "string") return { ok: false, reason: "expected a URL string" }
      try {
        const parsed = new URL(value)
        return parsed.protocol === "http:" || parsed.protocol === "https:"
          ? { ok: true, value }
          : { ok: false, reason: "URL must use http or https" }
      } catch {
        return { ok: false, reason: "invalid URL" }
      }
    }
  }
}

export const customFieldValueHash = (input: {
  readonly definitionId: string
  readonly entityKind: string
  readonly entityId: string
  readonly value: unknown
}): string =>
  createHash("sha256")
    .update(JSON.stringify({
      definitionId: input.definitionId,
      entityKind: input.entityKind,
      entityId: input.entityId,
      value: input.value
    }))
    .digest("hex")

export class CustomFieldService extends Context.Service<
  CustomFieldService,
  {
    readonly define: (
      actor: ActorContext,
      input: DefineCustomFieldInput
    ) => Effect.Effect<CustomFieldDefinitionRecord, Unauthorized | ValidationFailed | StorageError>
    readonly updateDefinition: (
      actor: ActorContext,
      input: {
        readonly definitionId: string
        readonly label?: string
        readonly description?: string
        readonly required?: boolean
        readonly validationJson?: Readonly<Record<string, unknown>>
        readonly allowedValues?: ReadonlyArray<string>
        readonly matterTypes?: ReadonlyArray<string>
        readonly visibility?: CustomFieldVisibility
        readonly editPermission?: CustomFieldEditPermission
        readonly approvalRequired?: boolean
        readonly active?: boolean
      }
    ) => Effect.Effect<CustomFieldDefinitionRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly getDefinition: (
      definitionId: string
    ) => Effect.Effect<CustomFieldDefinitionRecord, NotFound | StorageError>
    readonly listDefinitions: (
      actor: ActorContext,
      input?: { readonly entityKind?: string }
    ) => Effect.Effect<ReadonlyArray<CustomFieldDefinitionRecord>, StorageError>
    readonly getValues: (
      actor: ActorContext,
      input: { readonly entityKind: string; readonly entityId: string }
    ) => Effect.Effect<ReadonlyArray<CustomFieldValueRecord>, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly setValue: (
      actor: ActorContext,
      input: {
        readonly definitionId: string
        readonly entityKind: string
        readonly entityId: string
        readonly value: unknown
        readonly approvalId?: string
      }
    ) => Effect.Effect<
      CustomFieldValueRecord,
      NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError
    >
    readonly suggestDefinition: (
      actor: ActorContext,
      input: { readonly payload: Readonly<Record<string, unknown>>; readonly rationale: string }
    ) => Effect.Effect<CustomFieldSuggestionRecord, ValidationFailed | StorageError>
    readonly listSuggestions: (
      actor: ActorContext
    ) => Effect.Effect<ReadonlyArray<CustomFieldSuggestionRecord>, Unauthorized | StorageError>
    readonly acceptSuggestion: (
      actor: ActorContext,
      suggestionId: string
    ) => Effect.Effect<CustomFieldDefinitionRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly applyExtensionSeeds: (input: {
      readonly actorUserId: string
      readonly extensionId: string
      readonly seeds: ReadonlyArray<CustomFieldSeed>
    }) => Effect.Effect<number, Unauthorized | ValidationFailed | StorageError>
    readonly setExtensionReadOnly: (
      extensionId: string,
      readOnly: boolean
    ) => Effect.Effect<number, StorageError>
    readonly listMatterValues: (
      matterId: string
    ) => Effect.Effect<ReadonlyArray<MatterConfigValueRecord>, StorageError>
  }
>()("mvryks/CustomFieldService") {
  static readonly layer: Layer.Layer<
    CustomFieldService,
    never,
    SqlClient.SqlClient | AuditService | ApprovalService
  > = Layer.effect(
    CustomFieldService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService
      const approvals = yield* ApprovalService

      const resolveMatterTypeIds = Effect.fn("CustomFieldService.resolveMatterTypeIds")(function*(
        values: ReadonlyArray<string> | undefined
      ) {
        const rows = yield* sql<{ readonly id: string; readonly slug: string }>`
          SELECT id, slug FROM matter_types
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.resolveMatterTypeIds")))
        const lookup = new Map<string, string>()
        for (const row of rows) {
          lookup.set(row.id, row.id)
          lookup.set(row.id.toLowerCase(), row.id)
          lookup.set(row.slug, row.id)
          lookup.set(row.slug.toLowerCase(), row.id)
        }
        const selection = normalizeMatterTypeSelection(
          values,
          (value) => lookup.get(value) ?? lookup.get(value.toLowerCase()) ?? null
        )
        if (selection.unknown.length > 0) {
          return yield* new ValidationFailed({
            field: "matterTypes",
            reason: `Unknown matter type reference(s): ${selection.unknown.join(", ")}`
          })
        }
        return selection.ids
      })

      const loadDefinitionRow = (definitionId: string) =>
        sql<DefinitionRow>`
          SELECT id, name, label, description, data_type, entity_kind, required, default_value_json,
                 validation_json, allowed_values_json, matter_types_json, visibility, edit_permission, approval_required,
                 read_only, source_kind, source_ref, active, created_by, created_at, updated_at
          FROM custom_field_definitions
          WHERE id = ${definitionId}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.loadDefinition")))

      const getDefinition = Effect.fn("CustomFieldService.getDefinition")(function*(definitionId: string) {
        const rows = yield* loadDefinitionRow(definitionId)
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "CustomFieldDefinition", id: definitionId })
        return mapDefinition(row)
      })

      const requireEntityAccess = (actor: ActorContext, entityKind: string, entityId: string) =>
        Effect.gen(function*() {
          switch (entityKind) {
            case "matter": {
              const matter = yield* requireMatterAccess(sql, actor, entityId, "customField")
              return matter.id as string | null
            }
            case "document": {
              const rows = yield* sql<{ readonly matter_id: string }>`
                SELECT matter_id FROM documents WHERE id = ${entityId} LIMIT 1
              `.pipe(Effect.mapError(toStorageError("CustomFieldService.entity.document")))
              const matterId = rows[0]?.matter_id
              if (!matterId) return yield* new NotFound({ entity: "Document", id: entityId })
              yield* requireMatterAccess(sql, actor, matterId, "customField")
              return matterId
            }
            case "task": {
              const rows = yield* sql<{ readonly matter_id: string }>`
                SELECT matter_id FROM tasks WHERE id = ${entityId} LIMIT 1
              `.pipe(Effect.mapError(toStorageError("CustomFieldService.entity.task")))
              const matterId = rows[0]?.matter_id
              if (!matterId) return yield* new NotFound({ entity: "Task", id: entityId })
              yield* requireMatterAccess(sql, actor, matterId, "customField")
              return matterId
            }
            case "hearing": {
              const rows = yield* sql<{ readonly matter_id: string }>`
                SELECT matter_id FROM hearings WHERE id = ${entityId} LIMIT 1
              `.pipe(Effect.mapError(toStorageError("CustomFieldService.entity.hearing")))
              const matterId = rows[0]?.matter_id
              if (!matterId) return yield* new NotFound({ entity: "Hearing", id: entityId })
              yield* requireMatterAccess(sql, actor, matterId, "customField")
              return matterId
            }
            case "client": {
              const rows = yield* sql<{ readonly id: string }>`
                SELECT id FROM clients WHERE id = ${entityId} LIMIT 1
              `.pipe(Effect.mapError(toStorageError("CustomFieldService.entity.client")))
              if (!rows[0]) return yield* new NotFound({ entity: "Client", id: entityId })
              return null
            }
            case "party": {
              const rows = yield* sql<{ readonly matter_id: string | null }>`
                SELECT matter_id FROM parties WHERE id = ${entityId} LIMIT 1
              `.pipe(Effect.mapError(toStorageError("CustomFieldService.entity.party")))
              const row = rows[0]
              if (!row) return yield* new NotFound({ entity: "Party", id: entityId })
              if (row.matter_id) {
                yield* requireMatterAccess(sql, actor, row.matter_id, "customField")
              }
              return row.matter_id
            }
            default:
              return yield* new ValidationFailed({
                field: "entityKind",
                reason: `Unsupported custom field entityKind "${entityKind}"`
              })
          }
        })

      const visibleTo = (
        definition: CustomFieldDefinitionRecord,
        actor: ActorContext
      ): boolean => canViewCustomField(actor, definition)

      const authorizeEdit = (
        definition: CustomFieldDefinitionRecord,
        actor: ActorContext
      ): Effect.Effect<boolean, Unauthorized> => {
        const decision = customFieldEditDecision(actor, definition)
        if (decision === "deny") {
          return Effect.fail(
            new Unauthorized({
              actorId: actor.userId,
              action: "customField.setValue",
              reason: `Field "${definition.name}" is not editable by this ${actor.performerKind} actor`
            })
          )
        }
        return Effect.succeed(decision === "approval")
      }

      const define = Effect.fn("CustomFieldService.define")(function*(
        actor: ActorContext,
        input: DefineCustomFieldInput
      ) {
        if (actor.role !== "owner" || actor.performerKind === "agent") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "customField.define",
            reason: "Only a human workspace owner may define custom fields"
          })
        }
        const name = input.name.trim()
        const label = input.label.trim()
        const entityKind = input.entityKind.trim()
        if (!NAME_PATTERN.test(name)) {
          return yield* new ValidationFailed({
            field: "name",
            reason: "name must match /^[a-z][a-z0-9_]*$/"
          })
        }
        if (!label) return yield* new ValidationFailed({ field: "label", reason: "label is required" })
        if (!entityKind) return yield* new ValidationFailed({ field: "entityKind", reason: "entityKind is required" })

        const matterTypes = yield* resolveMatterTypeIds(input.matterTypes)
        const draft: CustomFieldDefinitionRecord = {
          id: "",
          name,
          label,
          description: input.description?.trim() || "",
          dataType: input.dataType,
          entityKind,
          required: input.required ?? false,
          defaultValue: input.defaultValue ?? null,
          validation: input.validationJson ?? {},
          allowedValues: input.allowedValues ?? [],
          matterTypes,
          visibility: input.visibility ?? "all",
          editPermission: input.editPermission ?? "owner_and_staff",
          approvalRequired: input.approvalRequired ?? false,
          readOnly: false,
          sourceKind: input.sourceKind ?? "user_firm",
          sourceRef: input.sourceRef?.trim() || null,
          active: true,
          createdBy: actor.userId,
          createdAt: "",
          updatedAt: ""
        }
        if (
          (draft.dataType === "single_select" || draft.dataType === "multi_select") &&
          draft.allowedValues.length === 0
        ) {
          return yield* new ValidationFailed({
            field: "allowedValues",
            reason: "select fields require at least one allowed value"
          })
        }
        if (draft.defaultValue !== null) {
          const validation = validateCustomFieldValue(draft, draft.defaultValue)
          if (!validation.ok) {
            return yield* new ValidationFailed({ field: "defaultValue", reason: validation.reason })
          }
        }

        const id = makeId("cfd")
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO custom_field_definitions (
            id, name, label, description, data_type, entity_kind, required, default_value_json,
            validation_json, allowed_values_json, matter_types_json, visibility, edit_permission, approval_required,
            read_only, source_kind, source_ref, active, created_by, created_at, updated_at
          ) VALUES (
            ${id}, ${name}, ${label}, ${draft.description}, ${draft.dataType}, ${entityKind}, ${draft.required ? 1 : 0},
            ${draft.defaultValue === null ? null : JSON.stringify(draft.defaultValue)},
            ${JSON.stringify(draft.validation)}, ${JSON.stringify(draft.allowedValues)},
            ${JSON.stringify(draft.matterTypes)}, ${draft.visibility},
            ${draft.editPermission}, ${draft.approvalRequired ? 1 : 0}, 0, ${draft.sourceKind}, ${draft.sourceRef},
            1, ${actor.userId}, ${now}, ${now}
          )
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.define")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "customField.defined",
          subjectKind: "CustomFieldDefinition",
          subjectId: id,
          detail: { name, entityKind, dataType: draft.dataType, sourceKind: draft.sourceKind }
        })
        return { ...draft, id, createdAt: now, updatedAt: now }
      })

      const updateDefinition = Effect.fn("CustomFieldService.updateDefinition")(function*(actor: ActorContext, input: {
        readonly definitionId: string
        readonly label?: string
        readonly description?: string
        readonly required?: boolean
        readonly validationJson?: Readonly<Record<string, unknown>>
        readonly allowedValues?: ReadonlyArray<string>
        readonly matterTypes?: ReadonlyArray<string>
        readonly visibility?: CustomFieldVisibility
        readonly editPermission?: CustomFieldEditPermission
        readonly approvalRequired?: boolean
        readonly active?: boolean
      }) {
        if (actor.role !== "owner" || actor.performerKind === "agent") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "customField.updateDefinition",
            reason: "Only a human workspace owner may modify custom field definitions"
          })
        }
        const existing = yield* getDefinition(input.definitionId)
        const label = input.label?.trim() ?? existing.label
        if (!label) return yield* new ValidationFailed({ field: "label", reason: "label is required" })
        const description = input.description?.trim() ?? existing.description
        const validation = input.validationJson ?? existing.validation
        const allowedValues = input.allowedValues ?? existing.allowedValues
        const matterTypes = input.matterTypes !== undefined
          ? yield* resolveMatterTypeIds(input.matterTypes)
          : existing.matterTypes
        if ((existing.dataType === "single_select" || existing.dataType === "multi_select") && allowedValues.length === 0) {
          return yield* new ValidationFailed({ field: "allowedValues", reason: "select fields require allowed values" })
        }
        const required = input.required ?? existing.required
        const visibility = input.visibility ?? existing.visibility
        const editPermission = input.editPermission ?? existing.editPermission
        const approvalRequired = input.approvalRequired ?? existing.approvalRequired
        const active = input.active ?? existing.active
        const now = new Date().toISOString()
        yield* sql`
          UPDATE custom_field_definitions
          SET label = ${label}, description = ${description}, required = ${required ? 1 : 0},
              validation_json = ${JSON.stringify(validation)}, allowed_values_json = ${JSON.stringify(allowedValues)},
              matter_types_json = ${JSON.stringify(matterTypes)},
              visibility = ${visibility}, edit_permission = ${editPermission},
              approval_required = ${approvalRequired ? 1 : 0}, active = ${active ? 1 : 0}, updated_at = ${now}
          WHERE id = ${existing.id}
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.updateDefinition")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "customField.definition_updated",
          subjectKind: "CustomFieldDefinition",
          subjectId: existing.id,
          detail: { label, active }
        })
        return {
          ...existing,
          label,
          description,
          required,
          validation,
          allowedValues,
          visibility,
          editPermission,
          approvalRequired,
          active,
          updatedAt: now
        }
      })

      const listDefinitions = Effect.fn("CustomFieldService.listDefinitions")(function*(
        actor: ActorContext,
        input?: { readonly entityKind?: string }
      ) {
        const entityKind = input?.entityKind?.trim() || null
        const rows = yield* sql<DefinitionRow>`
          SELECT id, name, label, description, data_type, entity_kind, required, default_value_json,
                 validation_json, allowed_values_json, matter_types_json, visibility, edit_permission, approval_required,
                 read_only, source_kind, source_ref, active, created_by, created_at, updated_at
          FROM custom_field_definitions
          WHERE (${entityKind} IS NULL OR entity_kind = ${entityKind})
          ORDER BY entity_kind ASC, label ASC
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.listDefinitions")))
        return rows.map(mapDefinition).filter((definition) => visibleTo(definition, actor))
      })

      const getValues = Effect.fn("CustomFieldService.getValues")(function*(actor: ActorContext, input: {
        readonly entityKind: string
        readonly entityId: string
      }) {
        yield* requireEntityAccess(actor, input.entityKind, input.entityId)
        const rows = yield* sql<ValueRow>`
          SELECT v.id, v.definition_id, v.entity_kind, v.entity_id, v.value_json, v.provenance_json,
                 v.updated_by, v.performer_kind, v.created_at, v.updated_at
          FROM custom_field_values v
          JOIN custom_field_definitions d ON d.id = v.definition_id
          WHERE v.entity_kind = ${input.entityKind} AND v.entity_id = ${input.entityId}
            AND d.active = 1
          ORDER BY d.label ASC
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.getValues")))
        const definitions = yield* sql<DefinitionRow>`
          SELECT id, name, label, description, data_type, entity_kind, required, default_value_json,
                 validation_json, allowed_values_json, matter_types_json, visibility, edit_permission, approval_required,
                 read_only, source_kind, source_ref, active, created_by, created_at, updated_at
          FROM custom_field_definitions
          WHERE entity_kind = ${input.entityKind} AND active = 1
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.getValues.definitions")))
        const visibleIds = new Set(
          definitions.map(mapDefinition).filter((definition) => visibleTo(definition, actor)).map((definition) => definition.id)
        )
        return rows.map(mapValue).filter((value) => visibleIds.has(value.definitionId))
      })

      const setValue = Effect.fn("CustomFieldService.setValue")(function*(actor: ActorContext, input: {
        readonly definitionId: string
        readonly entityKind: string
        readonly entityId: string
        readonly value: unknown
        readonly approvalId?: string
      }) {
        const definition = yield* getDefinition(input.definitionId)
        if (!definition.active || definition.readOnly) {
          return yield* new ValidationFailed({
            field: "definitionId",
            reason: `Custom field "${definition.name}" is ${definition.readOnly ? "read-only" : "inactive"}`
          })
        }
        if (definition.entityKind !== input.entityKind) {
          return yield* new ValidationFailed({
            field: "entityKind",
            reason: `Field "${definition.name}" applies to "${definition.entityKind}", not "${input.entityKind}"`
          })
        }
        if (definition.matterTypes.length > 0 && input.entityKind === "matter") {
          const typeRows = yield* sql<{ readonly matter_type_id: string | null }>`
            SELECT matter_type_id FROM matters WHERE id = ${input.entityId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("CustomFieldService.setValue.applicability")))
          const matterTypeId = typeRows[0]?.matter_type_id ?? null
          if (matterTypeId === null || !definition.matterTypes.includes(matterTypeId)) {
            return yield* new ValidationFailed({
              field: "definitionId",
              reason: `Field "${definition.name}" does not apply to the selected matter type`
            })
          }
        }
        if (!visibleTo(definition, actor)) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "customField.setValue",
            reason: `Field "${definition.name}" is not visible to "${actor.handle}"`
          })
        }
        const agentApprovalRequired = yield* authorizeEdit(definition, actor)
        const matterId = yield* requireEntityAccess(actor, input.entityKind, input.entityId)

        const normalized = validateCustomFieldValue(definition, input.value)
        if (!normalized.ok) {
          return yield* new ValidationFailed({ field: "value", reason: normalized.reason })
        }
        if (definition.required) {
          const empty =
            normalized.value === null ||
            normalized.value === undefined ||
            normalized.value === "" ||
            (Array.isArray(normalized.value) && normalized.value.length === 0)
          if (empty) {
            return yield* new ValidationFailed({ field: "value", reason: `Field "${definition.name}" is required` })
          }
        }

        if ((definition.approvalRequired || agentApprovalRequired) && actor.performerKind === "agent") {
          if (!input.approvalId) {
            return yield* new ApprovalRequired({
              subjectKind: "CustomFieldValue",
              subjectId: definition.id,
              action: "customField.setValue"
            })
          }
          const contentHash = customFieldValueHash({
            definitionId: definition.id,
            entityKind: input.entityKind,
            entityId: input.entityId,
            value: normalized.value
          })
          yield* approvals.verifyAndConsume({
            approvalId: input.approvalId,
            actorId: actor.userId,
            matterId,
            resource: "CustomFieldValue",
            operation: "customField.setValue",
            contentHash,
            policyVersion: "v1",
            consume: true
          })
        }

        const valueJson = JSON.stringify(normalized.value)
        const now = new Date().toISOString()
        const existingRows = yield* sql<ValueRow>`
          SELECT id, definition_id, entity_kind, entity_id, value_json, provenance_json,
                 updated_by, performer_kind, created_at, updated_at
          FROM custom_field_values
          WHERE definition_id = ${definition.id} AND entity_kind = ${input.entityKind} AND entity_id = ${input.entityId}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.setValue.existing")))
        const existing = existingRows[0]
        const valueId = existing?.id ?? makeId("cfv")
        const provenance = {
          source: actor.performerKind,
          actorId: actor.userId,
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        }

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              if (existing) {
                yield* sql`
                  UPDATE custom_field_values
                  SET value_json = ${valueJson}, provenance_json = ${JSON.stringify(provenance)},
                      updated_by = ${actor.userId}, performer_kind = ${actor.performerKind}, updated_at = ${now}
                  WHERE id = ${existing.id}
                `
              } else {
                yield* sql`
                  INSERT INTO custom_field_values (
                    id, definition_id, entity_kind, entity_id, value_json, provenance_json,
                    updated_by, performer_kind, created_at, updated_at
                  ) VALUES (
                    ${valueId}, ${definition.id}, ${input.entityKind}, ${input.entityId}, ${valueJson},
                    ${JSON.stringify(provenance)}, ${actor.userId}, ${actor.performerKind}, ${now}, ${now}
                  )
                `
              }
              yield* sql`
                INSERT INTO custom_field_value_history (
                  id, value_id, definition_id, entity_kind, entity_id, previous_value_json,
                  new_value_json, changed_by, performer_kind, changed_at
                ) VALUES (
                  ${makeId("cfh")}, ${valueId}, ${definition.id}, ${input.entityKind}, ${input.entityId},
                  ${existing?.value_json ?? null}, ${valueJson}, ${actor.userId}, ${actor.performerKind}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId,
                action: "customField.value_set",
                subjectKind: "CustomFieldValue",
                subjectId: valueId,
                detail: { definitionId: definition.id, entityKind: input.entityKind, entityId: input.entityId }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("CustomFieldService.setValue.tx")(err)
            )
          )

        return {
          id: valueId,
          definitionId: definition.id,
          entityKind: input.entityKind,
          entityId: input.entityId,
          value: normalized.value,
          provenance,
          updatedBy: actor.userId,
          performerKind: actor.performerKind,
          createdAt: existing?.created_at ?? now,
          updatedAt: now
        } satisfies CustomFieldValueRecord
      })

      const suggestDefinition = Effect.fn("CustomFieldService.suggestDefinition")(function*(actor: ActorContext, input: {
        readonly payload: Readonly<Record<string, unknown>>
        readonly rationale: string
      }) {
        const rationale = input.rationale.trim()
        if (!rationale) {
          return yield* new ValidationFailed({ field: "rationale", reason: "rationale is required" })
        }
        const id = makeId("cfs")
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO custom_field_suggestions (id, payload_json, rationale, suggested_by, assignment_id, status, created_at)
          VALUES (${id}, ${JSON.stringify(input.payload)}, ${rationale}, ${actor.userId}, ${null}, 'proposed', ${now})
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.suggestDefinition")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "customField.suggested",
          subjectKind: "CustomFieldSuggestion",
          subjectId: id,
          detail: { rationale }
        })
        return {
          id,
          payload: input.payload,
          rationale,
          suggestedBy: actor.userId,
          status: "proposed",
          createdAt: now,
          decidedBy: null,
          decidedAt: null
        }
      })

      const listSuggestions = Effect.fn("CustomFieldService.listSuggestions")(function*(actor: ActorContext) {
        if (actor.role !== "owner" || actor.performerKind !== "human") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "customField.listSuggestions",
            reason: "Only the human workspace owner may review custom field suggestions"
          })
        }
        const rows = yield* sql<SuggestionRow>`
          SELECT id, payload_json, rationale, suggested_by, status, created_at, decided_by, decided_at
          FROM custom_field_suggestions ORDER BY created_at DESC
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.listSuggestions")))
        return rows.map(mapSuggestion)
      })

      const acceptSuggestion = Effect.fn("CustomFieldService.acceptSuggestion")(function*(
        actor: ActorContext,
        suggestionId: string
      ) {
        if (actor.role !== "owner" || actor.performerKind !== "human") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "customField.acceptSuggestion",
            reason: "Only the human workspace owner may accept custom field suggestions"
          })
        }
        const rows = yield* sql<SuggestionRow>`
          SELECT id, payload_json, rationale, suggested_by, status, created_at, decided_by, decided_at
          FROM custom_field_suggestions WHERE id = ${suggestionId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.acceptSuggestion.load")))
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "CustomFieldSuggestion", id: suggestionId })
        if (row.status !== "proposed") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Suggestion "${suggestionId}" is already "${row.status}"`
          })
        }
        const payload = JSON.parse(row.payload_json) as DefineCustomFieldInput
        const definition = yield* define(actor, payload)
        const now = new Date().toISOString()
        yield* sql`
          UPDATE custom_field_suggestions SET status = 'accepted', decided_by = ${actor.userId}, decided_at = ${now}
          WHERE id = ${suggestionId}
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.acceptSuggestion.update")))
        return definition
      })

      const applyExtensionSeeds = Effect.fn("CustomFieldService.applyExtensionSeeds")(function*(input: {
        readonly actorUserId: string
        readonly extensionId: string
        readonly seeds: ReadonlyArray<CustomFieldSeed>
      }) {
        let applied = 0
        const now = new Date().toISOString()
        for (const seed of input.seeds) {
          const definition = {
            dataType: seed.dataType,
            validation: seed.validationJson ?? {},
            allowedValues: seed.allowedValues ?? []
          }
          if (seed.dataType === "single_select" || seed.dataType === "multi_select") {
            if (!seed.allowedValues || seed.allowedValues.length === 0) {
              return yield* new ValidationFailed({
                field: `customFields.${seed.name}`,
                reason: "select fields require allowedValues"
              })
            }
          }
          const matterTypes = yield* resolveMatterTypeIds(seed.matterTypes)
          yield* sql`
            INSERT INTO custom_field_definitions (
              id, name, label, description, data_type, entity_kind, required, default_value_json,
              validation_json, allowed_values_json, matter_types_json, visibility, edit_permission, approval_required,
              read_only, source_kind, source_ref, active, created_by, created_at, updated_at
            ) VALUES (
              ${makeId("cfd")}, ${seed.name}, ${seed.label}, ${seed.description ?? ""}, ${seed.dataType},
              ${seed.entityKind}, ${seed.required ? 1 : 0}, ${null}, ${JSON.stringify(definition.validation)},
              ${JSON.stringify(definition.allowedValues)}, ${JSON.stringify(matterTypes)}, ${seed.visibility ?? "all"},
              ${seed.editPermission ?? "owner_and_staff"}, ${seed.approvalRequired ? 1 : 0}, 0, 'extension',
              ${input.extensionId}, 1, ${input.actorUserId}, ${now}, ${now}
            )
            ON CONFLICT(name, entity_kind, source_kind, source_ref) DO UPDATE SET
              label = excluded.label,
              description = excluded.description,
              validation_json = excluded.validation_json,
              allowed_values_json = excluded.allowed_values_json,
              matter_types_json = excluded.matter_types_json,
              visibility = excluded.visibility,
              edit_permission = excluded.edit_permission,
              approval_required = excluded.approval_required,
              read_only = 0,
              active = 1,
              updated_at = excluded.updated_at
          `.pipe(Effect.mapError(toStorageError("CustomFieldService.applyExtensionSeeds")))
          applied++
        }
        return applied
      })

      const setExtensionReadOnly = Effect.fn("CustomFieldService.setExtensionReadOnly")(function*(
        extensionId: string,
        readOnly: boolean
      ) {
        const rows = yield* sql<{ readonly id: string }>`
          UPDATE custom_field_definitions
          SET read_only = ${readOnly ? 1 : 0}, updated_at = ${new Date().toISOString()}
          WHERE source_kind = 'extension' AND source_ref = ${extensionId}
          RETURNING id
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.setExtensionReadOnly")))
        return rows.length
      })

      const listMatterValues = Effect.fn("CustomFieldService.listMatterValues")(function*(matterId: string) {
        const rows = yield* sql<{
          readonly name: string
          readonly value_json: string
          readonly matter_types_json: string
        }>`
          SELECT d.name, v.value_json, d.matter_types_json
          FROM custom_field_values v
          JOIN custom_field_definitions d ON d.id = v.definition_id
          WHERE v.entity_kind = 'matter' AND v.entity_id = ${matterId} AND d.active = 1
        `.pipe(Effect.mapError(toStorageError("CustomFieldService.listMatterValues")))
        return rows.map((row) => ({
          name: row.name,
          value: JSON.parse(row.value_json) as unknown,
          matterTypes: JSON.parse(row.matter_types_json) as ReadonlyArray<string>
        }))
      })

      return CustomFieldService.of({
        define,
        updateDefinition,
        getDefinition,
        listDefinitions,
        getValues,
        setValue,
        suggestDefinition,
        listSuggestions,
        acceptSuggestion,
        applyExtensionSeeds,
        setExtensionReadOnly,
        listMatterValues
      })
    })
  )
}
