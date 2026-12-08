import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"
import { requireMatterAccess, requireMatterAuthority, requireOwner } from "../../services/Authorization.ts"

export type ReviewRowStatus = "unreviewed" | "in_review" | "accepted" | "rejected" | "flagged"

const AGENT_WRITABLE_ROW_STATUSES: ReadonlySet<ReviewRowStatus> = new Set([
  "unreviewed",
  "in_review",
  "flagged"
])

export type ReviewTableScopeKind = "matter" | "firm"

export interface ReviewTableRecord {
  readonly id: string
  readonly scopeKind: ReviewTableScopeKind
  readonly matterId: string | null
  readonly title: string
  readonly tableKind: string
  readonly schema: Readonly<Record<string, unknown>>
  readonly sourceKind: "user" | "agent" | "extension"
  readonly sourceRef: string | null
  readonly status: "draft" | "in_review" | "approved"
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly rows: ReadonlyArray<ReviewRowRecord>
}

export interface ReviewRowRecord {
  readonly id: string
  readonly tableId: string
  readonly rowNo: number
  readonly cells: Readonly<Record<string, unknown>>
  readonly status: ReviewRowStatus
  readonly assignedTo: string | null
  readonly comments: ReadonlyArray<unknown>
  readonly provenance: ReadonlyArray<unknown>
  readonly confidence: string | null
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

interface TableRow {
  readonly id: string
  readonly scope_kind: ReviewTableScopeKind
  readonly matter_id: string | null
  readonly title: string
  readonly table_kind: string
  readonly schema_json: string
  readonly source_kind: "user" | "agent" | "extension"
  readonly source_ref: string | null
  readonly status: "draft" | "in_review" | "approved"
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

interface RowRow {
  readonly id: string
  readonly table_id: string
  readonly row_no: number
  readonly cells_json: string
  readonly status: ReviewRowStatus
  readonly assigned_to: string | null
  readonly comments_json: string
  readonly provenance_json: string
  readonly confidence: string | null
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

const mapRow = (row: RowRow): ReviewRowRecord => ({
  id: row.id,
  tableId: row.table_id,
  rowNo: row.row_no,
  cells: JSON.parse(row.cells_json) as Readonly<Record<string, unknown>>,
  status: row.status,
  assignedTo: row.assigned_to,
  comments: JSON.parse(row.comments_json) as ReadonlyArray<unknown>,
  provenance: JSON.parse(row.provenance_json) as ReadonlyArray<unknown>,
  confidence: row.confidence,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const mapTable = (row: TableRow, rows: ReadonlyArray<ReviewRowRecord>): ReviewTableRecord => ({
  id: row.id,
  scopeKind: row.scope_kind,
  matterId: row.matter_id,
  title: row.title,
  tableKind: row.table_kind,
  schema: JSON.parse(row.schema_json) as Readonly<Record<string, unknown>>,
  sourceKind: row.source_kind,
  sourceRef: row.source_ref,
  status: row.status,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  rows
})

export class ReviewTableService extends Context.Service<
  ReviewTableService,
  {
    readonly create: (
      actor: ActorContext,
      input: {
        readonly scopeKind?: ReviewTableScopeKind
        readonly matterId?: string
        readonly title: string
        readonly tableKind?: string
        readonly schema?: Readonly<Record<string, unknown>>
        readonly sourceRef?: string
        readonly rows?: ReadonlyArray<{
          readonly cells: Readonly<Record<string, unknown>>
          readonly provenance?: ReadonlyArray<unknown>
          readonly status?: ReviewRowStatus
          readonly confidence?: string
        }>
      }
    ) => Effect.Effect<ReviewTableRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly list: (
      actor: ActorContext,
      filter?: { readonly scopeKind?: ReviewTableScopeKind; readonly matterId?: string }
    ) => Effect.Effect<ReadonlyArray<ReviewTableRecord>, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly get: (
      actor: ActorContext,
      tableId: string
    ) => Effect.Effect<ReviewTableRecord, NotFound | Unauthorized | StorageError>
    readonly addRow: (
      actor: ActorContext,
      input: {
        readonly tableId: string
        readonly cells: Readonly<Record<string, unknown>>
        readonly provenance?: ReadonlyArray<unknown>
        readonly status?: ReviewRowStatus
        readonly confidence?: string
      }
    ) => Effect.Effect<ReviewRowRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly updateRow: (
      actor: ActorContext,
      input: {
        readonly rowId: string
        readonly cells?: Readonly<Record<string, unknown>>
        readonly status?: ReviewRowStatus
        readonly assignedTo?: string | null
        readonly comment?: string
        readonly provenance?: ReadonlyArray<unknown>
        readonly confidence?: string | null
      }
    ) => Effect.Effect<ReviewRowRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly approve: (
      actor: ActorContext,
      tableId: string
    ) => Effect.Effect<ReviewTableRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
  }
>()("mvryks/ReviewTableService") {
  static readonly layer: Layer.Layer<ReviewTableService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    ReviewTableService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const loadTableRow = (tableId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<TableRow>`
            SELECT id, scope_kind, matter_id, title, table_kind, schema_json, source_kind, source_ref, status,
                   created_by, created_at, updated_at
            FROM review_tables WHERE id = ${tableId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("ReviewTableService.loadTable")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "ReviewTable", id: tableId })
          return row
        })

      const loadRows = (tableId: string) =>
        sql<RowRow>`
          SELECT id, table_id, row_no, cells_json, status, assigned_to, comments_json, provenance_json,
                 confidence, created_by, created_at, updated_at
          FROM review_table_rows WHERE table_id = ${tableId} ORDER BY row_no ASC
        `.pipe(
          Effect.mapError(toStorageError("ReviewTableService.loadRows")),
          Effect.map((rows) => rows.map(mapRow))
        )

      const loadTable = (actor: ActorContext, tableId: string) =>
        Effect.gen(function*() {
          const row = yield* loadTableRow(tableId)
          if (row.scope_kind === "matter") {
            if (row.matter_id === null) {
              return yield* new NotFound({ entity: "ReviewTable", id: tableId })
            }
            yield* requireMatterAccess(sql, actor, row.matter_id, "reviewTable")
          }
          return mapTable(row, yield* loadRows(tableId))
        })

      const insertRow = (input: {
        readonly tableId: string
        readonly rowNo: number
        readonly cells: Readonly<Record<string, unknown>>
        readonly provenance: ReadonlyArray<unknown>
        readonly status: ReviewRowStatus
        readonly confidence: string | null
        readonly actor: ActorContext
      }) =>
        Effect.gen(function*() {
          const id = makeId("rtr")
          const now = new Date().toISOString()
          yield* sql`
            INSERT INTO review_table_rows (
              id, table_id, row_no, cells_json, status, assigned_to, comments_json, provenance_json,
              confidence, created_by, created_at, updated_at
            ) VALUES (
              ${id}, ${input.tableId}, ${input.rowNo}, ${JSON.stringify(input.cells)}, ${input.status},
              ${null}, ${JSON.stringify([])}, ${JSON.stringify(input.provenance)}, ${input.confidence},
              ${input.actor.userId}, ${now}, ${now}
            )
          `.pipe(Effect.mapError(toStorageError("ReviewTableService.insertRow")))
          return {
            id,
            tableId: input.tableId,
            rowNo: input.rowNo,
            cells: input.cells,
            status: input.status,
            assignedTo: null,
            comments: [],
            provenance: input.provenance,
            confidence: input.confidence,
            createdBy: input.actor.userId,
            createdAt: now,
            updatedAt: now
          } satisfies ReviewRowRecord
        })

      const create = Effect.fn("ReviewTableService.create")(function*(actor: ActorContext, input: {
        readonly scopeKind?: ReviewTableScopeKind
        readonly matterId?: string
        readonly title: string
        readonly tableKind?: string
        readonly schema?: Readonly<Record<string, unknown>>
        readonly sourceRef?: string
        readonly rows?: ReadonlyArray<{
          readonly cells: Readonly<Record<string, unknown>>
          readonly provenance?: ReadonlyArray<unknown>
          readonly status?: ReviewRowStatus
          readonly confidence?: string
        }>
      }) {
        const scopeKind: ReviewTableScopeKind = input.scopeKind ?? "matter"
        let matterId: string | null = null
        if (scopeKind === "matter") {
          const requested = input.matterId?.trim()
          if (!requested) {
            return yield* new ValidationFailed({ field: "matterId", reason: "matterId is required for matter scope" })
          }
          const matter = yield* requireMatterAccess(sql, actor, requested, "reviewTable.create")
          matterId = matter.id
        } else {
          if (input.matterId !== undefined) {
            return yield* new ValidationFailed({ field: "matterId", reason: "firm scope does not accept matterId" })
          }
          yield* requireOwner(actor, "reviewTable.create")
        }
        const title = input.title.trim()
        if (!title) return yield* new ValidationFailed({ field: "title", reason: "Table title is required" })
        const id = makeId("rtb")
        const now = new Date().toISOString()
        const sourceKind: "user" | "agent" | "extension" = actor.performerKind === "agent" ? "agent" : "user"
        for (const row of input.rows ?? []) {
          if (actor.performerKind === "agent" && !AGENT_WRITABLE_ROW_STATUSES.has(row.status ?? "unreviewed")) {
            return yield* new ValidationFailed({
              field: "rows.status",
              reason: `Agent-generated table rows cannot use status "${row.status ?? "unreviewed"}"`
            })
          }
          if (actor.performerKind === "agent" && (row.provenance ?? []).length === 0) {
            return yield* new ValidationFailed({
              field: "rows.provenance",
              reason: "Agent-generated table rows must preserve source provenance"
            })
          }
        }
        const rows = yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO review_tables (
                  id, scope_kind, matter_id, title, table_kind, schema_json, source_kind, source_ref, status,
                  created_by, created_at, updated_at
                ) VALUES (
                  ${id}, ${scopeKind}, ${matterId}, ${title}, ${input.tableKind?.trim() || "general"},
                  ${JSON.stringify(input.schema ?? { columns: [] })}, ${sourceKind}, ${input.sourceRef?.trim() || null},
                  'draft', ${actor.userId}, ${now}, ${now}
                )
              `
              const createdRows: Array<ReviewRowRecord> = []
              for (const [index, row] of (input.rows ?? []).entries()) {
                createdRows.push(yield* insertRow({
                  tableId: id,
                  rowNo: index + 1,
                  cells: row.cells,
                  provenance: row.provenance ?? [],
                  status: row.status ?? "unreviewed",
                  confidence: row.confidence ?? null,
                  actor
                }))
              }
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId,
                action: "reviewTable.created",
                subjectKind: "ReviewTable",
                subjectId: id,
                detail: { scopeKind, title, tableKind: input.tableKind ?? "general", rows: createdRows.length, sourceKind }
              })
              return createdRows
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("ReviewTableService.create.tx")(err)
            )
          )
        return {
          id,
          scopeKind,
          matterId,
          title,
          tableKind: input.tableKind?.trim() || "general",
          schema: input.schema ?? { columns: [] },
          sourceKind,
          sourceRef: input.sourceRef?.trim() || null,
          status: "draft" as const,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now,
          rows
        }
      })

      const list = Effect.fn("ReviewTableService.list")(function*(
        actor: ActorContext,
        filter?: { readonly scopeKind?: ReviewTableScopeKind; readonly matterId?: string }
      ) {
        const scopeKind = filter?.scopeKind ?? null
        const matterId = filter?.matterId?.trim() || null
        if (scopeKind === "firm" && matterId !== null) {
          return yield* new ValidationFailed({ field: "matterId", reason: "firm scope does not accept matterId" })
        }
        if (matterId !== null) {
          yield* requireMatterAccess(sql, actor, matterId, "reviewTable.list")
        }
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const rows = yield* sql<TableRow>`
          SELECT id, scope_kind, matter_id, title, table_kind, schema_json, source_kind, source_ref, status,
                 created_by, created_at, updated_at
          FROM review_tables t
          WHERE (${scopeKind} IS NULL OR t.scope_kind = ${scopeKind})
            AND (${matterId} IS NULL OR t.matter_id = ${matterId})
            AND (${actorFilter} IS NULL
                 OR t.scope_kind = 'firm'
                 OR (t.scope_kind = 'matter' AND t.matter_id IN (
                   SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}
                 )))
          ORDER BY t.updated_at DESC
        `.pipe(Effect.mapError(toStorageError("ReviewTableService.list")))
        const out: Array<ReviewTableRecord> = []
        for (const row of rows) {
          out.push(mapTable(row, yield* loadRows(row.id)))
        }
        return out
      })

      const get = Effect.fn("ReviewTableService.get")(function*(actor: ActorContext, tableId: string) {
        return yield* loadTable(actor, tableId)
      })

      const addRow = Effect.fn("ReviewTableService.addRow")(function*(actor: ActorContext, input: {
        readonly tableId: string
        readonly cells: Readonly<Record<string, unknown>>
        readonly provenance?: ReadonlyArray<unknown>
        readonly status?: ReviewRowStatus
        readonly confidence?: string
      }) {
        const table = yield* loadTable(actor, input.tableId)
        if (table.scopeKind === "firm" && actor.performerKind === "human" && actor.role !== "owner") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "reviewTable.addRow",
            reason: "Firm review tables are writable only by the human workspace owner"
          })
        }
        if (actor.performerKind === "agent") {
          if (!AGENT_WRITABLE_ROW_STATUSES.has(input.status ?? "unreviewed")) {
            return yield* new ValidationFailed({
              field: "status",
              reason: `Agent-generated table rows cannot use status "${input.status ?? "unreviewed"}"`
            })
          }
          if ((input.provenance ?? []).length === 0) {
            return yield* new ValidationFailed({
              field: "provenance",
              reason: "Agent-generated table rows must preserve source provenance"
            })
          }
        }
        const nextRowNo = (table.rows.at(-1)?.rowNo ?? 0) + 1
        const row = yield* insertRow({
          tableId: table.id,
          rowNo: nextRowNo,
          cells: input.cells,
          provenance: input.provenance ?? [],
          status: input.status ?? "unreviewed",
          confidence: input.confidence ?? null,
          actor
        })
        yield* sql`UPDATE review_tables SET updated_at = ${new Date().toISOString()} WHERE id = ${table.id}`.pipe(
          Effect.mapError(toStorageError("ReviewTableService.addRow.touch"))
        )
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: table.matterId ?? null,
          action: "reviewTable.row_added",
          subjectKind: "ReviewTableRow",
          subjectId: row.id,
          detail: { tableId: table.id, rowNo: nextRowNo }
        })
        return row
      })

      const updateRow = Effect.fn("ReviewTableService.updateRow")(function*(actor: ActorContext, input: {
        readonly rowId: string
        readonly cells?: Readonly<Record<string, unknown>>
        readonly status?: ReviewRowStatus
        readonly assignedTo?: string | null
        readonly comment?: string
        readonly provenance?: ReadonlyArray<unknown>
        readonly confidence?: string | null
      }) {
        const rows = yield* sql<RowRow>`
          SELECT id, table_id, row_no, cells_json, status, assigned_to, comments_json, provenance_json,
                 confidence, created_by, created_at, updated_at
          FROM review_table_rows WHERE id = ${input.rowId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("ReviewTableService.updateRow.find")))
        const row = rows[0]
        if (!row) return yield* new NotFound({ entity: "ReviewTableRow", id: input.rowId })
        const tableRow = yield* loadTableRow(row.table_id)
        if (tableRow.scope_kind === "matter") {
          if (tableRow.matter_id === null) {
            return yield* new NotFound({ entity: "ReviewTable", id: tableRow.id })
          }
          yield* requireMatterAccess(sql, actor, tableRow.matter_id, "reviewTable.updateRow")
        } else if (actor.performerKind === "human" && actor.role !== "owner") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "reviewTable.updateRow",
            reason: "Firm review tables are writable only by the human workspace owner"
          })
        }

        if (actor.performerKind === "agent") {
          if (row.status === "accepted" || row.status === "rejected") {
            return yield* new ValidationFailed({
              field: "status",
              reason: `Agent cannot modify a row with status "${row.status}"`
            })
          }
          if (!AGENT_WRITABLE_ROW_STATUSES.has(input.status ?? row.status)) {
            return yield* new ValidationFailed({
              field: "status",
              reason: `Agent-updated rows cannot use status "${input.status ?? row.status}"`
            })
          }
        }

        const comments = JSON.parse(row.comments_json) as Array<unknown>
        if (input.comment?.trim()) {
          comments.push({
            authorId: actor.userId,
            performerKind: actor.performerKind,
            comment: input.comment.trim(),
            at: new Date().toISOString()
          })
        }
        const cells = input.cells ?? (JSON.parse(row.cells_json) as Readonly<Record<string, unknown>>)
        if (actor.performerKind === "agent" && input.cells !== undefined) {
          const provenance = input.provenance ?? (JSON.parse(row.provenance_json) as ReadonlyArray<unknown>)
          if (provenance.length === 0) {
            return yield* new ValidationFailed({
              field: "provenance",
              reason: "Agent-updated rows must preserve source provenance"
            })
          }
        }
        const provenance = input.provenance ?? (JSON.parse(row.provenance_json) as ReadonlyArray<unknown>)
        const status = input.status ?? row.status
        const assignedTo = input.assignedTo !== undefined ? input.assignedTo : row.assigned_to
        const confidence = input.confidence !== undefined ? input.confidence : row.confidence
        const now = new Date().toISOString()
        yield* sql`
          UPDATE review_table_rows
          SET cells_json = ${JSON.stringify(cells)}, status = ${status}, assigned_to = ${assignedTo},
              comments_json = ${JSON.stringify(comments)}, provenance_json = ${JSON.stringify(provenance)},
              confidence = ${confidence}, updated_at = ${now}
          WHERE id = ${row.id}
        `.pipe(Effect.mapError(toStorageError("ReviewTableService.updateRow")))
        yield* sql`UPDATE review_tables SET updated_at = ${now} WHERE id = ${tableRow.id}`.pipe(
          Effect.mapError(toStorageError("ReviewTableService.updateRow.touch"))
        )
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: tableRow.matter_id ?? null,
          action: "reviewTable.row_updated",
          subjectKind: "ReviewTableRow",
          subjectId: row.id,
          detail: { status, assignedTo }
        })
        return {
          id: row.id,
          tableId: row.table_id,
          rowNo: row.row_no,
          cells,
          status,
          assignedTo,
          comments,
          provenance,
          confidence,
          createdBy: row.created_by,
          createdAt: row.created_at,
          updatedAt: now
        }
      })

      const approve = Effect.fn("ReviewTableService.approve")(function*(actor: ActorContext, tableId: string) {
        if (actor.performerKind !== "human") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "reviewTable.approve",
            reason: "Only a human authority may approve a review table"
          })
        }
        const table = yield* loadTable(actor, tableId)
        if (table.matterId) {
          yield* requireMatterAuthority(sql, actor, table.matterId, "reviewTable.approve")
        } else {
          yield* requireOwner(actor, "reviewTable.approve")
        }
        const now = new Date().toISOString()
        yield* sql`UPDATE review_tables SET status = 'approved', updated_at = ${now} WHERE id = ${table.id}`.pipe(
          Effect.mapError(toStorageError("ReviewTableService.approve"))
        )
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: table.matterId ?? null,
          action: "reviewTable.approved",
          subjectKind: "ReviewTable",
          subjectId: table.id,
          detail: { rows: table.rows.length }
        })
        return { ...table, status: "approved" as const, updatedAt: now }
      })

      return ReviewTableService.of({ create, list, get, addRow, updateRow, approve })
    })
  )
}
