import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireOwner } from "../../services/Authorization.ts"

export interface MatterTypeRecord {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly description: string
  readonly active: boolean
  readonly sortOrder: number
  readonly sourceKind: string
  readonly sourceRef: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

interface MatterTypeRow {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly description: string
  readonly active: number
  readonly sort_order: number
  readonly source_kind: string
  readonly source_ref: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapRow = (row: MatterTypeRow): MatterTypeRecord => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  description: row.description,
  active: row.active === 1,
  sortOrder: row.sort_order,
  sourceKind: row.source_kind,
  sourceRef: row.source_ref,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const SLUG_PATTERN = /^[a-z][a-z0-9-]{1,63}$/

export class MatterTypeService extends Context.Service<
  MatterTypeService,
  {
    readonly list: Effect.Effect<ReadonlyArray<MatterTypeRecord>, StorageError>
    readonly get: (matterTypeId: string) => Effect.Effect<MatterTypeRecord, NotFound | StorageError>
    readonly create: (
      actor: ActorContext,
      input: { readonly slug: string; readonly name: string; readonly description?: string; readonly sortOrder?: number }
    ) => Effect.Effect<MatterTypeRecord, Unauthorized | ValidationFailed | StorageError>
    readonly update: (
      actor: ActorContext,
      input: {
        readonly matterTypeId: string
        readonly name?: string
        readonly description?: string
        readonly sortOrder?: number
        readonly active?: boolean
      }
    ) => Effect.Effect<MatterTypeRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
  }
>()("mvryks/MatterTypeService") {
  static readonly layer: Layer.Layer<MatterTypeService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    MatterTypeService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const list = Effect.gen(function*() {
        const rows = yield* sql<MatterTypeRow>`
          SELECT id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at
          FROM matter_types ORDER BY sort_order ASC, name ASC
        `.pipe(Effect.mapError(toStorageError("MatterTypeService.list")))
        return rows.map(mapRow)
      }).pipe(Effect.withSpan("MatterTypeService.list"))

      const get = Effect.fn("MatterTypeService.get")(function*(matterTypeId: string) {
        const rows = yield* sql<MatterTypeRow>`
          SELECT id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at
          FROM matter_types WHERE id = ${matterTypeId} OR slug = ${matterTypeId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("MatterTypeService.get")))
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "MatterType", id: matterTypeId })
        return mapRow(row)
      })

      const create = Effect.fn("MatterTypeService.create")(function*(actor: ActorContext, input: {
        readonly slug: string
        readonly name: string
        readonly description?: string
        readonly sortOrder?: number
      }) {
        yield* requireOwner(actor, "matterType.create")
        const slug = input.slug.trim().toLowerCase()
        const name = input.name.trim()
        if (!SLUG_PATTERN.test(slug)) {
          return yield* new ValidationFailed({
            field: "slug",
            reason: "slug must match /^[a-z][a-z0-9-]{1,63}$/"
          })
        }
        if (!name) {
          return yield* new ValidationFailed({ field: "name", reason: "Matter type name is required" })
        }
        const existing = yield* sql<{ readonly id: string }>`
          SELECT id FROM matter_types WHERE slug = ${slug} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("MatterTypeService.create.check")))
        if (existing.length > 0) {
          return yield* new ValidationFailed({ field: "slug", reason: `Matter type "${slug}" already exists` })
        }
        const id = makeId("mtt")
        const now = new Date().toISOString()
        const description = input.description?.trim() || ""
        const sortOrder = input.sortOrder ?? 100
        yield* sql`
          INSERT INTO matter_types (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
          VALUES (${id}, ${slug}, ${name}, ${description}, 1, ${sortOrder}, 'user_firm', ${null}, ${now}, ${now})
        `.pipe(Effect.mapError(toStorageError("MatterTypeService.create.insert")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "matterType.created",
          subjectKind: "MatterType",
          subjectId: id,
          detail: { slug, name }
        })
        return {
          id,
          slug,
          name,
          description,
          active: true,
          sortOrder,
          sourceKind: "user_firm",
          sourceRef: null,
          createdAt: now,
          updatedAt: now
        } satisfies MatterTypeRecord
      })

      const update = Effect.fn("MatterTypeService.update")(function*(actor: ActorContext, input: {
        readonly matterTypeId: string
        readonly name?: string
        readonly description?: string
        readonly sortOrder?: number
        readonly active?: boolean
      }) {
        yield* requireOwner(actor, "matterType.update")
        const existing = yield* get(input.matterTypeId)
        const name = input.name?.trim() ?? existing.name
        if (!name) {
          return yield* new ValidationFailed({ field: "name", reason: "Matter type name is required" })
        }
        const description = input.description?.trim() ?? existing.description
        const sortOrder = input.sortOrder ?? existing.sortOrder
        const active = input.active ?? existing.active
        const now = new Date().toISOString()
        yield* sql`
          UPDATE matter_types
          SET name = ${name}, description = ${description}, sort_order = ${sortOrder}, active = ${active ? 1 : 0}, updated_at = ${now}
          WHERE id = ${existing.id}
        `.pipe(Effect.mapError(toStorageError("MatterTypeService.update")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "matterType.updated",
          subjectKind: "MatterType",
          subjectId: existing.id,
          detail: { name, active }
        })
        return { ...existing, name, description, sortOrder, active, updatedAt: now }
      })

      return MatterTypeService.of({ list, get, create, update })
    })
  )
}
