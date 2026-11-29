import * as Effect from "effect/Effect"
import { JsonSchema, Schema } from "effect"
import type { TrustedAssignmentContext } from "../domain/assignment.ts"
import type { DomainError } from "../domain/errors.ts"
import { NotFound, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import {
  Approval,
  Client,
  Document,
  DocumentVersion,
  Hearing,
  JobRecord,
  Matter,
  MatterAssignment,
  Note,
  Task,
  User,
  Workspace,
  type ActorContext,
  type PerformerKind,
  type Role
} from "../domain/models.ts"
import { ActorService } from "../services/ActorService.ts"
import type { AppServices } from "../services/AppLayer.ts"
import { ApprovalService } from "../services/ApprovalService.ts"
import { AssignmentProfileService } from "../services/AssignmentProfileService.ts"
import { AuditService } from "../services/AuditService.ts"
import { requireOwner } from "../services/Authorization.ts"
import { ClientService } from "../services/ClientService.ts"
import { DocumentService } from "../services/DocumentService.ts"
import { EditorSessionService } from "../services/EditorSessionService.ts"
import { FileBrokerService } from "../services/FileBrokerService.ts"
import { HearingService } from "../services/HearingService.ts"
import { JobService } from "../services/JobService.ts"
import { LegalContextResolver } from "../services/LegalContextResolver.ts"
import { MatterContextService } from "../services/MatterContextService.ts"
import { MatterService } from "../services/MatterService.ts"
import { NoteService } from "../services/NoteService.ts"
import { PolicyService } from "../services/PolicyService.ts"
import { TaskService } from "../services/TaskService.ts"
import { WorkspaceService } from "../services/WorkspaceService.ts"
import {
  AddNoteInputSchema,
  AgentMessageInputSchema,
  AgentPromptInputSchema,
  AgentRunIdInputSchema,
  AgentRunInputSchema,
  AgentSessionDisposeInputSchema,
  AgentSessionForkInputSchema,
  AgentSessionListInputSchema,
  AgentSessionShowInputSchema,
  AgentStartInputSchema,
  AgentAssignInputSchema,
  AgentAssignmentsListInputSchema,
  AgentProfileRegisterInputSchema,
  AgentWorkerStopInputSchema,
  ProviderCredentialRemoveInputSchema,
  ProviderCredentialSetInputSchema,
  ProviderCredentialsListInputSchema,
  ApprovalDecideInputSchema,
  ApprovalListInputSchema,
  ApprovalListOutputSchema,
  ApprovalRequestInputSchema,
  ApprovalRevokeInputSchema,
  AssignTaskInputSchema,
  AuditListInputSchema,
  AuditListOutputSchema,
  BrokerAssignedFileEntrySchema,
  BrokerExtractTextOutputSchema,
  BrokerReadFileOutputSchema,
  CalendarListOutputSchema,
  CapabilitiesDescribeInputSchema,
  CapabilitiesListInputSchema,
  CapabilitiesSearchInputSchema,
  CapabilityDescriptorOutputSchema,
  ClientIdInputSchema,
  ClientListOutputSchema,
  CreateClientInputSchema,
  CreateStaffInputSchema,
  DocumentApproveInputSchema,
  DocumentExportPdfInputSchema,
  DocumentIdInputSchema,
  DocumentListOutputSchema,
  DocumentSaveBytesInputSchema,
  DocumentWithVersionsOutputSchema,
  EditorCloseOutputSchema,
  EditorOpenInputSchema,
  EditorOpenOutputSchema,
  EditorSaveInputSchema,
  EditorSessionInfoOutputSchema,
  EditorTokenInputSchema,
  EmptyInputSchema,
  GenericArrayOutputSchema,
  GenericRecordOutputSchema,
  HearingListOutputSchema,
  HearingOutcomeInputSchema,
  InitWorkspaceInputSchema,
  InitWorkspaceOutputSchema,
  JobIdInputSchema,
  JobListInputSchema,
  JobListOutputSchema,
  JobResultBundleOutputSchema,
  JobSubmitInputSchema,
  MatterAssignInputSchema,
  MatterAssignmentListOutputSchema,
  MatterBrokerCreateDraftInputSchema,
  MatterBrokerEditDraftInputSchema,
  MatterBrokerExtractTextInputSchema,
  MatterBrokerProposeChangeInputSchema,
  MatterBrokerReadInputSchema,
  MatterBrokerSubmitApprovalInputSchema,
  MatterCloseInputSchema,
  MatterContextOutputSchema,
  MatterIdInputSchema,
  MatterListOutputSchema,
  MatterResolveContextInputSchema,
  MatterSummaryOutputSchema,
  MatterUnassignOutputSchema,
  NoteListOutputSchema,
  OpenMatterInputSchema,
  RegisterDocumentInputSchema,
  ServiceStartInputSchema,
  SetUserActiveInputSchema,
  TaskListOutputSchema,
  TaskRescheduleInputSchema,
  TaskStatusInputSchema,
  TodayQueueOutputSchema,
  UpsertHearingInputSchema,
  UserListOutputSchema
} from "./schemas.ts"

export type CapabilityCategory =
  | "system"
  | "service"
  | "workspace"
  | "staff"
  | "client"
  | "matter"
  | "note"
  | "task"
  | "hearing"
  | "calendar"
  | "document"
  | "approval"
  | "audit"
  | "jobs"
  | "editor"
  | "agent"
  | "capabilities"

export type CapabilityExecutionType = "sync" | "job" | "runtime"

export interface CapabilityPermissions {
  readonly actorRequired: boolean
  readonly ownerOnly: boolean
  readonly approvalRequired: boolean
}

export type CapabilitySchema = Schema.Top & { readonly DecodingServices: never }

export interface CapabilityDefinition<
  InputSchema extends CapabilitySchema = CapabilitySchema,
  OutputSchema extends Schema.Top = Schema.Top
> {
  readonly name: string
  readonly category: CapabilityCategory
  readonly description: string
  readonly inputSchema: InputSchema
  readonly outputSchema: OutputSchema
  readonly errorTags: ReadonlyArray<DomainError["_tag"]>
  readonly permissions: CapabilityPermissions
  readonly executionType: CapabilityExecutionType
  readonly supportsCancellation: boolean
  readonly relatedSkill?: string
  readonly cliCommand: string
  readonly mcpExposedByDefault: boolean
}

export interface CapabilityJsonSchemaPair {
  readonly draft2020_12: JsonSchema.Document<"draft-2020-12">
  readonly draft07: JsonSchema.Document<"draft-07">
}

export interface CapabilitySummary {
  readonly name: string
  readonly category: CapabilityCategory
  readonly cliCommand: string
  readonly description: string
  readonly permissions: CapabilityPermissions
  readonly actorRequired: boolean
  readonly ownerOnly: boolean
  readonly errorTags: ReadonlyArray<DomainError["_tag"]>
  readonly executionType: CapabilityExecutionType
  readonly supportsCancellation: boolean
  readonly relatedSkill?: string
  readonly mcpExposedByDefault: boolean
  readonly inputFields: ReadonlyArray<string>
}

export interface CapabilityDescriptor extends CapabilitySummary {
  readonly inputJsonSchema: CapabilityJsonSchemaPair
  readonly outputJsonSchema: CapabilityJsonSchemaPair
}

export interface CapabilityExecutionOptions {
  readonly performerKind?: PerformerKind
  readonly assignment?: TrustedAssignmentContext
  readonly assignmentId?: string
  readonly approvalId?: string
}

type CapabilityHandler = (
  decodedInput: unknown,
  actor: ActorContext | undefined,
  assignment: TrustedAssignmentContext | undefined
) => Effect.Effect<unknown, DomainError, AppServices>

interface CapabilityEntry {
  readonly definition: CapabilityDefinition
  readonly handler?: CapabilityHandler
}

const defineExecutable = <I extends CapabilitySchema, O extends Schema.Top>(
  definition: CapabilityDefinition<I, O>,
  handler: (ctx: {
    readonly input: I["Type"]
    readonly actor: ActorContext | undefined
    readonly assignment: TrustedAssignmentContext | undefined
  }) => Effect.Effect<O["Type"], DomainError, AppServices>
): CapabilityEntry => ({
  definition,
  handler: (decodedInput, actor, assignment) =>
    handler({ input: decodedInput as I["Type"], actor, assignment })
})

const defineRuntime = <I extends CapabilitySchema, O extends Schema.Top>(
  definition: CapabilityDefinition<I, O>
): CapabilityEntry => ({
  definition
})

const requireActor = (actor: ActorContext | undefined, capability: string): ActorContext => {
  if (!actor) {
    // Unreachable when actorRequired is true, kept for strict narrowing
    throw new Error(`Capability "${capability}" requires an actor context`)
  }
  return actor
}

const CAPABILITY_ENTRIES: ReadonlyArray<CapabilityEntry> = [
  // -------------------------------------------------------------------------
  // System & Today
  // -------------------------------------------------------------------------
  defineRuntime({
    name: "system.status",
    category: "system",
    description: "Show workspace metadata, database path, and active service/Maverick status",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks status",
    mcpExposedByDefault: false
  }),
  defineExecutable(
    {
      name: "today.queue",
      category: "system",
      description: "Show combined upcoming calendar and open tasks queue for the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: TodayQueueOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      relatedSkill: "matter-briefing",
      cliCommand: "mvryks today",
      mcpExposedByDefault: false
    },
    ({ actor }) => MatterContextService.use((s) => s.getTodayQueue(requireActor(actor, "today.queue")))
  ),

  // -------------------------------------------------------------------------
  // Service Daemon Lifecycle (Runtime)
  // -------------------------------------------------------------------------
  defineRuntime({
    name: "service.start",
    category: "service",
    description: "Start the long-lived headless mvryks application service",
    inputSchema: ServiceStartInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks service start",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "service.status",
    category: "service",
    description: "Check whether the headless mvryks service is running for the target database",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks service status",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "service.stop",
    category: "service",
    description: "Gracefully stop the running mvryks service daemon",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks service stop",
    mcpExposedByDefault: false
  }),

  // -------------------------------------------------------------------------
  // Workspace
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "workspace.init",
      category: "workspace",
      description: "Initialize a new mvryks workspace and owner identity",
      inputSchema: InitWorkspaceInputSchema,
      outputSchema: InitWorkspaceOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks workspace init",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      WorkspaceService.use((s) =>
        s.initWorkspace({
          firmName: input.firmName,
          rootPath: input.rootPath,
          ownerHandle: input.ownerHandle,
          ownerDisplayName: input.ownerDisplayName,
          ...(input.ownerEmail !== undefined ? { ownerEmail: input.ownerEmail } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "workspace.status",
      category: "workspace",
      description: "Show initialized workspace metadata",
      inputSchema: EmptyInputSchema,
      outputSchema: Workspace,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks workspace status",
      mcpExposedByDefault: true
    },
    () => WorkspaceService.use((s) => s.getWorkspace)
  ),

  // -------------------------------------------------------------------------
  // Actor / Staff
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "actor.createStaff",
      category: "staff",
      description: "Create a new staff identity (owner only)",
      inputSchema: CreateStaffInputSchema,
      outputSchema: User,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks staff add",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ActorService.use((s) =>
        s.createStaffUser(requireActor(actor, "actor.createStaff"), {
          handle: input.handle,
          displayName: input.displayName,
          ...(input.email !== undefined ? { email: input.email } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "actor.list",
      category: "staff",
      description: "List workspace users",
      inputSchema: EmptyInputSchema,
      outputSchema: UserListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks staff list",
      mcpExposedByDefault: false
    },
    ({ actor }) => ActorService.use((s) => s.listUsers(requireActor(actor, "actor.list")))
  ),
  defineExecutable(
    {
      name: "actor.setUserActive",
      category: "staff",
      description: "Activate or deactivate a staff user (owner only)",
      inputSchema: SetUserActiveInputSchema,
      outputSchema: User,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks staff activate",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ActorService.use((s) =>
        s.setUserActive(requireActor(actor, "actor.setUserActive"), input.userIdOrHandle, input.active)
      )
  ),

  // -------------------------------------------------------------------------
  // Client
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "client.create",
      category: "client",
      description: "Create a contact and client record",
      inputSchema: CreateClientInputSchema,
      outputSchema: Client,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      relatedSkill: "matter-intake",
      cliCommand: "mvryks client create",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      ClientService.use((s) =>
        s.createClient(requireActor(actor, "client.create"), {
          name: input.name,
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.referenceCode !== undefined ? { referenceCode: input.referenceCode } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "client.get",
      category: "client",
      description: "Get a client record by ID",
      inputSchema: ClientIdInputSchema,
      outputSchema: Client,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks client get",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ClientService.use((s) => s.getClient(requireActor(actor, "client.get"), input.clientId))
  ),
  defineExecutable(
    {
      name: "client.list",
      category: "client",
      description: "List clients in the workspace",
      inputSchema: EmptyInputSchema,
      outputSchema: ClientListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks client list",
      mcpExposedByDefault: true
    },
    ({ actor }) => ClientService.use((s) => s.listClients(requireActor(actor, "client.list")))
  ),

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
      relatedSkill: "matter-intake",
      cliCommand: "mvryks matter open",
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
      cliCommand: "mvryks matter get",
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
      cliCommand: "mvryks matter list",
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
      relatedSkill: "matter-briefing",
      cliCommand: "mvryks matter context",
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
      relatedSkill: "matter-briefing",
      cliCommand: "mvryks matter summarize",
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
      cliCommand: "mvryks matter assign",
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
      cliCommand: "mvryks matter unassign",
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
      cliCommand: "mvryks matter assignments",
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
      cliCommand: "mvryks matter close",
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
      cliCommand: "mvryks matter archive",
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
      cliCommand: "mvryks matter folder",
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
      cliCommand: "mvryks matter files",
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
      cliCommand: "mvryks matter read-evidence",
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
      cliCommand: "mvryks matter read-document",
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
      cliCommand: "mvryks matter extract-text",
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
      cliCommand: "mvryks matter resolve-context",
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
      cliCommand: "mvryks matter create-draft",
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
      cliCommand: "mvryks matter edit-draft",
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
      cliCommand: "mvryks matter propose-change",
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
      cliCommand: "mvryks matter submit-approval",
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

  // -------------------------------------------------------------------------
  // Note
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "note.add",
      category: "note",
      description: "Add a working note to an authorized Matter",
      inputSchema: AddNoteInputSchema,
      outputSchema: Note,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      relatedSkill: "matter-intake",
      cliCommand: "mvryks note add",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => NoteService.use((s) => s.addNote(requireActor(actor, "note.add"), input))
  ),
  defineExecutable(
    {
      name: "note.list",
      category: "note",
      description: "List notes on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: NoteListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      relatedSkill: "matter-briefing",
      cliCommand: "mvryks note list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => NoteService.use((s) => s.listNotes(requireActor(actor, "note.list"), input.matterId))
  ),

  // -------------------------------------------------------------------------
  // Task
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "task.assign",
      category: "task",
      description: "Assign a task on an authorized Matter",
      inputSchema: AssignTaskInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks task assign",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => {
      const assigneeIdOrHandle = input.assignee ?? input.assigneeIdOrHandle
      return TaskService.use((s) =>
        s.assignTask(requireActor(actor, "task.assign"), {
          matterId: input.matterId,
          title: input.title,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(assigneeIdOrHandle !== undefined ? { assigneeIdOrHandle } : {}),
          ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {})
        })
      )
    }
  ),
  defineExecutable(
    {
      name: "task.list",
      category: "task",
      description: "List tasks on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks task list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) => TaskService.use((s) => s.listTasks(requireActor(actor, "task.list"), input.matterId))
  ),
  defineExecutable(
    {
      name: "task.status",
      category: "task",
      description: "Update status of a task (open, in_progress, done, cancelled)",
      inputSchema: TaskStatusInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks task status",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      TaskService.use((s) => s.updateTaskStatus(requireActor(actor, "task.status"), input.taskId, input.status))
  ),
  defineExecutable(
    {
      name: "task.reschedule",
      category: "task",
      description: "Reschedule or clear a task due date (assignor or owner only)",
      inputSchema: TaskRescheduleInputSchema,
      outputSchema: Task,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks task reschedule",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      TaskService.use((s) => s.rescheduleTask(requireActor(actor, "task.reschedule"), input.taskId, input.dueAt))
  ),
  defineExecutable(
    {
      name: "task.today",
      category: "task",
      description: "List open and in-progress tasks visible to the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: TaskListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks task today",
      mcpExposedByDefault: false
    },
    ({ actor }) => TaskService.use((s) => s.getTodayQueue(requireActor(actor, "task.today")))
  ),

  // -------------------------------------------------------------------------
  // Hearing & Calendar
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "hearing.upsert",
      category: "hearing",
      description: "Schedule or update a court hearing on an authorized Matter",
      inputSchema: UpsertHearingInputSchema,
      outputSchema: Hearing,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks hearing add",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      HearingService.use((s) =>
        s.upsertHearing(requireActor(actor, "hearing.upsert"), {
          matterId: input.matterId,
          forum: input.forum,
          scheduledAt: input.scheduledAt,
          purpose: input.purpose,
          ...(input.id !== undefined ? { id: input.id } : {}),
          ...(input.caseNumber !== undefined ? { caseNumber: input.caseNumber } : {}),
          ...(input.outcome !== undefined ? { outcome: input.outcome } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "hearing.list",
      category: "hearing",
      description: "List hearings for an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: HearingListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks hearing list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      HearingService.use((s) => s.listHearings(requireActor(actor, "hearing.list"), input.matterId))
  ),
  defineExecutable(
    {
      name: "hearing.recordOutcome",
      category: "hearing",
      description: "Record the outcome of a scheduled hearing",
      inputSchema: HearingOutcomeInputSchema,
      outputSchema: Hearing,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks hearing outcome",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      HearingService.use((s) =>
        s.recordOutcome(requireActor(actor, "hearing.recordOutcome"), input.hearingId, input.outcome)
      )
  ),
  defineExecutable(
    {
      name: "calendar.upcoming",
      category: "calendar",
      description: "Show upcoming hearings and task due dates visible to the actor",
      inputSchema: EmptyInputSchema,
      outputSchema: CalendarListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks calendar upcoming",
      mcpExposedByDefault: true
    },
    ({ actor }) => HearingService.use((s) => s.getUpcomingCalendar(requireActor(actor, "calendar.upcoming")))
  ),

  // -------------------------------------------------------------------------
  // Document
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "document.register",
      category: "document",
      description: "Register, import, or create a tracked document from content or Euro-Office template",
      inputSchema: RegisterDocumentInputSchema,
      outputSchema: DocumentWithVersionsOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document register",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      DocumentService.use((s) =>
        s.registerDocument(requireActor(actor, "document.register"), {
          matterId: input.matterId,
          relativePath: input.relativePath,
          title: input.title,
          docType: input.docType,
          ...(input.sourcePath !== undefined ? { sourcePath: input.sourcePath } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.template !== undefined ? { template: input.template } : {}),
          ...(input.lifecycleState !== undefined ? { lifecycleState: input.lifecycleState } : {}),
          ...(assignment !== undefined ? { assignment } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "document.list",
      category: "document",
      description: "List tracked documents on an authorized Matter",
      inputSchema: MatterIdInputSchema,
      outputSchema: DocumentListOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document list",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      DocumentService.use((s) => s.listDocuments(requireActor(actor, "document.list"), input.matterId))
  ),
  defineExecutable(
    {
      name: "document.history",
      category: "document",
      description: "Inspect version history and SHA-256 hashes for a document",
      inputSchema: DocumentIdInputSchema,
      outputSchema: DocumentWithVersionsOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document history",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      DocumentService.use((s) => s.getDocumentHistory(requireActor(actor, "document.history"), input.documentId))
  ),
  defineExecutable(
    {
      name: "document.sync",
      category: "document",
      description: "Sync document SHA-256 from disk and record a new version if changed",
      inputSchema: DocumentIdInputSchema,
      outputSchema: DocumentVersion,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document sync",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      DocumentService.use((s) => s.syncDocumentFromDisk(requireActor(actor, "document.sync"), input.documentId))
  ),
  defineExecutable(
    {
      name: "document.resolvePath",
      category: "document",
      description: "Resolve the absolute local file path for a tracked document",
      inputSchema: DocumentIdInputSchema,
      outputSchema: Schema.String,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document path",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      DocumentService.use((s) =>
        s.resolveDocumentAbsolutePath(requireActor(actor, "document.resolvePath"), input.documentId)
      )
  ),
  defineExecutable(
    {
      name: "document.saveBytes",
      category: "document",
      description: "Commit a new document version from base64-encoded bytes with optimistic SHA-256 concurrency check",
      inputSchema: DocumentSaveBytesInputSchema,
      outputSchema: DocumentVersion,
      errorTags: ["Unauthorized", "NotFound", "FileConflict", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document save-bytes",
      mcpExposedByDefault: false
    },
    ({ input, actor, assignment }) =>
      DocumentService.use((s) =>
        s.commitNewVersion(requireActor(actor, "document.saveBytes"), {
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          newBytes: Uint8Array.from(Buffer.from(input.bytesBase64, "base64")),
          ...(input.source !== undefined ? { source: input.source } : {}),
          ...(assignment !== undefined ? { assignment } : {}),
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "document.approve",
      category: "document",
      description: "Transition a document to lawyer_approved or approved_version (owner only)",
      inputSchema: DocumentApproveInputSchema,
      outputSchema: Document,
      errorTags: ["Unauthorized", "NotFound", "ApprovalRequired", "FileConflict", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document approve",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      DocumentService.use((s) =>
        s.approveDocument(requireActor(actor, "document.approve"), {
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          ...(input.targetLifecycleState !== undefined ? { targetLifecycleState: input.targetLifecycleState } : {}),
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "document.exportPdf",
      category: "document",
      description: "Export a tracked document to PDF synchronously or asynchronously via JobService",
      inputSchema: DocumentExportPdfInputSchema,
      outputSchema: DocumentWithVersionsOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "FileConflict", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks document export-pdf",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      DocumentService.use((s) =>
        s.exportDocumentPdf(requireActor(actor, "document.exportPdf"), {
          documentId: input.documentId,
          ...(input.targetRelativePath !== undefined ? { targetRelativePath: input.targetRelativePath } : {})
        })
      )
  ),

  // -------------------------------------------------------------------------
  // Approvals
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "approval.request",
      category: "approval",
      description: "Request a hash-bound human approval for a protected action",
      inputSchema: ApprovalRequestInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks approval request",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      ApprovalService.use((s) =>
        s.requestApproval(requireActor(actor, "approval.request"), {
          assignmentId: assignment?.assignmentId ?? null,
          workerId: assignment?.workerId ?? null,
          matterId: input.matterId ?? null,
          resource: input.resource,
          operation: input.operation,
          targetDocId: input.targetDocId ?? null,
          targetVersion: input.targetVersion ?? null,
          contentHash: input.contentHash,
          policyVersion: assignment?.policyVersion ?? "v1",
          expiresAt: input.expiresAt ?? null,
          correlationId: assignment?.correlationId ?? null
        })
      )
  ),
  defineExecutable(
    {
      name: "approval.list",
      category: "approval",
      description: "List hash-bound approval requests",
      inputSchema: ApprovalListInputSchema,
      outputSchema: ApprovalListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks approval list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ApprovalService.use((s) =>
        s.listApprovals(requireActor(actor, "approval.list"), {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.limit !== undefined ? { limit: input.limit } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "approval.decide",
      category: "approval",
      description: "Approve or reject a pending hash-bound approval (human owner only)",
      inputSchema: ApprovalDecideInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks approval decide",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ApprovalService.use((s) =>
        s.decideApproval(requireActor(actor, "approval.decide"), {
          approvalId: input.approvalId,
          decision: input.decision,
          ...(input.rationale !== undefined ? { rationale: input.rationale } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "approval.revoke",
      category: "approval",
      description: "Revoke an existing approval (human owner only)",
      inputSchema: ApprovalRevokeInputSchema,
      outputSchema: Approval,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks approval revoke",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ApprovalService.use((s) =>
        s.revokeApproval(requireActor(actor, "approval.revoke"), input.approvalId, input.rationale)
      )
  ),

  // -------------------------------------------------------------------------
  // Audit
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "audit.listRecent",
      category: "audit",
      description: "List recent global audit events (owner only)",
      inputSchema: AuditListInputSchema,
      outputSchema: AuditListOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks audit list",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      AuditService.use((s) =>
        s.listRecent({
          ...(input.limit !== undefined ? { limit: input.limit } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.correlationId !== undefined ? { correlationId: input.correlationId } : {}),
          ...(input.assignmentId !== undefined ? { assignmentId: input.assignmentId } : {})
        })
      )
  ),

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

  // -------------------------------------------------------------------------
  // Editor Sessions
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "editor.open",
      category: "editor",
      description: "Open a Euro-Office document editor session with read-only policy enforcement",
      inputSchema: EditorOpenInputSchema,
      outputSchema: EditorOpenOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks editor open",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      EditorSessionService.use((s) =>
        s.openSession(requireActor(actor, "editor.open"), {
          documentId: input.documentId,
          ...(input.readOnly !== undefined ? { readOnly: input.readOnly } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "editor.saveBytes",
      category: "editor",
      description: "Save edited Euro-Office session binary back as a new document version",
      inputSchema: EditorSaveInputSchema,
      outputSchema: DocumentVersion,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "FileConflict", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks editor save",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      EditorSessionService.use((s) =>
        s.saveSessionBytes(requireActor(actor, "editor.saveBytes"), {
          token: input.token,
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          bytes: Uint8Array.from(Buffer.from(input.bytesBase64, "base64"))
        })
      )
  ),
  defineExecutable(
    {
      name: "editor.close",
      category: "editor",
      description: "Close an active Euro-Office editor session by token",
      inputSchema: EditorTokenInputSchema,
      outputSchema: EditorCloseOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks editor close",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      EditorSessionService.use((s) => s.closeSession(input.token)).pipe(Effect.as({ closed: true }))
  ),
  defineExecutable(
    {
      name: "editor.getInfo",
      category: "editor",
      description: "Get metadata for an active Euro-Office editor session by token",
      inputSchema: EditorTokenInputSchema,
      outputSchema: EditorSessionInfoOutputSchema,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks editor info",
      mcpExposedByDefault: false
    },
    ({ input }) => EditorSessionService.use((s) => s.getSessionInfo(input.token))
  ),

  // -------------------------------------------------------------------------
  // Maverick Agent Runtime (Runtime)
  // -------------------------------------------------------------------------
  defineRuntime({
    name: "agent.status",
    category: "agent",
    description: "Show Maverick supervisor and active RPC session status",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent status",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.start",
    category: "agent",
    description: "Start a supervised Maverick session under an explicit actor and optional Matter",
    inputSchema: AgentStartInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["Unauthorized", "ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent start",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.stop",
    category: "agent",
    description: "Stop the active Maverick runtime session",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent stop",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.newSession",
    category: "agent",
    description: "Reset the active Maverick runtime into a fresh session",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent new-session",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.run",
    category: "agent",
    description: "Submit a prompt to the supervised Maverick runtime",
    inputSchema: AgentRunInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliCommand: "mvryks agent run",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.prompt",
    category: "agent",
    description: "Send a prompt message to an already-started Maverick runtime session",
    inputSchema: AgentPromptInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliCommand: "mvryks agent run",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.run.status",
    category: "agent",
    description: "Check the status of a Maverick agent run by run ID",
    inputSchema: AgentRunIdInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent run status",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.run.abort",
    category: "agent",
    description: "Abort a running Maverick agent run by run ID",
    inputSchema: AgentRunIdInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliCommand: "mvryks agent run abort",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.steer",
    category: "agent",
    description: "Send a steering message into an active Maverick session",
    inputSchema: AgentMessageInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent steer",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.followUp",
    category: "agent",
    description: "Queue a follow-up message in an active Maverick session",
    inputSchema: AgentMessageInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ValidationFailed", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent follow-up",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.abort",
    category: "agent",
    description: "Abort the active Maverick turn",
    inputSchema: EmptyInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: true,
    cliCommand: "mvryks agent abort",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.list",
    category: "agent",
    description: "List Maverick JSONL sessions for the workspace or all directories",
    inputSchema: AgentSessionListInputSchema,
    outputSchema: GenericArrayOutputSchema,
    errorTags: ["StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent session list",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.show",
    category: "agent",
    description: "Show metadata and entries for a Maverick session by ID or path",
    inputSchema: AgentSessionShowInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent session show",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.fork",
    category: "agent",
    description: "Fork an existing Maverick session into a new session file",
    inputSchema: AgentSessionForkInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent session fork",
    mcpExposedByDefault: false
  }),
  defineRuntime({
    name: "agent.session.dispose",
    category: "agent",
    description: "Dispose an active Maverick session in the supervised runtime",
    inputSchema: AgentSessionDisposeInputSchema,
    outputSchema: GenericRecordOutputSchema,
    errorTags: ["NotFound", "ShareUnavailable", "StorageError"],
    permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
    executionType: "runtime",
    supportsCancellation: false,
    cliCommand: "mvryks agent session dispose",
    mcpExposedByDefault: false
  }),
  defineExecutable(
    {
      name: "agent.profiles",
      category: "agent",
      description: "List built-in and registered extensible assignment profiles",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks agent profiles",
      mcpExposedByDefault: false
    },
    () => AssignmentProfileService.use((s) => s.listProfiles)
  ),
  defineExecutable(
    {
      name: "agent.profile.register",
      category: "agent",
      description: "Register a custom extensible assignment profile (owner only)",
      inputSchema: AgentProfileRegisterInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks agent profile register",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s
          .registerProfile({
            actorHandle: requireActor(actor, "agent.profile.register").handle,
            profileId: input.profileId,
            displayName: input.displayName,
            description: input.description,
            workspaceMode: input.workspaceMode,
            capabilityAllowlist: input.capabilityAllowlist,
            ...(input.policyRuleset !== undefined ? { policyRuleset: input.policyRuleset } : {}),
            ...(input.defaultSkills !== undefined ? { defaultSkills: input.defaultSkills } : {}),
            ...(input.instructionSummary !== undefined ? { instructionSummary: input.instructionSummary } : {})
          })
          .pipe(Effect.map((r) => ({ ...r })))
      )
  ),
  defineExecutable(
    {
      name: "agent.assign",
      category: "agent",
      description: "Create a TrustedAssignmentContext, provision workspace, and optionally start an isolated worker",
      inputSchema: AgentAssignInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks agent assign",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s
          .assignWorker({
            actorHandle: requireActor(actor, "agent.assign").handle,
            profileId: input.profileId,
            ...(input.matterIds !== undefined ? { matterIds: input.matterIds } : {}),
            ...(input.capabilities !== undefined ? { capabilities: input.capabilities } : {}),
            ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {}),
            ...(input.startWorker !== undefined ? { startWorker: input.startWorker } : {}),
            ...(input.enforceOsIsolation !== undefined ? { enforceOsIsolation: input.enforceOsIsolation } : {}),
            ...(input.noExtensions !== undefined ? { noExtensions: input.noExtensions } : {})
          })
          .pipe(Effect.map((r) => ({ ...r })))
      )
  ),
  defineExecutable(
    {
      name: "agent.assignments",
      category: "agent",
      description: "List assignments and live isolated worker statuses",
      inputSchema: AgentAssignmentsListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks agent workers",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      AssignmentProfileService.use((s) =>
        s.listAssignments({
          ...(input.profileId !== undefined ? { profileId: input.profileId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "agent.worker.stop",
      category: "agent",
      description: "Stop/kill an isolated assignment worker process",
      inputSchema: AgentWorkerStopInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks agent worker stop",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.stopAssignment({
          actorHandle: requireActor(actor, "agent.worker.stop").handle,
          assignmentId: input.assignmentId
        })
      )
  ),
  defineExecutable(
    {
      name: "provider.credentials.list",
      category: "agent",
      description: "List shared Pi SDK model provider credential status (no secret keys exposed)",
      inputSchema: ProviderCredentialsListInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks provider list",
      mcpExposedByDefault: false
    },
    ({ input }) =>
      AssignmentProfileService.use((s) =>
        s.listProviderCredentials(
          input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : undefined
        )
      )
  ),
  defineExecutable(
    {
      name: "provider.credentials.set",
      category: "agent",
      description: "Save a shared model provider API key into Pi SDK AuthStorage (owner only)",
      inputSchema: ProviderCredentialSetInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks provider set",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.setProviderCredential({
          actorHandle: requireActor(actor, "provider.credentials.set").handle,
          providerId: input.providerId,
          apiKey: input.apiKey,
          ...(input.env !== undefined ? { env: input.env } : {}),
          ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "provider.credentials.remove",
      category: "agent",
      description: "Remove a shared model provider credential from Pi SDK AuthStorage (owner only)",
      inputSchema: ProviderCredentialRemoveInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks provider remove",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      AssignmentProfileService.use((s) =>
        s.removeProviderCredential({
          actorHandle: requireActor(actor, "provider.credentials.remove").handle,
          providerId: input.providerId,
          ...(input.sharedAgentDir !== undefined ? { sharedAgentDir: input.sharedAgentDir } : {})
        })
      )
  ),

  // -------------------------------------------------------------------------
  // Capability Discovery
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "capabilities.list",
      category: "capabilities",
      description: "List available mvryks capabilities",
      inputSchema: CapabilitiesListInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks capabilities list",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      Effect.sync(() =>
        listCapabilities({
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(actor ? { actorRole: actor.role } : {})
        })
      )
  ),
  defineExecutable(
    {
      name: "capabilities.search",
      category: "capabilities",
      description: "Search capabilities by keyword",
      inputSchema: CapabilitiesSearchInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks capabilities search",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      Effect.sync(() =>
        searchCapabilities(input.query, actor ? { actorRole: actor.role } : undefined)
      )
  ),
  defineExecutable(
    {
      name: "capabilities.describe",
      category: "capabilities",
      description: "Describe a single capability, permissions, and Draft 2020-12 / Draft-07 JSON Schemas",
      inputSchema: CapabilitiesDescribeInputSchema,
      outputSchema: CapabilityDescriptorOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "StorageError"],
      permissions: { actorRequired: false, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliCommand: "mvryks capabilities describe",
      mcpExposedByDefault: false
    },
    ({ input, actor }) => describeCapabilityEffect(input.name, actor)
  )
]

const ENTRY_BY_NAME = new Map<string, CapabilityEntry>(
  CAPABILITY_ENTRIES.map((entry) => [entry.definition.name, entry])
)

export const CAPABILITY_CATALOGUE: ReadonlyArray<CapabilityDefinition> = CAPABILITY_ENTRIES.map(
  (entry) => entry.definition
)

export const toCapabilityJsonSchemas = (schema: Schema.Constraint): CapabilityJsonSchemaPair => {
  const draft2020_12 = Schema.toJsonSchemaDocument(schema)
  const draft07 = JsonSchema.toDocumentDraft07(draft2020_12)
  return { draft2020_12, draft07 }
}

const extractInputFields = (inputSchema: Schema.Constraint): ReadonlyArray<string> => {
  const doc = Schema.toJsonSchemaDocument(inputSchema)
  const props = doc.schema.properties
  if (typeof props === "object" && props !== null && !Array.isArray(props)) {
    return Object.keys(props)
  }
  return []
}

const toCapabilitySummary = (def: CapabilityDefinition): CapabilitySummary => ({
  name: def.name,
  category: def.category,
  cliCommand: def.cliCommand,
  description: def.description,
  permissions: def.permissions,
  actorRequired: def.permissions.actorRequired,
  ownerOnly: def.permissions.ownerOnly,
  errorTags: def.errorTags,
  executionType: def.executionType,
  supportsCancellation: def.supportsCancellation,
  ...(def.relatedSkill !== undefined ? { relatedSkill: def.relatedSkill } : {}),
  mcpExposedByDefault: def.mcpExposedByDefault,
  inputFields: extractInputFields(def.inputSchema)
})

const toCapabilityDescriptor = (def: CapabilityDefinition): CapabilityDescriptor => ({
  ...toCapabilitySummary(def),
  inputJsonSchema: toCapabilityJsonSchemas(def.inputSchema),
  outputJsonSchema: toCapabilityJsonSchemas(def.outputSchema)
})

const isVisibleToRole = (def: CapabilityDefinition, actorRole: Role | undefined): boolean =>
  actorRole === "staff" ? !def.permissions.ownerOnly : true

export const findCapabilityDefinition = (nameOrCommand: string): CapabilityDefinition | null => {
  const key = nameOrCommand.trim().toLowerCase()
  if (!key) return null
  for (const def of CAPABILITY_CATALOGUE) {
    if (def.name.toLowerCase() === key || def.cliCommand.toLowerCase() === key) {
      return def
    }
  }
  return null
}

export const listCapabilities = (options?: {
  readonly category?: string
  readonly actorRole?: Role
}): ReadonlyArray<CapabilitySummary> => {
  const category = options?.category?.trim().toLowerCase()
  return CAPABILITY_CATALOGUE.filter((def) => {
    if (!isVisibleToRole(def, options?.actorRole)) return false
    if (category && def.category.toLowerCase() !== category) return false
    return true
  }).map(toCapabilitySummary)
}

export const searchCapabilities = (
  query: string,
  options?: {
    readonly category?: string
    readonly actorRole?: Role
  }
): ReadonlyArray<CapabilitySummary> => {
  const q = query.trim().toLowerCase()
  const category = options?.category?.trim().toLowerCase()
  return CAPABILITY_CATALOGUE.filter((def) => {
    if (!isVisibleToRole(def, options?.actorRole)) return false
    if (category && def.category.toLowerCase() !== category) return false
    if (!q) return true
    return (
      def.name.toLowerCase().includes(q) ||
      def.cliCommand.toLowerCase().includes(q) ||
      def.description.toLowerCase().includes(q) ||
      def.category.toLowerCase().includes(q) ||
      (def.relatedSkill?.toLowerCase().includes(q) ?? false)
    )
  }).map(toCapabilitySummary)
}

export const describeCapability = (
  nameOrCommand: string,
  options?: { readonly actorRole?: Role }
): CapabilityDescriptor | null => {
  const def = findCapabilityDefinition(nameOrCommand)
  if (!def) return null
  if (!isVisibleToRole(def, options?.actorRole)) return null
  return toCapabilityDescriptor(def)
}

export const describeCapabilityEffect = (
  nameOrCommand: string,
  actor?: { readonly userId: string; readonly role: Role }
): Effect.Effect<CapabilityDescriptor, NotFound | Unauthorized> =>
  Effect.gen(function*() {
    const def = findCapabilityDefinition(nameOrCommand)
    if (!def) {
      return yield* new NotFound({ entity: "Capability", id: nameOrCommand })
    }
    if (!isVisibleToRole(def, actor?.role)) {
      return yield* new Unauthorized({
        actorId: actor?.userId ?? "unknown",
        action: `capabilities.describe:${def.name}`,
        reason: `Capability "${def.name}" is restricted to workspace owners`
      })
    }
    return toCapabilityDescriptor(def)
  })

export const decodeCapabilityInput = <S extends CapabilitySchema>(
  schema: S,
  raw: unknown
): Effect.Effect<S["Type"], ValidationFailed> =>
  Schema.decodeUnknownEffect(schema)(raw).pipe(
    Effect.mapError((err) => new ValidationFailed({ field: "payload", reason: String(err) }))
  )

export const executeCapability = Effect.fn("CapabilityCatalogue.executeCapability")(function*(
  name: string,
  actorInput: string | undefined,
  rawPayload: unknown,
  options?: CapabilityExecutionOptions
): Effect.fn.Return<unknown, DomainError, AppServices> {
  const entry = ENTRY_BY_NAME.get(name)
  if (!entry) {
    return yield* new ValidationFailed({
      field: "capability",
      reason: `Unknown capability "${name}"`
    })
  }

  const { definition, handler } = entry
  if (definition.executionType === "runtime" || !handler) {
    return yield* new ValidationFailed({
      field: "capability",
      reason: `Capability "${name}" is a runtime/CLI operation and must be invoked via its runtime endpoint`
    })
  }

  const policy = yield* PolicyService
  let assignment: TrustedAssignmentContext | undefined = options?.assignment
  if (!assignment && options?.assignmentId) {
    assignment = yield* policy.resolveTrustedAssignment(options.assignmentId)
  }

  const actors = yield* ActorService
  const performerKind: PerformerKind = options?.performerKind ?? (assignment ? "agent" : "human")
  const effectiveActorInput = actorInput?.trim() || assignment?.actorHandle
  let actor: ActorContext | undefined

  if (definition.permissions.actorRequired) {
    if (!effectiveActorInput) {
      return yield* new ValidationFailed({
        field: "actor",
        reason: `Capability "${name}" requires an explicit actor handle or userId`
      })
    }
    actor = yield* actors.resolveActor(effectiveActorInput, performerKind)
  } else if (effectiveActorInput) {
    actor = yield* actors.resolveActor(effectiveActorInput, performerKind)
  }

  if (definition.permissions.ownerOnly) {
    yield* requireOwner(requireActor(actor, name), definition.name)
  }

  const decodedInput = yield* decodeCapabilityInput(definition.inputSchema, rawPayload ?? {})

  if (actor) {
    const payloadObj =
      typeof decodedInput === "object" && decodedInput !== null
        ? (decodedInput as Record<string, unknown>)
        : {}
    const matterIdVal = typeof payloadObj.matterId === "string" ? payloadObj.matterId : undefined
    const targetDocVal =
      typeof payloadObj.documentId === "string"
        ? payloadObj.documentId
        : typeof payloadObj.targetDocumentId === "string"
          ? payloadObj.targetDocumentId
          : undefined
    const approvalIdVal =
      options?.approvalId ?? (typeof payloadObj.approvalId === "string" ? payloadObj.approvalId : undefined)

    yield* policy.enforce(
      {
        assignment,
        actor,
        capability: definition.name,
        action: definition.name,
        resource: {
          kind: definition.category,
          ...(targetDocVal !== undefined ? { id: targetDocVal } : {}),
          ...(matterIdVal !== undefined ? { matterId: matterIdVal } : {})
        }
      },
      approvalIdVal !== undefined ? { approvalId: approvalIdVal } : undefined
    )
  }

  return yield* handler(decodedInput, actor, assignment)
})
