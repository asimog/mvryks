import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import type * as Migrator from "effect/sql/Migrator"
import * as SqlClient from "effect/sql/SqlClient"
import type { SqlError } from "effect/sql/SqlError"
import { makeDatabaseLayer } from "../db/Sqlite.ts"
import { StorageError } from "../domain/errors.ts"
import { CapabilityExecutorLayer } from "../capabilities/executor.ts"
import { ActorService } from "../features/actors/public.ts"
import { AuthService } from "../features/auth/public.ts"
import { ClientService } from "../features/clients/public.ts"
import { CodeModeService } from "../features/codemode/public.ts"
import { ContactService } from "../features/contacts/public.ts"
import { ContextAssembler, LegalContextResolver } from "../features/context/public.ts"
import { CustomFieldService } from "../features/custom-fields/public.ts"
import { DashboardService, MatterContextService } from "../features/dashboard/public.ts"
import { DocumentService } from "../features/documents/public.ts"
import { EditorSessionService } from "../features/editor/public.ts"
import { ExtensionLifecycleService, ExtensionRegistryService } from "../features/extensions/public.ts"
import { HearingService, ScheduleService } from "../features/scheduling/public.ts"
import { JobService } from "../features/jobs/public.ts"
import { KnowledgeService } from "../features/knowledge/public.ts"
import { LegalAuthorityService } from "../features/legal-sources/public.ts"
import { MatterService, MatterTypeService, PracticeAreaService } from "../features/matters/public.ts"
import { NoteService } from "../features/notes/public.ts"
import { PartyService } from "../features/parties/public.ts"
import { PracticeConfigService } from "../features/practice/public.ts"
import { ReviewTableService } from "../features/review-tables/public.ts"
import { StructuredMemoryService } from "../features/memory/public.ts"
import { TaskService } from "../features/tasks/public.ts"
import { ThreadService } from "../features/threads/public.ts"
import { VerificationService } from "../features/verification/public.ts"
import { WorkspaceService } from "../features/workspace/public.ts"
import { WorkspaceSessionService } from "../features/workspace-sessions/public.ts"
import { AgentApprovalCoordinator } from "./AgentApprovalCoordinator.ts"
import { ApprovalService } from "./ApprovalService.ts"
import { AssignmentProfileService } from "../features/agents/public.ts"
import { AuditService } from "./AuditService.ts"
import { ConverterService } from "./ConverterService.ts"
import { HeavyWorkerService } from "./HeavyWorkerService.ts"
import { MaverickCredentialBridge } from "./MaverickCredentialBridge.ts"
import { MaverickProcessManager, type WorkerTokenPort } from "./MaverickProcessManager.ts"
import { MaverickSessionCoordinator } from "./MaverickSessionCoordinator.ts"
import { PolicyService } from "./PolicyService.ts"
import { WorkerIsolationProvider } from "./WorkerIsolationProvider.ts"
import { WorkerWorkspaceService } from "./WorkerWorkspaceService.ts"

export type AppServices =
  | AuditService
  | WorkspaceService
  | ActorService
  | AgentApprovalCoordinator
  | ClientService
  | ContactService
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
  | AssignmentProfileService
  | CodeModeService
  | ExtensionRegistryService
  | ExtensionLifecycleService
  | KnowledgeService
  | LegalAuthorityService
  | PracticeConfigService
  | CustomFieldService
  | ContextAssembler
  | LegalContextResolver
  | ScheduleService
  | StructuredMemoryService
  | ReviewTableService
  | ThreadService
  | WorkspaceSessionService
  | DashboardService
  | HeavyWorkerService
  | AuthService
  | VerificationService

export interface RuntimeAppOptions {
  readonly maverickCliPath?: string
}

const makeCoreBaseLayer = (dbFilename: string) => {
  const baseLayer = Layer.mergeAll(makeDatabaseLayer(dbFilename), NodeServices.layer)
  const converterLayer = ConverterService.layer()
  const auditLayer = AuditService.layer.pipe(Layer.provide(baseLayer))
  const actorLayer = ActorService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const contactLayer = ContactService.layer.pipe(Layer.provide(baseLayer))
  const workspaceLayer = WorkspaceService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, actorLayer))
  )
  const clientLayer = ClientService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, contactLayer))
  )
  const matterTypeLayer = MatterTypeService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const practiceAreaLayer = PracticeAreaService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const matterLayer = MatterService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, workspaceLayer, actorLayer, clientLayer))
  )
  const partyLayer = PartyService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, contactLayer, matterLayer))
  )
  const foundationLayer = Layer.mergeAll(
    actorLayer,
    contactLayer,
    workspaceLayer,
    clientLayer,
    matterTypeLayer,
    practiceAreaLayer,
    matterLayer,
    partyLayer
  )
  const authLayer = AuthService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, actorLayer))
  )
  const approvalLayer = ApprovalService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const policyLayer = PolicyService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer))
  )
  const taskLayer = TaskService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const scheduleLayer = ScheduleService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, matterLayer, taskLayer))
  )
  const threadLayer = ThreadService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const workspaceSessionLayer = WorkspaceSessionService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const hearingLayer = HearingService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, matterLayer, taskLayer))
  )
  const noteLayer = NoteService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const documentLayer = DocumentService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, workspaceLayer, converterLayer, policyLayer, approvalLayer))
  )
  const workLayer = Layer.mergeAll(noteLayer, taskLayer, hearingLayer, documentLayer)
  const matterContextLayer = MatterContextService.layer.pipe(
    Layer.provide(Layer.mergeAll(foundationLayer, workLayer, scheduleLayer))
  )
  const extensionRegistryLayer = ExtensionRegistryService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const editorSessionLayer = EditorSessionService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, documentLayer, converterLayer, extensionRegistryLayer))
  )
  const jobLayer = JobService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, documentLayer))
  )
  const workerWorkspaceLayer = WorkerWorkspaceService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer))
  )
  const codeModeLayer = CodeModeService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const customFieldLayer = CustomFieldService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer))
  )
  const extensionLifecycleLayer = ExtensionLifecycleService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        baseLayer,
        auditLayer,
        workspaceLayer,
        approvalLayer,
        extensionRegistryLayer,
        customFieldLayer,
        matterLayer
      )
    )
  )
  const knowledgeLayer = KnowledgeService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, documentLayer, extensionRegistryLayer))
  )
  const legalAuthorityLayer = LegalAuthorityService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const contextAssemblerLayer = ContextAssembler.layer.pipe(
    Layer.provide(
      Layer.mergeAll(baseLayer, auditLayer, actorLayer, extensionRegistryLayer, matterLayer, customFieldLayer)
    )
  )
  const legalContextResolverLayer = LegalContextResolver.layer.pipe(Layer.provide(contextAssemblerLayer))
  const practiceConfigLayer = PracticeConfigService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, extensionRegistryLayer, approvalLayer, auditLayer))
  )
  const structuredMemoryLayer = StructuredMemoryService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer))
  )
  const reviewTableLayer = ReviewTableService.layer.pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer)))
  const approvalCoordinatorLayer = AgentApprovalCoordinator.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        baseLayer,
        auditLayer,
        foundationLayer,
        approvalLayer,
        policyLayer,
        threadLayer,
        workLayer,
        CapabilityExecutorLayer
      )
    )
  )
  const dashboardLayer = DashboardService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        approvalLayer,
        clientLayer,
        contactLayer,
        matterLayer,
        partyLayer,
        scheduleLayer,
        taskLayer
      )
    )
  )
  const verificationLayer = VerificationService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, documentLayer))
  )
  const heavyWorkerLayer = HeavyWorkerService.layer
  const workerIsolationLayer = WorkerIsolationProvider.layer

  return Layer.mergeAll(
    baseLayer,
    auditLayer,
    foundationLayer,
    authLayer,
    approvalLayer,
    policyLayer,
    workLayer,
    matterContextLayer,
    converterLayer,
    editorSessionLayer,
    jobLayer,
    workerWorkspaceLayer,
    codeModeLayer,
    extensionRegistryLayer,
    extensionLifecycleLayer,
    knowledgeLayer,
    legalAuthorityLayer,
    contextAssemblerLayer,
    legalContextResolverLayer,
    practiceConfigLayer,
    customFieldLayer,
    scheduleLayer,
    structuredMemoryLayer,
    reviewTableLayer,
    threadLayer,
    workspaceSessionLayer,
    approvalCoordinatorLayer,
    dashboardLayer,
    verificationLayer,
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

const workerTokenStorageError = (
  operation: string,
  err: {
    readonly _tag: string
    readonly detail?: string
    readonly reason?: string
    readonly entity?: string
    readonly id?: string
  }
): StorageError =>
  new StorageError({
    operation,
    detail:
      err._tag === "StorageError"
        ? err.detail ?? err._tag
        : err._tag === "ValidationFailed" || err._tag === "Unauthorized"
          ? err.reason ?? err._tag
          : `NotFound: ${err.entity} ${err.id}`
  })

export const makeRuntimeAppLayer = (
  dbFilename: string,
  options?: RuntimeAppOptions
): Layer.Layer<
  | AppServices
  | MaverickProcessManager
  | MaverickSessionCoordinator
  | MaverickCredentialBridge
  | SqlClient.SqlClient
  | NodeServices.NodeServices,
  SqlError | Migrator.MigrationError
> => {
  const coreBase = makeCoreBaseLayer(dbFilename)
  const processManagerLayer = Layer.unwrap(
    Effect.gen(function*() {
      const authOpt = yield* Effect.serviceOption(AuthService)
      if (Option.isNone(authOpt)) {
        return MaverickProcessManager.layer(options?.maverickCliPath)
      }
      const auth = authOpt.value
      const workerTokenPort: WorkerTokenPort = {
        issueWorkerToken: (input) =>
          auth
            .issueWorkerToken(input)
            .pipe(Effect.mapError((err) => workerTokenStorageError("MaverickProcessManager.issueWorkerToken", err))),
        revokeWorkerTokensForAssignment: (assignmentId) =>
          auth
            .revokeWorkerTokensForAssignment(assignmentId)
            .pipe(
              Effect.asVoid,
              Effect.mapError((err) =>
                workerTokenStorageError("MaverickProcessManager.revokeWorkerTokensForAssignment", err)
              )
            ),
        revokeAllWorkerTokens: auth.revokeAllWorkerTokens.pipe(
          Effect.asVoid,
          Effect.mapError((err) => workerTokenStorageError("MaverickProcessManager.revokeAllWorkerTokens", err))
        )
      }
      return MaverickProcessManager.layer(options?.maverickCliPath, workerTokenPort)
    })
  ).pipe(Layer.provide(coreBase))
  const credentialBridgeLayer = MaverickCredentialBridge.layer.pipe(
    Layer.provide(Layer.mergeAll(coreBase, processManagerLayer))
  )
  const sessionCoordinatorLayer = MaverickSessionCoordinator.layer.pipe(
    Layer.provide(Layer.mergeAll(coreBase, processManagerLayer))
  )
  const assignmentProfileLayer = AssignmentProfileService.layer.pipe(
    Layer.provide(Layer.mergeAll(coreBase, processManagerLayer, sessionCoordinatorLayer, credentialBridgeLayer))
  )
  const runtimeCore = Layer.mergeAll(
    coreBase,
    processManagerLayer,
    sessionCoordinatorLayer,
    credentialBridgeLayer
  )
  return assignmentProfileLayer.pipe(Layer.provideMerge(runtimeCore))
}