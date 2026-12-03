import { Schema } from "effect"
import {
  JobRecord,
  JobStatus
} from "../../domain/models.ts"

export const JobSubmitInputSchema = Schema.Struct({
  kind: Schema.Literals(["document.exportPdf"]),
  documentId: Schema.String,
  targetRelativePath: Schema.optional(Schema.String)
})

export const JobIdInputSchema = Schema.Struct({
  jobId: Schema.String
})

export const JobListInputSchema = Schema.Struct({
  matterId: Schema.optional(Schema.String),
  status: Schema.optional(JobStatus),
  limit: Schema.optional(Schema.Finite)
})

export const JobListOutputSchema = Schema.Array(JobRecord)

export const JobResultBundleOutputSchema = Schema.Struct({
  job: JobRecord,
  result: Schema.Unknown
})

export const JobsSubmitWorkerInputSchema = Schema.Struct({
  kind: Schema.Literals(["echo", "crash", "sleep"]),
  timeoutMs: Schema.optional(Schema.Finite)
})
