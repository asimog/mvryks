/** Generated capability domain: Shared Review Tables (Stage 17). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { ReviewTableCreateInputSchema, GenericRecordOutputSchema, ReviewTableListInputSchema, GenericArrayOutputSchema, ReviewTableIdInputSchema, ReviewTableAddRowInputSchema, ReviewTableUpdateRowInputSchema } from "../schemas.ts";
import { ReviewTableService } from "../../services/ReviewTableService.ts";
import * as Effect from "effect/Effect";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Shared Review Tables (Stage 17)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "reviewTable.create",
      category: "reviewTable",
      description: "Create a shared review table linked to a matter with source provenance",
      inputSchema: ReviewTableCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks review-table create",
      desktopChannel: "mvryks:reviewTable:create",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ReviewTableService.use((s) =>
        s
          .create(requireActor(actor, "reviewTable.create"), {
            matterId: input.matterId,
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
  defineExecutable(
    {
      name: "reviewTable.list",
      category: "reviewTable",
      description: "List review tables for a matter or across visible matters",
      inputSchema: ReviewTableListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks review-table list",
      desktopChannel: "mvryks:reviewTable:list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ReviewTableService.use((s) =>
        s
          .list(
            requireActor(actor, "reviewTable.list"),
            input.matterId !== undefined ? { matterId: input.matterId } : undefined
          )
      )
  ),
  defineExecutable(
    {
      name: "reviewTable.get",
      category: "reviewTable",
      description: "Get a review table with all rows, provenance, comments, and review status",
      inputSchema: ReviewTableIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks review-table get",
      desktopChannel: "mvryks:reviewTable:get",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ReviewTableService.use((s) =>
        s
          .get(requireActor(actor, "reviewTable.get"), input.tableId)
          .pipe(Effect.map((table) => ({ ...table, rows: table.rows.map((row) => ({ ...row })) })))
      )
  ),
  defineExecutable(
    {
      name: "reviewTable.addRow",
      category: "reviewTable",
      description: "Add a row; agent-generated rows must include source provenance",
      inputSchema: ReviewTableAddRowInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks review-table add-row",
      desktopChannel: "mvryks:reviewTable:addRow",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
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
  defineExecutable(
    {
      name: "reviewTable.updateRow",
      category: "reviewTable",
      description: "Update row cells, review status, assignment, comments, or confidence",
      inputSchema: ReviewTableUpdateRowInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks review-table update-row",
      desktopChannel: "mvryks:reviewTable:updateRow",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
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
  defineExecutable(
    {
      name: "reviewTable.approve",
      category: "reviewTable",
      description: "Approve a review table as a human lawyer (owner only)",
      inputSchema: ReviewTableIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks review-table approve",
      desktopChannel: "mvryks:reviewTable:approve",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ReviewTableService.use((s) =>
        s
          .approve(requireActor(actor, "reviewTable.approve"), input.tableId)
          .pipe(Effect.map((table) => ({ ...table })))
      )
  ),





];
