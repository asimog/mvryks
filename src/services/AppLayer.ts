import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Layer from "effect/Layer"
import type * as Migrator from "effect/sql/Migrator"
import * as SqlClient from "effect/sql/SqlClient"
import type { SqlError } from "effect/sql/SqlError"
import { makeDatabaseLayer } from "../db/Sqlite.ts"
import { ActorService } from "./ActorService.ts"
import { ApprovalService } from "./ApprovalService.ts"
import { AssignmentProfileService } from "./AssignmentProfileService.ts"
import { AuditService } from "./AuditService.ts"
import { AuthService } from "./AuthService.ts"
import { ClientService } from "./ClientService.ts"
import { CodeModeService } from "./CodeModeService.ts"
import { ContextAssembler } from "./ContextAssembler.ts"
import { ConverterService } from "./ConverterService.ts"
import { CustomFieldService } from "./CustomFieldService.ts"
import { DashboardService } from "./DashboardService.ts"
import { DocumentService } from "./DocumentService.ts"
import { EditorSessionService } from "./EditorSessionService.ts"
import { ExtensionLifecycleService } from "./ExtensionLifecycleService.ts"
import { ExtensionRegistryService } from "./ExtensionRegistryService.ts"
import { FileBrokerService } from "./FileBrokerService.ts"
import { HearingService } from "./HearingService.ts"
import { HeavyWorkerService } from "./HeavyWorkerService.ts"
import { JobService } from "./JobService.ts"
import { KnowledgeService } from "./KnowledgeService.ts"
import { LegalAuthorityService } from "./LegalAuthorityService.ts"
import { LegalContextResolver } from "./LegalContextResolver.ts"
import { MatterContextService } from "./MatterContextService.ts"
import { MatterService } from "./MatterService.ts"
import { MatterTypeService } from "./MatterTypeService.ts"
import { MaverickSupervisor } from "./MaverickSupervisor.ts"
import { NoteService } from "./NoteService.ts"
import { PartyService } from "./PartyService.ts"
import { PolicyService } from "./PolicyService.ts"
import { PracticeAreaService } from "./PracticeAreaService.ts"
import { PracticeConfigService } from "./PracticeConfigService.ts"
import { ReviewTableService } from "./ReviewTableService.ts"
import { ScheduleService } from "./ScheduleService.ts"
import { StructuredMemoryService } from "./StructuredMemoryService.ts"
import { TaskService } from "./TaskService.ts"
import { ThreadService } from "./ThreadService.ts"
import { WorkerIsolationProvider } from "./WorkerIsolationProvider.ts"
import { WorkerWorkspaceService } from "./WorkerWorkspaceService.ts"
import { WorkspaceService } from "./WorkspaceService.ts"
import { WorkspaceSessionService } from "./WorkspaceSessionService.ts"

export type AppServices =
  | AuditService
  | WorkspaceService
  | ActorService
  | ClientService
  | MatterService
  | MatterTypeService
  | PracticeAreaService
  | PartyService
  | NoteService
  | TaskService
  | HearingService
  | DocumentService
  | MatterContextService
  | ConverterService
  | EditorSessionService
  | JobService
  | WorkerWorkspaceService
  | WorkerIsolationProvider
  | ApprovalService
  | PolicyService
  | FileBrokerService
  | AssignmentProfileService
  | LegalContextResolver
  | CodeModeService
  | ExtensionRegistryService
  | ExtensionLifecycleService
  | KnowledgeService
  | LegalAuthorityService
  | PracticeConfigService
  | CustomFieldService
  | ContextAssembler
  | ScheduleService
  | StructuredMemoryService
  | ReviewTableService
  | ThreadService
  | WorkspaceSessionService
  | DashboardService
  | HeavyWorkerService
  | AuthService

export interface RuntimeAppOptions {
  readonly maverickCliPath?: string
}

const makeCoreBaseLayer = (dbFilename: string) => {
  const baseLayer = Layer.mergeAll(makeDatabaseLayer(dbFilename), NodeServices.layer)
  const converterLayer = ConverterService.layer()
  const auditLayer = AuditService.layer.pipe(Layer.provide(baseLayer))
  const foundationLayer = Layer.mergeAll(
    WorkspaceService.layer,
    ActorService.layer,
    ClientService.layer
  ).pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const authLayer = AuthService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer))
  )
  const matterLayer = MatterService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer))
  )
  const approvalLayer = ApprovalService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const policyLayer = PolicyService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer))
  )
  const scheduleLayer = ScheduleService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const workLayer = Layer.mergeAll(
    NoteService.layer,
    TaskService.layer,
    HearingService.layer,
    DocumentService.layer
  ).pipe(
    Layer.provide(
      Layer.mergeAll(baseLayer, auditLayer, foundationLayer, matterLayer, converterLayer, approvalLayer, policyLayer)
    )
  )
  const matterContextLayer = MatterContextService.layer.pipe(
    Layer.provide(Layer.mergeAll(foundationLayer, matterLayer, workLayer, scheduleLayer))
  )
  const editorSessionLayer = EditorSessionService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, workLayer, converterLayer))
  )
  const jobLayer = JobService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, workLayer))
  )
  const workerWorkspaceLayer = WorkerWorkspaceService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer))
  )
  const fileBrokerLayer = FileBrokerService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer, workLayer, approvalLayer, policyLayer))
  )
  const matterTypeLayer = MatterTypeService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const practiceAreaLayer = PracticeAreaService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const partyLayer = PartyService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const codeModeLayer = CodeModeService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const extensionRegistryLayer = ExtensionRegistryService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const customFieldLayer = CustomFieldService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer))
  )
  const extensionLifecycleLayer = ExtensionLifecycleService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(baseLayer, auditLayer, foundationLayer, approvalLayer, extensionRegistryLayer, customFieldLayer)
    )
  )
  const knowledgeLayer = KnowledgeService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, foundationLayer, extensionRegistryLayer))
  )
  const legalAuthorityLayer = LegalAuthorityService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const contextAssemblerLayer = ContextAssembler.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer, extensionRegistryLayer))
  )
  const legalContextResolverLayer = LegalContextResolver.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, contextAssemblerLayer))
  )
  const practiceConfigLayer = PracticeConfigService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer, extensionRegistryLayer))
  )
  const structuredMemoryLayer = StructuredMemoryService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer))
  )
  const reviewTableLayer = ReviewTableService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const threadLayer = ThreadService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const workspaceSessionLayer = WorkspaceSessionService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const dashboardLayer = DashboardService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, scheduleLayer))
  )
  const heavyWorkerLayer = HeavyWorkerService.layer
  const workerIsolationLayer = WorkerIsolationProvider.layer

  return Layer.mergeAll(
    baseLayer,
    auditLayer,
    foundationLayer,
    authLayer,
    matterLayer,
    approvalLayer,
    policyLayer,
    workLayer,
    matterContextLayer,
    converterLayer,
    editorSessionLayer,
    jobLayer,
    workerWorkspaceLayer,
    fileBrokerLayer,
    legalContextResolverLayer,
    matterTypeLayer,
    practiceAreaLayer,
    partyLayer,
    codeModeLayer,
    extensionRegistryLayer,
    extensionLifecycleLayer,
    knowledgeLayer,
    legalAuthorityLayer,
    contextAssemblerLayer,
    practiceConfigLayer,
    customFieldLayer,
    scheduleLayer,
    structuredMemoryLayer,
    reviewTableLayer,
    threadLayer,
    workspaceSessionLayer,
    dashboardLayer,
    heavyWorkerLayer,
    workerIsolationLayer
  )
}

export const makeCoreAppLayer = (
  dbFilename: string
): Layer.Layer<AppServices | SqlClient.SqlClient | NodeServices.NodeServices, SqlError | Migrator.MigrationError> => {
  const coreBase = makeCoreBaseLayer(dbFilename)
  const assignmentProfileLayer = AssignmentProfileService.layer.pipe(Layer.provide(coreBase))
  return Layer.mergeAll(coreBase, assignmentProfileLayer)
}

export const makeRuntimeAppLayer = (
  dbFilename: string,
  options?: RuntimeAppOptions
): Layer.Layer<
  AppServices | MaverickSupervisor | SqlClient.SqlClient | NodeServices.NodeServices,
  SqlError | Migrator.MigrationError
> => {
  const coreBase = makeCoreBaseLayer(dbFilename)
  const supervisorLayer = MaverickSupervisor.layer(options?.maverickCliPath).pipe(Layer.provide(coreBase))
  const assignmentProfileLayer = AssignmentProfileService.layer.pipe(
    Layer.provide(Layer.mergeAll(coreBase, supervisorLayer))
  )
  return Layer.mergeAll(coreBase, supervisorLayer, assignmentProfileLayer)
}

export const makeAppLayer = makeCoreAppLayer
