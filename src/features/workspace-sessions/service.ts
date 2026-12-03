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

export interface WorkspaceSessionRecord {
  readonly id: string
  readonly matterId: string | null
  readonly activeThreadId: string | null
  readonly selectedView: string
  readonly rightPaneTabs: ReadonlyArray<string>
  readonly activeTab: string | null
  readonly browserState: Readonly<Record<string, unknown>>
  readonly editorRefs: ReadonlyArray<unknown>
  readonly closed: boolean
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

interface SessionRow {
  readonly id: string
  readonly matter_id: string | null
  readonly active_thread_id: string | null
  readonly selected_view: string
  readonly right_pane_tabs_json: string
  readonly active_tab: string | null
  readonly browser_state_json: string
  readonly editor_refs_json: string
  readonly closed: number
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

const mapSession = (row: SessionRow): WorkspaceSessionRecord => ({
  id: row.id,
  matterId: row.matter_id,
  activeThreadId: row.active_thread_id,
  selectedView: row.selected_view,
  rightPaneTabs: JSON.parse(row.right_pane_tabs_json) as ReadonlyArray<string>,
  activeTab: row.active_tab,
  browserState: JSON.parse(row.browser_state_json) as Readonly<Record<string, unknown>>,
  editorRefs: JSON.parse(row.editor_refs_json) as ReadonlyArray<unknown>,
  closed: row.closed === 1,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class WorkspaceSessionService extends Context.Service<
  WorkspaceSessionService,
  {
    readonly create: (
      actor: ActorContext,
      input: {
        readonly matterId?: string
        readonly activeThreadId?: string
        readonly selectedView?: string
      }
    ) => Effect.Effect<WorkspaceSessionRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly list: (
      actor: ActorContext,
      filter?: { readonly matterId?: string; readonly includeClosed?: boolean }
    ) => Effect.Effect<ReadonlyArray<WorkspaceSessionRecord>, NotFound | Unauthorized | StorageError>
    readonly get: (
      actor: ActorContext,
      sessionId: string
    ) => Effect.Effect<WorkspaceSessionRecord, NotFound | Unauthorized | StorageError>
    readonly update: (
      actor: ActorContext,
      input: {
        readonly sessionId: string
        readonly activeThreadId?: string | null
        readonly selectedView?: string
        readonly rightPaneTabs?: ReadonlyArray<string>
        readonly activeTab?: string | null
        readonly browserState?: Readonly<Record<string, unknown>>
        readonly editorRefs?: ReadonlyArray<unknown>
      }
    ) => Effect.Effect<WorkspaceSessionRecord, NotFound | Unauthorized | StorageError>
    readonly close: (
      actor: ActorContext,
      sessionId: string
    ) => Effect.Effect<WorkspaceSessionRecord, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/WorkspaceSessionService") {
  static readonly layer: Layer.Layer<
    WorkspaceSessionService,
    never,
    SqlClient.SqlClient | AuditService
  > = Layer.effect(
    WorkspaceSessionService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const load = (sessionId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<SessionRow>`
            SELECT id, matter_id, active_thread_id, selected_view, right_pane_tabs_json, active_tab,
                   browser_state_json, editor_refs_json, closed, created_by, created_at, updated_at
            FROM workspace_sessions WHERE id = ${sessionId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("WorkspaceSession.load")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "WorkspaceSession", id: sessionId })
          return row
        })

      const requireAccess = (actor: ActorContext, row: SessionRow, action: string) =>
        Effect.gen(function*() {
          if (actor.role !== "owner" && row.created_by !== actor.userId) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action,
              reason: `Workspace session "${row.id}" belongs to another user`
            })
          }
          if (row.matter_id !== null) {
            yield* requireMatterAccess(sql, actor, row.matter_id, action)
          }
        })

      const create = Effect.fn("WorkspaceSessionService.create")(function*(actor: ActorContext, input: {
        readonly matterId?: string
        readonly activeThreadId?: string
        readonly selectedView?: string
      }) {
        let matterId: string | null = null
        if (input.matterId !== undefined && input.matterId.trim() !== "") {
          const matter = yield* requireMatterAccess(sql, actor, input.matterId, "workspaceSession.create")
          matterId = matter.id
        }
        const id = makeId("wss")
        const now = new Date().toISOString()
        const selectedView = input.selectedView?.trim() || "overview"
        yield* sql`
          INSERT INTO workspace_sessions (
            id, matter_id, active_thread_id, selected_view, right_pane_tabs_json, active_tab,
            browser_state_json, editor_refs_json, closed, created_by, created_at, updated_at
          ) VALUES (
            ${id}, ${matterId}, ${input.activeThreadId?.trim() || null}, ${selectedView}, '[]', ${null},
            '{}', '[]', 0, ${actor.userId}, ${now}, ${now}
          )
        `.pipe(Effect.mapError(toStorageError("WorkspaceSessionService.create")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId,
          action: "workspaceSession.created",
          subjectKind: "WorkspaceSession",
          subjectId: id,
          detail: { selectedView }
        })
        return {
          id,
          matterId,
          activeThreadId: input.activeThreadId?.trim() || null,
          selectedView,
          rightPaneTabs: [],
          activeTab: null,
          browserState: {},
          editorRefs: [],
          closed: false,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now
        }
      })

      const list = Effect.fn("WorkspaceSessionService.list")(function*(actor: ActorContext, filter?: {
        readonly matterId?: string
        readonly includeClosed?: boolean
      }) {
        const matterId = filter?.matterId ?? null
        if (matterId) {
          yield* requireMatterAccess(sql, actor, matterId, "workspaceSession.list")
        }
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const includeClosed = filter?.includeClosed === true ? 1 : 0
        const rows = yield* sql<SessionRow>`
          SELECT id, matter_id, active_thread_id, selected_view, right_pane_tabs_json, active_tab,
                 browser_state_json, editor_refs_json, closed, created_by, created_at, updated_at
          FROM workspace_sessions w
          WHERE (${matterId} IS NULL OR w.matter_id = ${matterId})
            AND (${actorFilter} IS NULL OR w.created_by = ${actorFilter})
            AND (${includeClosed} = 1 OR w.closed = 0)
          ORDER BY w.updated_at DESC
        `.pipe(Effect.mapError(toStorageError("WorkspaceSessionService.list")))
        return rows.map(mapSession)
      })

      const get = Effect.fn("WorkspaceSessionService.get")(function*(actor: ActorContext, sessionId: string) {
        const row = yield* load(sessionId)
        yield* requireAccess(actor, row, "workspaceSession.get")
        return mapSession(row)
      })

      const update = Effect.fn("WorkspaceSessionService.update")(function*(actor: ActorContext, input: {
        readonly sessionId: string
        readonly activeThreadId?: string | null
        readonly selectedView?: string
        readonly rightPaneTabs?: ReadonlyArray<string>
        readonly activeTab?: string | null
        readonly browserState?: Readonly<Record<string, unknown>>
        readonly editorRefs?: ReadonlyArray<unknown>
      }) {
        const row = yield* load(input.sessionId)
        yield* requireAccess(actor, row, "workspaceSession.update")
        const now = new Date().toISOString()
        const activeThreadId = input.activeThreadId !== undefined ? input.activeThreadId : row.active_thread_id
        const selectedView = input.selectedView?.trim() || row.selected_view
        const rightPaneTabs = input.rightPaneTabs ?? (JSON.parse(row.right_pane_tabs_json) as ReadonlyArray<string>)
        const activeTab = input.activeTab !== undefined ? input.activeTab : row.active_tab
        const browserState = input.browserState ?? (JSON.parse(row.browser_state_json) as Readonly<Record<string, unknown>>)
        const editorRefs = input.editorRefs ?? (JSON.parse(row.editor_refs_json) as ReadonlyArray<unknown>)
        yield* sql`
          UPDATE workspace_sessions
          SET active_thread_id = ${activeThreadId}, selected_view = ${selectedView},
              right_pane_tabs_json = ${JSON.stringify(rightPaneTabs)}, active_tab = ${activeTab},
              browser_state_json = ${JSON.stringify(browserState)}, editor_refs_json = ${JSON.stringify(editorRefs)},
              updated_at = ${now}
          WHERE id = ${row.id}
        `.pipe(Effect.mapError(toStorageError("WorkspaceSessionService.update")))
        return {
          ...mapSession(row),
          activeThreadId,
          selectedView,
          rightPaneTabs,
          activeTab,
          browserState,
          editorRefs,
          updatedAt: now
        }
      })

      const close = Effect.fn("WorkspaceSessionService.close")(function*(actor: ActorContext, sessionId: string) {
        const row = yield* load(sessionId)
        yield* requireAccess(actor, row, "workspaceSession.close")
        const now = new Date().toISOString()
        yield* sql`UPDATE workspace_sessions SET closed = 1, updated_at = ${now} WHERE id = ${row.id}`.pipe(
          Effect.mapError(toStorageError("WorkspaceSessionService.close"))
        )
        return { ...mapSession(row), closed: true, updatedAt: now }
      })

      return WorkspaceSessionService.of({ create, list, get, update, close })
    })
  )
}
