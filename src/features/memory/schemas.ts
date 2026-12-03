import { Schema } from "effect"

export const MemoryProposeInputSchema = Schema.Struct({
  scopeKind: Schema.Literals(["matter", "firm"]),
  matterId: Schema.optional(Schema.String),
  category: Schema.Literals([
    "summary",
    "accepted_fact",
    "chronology",
    "instruction",
    "lawyer_decision",
    "legal_issue",
    "open_question",
    "research_finding",
    "authority",
    "drafting_progress",
    "activity_summary"
  ]),
  content: Schema.String,
  sourceRefs: Schema.optional(Schema.Array(Schema.Unknown)),
  verificationState: Schema.optional(
    Schema.Literals(["unverified_suggestion", "research_finding", "accepted_fact", "approved_decision"])
  ),
  approvalId: Schema.optional(Schema.String)
})

export const MemoryListInputSchema = Schema.Struct({
  scopeKind: Schema.optional(Schema.Literals(["matter", "firm"])),
  matterId: Schema.optional(Schema.String),
  category: Schema.optional(Schema.String),
  verificationState: Schema.optional(Schema.String)
})

export const MemoryPromoteInputSchema = Schema.Struct({
  entryId: Schema.String,
  verificationState: Schema.Literals(["unverified_suggestion", "research_finding", "accepted_fact", "approved_decision"]),
  approvalId: Schema.optional(Schema.String)
})
