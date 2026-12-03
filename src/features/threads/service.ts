import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess } from "../../services/Authorization.ts"

export const THREAD_PURPOSES = ["general", "research", "drafting", "review", "planning", "other"] as const
export type ThreadPurpose = (typeof THREAD_PURPOSES)[number]

export type ThreadScope = "global" | "single_matter" | "multi_matter"

export interface ThreadRecord {
  readonly id: string
  readonly title: string
  readonly purpose: ThreadPurpose
  readonly scope: ThreadScope
  readonly matterIds: ReadonlyArray<string>
  readonly agentProfile: string | null
  readonly sessionId: string | null
  readonly summary: string
  readonly active: boolean
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CaseManagerBinding {
  readonly matterId: string
  readonly thread: ThreadRecord
  readonly sessionId: string | null
}

interface ThreadRow {
  readonly id: string
  readonly title: string
  readonly purpose: ThreadPurpose
  readonly scope: ThreadScope
  readonly matter_ids_json: string
  readonly agent_profile: string | null
  readonly session_id: string | null
  readonly summary: string
  readonly active: number
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

const mapThread = (row: ThreadRow): ThreadRecord => ({
  id: row.id,
  title: row.title,
  purpose: row.purpose,
  scope: row.scope,
  matterIds: JSON.parse(row.matter_ids_json) as ReadonlyArray<string>,
  agentProfile: row.agent_profile,
  sessionId: row.session_id,
  summary: row.summary,
  active: row.active === 1,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class ThreadService extends Context.Service<
  ThreadService,
  {
    readonly create: (
      actor: ActorContext,
      input: {
        readonly title: string
        readonly purpose: ThreadPurpose
        readonly scope: ThreadScope
        readonly matterIds?: ReadonlyArray<string>
        readonly agentProfile?: string
        readonly sessionId?: string
      }
    ) => Effect.Effect<ThreadRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly list: (
      actor: ActorContext,
      filter?: {
        readonly purpose?: ThreadPurpose
        readonly scope?: ThreadScope
        readonly matterId?: string
        readonly activeOnly?: boolean
      }
    ) => Effect.Effect<ReadonlyArray<ThreadRecord>, NotFound | Unauthorized | StorageError>
    readonly get: (
      actor: ActorContext,
      threadId: string
    ) => Effect.Effect<ThreadRecord, NotFound | Unauthorized | StorageError>
    readonly linkMatter: (
      actor: ActorContext,
      input: { readonly threadId: string; readonly matterId: string; readonly confirmed: boolean }
    ) => Effect.Effect<ThreadRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly updateSummary: (
      actor: ActorContext,
      input: { readonly threadId: string; readonly summary: string; readonly sessionId?: string }
    ) => Effect.Effect<ThreadRecord, NotFound | Unauthorized | StorageError>
    readonly caseManager: (
      actor: ActorContext,
      matterId: string
    ) => Effect.Effect<CaseManagerBinding, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly bindSession: (
      actor: ActorContext,
      input: { readonly threadId: string; readonly sessionId: string }
    ) => Effect.Effect<ThreadRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly close: (
      actor: ActorContext,
      threadId: string
    ) => Effect.Effect<ThreadRecord, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/ThreadService") {
  static readonly layer: Layer.Layer<ThreadService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    ThreadService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const load = (threadId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<ThreadRow>`
            SELECT id, title, purpose, scope, matter_ids_json, agent_profile, session_id, summary, active,
                   created_by, created_at, updated_at
            FROM threads WHERE id = ${threadId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ThreadService.load")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "Thread", id: threadId })
          return row
        })

      const requireThreadAccess = (actor: ActorContext, row: ThreadRow, action: string) =>
        Effect.gen(function*() {
          if (actor.role === "owner" || row.created_by === actor.userId) {
            return
          }
          const matterIds = yield* sql<{ readonly matter_id: string }>`
            SELECT matter_id FROM thread_matters WHERE thread_id = ${row.id}
          `.pipe(Effect.mapError(toStorageError("ThreadService.access.matters")))
          for (const matterId of matterIds) {
            const access = yield* Effect.result(
              requireMatterAccess(sql, actor, matterId.matter_id, action)
            )
            if (access._tag === "Success") return
          }
          return yield* new Unauthorized({
            actorId: actor.userId,
            action,
            reason: `Thread "${row.id}" is not visible to "${actor.handle}"`
          })
        })

      const create = Effect.fn("ThreadService.create")(function*(actor: ActorContext, input: {
        readonly title: string
        readonly purpose: ThreadPurpose
        readonly scope: ThreadScope
        readonly matterIds?: ReadonlyArray<string>
        readonly agentProfile?: string
        readonly sessionId?: string
      }) {
        const title = input.title.trim()
        if (!title) return yield* new ValidationFailed({ field: "title", reason: "Thread title is required" })
        if (!THREAD_PURPOSES.includes(input.purpose)) {
          return yield* new ValidationFailed({ field: "purpose", reason: `Unknown thread purpose "${input.purpose}"` })
        }
        const matterIds = Array.from(new Set((input.matterIds ?? []).map((id) => id.trim()).filter(Boolean)))
        if (input.scope === "global" && matterIds.length > 0) {
          return yield* new ValidationFailed({
            field: "matterIds",
            reason: "Global threads must not carry matter scope"
          })
        }
        if (input.scope === "single_matter" && matterIds.length !== 1) {
          return yield* new ValidationFailed({
            field: "matterIds",
            reason: "single_matter threads require exactly one matter"
          })
        }
        if (input.scope === "multi_matter" && matterIds.length < 2) {
          return yield* new ValidationFailed({
            field: "matterIds",
            reason: "multi_matter threads require at least two explicit matters"
          })
        }
        for (const matterId of matterIds) {
          yield* requireMatterAccess(sql, actor, matterId, "thread.create")
        }
        const id = makeId("thr")
        const now = new Date().toISOString()
        yield* sql`
          INSERT INTO threads (
            id, title, purpose, scope, matter_ids_json, agent_profile, session_id, summary, active,
            created_by, created_at, updated_at
          ) VALUES (
            ${id}, ${title}, ${input.purpose}, ${input.scope}, ${JSON.stringify(matterIds)},
            ${input.agentProfile?.trim() || null}, ${input.sessionId?.trim() || null}, '', 1,
            ${actor.userId}, ${now}, ${now}
          )
        `.pipe(Effect.mapError(toStorageError("ThreadService.create")))
        for (const matterId of matterIds) {
          yield* sql`
            INSERT OR IGNORE INTO thread_matters (thread_id, matter_id, created_at)
            VALUES (${id}, ${matterId}, ${now})
          `.pipe(Effect.mapError(toStorageError("ThreadService.create.matterLink")))
        }
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: matterIds[0] ?? null,
          action: "thread.created",
          subjectKind: "Thread",
          subjectId: id,
          detail: { purpose: input.purpose, scope: input.scope, matterIds }
        })
        return {
          id,
          title,
          purpose: input.purpose,
          scope: input.scope,
          matterIds,
          agentProfile: input.agentProfile?.trim() || null,
          sessionId: input.sessionId?.trim() || null,
          summary: "",
          active: true,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now
        }
      })

      const list = Effect.fn("ThreadService.list")(function*(actor: ActorContext, filter?: {
        readonly purpose?: ThreadPurpose
        readonly scope?: ThreadScope
        readonly matterId?: string
        readonly activeOnly?: boolean
      }) {
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const matterId = filter?.matterId ?? null
        if (matterId) {
          yield* requireMatterAccess(sql, actor, matterId, "thread.list")
        }
        const purpose = filter?.purpose ?? null
        const scope = filter?.scope ?? null
        const activeOnly = filter?.activeOnly === false ? 0 : 1
        const rows = yield* sql<ThreadRow>`
          SELECT id, title, purpose, scope, matter_ids_json, agent_profile, session_id, summary, active,
                 created_by, created_at, updated_at
          FROM threads t
          WHERE (${purpose} IS NULL OR t.purpose = ${purpose})
            AND (${scope} IS NULL OR t.scope = ${scope})
            AND (
              ${matterId} IS NULL
              OR EXISTS (
                SELECT 1 FROM thread_matters tm
                WHERE tm.thread_id = t.id AND tm.matter_id = ${matterId}
              )
            )
            AND (${activeOnly} = 0 OR t.active = 1)
            AND (
              ${actorFilter} IS NULL
              OR t.created_by = ${actorFilter}
              OR EXISTS (
                SELECT 1 FROM thread_matters tm
                JOIN matter_assignments ma ON ma.matter_id = tm.matter_id
                WHERE tm.thread_id = t.id AND ma.user_id = ${actorFilter}
              )
            )
          ORDER BY t.updated_at DESC
        `.pipe(Effect.mapError(toStorageError("ThreadService.list")))
        return rows.map(mapThread)
      })

      const get = Effect.fn("ThreadService.get")(function*(actor: ActorContext, threadId: string) {
        const row = yield* load(threadId)
        if (actor.role !== "owner" && row.created_by !== actor.userId) {
          const matterIds = yield* sql<{ readonly matter_id: string }>`
            SELECT matter_id FROM thread_matters WHERE thread_id = ${row.id}
          `.pipe(Effect.mapError(toStorageError("ThreadService.get.matters")))
          let allowed = false
          for (const matterId of matterIds) {
            const access = yield* Effect.result(
              requireMatterAccess(sql, actor, matterId.matter_id, "thread.get")
            )
            if (access._tag === "Success") {
              allowed = true
              break
            }
          }
          if (!allowed) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "thread.get",
              reason: `Thread "${threadId}" is not visible to "${actor.handle}"`
            })
          }
        }
        return mapThread(row)
      })

      const linkMatter = Effect.fn("ThreadService.linkMatter")(function*(actor: ActorContext, input: {
        readonly threadId: string
        readonly matterId: string
        readonly confirmed: boolean
      }) {
        if (!input.confirmed) {
          return yield* new ValidationFailed({
            field: "confirmed",
            reason: "Linking a thread to a matter requires explicit confirmation"
          })
        }
        const row = yield* load(input.threadId)
        yield* requireThreadAccess(actor, row, "thread.linkMatter")
        yield* requireMatterAccess(sql, actor, input.matterId, "thread.linkMatter")
        const matterIds = JSON.parse(row.matter_ids_json) as ReadonlyArray<string>
        if (matterIds.includes(input.matterId)) {
          return mapThread(row)
        }
        const nextMatterIds = [...matterIds, input.matterId]
        const scope: ThreadScope = nextMatterIds.length === 1 ? "single_matter" : "multi_matter"
        const now = new Date().toISOString()
        yield* sql`
          UPDATE threads SET matter_ids_json = ${JSON.stringify(nextMatterIds)}, scope = ${scope}, updated_at = ${now}
          WHERE id = ${row.id}
        `.pipe(Effect.mapError(toStorageError("ThreadService.linkMatter")))
        yield* sql`
          INSERT OR IGNORE INTO thread_matters (thread_id, matter_id, created_at)
          VALUES (${row.id}, ${input.matterId}, ${now})
        `.pipe(Effect.mapError(toStorageError("ThreadService.linkMatter.link")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: input.matterId,
          action: "thread.linked_to_matter",
          subjectKind: "Thread",
          subjectId: row.id,
          detail: { scope, matterIds: nextMatterIds }
        })
        return { ...mapThread(row), matterIds: nextMatterIds, scope, updatedAt: now }
      })

      const updateSummary = Effect.fn("ThreadService.updateSummary")(function*(actor: ActorContext, input: {
        readonly threadId: string
        readonly summary: string
        readonly sessionId?: string
      }) {
        const row = yield* load(input.threadId)
        yield* requireThreadAccess(actor, row, "thread.updateSummary")
        const now = new Date().toISOString()
        const sessionId = input.sessionId?.trim() || row.session_id
        yield* sql`
          UPDATE threads SET summary = ${input.summary}, session_id = ${sessionId}, updated_at = ${now}
          WHERE id = ${row.id}
        `.pipe(Effect.mapError(toStorageError("ThreadService.updateSummary")))
        return { ...mapThread(row), summary: input.summary, sessionId, updatedAt: now }
      })

      const caseManager = Effect.fn("ThreadService.caseManager")(function*(
        actor: ActorContext,
        matterId: string
      ) {
        yield* requireMatterAccess(sql, actor, matterId, "matter.caseManager")
        return yield* sql.withTransaction(
          Effect.gen(function*() {
            const mappings = yield* sql<{ readonly thread_id: string }>`
              SELECT thread_id FROM matter_case_manager WHERE matter_id = ${matterId} LIMIT 1
            `.pipe(Effect.mapError(toStorageError("ThreadService.caseManager.mapping")))
            const existingThreadId = mappings[0]?.thread_id
            if (existingThreadId !== undefined) {
              const existing = yield* sql<ThreadRow>`
                SELECT id, title, purpose, scope, matter_ids_json, agent_profile, session_id, summary, active,
                       created_by, created_at, updated_at
                FROM threads WHERE id = ${existingThreadId} AND active = 1 LIMIT 1
              `.pipe(Effect.mapError(toStorageError("ThreadService.caseManager.thread")))
              const row = existing[0]
              if (row) {
                return {
                  matterId,
                  thread: mapThread(row),
                  sessionId: row.session_id
                } satisfies CaseManagerBinding
              }
            }

            const threadId = makeId("thr")
            const now = new Date().toISOString()
            yield* sql`
              INSERT INTO threads (
                id, title, purpose, scope, matter_ids_json, agent_profile, session_id, summary, active,
                created_by, created_at, updated_at
              ) VALUES (
                ${threadId}, 'Case manager', 'planning', 'single_matter', ${JSON.stringify([matterId])},
                'maverick-legal', ${null}, '', 1, ${actor.userId}, ${now}, ${now}
              )
            `.pipe(Effect.mapError(toStorageError("ThreadService.caseManager.create")))
            yield* sql`
              INSERT OR IGNORE INTO thread_matters (thread_id, matter_id, created_at)
              VALUES (${threadId}, ${matterId}, ${now})
            `.pipe(Effect.mapError(toStorageError("ThreadService.caseManager.link")))
            if (existingThreadId !== undefined) {
              yield* sql`
                UPDATE matter_case_manager SET thread_id = ${threadId}, updated_at = ${now}
                WHERE matter_id = ${matterId}
              `.pipe(Effect.mapError(toStorageError("ThreadService.caseManager.rebind")))
            } else {
              yield* sql`
                INSERT INTO matter_case_manager (matter_id, thread_id, created_by, created_at, updated_at)
                VALUES (${matterId}, ${threadId}, ${actor.userId}, ${now}, ${now})
              `.pipe(Effect.mapError(toStorageError("ThreadService.caseManager.insert")))
            }
            yield* audit.append({
              actorUserId: actor.userId,
              performerKind: actor.performerKind,
              matterId,
              action: existingThreadId !== undefined ? "matter.case_manager_rebound" : "matter.case_manager_created",
              subjectKind: "Thread",
              subjectId: threadId,
              detail: { matterId, previousThreadId: existingThreadId ?? null, threadId }
            })
            return {
              matterId,
              thread: {
                id: threadId,
                title: "Case manager",
                purpose: "planning",
                scope: "single_matter",
                matterIds: [matterId],
                agentProfile: "maverick-legal",
                sessionId: null,
                summary: "",
                active: true,
                createdBy: actor.userId,
                createdAt: now,
                updatedAt: now
              },
              sessionId: null
            } satisfies CaseManagerBinding
          })
        ).pipe(
          Effect.mapError((err) =>
            err instanceof StorageError ? err : toStorageError("ThreadService.caseManager.tx")(err)
          )
        )
      })

      const bindSession = Effect.fn("ThreadService.bindSession")(function*(actor: ActorContext, input: {
        readonly threadId: string
        readonly sessionId: string
      }) {
        const sessionId = input.sessionId.trim()
        if (!sessionId) {
          return yield* new ValidationFailed({ field: "sessionId", reason: "A session id is required" })
        }
        const row = yield* load(input.threadId)
        yield* requireThreadAccess(actor, row, "thread.bindSession")
        if (row.session_id === sessionId) {
          return mapThread(row)
        }
        const now = new Date().toISOString()
        yield* sql`
          UPDATE threads SET session_id = ${sessionId}, updated_at = ${now} WHERE id = ${row.id}
        `.pipe(Effect.mapError(toStorageError("ThreadService.bindSession")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: row.matter_ids_json === "[]" ? null : (JSON.parse(row.matter_ids_json) as ReadonlyArray<string>)[0] ?? null,
          action: "thread.session_bound",
          subjectKind: "Thread",
          subjectId: row.id,
          detail: { previousSessionId: row.session_id, sessionId }
        })
        return { ...mapThread(row), sessionId, updatedAt: now }
      })

      const close = Effect.fn("ThreadService.close")(function*(actor: ActorContext, threadId: string) {
        const row = yield* load(threadId)
        if (actor.role !== "owner" && row.created_by !== actor.userId) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "thread.close",
            reason: "Only the thread creator or owner may close it"
          })
        }
        const now = new Date().toISOString()
        yield* sql`UPDATE threads SET active = 0, updated_at = ${now} WHERE id = ${row.id}`.pipe(
          Effect.mapError(toStorageError("ThreadService.close"))
        )
        return { ...mapThread(row), active: false, updatedAt: now }
      })

      return ThreadService.of({ create, list, get, linkMatter, updateSummary, caseManager, bindSession, close })
    })
  )
}
