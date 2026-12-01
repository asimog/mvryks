/** Generated capability domain: Threads & workspace sessions (Stage 17). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { ThreadCreateInputSchema, GenericRecordOutputSchema, ThreadListInputSchema, GenericArrayOutputSchema, ThreadIdInputSchema, ThreadLinkMatterInputSchema, ThreadUpdateSummaryInputSchema, WorkspaceSessionCreateInputSchema, WorkspaceSessionListInputSchema, WorkspaceSessionIdInputSchema, WorkspaceSessionUpdateInputSchema } from "../schemas.ts";
import { ThreadService } from "../../services/ThreadService.ts";
import * as Effect from "effect/Effect";
import { WorkspaceSessionService } from "../../services/WorkspaceSessionService.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Threads & workspace sessions (Stage 17)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "thread.create",
      category: "thread",
      description: "Create a global, single-matter, or explicitly multi-matter thread with a purpose",
      inputSchema: ThreadCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread create",
      desktopChannel: "mvryks:thread:create",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .create(requireActor(actor, "thread.create"), {
            title: input.title,
            purpose: input.purpose,
            scope: input.scope,
            ...(input.matterIds !== undefined ? { matterIds: input.matterIds } : {}),
            ...(input.agentProfile !== undefined ? { agentProfile: input.agentProfile } : {}),
            ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {})
          })
          .pipe(Effect.map((thread) => ({ ...thread })))
      )
  ),
  defineExecutable(
    {
      name: "thread.list",
      category: "thread",
      description: "List threads visible to the actor with purpose/scope filters",
      inputSchema: ThreadListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread list",
      desktopChannel: "mvryks:thread:list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .list(requireActor(actor, "thread.list"), {
            ...(input.purpose !== undefined ? { purpose: input.purpose as never } : {}),
            ...(input.scope !== undefined ? { scope: input.scope as never } : {}),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.activeOnly !== undefined ? { activeOnly: input.activeOnly } : {})
          })
          .pipe(Effect.map((threads) => threads.map((thread) => ({ ...thread }))))
      )
  ),
  defineExecutable(
    {
      name: "thread.get",
      category: "thread",
      description: "Get a thread by ID",
      inputSchema: ThreadIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread get",
      desktopChannel: "mvryks:thread:get",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ThreadService.use((s) =>
        s.get(requireActor(actor, "thread.get"), input.threadId).pipe(Effect.map((thread) => ({ ...thread })))
      )
  ),
  defineExecutable(
    {
      name: "thread.linkMatter",
      category: "thread",
      description: "Link a thread to a matter after explicit confirmation",
      inputSchema: ThreadLinkMatterInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread link-matter",
      desktopChannel: "mvryks:thread:linkMatter",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .linkMatter(requireActor(actor, "thread.linkMatter"), {
            threadId: input.threadId,
            matterId: input.matterId,
            confirmed: input.confirmed
          })
          .pipe(Effect.map((thread) => ({ ...thread })))
      )
  ),
  defineExecutable(
    {
      name: "thread.updateSummary",
      category: "thread",
      description: "Store a controlled summary for CaseManager/Firm CRM Manager (never transcript copying)",
      inputSchema: ThreadUpdateSummaryInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks thread summarize",
      desktopChannel: "mvryks:thread:updateSummary",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ThreadService.use((s) =>
        s
          .updateSummary(requireActor(actor, "thread.updateSummary"), {
            threadId: input.threadId,
            summary: input.summary,
            ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {})
          })
          .pipe(Effect.map((thread) => ({ ...thread })))
      )
  ),
  defineExecutable(
    {
      name: "thread.close",
      category: "thread",
      description: "Close a thread without deleting its history",
      inputSchema: ThreadIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call thread.close",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ThreadService.use((s) =>
        s.close(requireActor(actor, "thread.close"), input.threadId).pipe(Effect.map((thread) => ({ ...thread })))
      )
  ),
  defineExecutable(
    {
      name: "workspaceSession.create",
      category: "workspaceSession",
      description: "Create a restorable workspace session for a matter",
      inputSchema: WorkspaceSessionCreateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session create",
      desktopChannel: "mvryks:workspaceSession:create",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .create(requireActor(actor, "workspaceSession.create"), {
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.activeThreadId !== undefined ? { activeThreadId: input.activeThreadId } : {}),
            ...(input.selectedView !== undefined ? { selectedView: input.selectedView } : {})
          })
          .pipe(Effect.map((session) => ({ ...session })))
      )
  ),
  defineExecutable(
    {
      name: "workspaceSession.list",
      category: "workspaceSession",
      description: "List restorable workspace sessions",
      inputSchema: WorkspaceSessionListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session list",
      desktopChannel: "mvryks:workspaceSession:list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .list(requireActor(actor, "workspaceSession.list"), {
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.includeClosed !== undefined ? { includeClosed: input.includeClosed } : {})
          })
          .pipe(Effect.map((sessions) => sessions.map((session) => ({ ...session }))))
      )
  ),
  defineExecutable(
    {
      name: "workspaceSession.get",
      category: "workspaceSession",
      description: "Get a workspace session's view, tabs, browser and editor state",
      inputSchema: WorkspaceSessionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session get",
      desktopChannel: "mvryks:workspaceSession:get",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .get(requireActor(actor, "workspaceSession.get"), input.sessionId)
          .pipe(Effect.map((session) => ({ ...session })))
      )
  ),
  defineExecutable(
    {
      name: "workspaceSession.update",
      category: "workspaceSession",
      description: "Persist workspace view, tabs, browser navigation and document/editor references",
      inputSchema: WorkspaceSessionUpdateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session update",
      desktopChannel: "mvryks:workspaceSession:update",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .update(requireActor(actor, "workspaceSession.update"), {
            sessionId: input.sessionId,
            ...(input.activeThreadId !== undefined ? { activeThreadId: input.activeThreadId } : {}),
            ...(input.selectedView !== undefined ? { selectedView: input.selectedView } : {}),
            ...(input.rightPaneTabs !== undefined ? { rightPaneTabs: input.rightPaneTabs } : {}),
            ...(input.activeTab !== undefined ? { activeTab: input.activeTab } : {}),
            ...(input.browserState !== undefined ? { browserState: input.browserState } : {}),
            ...(input.editorRefs !== undefined ? { editorRefs: input.editorRefs } : {})
          })
          .pipe(Effect.map((session) => ({ ...session })))
      )
  ),
  defineExecutable(
    {
      name: "workspaceSession.close",
      category: "workspaceSession",
      description: "Close a workspace session without deleting its matter, threads, or documents",
      inputSchema: WorkspaceSessionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks workspace-session close",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      WorkspaceSessionService.use((s) =>
        s
          .close(requireActor(actor, "workspaceSession.close"), input.sessionId)
          .pipe(Effect.map((session) => ({ ...session })))
      )
  ),





];
