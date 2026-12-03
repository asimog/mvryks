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

export interface PracticeAreaRecord {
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

interface PracticeAreaRow {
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

const mapRow = (row: PracticeAreaRow): PracticeAreaRecord => ({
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

export class PracticeAreaService extends Context.Service<
  PracticeAreaService,
  {
    readonly list: Effect.Effect<ReadonlyArray<PracticeAreaRecord>, StorageError>
    readonly get: (practiceAreaId: string) => Effect.Effect<PracticeAreaRecord, NotFound | StorageError>
    readonly create: (
      actor: ActorContext,
      input: { readonly slug: string; readonly name: string; readonly description?: string; readonly sortOrder?: number }
    ) => Effect.Effect<PracticeAreaRecord, Unauthorized | ValidationFailed | StorageError>
    readonly update: (
      actor: ActorContext,
      input: {
        readonly practiceAreaId: string
        readonly name?: string
        readonly description?: string
        readonly sortOrder?: number
        readonly active?: boolean
      }
    ) => Effect.Effect<PracticeAreaRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
  }
>()("mvryks/PracticeAreaService") {
  static readonly layer: Layer.Layer<PracticeAreaService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    PracticeAreaService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const list = Effect.gen(function*() {
        const rows = yield* sql<PracticeAreaRow>`
          SELECT id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at
          FROM practice_areas ORDER BY sort_order ASC, name ASC
        `.pipe(Effect.mapError(toStorageError("PracticeAreaService.list")))
        return rows.map(mapRow)
      }).pipe(Effect.withSpan("PracticeAreaService.list"))

      const get = Effect.fn("PracticeAreaService.get")(function*(practiceAreaId: string) {
        const rows = yield* sql<PracticeAreaRow>`
          SELECT id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at
          FROM practice_areas WHERE id = ${practiceAreaId} OR slug = ${practiceAreaId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("PracticeAreaService.get")))
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "PracticeArea", id: practiceAreaId })
        return mapRow(row)
      })

      const create = Effect.fn("PracticeAreaService.create")(function*(actor: ActorContext, input: {
        readonly slug: string
        readonly name: string
        readonly description?: string
        readonly sortOrder?: number
      }) {
        yield* requireOwner(actor, "practiceArea.create")
        const slug = input.slug.trim().toLowerCase()
        const name = input.name.trim()
        if (!SLUG_PATTERN.test(slug)) {
          return yield* new ValidationFailed({
            field: "slug",
            reason: "slug must match /^[a-z][a-z0-9-]{1,63}$/"
          })
        }
        if (!name) {
          return yield* new ValidationFailed({ field: "name", reason: "Practice area name is required" })
        }
        const existing = yield* sql<{ readonly id: string }>`
          SELECT id FROM practice_areas WHERE slug = ${slug} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("PracticeAreaService.create.check")))
        if (existing.length > 0) {
          return yield* new ValidationFailed({ field: "slug", reason: `Practice area "${slug}" already exists` })
        }
        const id = makeId("pra")
        const now = new Date().toISOString()
        const description = input.description?.trim() || ""
        const sortOrder = input.sortOrder ?? 100
        yield* sql`
          INSERT INTO practice_areas (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
          VALUES (${id}, ${slug}, ${name}, ${description}, 1, ${sortOrder}, 'user_firm', ${null}, ${now}, ${now})
        `.pipe(Effect.mapError(toStorageError("PracticeAreaService.create.insert")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "practiceArea.created",
          subjectKind: "PracticeArea",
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
        } satisfies PracticeAreaRecord
      })

      const update = Effect.fn("PracticeAreaService.update")(function*(actor: ActorContext, input: {
        readonly practiceAreaId: string
        readonly name?: string
        readonly description?: string
        readonly sortOrder?: number
        readonly active?: boolean
      }) {
        yield* requireOwner(actor, "practiceArea.update")
        const existing = yield* get(input.practiceAreaId)
        const name = input.name?.trim() ?? existing.name
        if (!name) {
          return yield* new ValidationFailed({ field: "name", reason: "Practice area name is required" })
        }
        const description = input.description?.trim() ?? existing.description
        const sortOrder = input.sortOrder ?? existing.sortOrder
        const active = input.active ?? existing.active
        const now = new Date().toISOString()
        yield* sql`
          UPDATE practice_areas
          SET name = ${name}, description = ${description}, sort_order = ${sortOrder}, active = ${active ? 1 : 0}, updated_at = ${now}
          WHERE id = ${existing.id}
        `.pipe(Effect.mapError(toStorageError("PracticeAreaService.update")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          action: "practiceArea.updated",
          subjectKind: "PracticeArea",
          subjectId: existing.id,
          detail: { name, active }
        })
        return { ...existing, name, description, sortOrder, active, updatedAt: now }
      })

      return PracticeAreaService.of({ list, get, create, update })
    })
  )
}
