import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { asClientId, asMatterId, asUserId, makeId } from "../../domain/ids.ts"
import type { ActorContext, Matter, MatterAssignment } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { mapMatterRow, type MatterRow, requireAuthority, requireMatterAccess } from "../../services/Authorization.ts"
import { ActorService } from "../actors/public.ts"
import { ClientService } from "../clients/public.ts"
import { WorkspaceService } from "../workspace/public.ts"

export const MATTER_SUBFOLDERS = ["Pleadings", "Orders", "Notes", "Drafts", "External"] as const

export interface OpenMatterInput {
  readonly title: string
  readonly clientId?: string
  readonly summary?: string
  readonly matterTypeId?: string
  readonly practiceAreaIds?: ReadonlyArray<string>
  readonly legalContext?: {
    readonly jurisdictions?: ReadonlyArray<string>
    readonly governingLaws?: ReadonlyArray<string>
    readonly forums?: ReadonlyArray<string>
  }
}

export interface MatterLegalContextRecord {
  readonly matterId: string
  readonly matterTypeId: string | null
  readonly practiceAreaIds: ReadonlyArray<string>
  readonly jurisdictions: ReadonlyArray<string>
  readonly governingLaws: ReadonlyArray<string>
  readonly forums: ReadonlyArray<string>
}

export interface SetMatterLegalContextInput {
  readonly matterId: string
  readonly jurisdictions?: ReadonlyArray<string>
  readonly governingLaws?: ReadonlyArray<string>
  readonly forums?: ReadonlyArray<string>
  readonly matterTypeId?: string | null
  readonly practiceAreaIds?: ReadonlyArray<string>
}

export interface MatterHeaderRecord {
  readonly id: string
  readonly title: string
  readonly slug: string
  readonly clientId: string | null
  readonly status: string
}

export interface ContextMatterRecord extends MatterHeaderRecord {
  readonly summary: string
  readonly matterTypeId: string | null
  readonly matterTypeName: string | null
  readonly matterTypeSlug: string | null
  readonly practiceAreaNames: ReadonlyArray<string>
  readonly practiceAreaSlugs: ReadonlyArray<string>
}

export interface TaxonomySeed {
  readonly slug: string
  readonly name: string
  readonly description?: string | undefined
  readonly sortOrder?: number | undefined
}

interface AssignmentRow {
  readonly matter_id: string
  readonly user_id: string
  readonly assigned_by: string
  readonly assigned_at: string
}

const mapAssignment = (row: AssignmentRow): MatterAssignment => ({
  matterId: asMatterId(row.matter_id),
  userId: asUserId(row.user_id),
  assignedBy: asUserId(row.assigned_by),
  assignedAt: row.assigned_at
})

const toSlug = (title: string, id: string): string => {
  const kebab = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  const shortId = id.replace(/^mat_/, "").slice(0, 6)
  return `${kebab || "matter"}-${shortId}`
}

export class MatterService extends Context.Service<
  MatterService,
  {
    readonly openMatter: (
      actor: ActorContext,
      input: OpenMatterInput
    ) => Effect.Effect<Matter, NotFound | ValidationFailed | StorageError>
    readonly getMatter: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<Matter, NotFound | Unauthorized | StorageError>
    readonly listMatters: (actor: ActorContext) => Effect.Effect<ReadonlyArray<Matter>, StorageError>
    readonly assignStaff: (
      actor: ActorContext,
      matterId: string,
      userIdOrHandle: string
    ) => Effect.Effect<MatterAssignment, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly unassignStaff: (
      actor: ActorContext,
      matterId: string,
      userIdOrHandle: string
    ) => Effect.Effect<void, NotFound | Unauthorized | StorageError>
    readonly listAssignments: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<MatterAssignment>, NotFound | Unauthorized | StorageError>
    readonly closeMatter: (
      actor: ActorContext,
      matterId: string,
      disposition?: string
    ) => Effect.Effect<Matter, NotFound | Unauthorized | StorageError>
    readonly archiveMatter: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<Matter, NotFound | Unauthorized | StorageError>
    readonly resolveMatterFolder: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<string, NotFound | Unauthorized | StorageError>
    readonly getLegalContext: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<MatterLegalContextRecord, NotFound | Unauthorized | StorageError>
    readonly setLegalContext: (
      actor: ActorContext,
      input: SetMatterLegalContextInput
    ) => Effect.Effect<
      MatterLegalContextRecord,
      NotFound | Unauthorized | ValidationFailed | StorageError
    >
    readonly listAssignedMatterIds: (actor: ActorContext) => Effect.Effect<ReadonlyArray<string>, StorageError>
    readonly countMatters: (
      actor: ActorContext,
      input: { readonly activeOnly: boolean }
    ) => Effect.Effect<number, StorageError>
    readonly getMatterHeader: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<MatterHeaderRecord, NotFound | Unauthorized | StorageError>
    readonly getContextMatter: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<ContextMatterRecord, NotFound | Unauthorized | StorageError>
    readonly getMatterLegalContext: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<MatterLegalContextRecord, NotFound | Unauthorized | StorageError>
    readonly seedMatterTypes: (input: {
      readonly extensionId: string
      readonly seeds: ReadonlyArray<TaxonomySeed>
    }) => Effect.Effect<number, StorageError>
    readonly seedPracticeAreas: (input: {
      readonly extensionId: string
      readonly seeds: ReadonlyArray<TaxonomySeed>
    }) => Effect.Effect<number, StorageError>
  }
>()("mvryks/MatterService") {
  static readonly layer: Layer.Layer<
    MatterService,
    never,
    SqlClient.SqlClient | FileSystem.FileSystem | Path.Path | AuditService | WorkspaceService | ActorService | ClientService
  > = Layer.effect(
    MatterService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const audit = yield* AuditService
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const clients = yield* ClientService

      const practiceAreaIdsFor = (matterId: string) =>
        sql<{ readonly practice_area_id: string }>`
          SELECT practice_area_id FROM matter_practice_areas WHERE matter_id = ${matterId}
        `.pipe(
          Effect.mapError(toStorageError("MatterService.practiceAreaIdsFor")),
          Effect.map((rows) => rows.map((row) => row.practice_area_id))
        )

      const openMatter = Effect.fn("MatterService.openMatter")(function*(
        actor: ActorContext,
        input: OpenMatterInput
      ) {
        const title = input.title.trim()
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Matter title is required" })
        }

        const ws = yield* workspace.getWorkspace
        const clientId = input.clientId?.trim() || null
        if (clientId !== null) {
          const exists = yield* clients.clientExists(actor, clientId)
          if (!exists) {
            return yield* new NotFound({ entity: "Client", id: clientId })
          }
        }

        const id = makeId("mat")
        const slug = toSlug(title, id)
        const summary = input.summary?.trim() ?? ""
        const now = new Date().toISOString()

        const matterTypeId = input.matterTypeId?.trim() || null
        let resolvedMatterTypeId: string | null = null
        if (matterTypeId !== null) {
          const typeRows = yield* sql<{ readonly id: string }>`
            SELECT id FROM matter_types WHERE id = ${matterTypeId} OR slug = ${matterTypeId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("MatterService.openMatter.checkMatterType")))
          const typeRow = typeRows[0]
          if (!typeRow) {
            return yield* new NotFound({ entity: "MatterType", id: matterTypeId })
          }
          resolvedMatterTypeId = typeRow.id
        }
        const practiceAreaIds = Array.from(new Set((input.practiceAreaIds ?? []).map((area) => area.trim()).filter(Boolean)))
        const resolvedPracticeAreaIds: Array<string> = []
        for (const areaId of practiceAreaIds) {
          const areaRows = yield* sql<{ readonly id: string }>`
            SELECT id FROM practice_areas WHERE id = ${areaId} OR slug = ${areaId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("MatterService.openMatter.checkPracticeArea")))
          const areaRow = areaRows[0]
          if (!areaRow) {
            return yield* new NotFound({ entity: "PracticeArea", id: areaId })
          }
          resolvedPracticeAreaIds.push(areaRow.id)
        }
        const legalContext = input.legalContext ?? {}

        const matterDir = path.join(ws.rootPath, "Matters", slug)
        for (const sub of MATTER_SUBFOLDERS) {
          yield* fs
            .makeDirectory(path.join(matterDir, sub), { recursive: true })
            .pipe(Effect.mapError(toStorageError("MatterService.openMatter.mkdir")))
        }

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO matters (
                  id, title, slug, client_id, status, summary, close_disposition, opened_by, matter_type_id, created_at, updated_at
                ) VALUES (
                  ${id}, ${title}, ${slug}, ${clientId}, 'active', ${summary}, ${null}, ${actor.userId}, ${resolvedMatterTypeId}, ${now}, ${now}
                )
              `
              for (const areaId of resolvedPracticeAreaIds) {
                yield* sql`
                  INSERT OR IGNORE INTO matter_practice_areas (matter_id, practice_area_id)
                  VALUES (${id}, ${areaId})
                `
              }
              if (
                legalContext.jurisdictions !== undefined ||
                legalContext.governingLaws !== undefined ||
                legalContext.forums !== undefined
              ) {
                yield* sql`
                  INSERT INTO matter_legal_context (matter_id, jurisdictions_json, governing_laws_json, forums_json, updated_by, updated_at)
                  VALUES (${id}, ${JSON.stringify(legalContext.jurisdictions ?? [])},
                          ${JSON.stringify(legalContext.governingLaws ?? [])},
                          ${JSON.stringify(legalContext.forums ?? [])}, ${actor.userId}, ${now})
                `
              }
              if (actor.role === "staff") {
                yield* sql`
                  INSERT INTO matter_assignments (matter_id, user_id, assigned_by, assigned_at)
                  VALUES (${id}, ${actor.userId}, ${actor.userId}, ${now})
                `
              }
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: id,
                action: "matter.opened",
                subjectKind: "Matter",
                subjectId: id,
                detail: { title, slug, clientId }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.openMatter.tx")(err)
            )
          )

        return {
          id: asMatterId(id),
          title,
          slug,
          clientId: clientId === null ? null : asClientId(clientId),
          status: "active" as const,
          summary,
          closeDisposition: null,
          openedBy: actor.userId,
          matterTypeId: resolvedMatterTypeId,
          practiceAreaIds: resolvedPracticeAreaIds,
          createdAt: now,
          updatedAt: now
        }
      })

      const getMatter = Effect.fn("MatterService.getMatter")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.get")
        return { ...matter, practiceAreaIds: yield* practiceAreaIdsFor(matter.id) }
      })

      const listMatters = Effect.fn("MatterService.listMatters")(function*(actor: ActorContext) {
        const rows =
          actor.role === "owner"
            ? yield* sql<MatterRow>`
                SELECT id, title, slug, client_id, status, summary, close_disposition, opened_by, matter_type_id, created_at, updated_at
                FROM matters
                ORDER BY updated_at DESC
              `.pipe(Effect.mapError(toStorageError("MatterService.listMatters.owner")))
            : yield* sql<MatterRow>`
                SELECT m.id, m.title, m.slug, m.client_id, m.status, m.summary, m.close_disposition, m.opened_by, m.matter_type_id, m.created_at, m.updated_at
                FROM matters m
                JOIN matter_assignments ma ON ma.matter_id = m.id
                WHERE ma.user_id = ${actor.userId}
                ORDER BY m.updated_at DESC
              `.pipe(Effect.mapError(toStorageError("MatterService.listMatters.staff")))

        const out: Array<Matter> = []
        for (const row of rows) {
          const mapped = mapMatterRow(row)
          out.push({ ...mapped, practiceAreaIds: yield* practiceAreaIdsFor(mapped.id) })
        }
        return out
      })

      const assignStaff = Effect.fn("MatterService.assignStaff")(function*(
        actor: ActorContext,
        matterId: string,
        userIdOrHandle: string
      ) {
        yield* requireAuthority(actor, {
          action: "matter.assignStaff",
          authority: "matter_authority",
          delegation: "human_delegate"
        })
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.assignStaff")

        const target = yield* actors.findUser(actor, userIdOrHandle)
        if (!target.active) {
          return yield* new ValidationFailed({
            field: "userId",
            reason: `Cannot assign inactive user "${target.handle}"`
          })
        }

        const now = new Date().toISOString()
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT OR IGNORE INTO matter_assignments (matter_id, user_id, assigned_by, assigned_at)
                VALUES (${matter.id}, ${target.id}, ${actor.userId}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.staff_assigned",
                subjectKind: "MatterAssignment",
                subjectId: `${matter.id}:${target.id}`,
                detail: { userId: target.id, handle: target.handle }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.assignStaff.tx")(err)
            )
          )

        return {
          matterId: matter.id,
          userId: asUserId(target.id),
          assignedBy: actor.userId,
          assignedAt: now
        }
      })

      const unassignStaff = Effect.fn("MatterService.unassignStaff")(function*(
        actor: ActorContext,
        matterId: string,
        userIdOrHandle: string
      ) {
        yield* requireAuthority(actor, {
          action: "matter.unassignStaff",
          authority: "matter_authority",
          delegation: "human_delegate"
        })
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.unassignStaff")

        const target = yield* actors.findUser(actor, userIdOrHandle)

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                DELETE FROM matter_assignments
                WHERE matter_id = ${matter.id} AND user_id = ${target.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.staff_unassigned",
                subjectKind: "MatterAssignment",
                subjectId: `${matter.id}:${target.id}`,
                detail: { userId: target.id }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.unassignStaff.tx")(err)
            )
          )
      })

      const listAssignments = Effect.fn("MatterService.listAssignments")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.listAssignments")
        const rows = yield* sql<AssignmentRow>`
          SELECT matter_id, user_id, assigned_by, assigned_at
          FROM matter_assignments
          WHERE matter_id = ${matter.id}
          ORDER BY assigned_at ASC
        `.pipe(Effect.mapError(toStorageError("MatterService.listAssignments")))
        return rows.map(mapAssignment)
      })

      const closeMatter = Effect.fn("MatterService.closeMatter")(function*(
        actor: ActorContext,
        matterId: string,
        disposition?: string
      ) {
        yield* requireAuthority(actor, {
          action: "matter.close",
          authority: "matter_authority",
          delegation: "human_delegate"
        })
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.close")
        const now = new Date().toISOString()
        const closeDisposition = disposition?.trim() || null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE matters
                SET status = 'closed', close_disposition = ${closeDisposition}, updated_at = ${now}
                WHERE id = ${matter.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.closed",
                subjectKind: "Matter",
                subjectId: matter.id,
                detail: { closeDisposition }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.closeMatter.tx")(err)
            )
          )

        return {
          ...matter,
          status: "closed" as const,
          closeDisposition,
          updatedAt: now
        }
      })

      const archiveMatter = Effect.fn("MatterService.archiveMatter")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        yield* requireAuthority(actor, {
          action: "matter.archive",
          authority: "matter_authority",
          delegation: "human_delegate"
        })
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.archive")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE matters
                SET status = 'archived', updated_at = ${now}
                WHERE id = ${matter.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.archived",
                subjectKind: "Matter",
                subjectId: matter.id,
                detail: {}
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.archiveMatter.tx")(err)
            )
          )

        return {
          ...matter,
          status: "archived" as const,
          updatedAt: now
        }
      })

      const resolveMatterFolder = Effect.fn("MatterService.resolveMatterFolder")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const ws = yield* workspace.getWorkspace
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.resolveFolder")
        return path.join(ws.rootPath, "Matters", matter.slug)
      })

      const listAssignedMatterIds = Effect.fn("MatterService.listAssignedMatterIds")(function*(actor: ActorContext) {
        if (actor.role === "owner") {
          const rows = yield* sql<{ readonly id: string }>`SELECT id FROM matters`.pipe(
            Effect.mapError(toStorageError("MatterService.listAssignedMatterIds.owner"))
          )
          return rows.map((row) => row.id)
        }
        const rows = yield* sql<{ readonly matter_id: string }>`
          SELECT matter_id FROM matter_assignments WHERE user_id = ${actor.userId}
        `.pipe(Effect.mapError(toStorageError("MatterService.listAssignedMatterIds")))
        return rows.map((row) => row.matter_id)
      })

      const countMatters = Effect.fn("MatterService.countMatters")(function*(
        actor: ActorContext,
        input: { readonly activeOnly: boolean }
      ) {
        const statusFilter = input.activeOnly ? "active" : null
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const rows = yield* sql<{ readonly count: number }>`
          SELECT COUNT(*) AS count FROM matters m
          WHERE (${statusFilter} IS NULL OR m.status = ${statusFilter})
            AND (${actorFilter} IS NULL
              OR m.id IN (SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}))
        `.pipe(Effect.mapError(toStorageError("MatterService.countMatters")))
        return rows[0]?.count ?? 0
      })

      const getMatterHeader = Effect.fn("MatterService.getMatterHeader")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.header")
        return {
          id: matter.id,
          title: matter.title,
          slug: matter.slug,
          clientId: matter.clientId,
          status: matter.status
        }
      })

      const getContextMatter = Effect.fn("MatterService.getContextMatter")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.context")
        const typeRows = matter.matterTypeId === null
          ? []
          : yield* sql<{ readonly name: string; readonly slug: string }>`
              SELECT name, slug FROM matter_types WHERE id = ${matter.matterTypeId} LIMIT 1
            `.pipe(Effect.mapError(toStorageError("MatterService.getContextMatter.type")))
        const areas = yield* sql<{ readonly name: string; readonly slug: string }>`
          SELECT pa.name, pa.slug FROM matter_practice_areas mpa
          JOIN practice_areas pa ON pa.id = mpa.practice_area_id
          WHERE mpa.matter_id = ${matter.id}
        `.pipe(Effect.mapError(toStorageError("MatterService.getContextMatter.areas")))
        return {
          id: matter.id,
          title: matter.title,
          slug: matter.slug,
          clientId: matter.clientId,
          status: matter.status,
          summary: matter.summary,
          matterTypeId: matter.matterTypeId ?? null,
          matterTypeName: typeRows[0]?.name ?? null,
          matterTypeSlug: typeRows[0]?.slug ?? null,
          practiceAreaNames: areas.map((area) => area.name),
          practiceAreaSlugs: areas.map((area) => area.slug)
        }
      })

      const getMatterLegalContext = Effect.fn("MatterService.getMatterLegalContext")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.legalContext.read")
        const rows = yield* sql<{
          readonly jurisdictions_json: string
          readonly governing_laws_json: string
          readonly forums_json: string
        }>`
          SELECT jurisdictions_json, governing_laws_json, forums_json
          FROM matter_legal_context WHERE matter_id = ${matter.id} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("MatterService.getMatterLegalContext")))
        const row = rows[0]
        return {
          matterId: matter.id,
          matterTypeId: matter.matterTypeId ?? null,
          practiceAreaIds: yield* practiceAreaIdsFor(matter.id),
          jurisdictions: row ? (JSON.parse(row.jurisdictions_json) as ReadonlyArray<string>) : [],
          governingLaws: row ? (JSON.parse(row.governing_laws_json) as ReadonlyArray<string>) : [],
          forums: row ? (JSON.parse(row.forums_json) as ReadonlyArray<string>) : []
        } satisfies MatterLegalContextRecord
      })

      const seedMatterTypes = Effect.fn("MatterService.seedMatterTypes")(function*(input: {
        readonly extensionId: string
        readonly seeds: ReadonlyArray<TaxonomySeed>
      }) {
        const now = new Date().toISOString()
        for (const seed of input.seeds) {
          yield* sql`
            INSERT OR IGNORE INTO matter_types (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
            VALUES (${makeId("mtt")}, ${seed.slug}, ${seed.name}, ${seed.description ?? ""}, 1, ${seed.sortOrder ?? 100},
                    'extension', ${input.extensionId}, ${now}, ${now})
          `.pipe(Effect.mapError(toStorageError("MatterService.seedMatterTypes")))
        }
        return input.seeds.length
      })

      const seedPracticeAreas = Effect.fn("MatterService.seedPracticeAreas")(function*(input: {
        readonly extensionId: string
        readonly seeds: ReadonlyArray<TaxonomySeed>
      }) {
        const now = new Date().toISOString()
        for (const seed of input.seeds) {
          yield* sql`
            INSERT OR IGNORE INTO practice_areas (id, slug, name, description, active, sort_order, source_kind, source_ref, created_at, updated_at)
            VALUES (${makeId("pra")}, ${seed.slug}, ${seed.name}, ${seed.description ?? ""}, 1, ${seed.sortOrder ?? 100},
                    'extension', ${input.extensionId}, ${now}, ${now})
          `.pipe(Effect.mapError(toStorageError("MatterService.seedPracticeAreas")))
        }
        return input.seeds.length
      })

      const getLegalContext = Effect.fn("MatterService.getLegalContext")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, actor, matterId, "matter.legalContext.get")
        const rows = yield* sql<{
          readonly jurisdictions_json: string
          readonly governing_laws_json: string
          readonly forums_json: string
        }>`
          SELECT jurisdictions_json, governing_laws_json, forums_json
          FROM matter_legal_context WHERE matter_id = ${matter.id} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("MatterService.getLegalContext")))
        const row = rows[0]
        return {
          matterId: matter.id,
          matterTypeId: matter.matterTypeId ?? null,
          practiceAreaIds: yield* practiceAreaIdsFor(matter.id),
          jurisdictions: row ? (JSON.parse(row.jurisdictions_json) as ReadonlyArray<string>) : [],
          governingLaws: row ? (JSON.parse(row.governing_laws_json) as ReadonlyArray<string>) : [],
          forums: row ? (JSON.parse(row.forums_json) as ReadonlyArray<string>) : []
        } satisfies MatterLegalContextRecord
      })

      const setLegalContext = Effect.fn("MatterService.setLegalContext")(function*(
        actor: ActorContext,
        input: SetMatterLegalContextInput
      ) {
        yield* requireAuthority(actor, {
          action: "matter.setLegalContext",
          authority: "matter_authority",
          delegation: "human_delegate"
        })
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "matter.setLegalContext")
        let nextMatterTypeId = matter.matterTypeId ?? null
        if (input.matterTypeId !== undefined) {
          const requested = input.matterTypeId?.trim() || null
          if (requested === null) {
            nextMatterTypeId = null
          } else {
            const rows = yield* sql<{ readonly id: string }>`
              SELECT id FROM matter_types WHERE id = ${requested} OR slug = ${requested} LIMIT 1
            `.pipe(Effect.mapError(toStorageError("MatterService.setLegalContext.matterType")))
            const row = rows[0]
            if (!row) return yield* new NotFound({ entity: "MatterType", id: requested })
            nextMatterTypeId = row.id
          }
        }
        let resolvedPracticeAreaIds: ReadonlyArray<string> | undefined
        if (input.practiceAreaIds !== undefined) {
          const resolved: Array<string> = []
          for (const areaId of new Set(input.practiceAreaIds.map((area) => area.trim()).filter(Boolean))) {
            const rows = yield* sql<{ readonly id: string }>`
              SELECT id FROM practice_areas WHERE id = ${areaId} OR slug = ${areaId} LIMIT 1
            `.pipe(Effect.mapError(toStorageError("MatterService.setLegalContext.practiceArea")))
            const row = rows[0]
            if (!row) return yield* new NotFound({ entity: "PracticeArea", id: areaId })
            resolved.push(row.id)
          }
          resolvedPracticeAreaIds = resolved
        }

        const existing = yield* sql<{
          readonly jurisdictions_json: string
          readonly governing_laws_json: string
          readonly forums_json: string
        }>`
          SELECT jurisdictions_json, governing_laws_json, forums_json
          FROM matter_legal_context WHERE matter_id = ${matter.id} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("MatterService.setLegalContext.existing")))
        const existingRow = existing[0]
        const jurisdictions = input.jurisdictions ?? (existingRow ? (JSON.parse(existingRow.jurisdictions_json) as ReadonlyArray<string>) : [])
        const governingLaws = input.governingLaws ?? (existingRow ? (JSON.parse(existingRow.governing_laws_json) as ReadonlyArray<string>) : [])
        const forums = input.forums ?? (existingRow ? (JSON.parse(existingRow.forums_json) as ReadonlyArray<string>) : [])
        const now = new Date().toISOString()
        const fieldProvenance: Record<string, unknown> = {}
        if (input.jurisdictions !== undefined) {
          fieldProvenance.jurisdictions = {
            value: jurisdictions,
            sourceTier: "matter_config",
            setBy: actor.userId,
            at: now
          }
        }
        if (input.governingLaws !== undefined) {
          fieldProvenance.governingLaws = {
            value: governingLaws,
            sourceTier: "matter_config",
            setBy: actor.userId,
            at: now
          }
        }
        if (input.forums !== undefined) {
          fieldProvenance.forums = {
            value: forums,
            sourceTier: "matter_config",
            setBy: actor.userId,
            at: now
          }
        }
        if (input.matterTypeId !== undefined) {
          fieldProvenance.matterTypeId = {
            value: nextMatterTypeId,
            sourceTier: "matter_config",
            setBy: actor.userId,
            at: now
          }
        }
        if (input.practiceAreaIds !== undefined) {
          fieldProvenance.practiceAreaIds = {
            value: resolvedPracticeAreaIds ?? [],
            sourceTier: "matter_config",
            setBy: actor.userId,
            at: now
          }
        }

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE matters SET matter_type_id = ${nextMatterTypeId}, updated_at = ${now}
                WHERE id = ${matter.id}
              `
              if (resolvedPracticeAreaIds !== undefined) {
                yield* sql`DELETE FROM matter_practice_areas WHERE matter_id = ${matter.id}`
                for (const areaId of resolvedPracticeAreaIds) {
                  yield* sql`
                    INSERT INTO matter_practice_areas (matter_id, practice_area_id)
                    VALUES (${matter.id}, ${areaId})
                  `
                }
              }
              yield* sql`
                INSERT INTO matter_legal_context (
                  matter_id, jurisdictions_json, governing_laws_json, forums_json, updated_by, updated_at
                ) VALUES (
                  ${matter.id}, ${JSON.stringify(jurisdictions)}, ${JSON.stringify(governingLaws)},
                  ${JSON.stringify(forums)}, ${actor.userId}, ${now}
                )
                ON CONFLICT(matter_id) DO UPDATE SET
                  jurisdictions_json = excluded.jurisdictions_json,
                  governing_laws_json = excluded.governing_laws_json,
                  forums_json = excluded.forums_json,
                  updated_by = excluded.updated_by,
                  updated_at = excluded.updated_at
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: matter.id,
                action: "matter.legal_context_updated",
                subjectKind: "MatterLegalContext",
                subjectId: matter.id,
                detail: {
                  matterTypeId: nextMatterTypeId,
                  practiceAreaIds: resolvedPracticeAreaIds ?? null,
                  jurisdictions,
                  governingLaws,
                  forums,
                  fieldProvenance
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("MatterService.setLegalContext.tx")(err)
            )
          )

        return yield* getLegalContext(actor, matter.id)
      })

      return MatterService.of({
        openMatter,
        getMatter,
        listMatters,
        assignStaff,
        unassignStaff,
        listAssignments,
        closeMatter,
        archiveMatter,
        resolveMatterFolder,
        getLegalContext,
        setLegalContext,
        listAssignedMatterIds,
        countMatters,
        getMatterHeader,
        getContextMatter,
        getMatterLegalContext,
        seedMatterTypes,
        seedPracticeAreas
      })
    })
  )
}
