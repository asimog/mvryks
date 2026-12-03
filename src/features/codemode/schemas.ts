import { Schema } from "effect"
import {
  CodemodeRunOutcome
} from "../../domain/models.ts"

export const CodemodeRunStartInputSchema = Schema.Struct({
  runId: Schema.String,
  scriptSha256: Schema.String,
  startedAt: Schema.optional(Schema.String)
})

export const CodemodeRunFinishInputSchema = Schema.Struct({
  runId: Schema.String,
  outcome: CodemodeRunOutcome,
  durationMs: Schema.Finite,
  callCount: Schema.Finite,
  outputBytes: Schema.Finite,
  errorTag: Schema.optional(Schema.String)
})

export const CodemodeRunOutputSchema = Schema.Struct({
  runId: Schema.String,
  status: Schema.Literals(["running", "finished"]),
  outcome: Schema.optional(CodemodeRunOutcome),
  recordedAt: Schema.String
})
