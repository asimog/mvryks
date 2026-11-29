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
import { ClientService } from "./ClientService.ts"
import { ConverterService } from "./ConverterService.ts"
import { DocumentService } from "./DocumentService.ts"
import { EditorSessionService } from "./EditorSessionService.ts"
import { FileBrokerService } from "./FileBrokerService.ts"
import { HearingService } from "./HearingService.ts"
import { JobService } from "./JobService.ts"
import { LegalContextResolver } from "./LegalContextResolver.ts"
import { MatterContextService } from "./MatterContextService.ts"
import { MatterService } from "./MatterService.ts"
import { MaverickSupervisor } from "./MaverickSupervisor.ts"
import { NoteService } from "./NoteService.ts"
import { PolicyService } from "./PolicyService.ts"
import { TaskService } from "./TaskService.ts"
import { WorkerIsolationProvider } from "./WorkerIsolationProvider.ts"
import { WorkerWorkspaceService } from "./WorkerWorkspaceService.ts"
import { WorkspaceService } from "./WorkspaceService.ts"

export type AppServices =
  | AuditService
  | WorkspaceService
  | ActorService
  | ClientService
  | MatterService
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
  const matterLayer = MatterService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer))
  )
  const approvalLayer = ApprovalService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer))
  )
  const policyLayer = PolicyService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, approvalLayer))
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
    Layer.provide(Layer.mergeAll(foundationLayer, matterLayer, workLayer))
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
  const legalContextResolverLayer = LegalContextResolver.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, foundationLayer))
  )
  const workerIsolationLayer = WorkerIsolationProvider.layer

  return Layer.mergeAll(
    baseLayer,
    auditLayer,
    foundationLayer,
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
