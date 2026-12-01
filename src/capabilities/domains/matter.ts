/** Generated capability domain: Matter. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { OpenMatterInputSchema, MatterIdInputSchema, EmptyInputSchema, MatterListOutputSchema, MatterContextOutputSchema, MatterSummaryOutputSchema, MatterAssignInputSchema, MatterUnassignOutputSchema, MatterAssignmentListOutputSchema, MatterCloseInputSchema, BrokerAssignedFileEntrySchema, MatterBrokerReadInputSchema, BrokerReadFileOutputSchema, MatterBrokerExtractTextInputSchema, BrokerExtractTextOutputSchema, MatterResolveContextInputSchema, GenericRecordOutputSchema, MatterBrokerCreateDraftInputSchema, DocumentWithVersionsOutputSchema, MatterBrokerEditDraftInputSchema, MatterBrokerProposeChangeInputSchema, MatterBrokerSubmitApprovalInputSchema } from "../schemas.ts";
import { Matter, MatterAssignment, DocumentVersion, Approval } from "../../domain/models.ts";
import { MatterService } from "../../services/MatterService.ts";
import { MatterContextService } from "../../services/MatterContextService.ts";
import * as Effect from "effect/Effect";
import { Schema } from "effect";
import { FileBrokerService } from "../../services/FileBrokerService.ts";
import { LegalContextResolver } from "../../services/LegalContextResolver.ts";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Matter
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "matter.open",
      category: "matter",
      description: "Open a new Matter (client-linked or notes-first)",
      inputSchema: OpenMatterInputSchema,
      outputSchema: Matter,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-intake",
      cliAlias: "mvryks matter open",
      desktopChannel: "mvryks:matter:open",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      MatterService.use((s) =>
        s.openMatter(requireActor(actor, "matter.open"), {
          title: input.title,
          ...(input.clientId !== undefined ? { clientId: input.clientId } : {}),
          ...(input.summary !== undefined ? { summary: input.summary } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "matter.get",
      category: "matter",
      description: "Get an authorized Matter by ID or slug",
      inputSchema: MatterIdInputSchema,
      outputSchema: Matter,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter get",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) => s.getMatter(requireActor(actor, "matter.get"), input.matterId))
  ),
  defineExecutable(
    {
      name: "matter.list",
      category: "matter",
      description: "List Matters visible to the acting user",
      inputSchema: EmptyInputSchema,
      outputSchema: MatterListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter list",
      desktopChannel: "mvryks:matter:list",
      mcpExposedByDefault: true
    },
    ({ actor }) => MatterService.use((s) => s.listMatters(requireActor(actor, "matter.list")))
  ),
  defineExecutable(
    {
      name: "matter.context",
      category: "matter",
      description: "Get full structured context bundle for an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: MatterContextOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-briefing",
      cliAlias: "mvryks matter context",
      desktopChannel: "mvryks:matter:context",
      mcpTool: "matter_get_context",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      MatterContextService.use((s) => s.getMatterContext(requireActor(actor, "matter.context"), input.matterId))
  ),
  defineExecutable(
    {
      name: "matter.summarize",
      category: "matter",
      description: "Generate a structured summary for an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: MatterSummaryOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      skill: "matter-briefing",
      cliAlias: "mvryks matter summarize",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      MatterContextService.use((s) => s.summarizeMatter(requireActor(actor, "matter.summarize"), input.matterId))
  ),
  defineExecutable(
    {
      name: "matter.assign",
      category: "matter",
      description: "Assign a staff user to a Matter (owner only)",
      inputSchema: MatterAssignInputSchema,
      outputSchema: MatterAssignment,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter assign",
      desktopChannel: "mvryks:matter:assign",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) =>
        s.assignStaff(requireActor(actor, "matter.assign"), input.matterId, input.user)
      )
  ),
  defineExecutable(
    {
      name: "matter.unassign",
      category: "matter",
      description: "Remove a staff assignment from a Matter (owner only)",
      inputSchema: MatterAssignInputSchema,
      outputSchema: MatterUnassignOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter unassign",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) =>
        s.unassignStaff(requireActor(actor, "matter.unassign"), input.matterId, input.user)
      ).pipe(Effect.as({ unassigned: true, matterId: input.matterId, user: input.user }))
  ),
  defineExecutable(
    {
      name: "matter.assignments",
      category: "matter",
      description: "List staff assignments on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: MatterAssignmentListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter assignments",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) => s.listAssignments(requireActor(actor, "matter.assignments"), input.matterId))
  ),
  defineExecutable(
    {
      name: "matter.close",
      category: "matter",
      description: "Close a Matter with optional disposition (owner only)",
      inputSchema: MatterCloseInputSchema,
      outputSchema: Matter,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter close",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) =>
        s.closeMatter(requireActor(actor, "matter.close"), input.matterId, input.disposition)
      )
  ),
  defineExecutable(
    {
      name: "matter.archive",
      category: "matter",
      description: "Archive a Matter (owner only)",
      inputSchema: MatterIdInputSchema,
      outputSchema: Matter,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter archive",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) => s.archiveMatter(requireActor(actor, "matter.archive"), input.matterId))
  ),
  defineExecutable(
    {
      name: "matter.folder",
      category: "matter",
      description: "Resolve the local folder path for an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: Schema.String,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks matter folder",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      MatterService.use((s) => s.resolveMatterFolder(requireActor(actor, "matter.folder"), input.matterId))
  ),
  defineExecutable(
    {
      name: "matter.list_assigned_files",
      category: "matter",
      description: "List assigned matter files through the policy-enforced file broker",
      inputSchema: MatterIdInputSchema,
      outputSchema: Schema.Array(BrokerAssignedFileEntrySchema),
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.list_assigned_files",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.listAssignedFiles({ actor: requireActor(actor, "matter.list_assigned_files"), assignment }, input.matterId)
      )
  ),
  defineExecutable(
    {
      name: "matter.read_evidence",
      category: "matter",
      description: "Read an immutable original_evidence document via the file broker",
      inputSchema: MatterBrokerReadInputSchema,
      outputSchema: BrokerReadFileOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.read_evidence",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.readEvidence(
          { actor: requireActor(actor, "matter.read_evidence"), assignment },
          {
            matterId: input.matterId,
            ...(input.documentId !== undefined ? { documentId: input.documentId } : {}),
            ...(input.relativePath !== undefined ? { relativePath: input.relativePath } : {})
          }
        )
      )
  ),
  defineExecutable(
    {
      name: "matter.read_document",
      category: "matter",
      description: "Read a tracked matter document via the file broker",
      inputSchema: MatterBrokerReadInputSchema,
      outputSchema: BrokerReadFileOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.read_document",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.readDocument(
          { actor: requireActor(actor, "matter.read_document"), assignment },
          {
            matterId: input.matterId,
            ...(input.documentId !== undefined ? { documentId: input.documentId } : {}),
            ...(input.relativePath !== undefined ? { relativePath: input.relativePath } : {})
          }
        )
      )
  ),
  defineExecutable(
    {
      name: "matter.extract_text",
      category: "matter",
      description: "Extract text from an assigned matter document without mutating original evidence",
      inputSchema: MatterBrokerExtractTextInputSchema,
      outputSchema: BrokerExtractTextOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.extract_text",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.extractText(
          { actor: requireActor(actor, "matter.extract_text"), assignment },
          { matterId: input.matterId, documentId: input.documentId }
        )
      )
  ),
  defineExecutable(
    {
      name: "matter.resolveContext",
      category: "matter",
      description:
        "Resolve jurisdiction, governing law, practice area, skill/capability scope, and missing-context clarification prompts using 6-tier precedence",
      inputSchema: MatterResolveContextInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.resolveContext",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      LegalContextResolver.use((r) =>
        r
          .resolveContext({
            actorHandle: requireActor(actor, "matter.resolveContext").handle,
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(assignment !== undefined ? { assignment } : {}),
            ...(input.legalRecords !== undefined ? { legalRecords: input.legalRecords } : {}),
            ...(input.matterConfig !== undefined ? { matterConfig: input.matterConfig } : {}),
            ...(input.firmPolicies !== undefined ? { firmPolicies: input.firmPolicies } : {}),
            ...(input.lawyerProfile !== undefined ? { lawyerProfile: input.lawyerProfile } : {}),
            ...(input.extensionDefaults !== undefined ? { extensionDefaults: input.extensionDefaults } : {}),
            ...(input.agentSuggestions !== undefined ? { agentSuggestions: input.agentSuggestions } : {})
          })
          .pipe(Effect.map((out) => ({ ...out })))
      )
  ),
  defineExecutable(
    {
      name: "matter.create_draft",
      category: "matter",
      description: "Create a new agent_working draft inside an assigned matter",
      inputSchema: MatterBrokerCreateDraftInputSchema,
      outputSchema: DocumentWithVersionsOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.create_draft",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.createDraft({ actor: requireActor(actor, "matter.create_draft"), assignment }, input)
      )
  ),
  defineExecutable(
    {
      name: "matter.edit_own_draft",
      category: "matter",
      description: "Edit an agent_working draft owned by the current assignment",
      inputSchema: MatterBrokerEditDraftInputSchema,
      outputSchema: DocumentVersion,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "FileConflict", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.edit_own_draft",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.editOwnDraft(
          { actor: requireActor(actor, "matter.edit_own_draft"), assignment },
          {
            documentId: input.documentId,
            expectedSha256: input.expectedSha256,
            content: input.content,
            ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
          }
        )
      )
  ),
  defineExecutable(
    {
      name: "matter.propose_document_change",
      category: "matter",
      description: "Create a proposed_change document linked to a target document without altering it",
      inputSchema: MatterBrokerProposeChangeInputSchema,
      outputSchema: DocumentWithVersionsOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.propose_document_change",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.proposeDocumentChange(
          { actor: requireActor(actor, "matter.propose_document_change"), assignment },
          {
            targetDocumentId: input.targetDocumentId,
            proposedContent: input.proposedContent,
            summary: input.summary,
            ...(input.relativePath !== undefined ? { relativePath: input.relativePath } : {})
          }
        )
      )
  ),
  defineExecutable(
    {
      name: "matter.submit_for_approval",
      category: "matter",
      description: "Submit a document or proposed change for hash-bound owner approval",
      inputSchema: MatterBrokerSubmitApprovalInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call matter.submit_for_approval",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      FileBrokerService.use((s) =>
        s.submitForApproval(
          { actor: requireActor(actor, "matter.submit_for_approval"), assignment },
          {
            documentId: input.documentId,
            operation: input.operation,
            ...(input.proposedContent !== undefined ? { proposedContent: input.proposedContent } : {}),
            ...(input.targetDocId !== undefined ? { targetDocId: input.targetDocId } : {}),
            ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {})
          }
        )
      )
  ),





];
