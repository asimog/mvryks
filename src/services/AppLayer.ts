import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Layer from "effect/Layer"
import type * as Migrator from "effect/sql/Migrator"
import * as SqlClient from "effect/sql/SqlClient"
import type { SqlError } from "effect/sql/SqlError"
import { makeDatabaseLayer } from "../db/Sqlite.ts"
import { ActorService } from "./ActorService.ts"
import { AuditService } from "./AuditService.ts"
import { ClientService } from "./ClientService.ts"
import { ConverterService } from "./ConverterService.ts"
import { DocumentService } from "./DocumentService.ts"
import { EditorSessionService } from "./EditorSessionService.ts"
import { HearingService } from "./HearingService.ts"
import { JobService } from "./JobService.ts"
import { MatterContextService } from "./MatterContextService.ts"
import { MatterService } from "./MatterService.ts"
import { MaverickSupervisor } from "./MaverickSupervisor.ts"
import { NoteService } from "./NoteService.ts"
import { TaskService } from "./TaskService.ts"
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

export interface RuntimeAppOptions {
  readonly maverickCliPath?: string
}

export const makeCoreAppLayer = (
  dbFilename: string
): Layer.Layer<AppServices | SqlClient.SqlClient | NodeServices.NodeServices, SqlError | Migrator.MigrationError> => {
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
  const workLayer = Layer.mergeAll(
    NoteService.layer,
    TaskService.layer,
    HearingService.layer,
    DocumentService.layer
  ).pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer, matterLayer, converterLayer)))
  const matterContextLayer = MatterContextService.layer.pipe(
    Layer.provide(Layer.mergeAll(foundationLayer, matterLayer, workLayer))
  )
  const editorSessionLayer = EditorSessionService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, workLayer, converterLayer))
  )
  const jobLayer = JobService.layer.pipe(
    Layer.provide(Layer.mergeAll(baseLayer, auditLayer, workLayer))
  )

  return Layer.mergeAll(
    baseLayer,
    auditLayer,
    foundationLayer,
    matterLayer,
    workLayer,
    matterContextLayer,
    converterLayer,
    editorSessionLayer,
    jobLayer
  )
}

export const makeRuntimeAppLayer = (
  dbFilename: string,
  options?: RuntimeAppOptions
): Layer.Layer<
  AppServices | MaverickSupervisor | SqlClient.SqlClient | NodeServices.NodeServices,
  SqlError | Migrator.MigrationError
> => Layer.mergeAll(makeCoreAppLayer(dbFilename), MaverickSupervisor.layer(options?.maverickCliPath))

export const makeAppLayer = makeCoreAppLayer
