import { Schema } from "effect"

const reviewTableScopeKind = Schema.Literals(["matter", "firm"])

export const ReviewTableCreateInputSchema = Schema.Struct({
  scopeKind: Schema.optional(reviewTableScopeKind),
  matterId: Schema.optional(Schema.String),
  title: Schema.String,
  tableKind: Schema.optional(Schema.String),
  schema: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  sourceRef: Schema.optional(Schema.String),
  rows: Schema.optional(
    Schema.Array(
      Schema.Struct({
        cells: Schema.Record(Schema.String, Schema.Unknown),
        provenance: Schema.optional(Schema.Array(Schema.Unknown)),
        status: Schema.optional(
          Schema.Literals(["unreviewed", "in_review", "accepted", "rejected", "flagged"])
        ),
        confidence: Schema.optional(Schema.String)
      })
    )
  )
})

export const ReviewTableListInputSchema = Schema.Struct({
  scopeKind: Schema.optional(reviewTableScopeKind),
  matterId: Schema.optional(Schema.String)
})

export const ReviewTableIdInputSchema = Schema.Struct({
  tableId: Schema.String
})

export const ReviewTableAddRowInputSchema = Schema.Struct({
  tableId: Schema.String,
  cells: Schema.Record(Schema.String, Schema.Unknown),
  provenance: Schema.optional(Schema.Array(Schema.Unknown)),
  status: Schema.optional(Schema.Literals(["unreviewed", "in_review", "accepted", "rejected", "flagged"])),
  confidence: Schema.optional(Schema.String)
})

export const ReviewTableUpdateRowInputSchema = Schema.Struct({
  rowId: Schema.String,
  cells: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  status: Schema.optional(Schema.Literals(["unreviewed", "in_review", "accepted", "rejected", "flagged"])),
  assignedTo: Schema.optional(Schema.NullOr(Schema.String)),
  comment: Schema.optional(Schema.String),
  provenance: Schema.optional(Schema.Array(Schema.Unknown)),
  confidence: Schema.optional(Schema.NullOr(Schema.String))
})
