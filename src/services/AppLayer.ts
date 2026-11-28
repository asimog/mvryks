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
import { HearingService } from "./HearingService.ts"
import { MatterContextService } from "./MatterContextService.ts"
import { MatterService } from "./MatterService.ts"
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

export const makeAppLayer = (
  dbFilename: string
): Layer.Layer<AppServices | SqlClient.SqlClient | NodeServices.NodeServices, SqlError | Migrator.MigrationError> => {
  const baseLayer = Layer.mergeAll(makeDatabaseLayer(dbFilename), NodeServices.layer)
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
  ).pipe(Layer.provide(Layer.mergeAll(baseLayer, auditLayer, foundationLayer, matterLayer)))
  const matterContextLayer = MatterContextService.layer.pipe(
    Layer.provide(Layer.mergeAll(foundationLayer, matterLayer))
  )
  const converterLayer = ConverterService.layer()

  return Layer.mergeAll(
    baseLayer,
    auditLayer,
    foundationLayer,
    matterLayer,
    workLayer,
    matterContextLayer,
    converterLayer
  )
}
