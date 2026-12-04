/** Capability handlers owned by the review-tables feature. */
import * as Effect from "effect/Effect"
import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import {
  reviewTableAddRowContract,
  reviewTableApproveContract,
  reviewTableCreateContract,
  reviewTableGetContract,
  reviewTableListContract,
  reviewTableUpdateRowContract
} from "./contract.ts"
import { ReviewTableService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(reviewTableCreateContract, ({ input, actor }) =>
    ReviewTableService.use((s) =>
      s
        .create(requireActor(actor, "reviewTable.create"), {
          ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          title: input.title,
          ...(input.tableKind !== undefined ? { tableKind: input.tableKind } : {}),
          ...(input.schema !== undefined ? { schema: input.schema } : {}),
          ...(input.sourceRef !== undefined ? { sourceRef: input.sourceRef } : {}),
          ...(input.rows !== undefined
            ? {
                rows: input.rows.map((row) => ({
                  cells: row.cells,
                  ...(row.provenance !== undefined ? { provenance: row.provenance } : {}),
                  ...(row.status !== undefined ? { status: row.status } : {}),
                  ...(row.confidence !== undefined ? { confidence: row.confidence } : {})
                }))
              }
            : {})
        })
        .pipe(Effect.map((table) => ({ ...table, rows: table.rows.map((row) => ({ ...row })) })))
    )
  ),
  defineExecutable(reviewTableListContract, ({ input, actor }) =>
    ReviewTableService.use((s) =>
      s.list(requireActor(actor, "reviewTable.list"), {
        ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
        ...(input.matterId !== undefined ? { matterId: input.matterId } : {})
      })
    )
  ),
  defineExecutable(reviewTableGetContract, ({ input, actor }) =>
    ReviewTableService.use((s) =>
      s
        .get(requireActor(actor, "reviewTable.get"), input.tableId)
        .pipe(Effect.map((table) => ({ ...table, rows: table.rows.map((row) => ({ ...row })) })))
    )
  ),
  defineExecutable(reviewTableAddRowContract, ({ input, actor }) =>
    ReviewTableService.use((s) =>
      s
        .addRow(requireActor(actor, "reviewTable.addRow"), {
          tableId: input.tableId,
          cells: input.cells,
          ...(input.provenance !== undefined ? { provenance: input.provenance } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.confidence !== undefined ? { confidence: input.confidence } : {})
        })
        .pipe(Effect.map((row) => ({ ...row })))
    )
  ),
  defineExecutable(reviewTableUpdateRowContract, ({ input, actor }) =>
    ReviewTableService.use((s) =>
      s
        .updateRow(requireActor(actor, "reviewTable.updateRow"), {
          rowId: input.rowId,
          ...(input.cells !== undefined ? { cells: input.cells } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.assignedTo !== undefined ? { assignedTo: input.assignedTo } : {}),
          ...(input.comment !== undefined ? { comment: input.comment } : {}),
          ...(input.provenance !== undefined ? { provenance: input.provenance } : {}),
          ...(input.confidence !== undefined ? { confidence: input.confidence } : {})
        })
        .pipe(Effect.map((row) => ({ ...row })))
    )
  ),
  defineExecutable(reviewTableApproveContract, ({ input, actor }) =>
    ReviewTableService.use((s) =>
      s
        .approve(requireActor(actor, "reviewTable.approve"), input.tableId)
        .pipe(Effect.map((table) => ({ ...table })))
    )
  )
]
