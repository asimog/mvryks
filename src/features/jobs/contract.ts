import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { JobIdInputSchema, JobListInputSchema, JobListOutputSchema, JobResultBundleOutputSchema, JobSubmitInputSchema, JobsSubmitWorkerInputSchema } from "./schemas.ts"
import { JobRecord } from "../../domain/models.ts"

export const capabilityNamespaces = ["jobs"] as const

export const jobsSubmitContract: CapabilityContract<typeof JobSubmitInputSchema, typeof JobRecord> = {
      name: "jobs.submit",
      category: "jobs",
      description: "Submit an asynchronous background job (e.g. document.exportPdf)",
      inputSchema: JobSubmitInputSchema,
      outputSchema: JobRecord,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "job",
      supportsCancellation: true,
      cliAlias: "mvryks call jobs.submit",
      mcpExposedByDefault: false
    }

export const jobsListContract: CapabilityContract<typeof JobListInputSchema, typeof JobListOutputSchema> = {
      name: "jobs.list",
      category: "jobs",
      description: "List background jobs visible to the actor",
      inputSchema: JobListInputSchema,
      outputSchema: JobListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "job",
      supportsCancellation: false,
      cliAlias: "mvryks jobs list",
      mcpExposedByDefault: false
    }

export const jobsGetContract: CapabilityContract<typeof JobIdInputSchema, typeof JobRecord> = {
      name: "jobs.get",
      category: "jobs",
      description: "Inspect a background job by ID",
      inputSchema: JobIdInputSchema,
      outputSchema: JobRecord,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "job",
      supportsCancellation: false,
      cliAlias: "mvryks jobs get",
      mcpExposedByDefault: false
    }

export const jobsCancelContract: CapabilityContract<typeof JobIdInputSchema, typeof JobRecord> = {
      name: "jobs.cancel",
      category: "jobs",
      description: "Cancel a queued or running job",
      inputSchema: JobIdInputSchema,
      outputSchema: JobRecord,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "job",
      supportsCancellation: true,
      cliAlias: "mvryks jobs cancel",
      mcpExposedByDefault: false
    }

export const jobsResultContract: CapabilityContract<typeof JobIdInputSchema, typeof JobResultBundleOutputSchema> = {
      name: "jobs.result",
      category: "jobs",
      description: "Read the parsed result of a succeeded job",
      inputSchema: JobIdInputSchema,
      outputSchema: JobResultBundleOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "job",
      supportsCancellation: false,
      cliAlias: "mvryks jobs result",
      mcpExposedByDefault: false
    }

export const jobsSubmitWorkerContract: CapabilityContract<typeof JobsSubmitWorkerInputSchema, typeof JobRecord> = {
      name: "jobs.submitWorker",
      category: "jobs",
      description: "Run crash-prone OCR/conversion-style work in an isolated child process recorded as a job",
      inputSchema: JobsSubmitWorkerInputSchema,
      outputSchema: JobRecord,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "job",
      supportsCancellation: true,
      cliAlias: "mvryks call jobs.submitWorker",
      mcpExposedByDefault: false
    }

