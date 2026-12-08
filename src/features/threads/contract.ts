import type { CapabilityContract } from "../../capabilities/catalogue-core.ts"
import { GenericArrayOutputSchema, GenericRecordOutputSchema } from "../../capabilities/schemas.ts"
import { ThreadCreateInputSchema, ThreadIdInputSchema, ThreadLinkMatterInputSchema, ThreadListInputSchema, ThreadUpdateSummaryInputSchema } from "./schemas.ts"

export const capabilityNamespaces = ["thread"] as const

export const threadCreateContract: CapabilityContract<typeof ThreadCreateInputSchema, typeof GenericRecordOutputSchema> = {
      name: "thread.create",
      category: "thread",
      description: "Create a global, single-matter, or explicitly multi-matter thread with a purpose",
      inputSchema: ThreadCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread create",
      desktopChannel: "mvryks:thread:create",
      mcpExposedByDefault: false
    }

export const threadListContract: CapabilityContract<typeof ThreadListInputSchema, typeof GenericArrayOutputSchema> = {
      name: "thread.list",
      category: "thread",
      description: "List threads visible to the actor with purpose/scope filters",
      inputSchema: ThreadListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread list",
      desktopChannel: "mvryks:thread:list",
      mcpExposedByDefault: false
    }

export const threadGetContract: CapabilityContract<typeof ThreadIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "thread.get",
      category: "thread",
      description: "Get a thread by ID",
      inputSchema: ThreadIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread get",
      desktopChannel: "mvryks:thread:get",
      mcpExposedByDefault: false
    }

export const threadLinkMatterContract: CapabilityContract<typeof ThreadLinkMatterInputSchema, typeof GenericRecordOutputSchema> = {
      name: "thread.linkMatter",
      category: "thread",
      description: "Link a thread to a matter after explicit confirmation",
      inputSchema: ThreadLinkMatterInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread link-matter",
      desktopChannel: "mvryks:thread:linkMatter",
      mcpExposedByDefault: false
    }

export const threadUpdateSummaryContract: CapabilityContract<typeof ThreadUpdateSummaryInputSchema, typeof GenericRecordOutputSchema> = {
      name: "thread.updateSummary",
      category: "thread",
      description: "Store a controlled summary for CaseManager/Firm CRM Manager (never transcript copying)",
      inputSchema: ThreadUpdateSummaryInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread summarize",
      desktopChannel: "mvryks:thread:updateSummary",
      mcpExposedByDefault: false
    }

export const threadCloseContract: CapabilityContract<typeof ThreadIdInputSchema, typeof GenericRecordOutputSchema> = {
      name: "thread.close",
      category: "thread",
      description: "Close a thread without deleting its history",
      inputSchema: ThreadIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, authority: "authenticated_actor", delegation: "agent_assignment", approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call thread.close",
      mcpExposedByDefault: false
    }

