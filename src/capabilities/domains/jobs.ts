/** Generated capability domain: Jobs. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { JobSubmitInputSchema, JobListInputSchema, JobListOutputSchema, JobIdInputSchema, JobResultBundleOutputSchema } from "../schemas.ts";
import { JobRecord } from "../../domain/models.ts";
import { JobService } from "../../services/JobService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Jobs
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "jobs.submit",
      category: "jobs",
      description: "Submit an asynchronous background job (e.g. document.exportPdf)",
      inputSchema: JobSubmitInputSchema,
      outputSchema: JobRecord,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "job",
      supportsCancellation: true,
      cliCommand: "mvryks document export-pdf --async",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      JobService.use((s) =>
        s.submit(requireActor(actor, "jobs.submit"), {
          kind: input.kind,
          documentId: input.documentId,
          ...(input.targetRelativePath !== undefined ? { targetRelativePath: input.targetRelativePath } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "jobs.list",
      category: "jobs",
      description: "List background jobs visible to the actor",
      inputSchema: JobListInputSchema,
      outputSchema: JobListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "job",
      supportsCancellation: false,
      cliCommand: "mvryks jobs list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      JobService.use((s) =>
        s.listJobs(requireActor(actor, "jobs.list"), {
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "jobs.get",
      category: "jobs",
      description: "Inspect a background job by ID",
      inputSchema: JobIdInputSchema,
      outputSchema: JobRecord,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "job",
      supportsCancellation: false,
      cliCommand: "mvryks jobs get",
      mcpExposedByDefault: false
    },
    ({ input, actor }) => JobService.use((s) => s.getJob(requireActor(actor, "jobs.get"), input.jobId))
  ),
  defineExecutable(
    {
      name: "jobs.cancel",
      category: "jobs",
      description: "Cancel a queued or running job",
      inputSchema: JobIdInputSchema,
      outputSchema: JobRecord,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "job",
      supportsCancellation: true,
      cliCommand: "mvryks jobs cancel",
      mcpExposedByDefault: false
    },
    ({ input, actor }) => JobService.use((s) => s.cancelJob(requireActor(actor, "jobs.cancel"), input.jobId))
  ),
  defineExecutable(
    {
      name: "jobs.result",
      category: "jobs",
      description: "Read the parsed result of a succeeded job",
      inputSchema: JobIdInputSchema,
      outputSchema: JobResultBundleOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "job",
      supportsCancellation: false,
      cliCommand: "mvryks jobs result",
      mcpExposedByDefault: false
    },
    ({ input, actor }) => JobService.use((s) => s.getJobResult(requireActor(actor, "jobs.result"), input.jobId))
  ),





];
