import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { extensionListContract, extensionInspectContract, extensionValidateContract, extensionCandidateCreateContract, extensionStageContract, extensionProposeContract, extensionInstallContract, extensionDisableContract, extensionEnableContract, extensionRollbackContract, extensionContributionsContract } from "./contract.ts"
import { ExtensionRegistryService } from "./service.ts"
import * as Effect from "effect/Effect"
import * as path from "node:path"
import { ExtensionLifecycleService } from "./lifecycle.ts"
import { resolveAppRoot } from "../../services/RuntimePaths.ts"
import { WorkerWorkspaceService } from "../../services/WorkerWorkspaceService.ts"
import { WorkspaceService } from "../workspace/public.ts"

const resolveExtensionAllowedRoots = (assignmentId?: string) =>
  Effect.gen(function*() {
    const ws = yield* WorkspaceService.use((w) => w.getWorkspace)
    const maverickDataRoot = yield* WorkerWorkspaceService.use((w) => w.getMaverickDataRoot())
    const bundledRoot = path.join(resolveAppRoot(), "packages", "extensions")
    if (assignmentId) {
      return [path.join(maverickDataRoot, "creator", assignmentId), path.join(ws.rootPath, "Extensions"), bundledRoot]
    }
    return [ws.rootPath, path.join(maverickDataRoot, "creator"), bundledRoot]
  })

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(extensionListContract, () => ExtensionRegistryService.use((s) => s.list)),
  defineExecutable(extensionInspectContract, ({ input }) => ExtensionRegistryService.use((s) => s.inspect(input.extensionId).pipe(Effect.map((item) => ({ ...item }))))),
  defineExecutable(extensionValidateContract, ({ input, assignment }) =>
      Effect.gen(function*() {
        const allowedRoots = yield* resolveExtensionAllowedRoots(assignment?.assignmentId);
        return yield* ExtensionRegistryService.use((s) =>
          s
            .validatePath({
              path: input.path,
              allowedRoots,
              ...(input.format !== undefined ? { format: input.format } : {})
            })
            .pipe(Effect.map((result) => ({ ...result })))
        );
      })),
  defineExecutable(extensionCandidateCreateContract, ({ input, actor, assignment }) =>
      Effect.gen(function*() {
        const allowedRoots = yield* resolveExtensionAllowedRoots(assignment?.assignmentId);
        return yield* ExtensionLifecycleService.use((s) =>
          s
            .createCandidate({
              actor: requireActor(actor, "extension.candidate.create"),
              path: input.path,
              allowedRoots,
              ...(input.format !== undefined ? { format: input.format } : {})
            })
            .pipe(Effect.map((record) => ({ ...record })))
        );
      })),
  defineExecutable(extensionStageContract, ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        Effect.gen(function*() {
          const acting = requireActor(actor, "extension.stage")
          yield* s.validateCandidate({ actor: acting, stagingId: input.stagingId })
          const staged = yield* s.stageCandidate({ actor: acting, stagingId: input.stagingId })
          return { ...staged }
        })
      )),
  defineExecutable(extensionProposeContract, ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .proposeInstall({ actor: requireActor(actor, "extension.propose"), stagingId: input.stagingId })
          .pipe(Effect.map((result) => ({ staging: { ...result.staging }, approval: { ...result.approval } })))
      )),
  defineExecutable(extensionInstallContract, ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .install({
            actor: requireActor(actor, "extension.install"),
            stagingId: input.stagingId,
            approvalId: input.approvalId,
            ...(input.activate !== undefined ? { activate: input.activate } : {})
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )),
  defineExecutable(extensionDisableContract, ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .disableExtension({ actor: requireActor(actor, "extension.disable"), extensionId: input.extensionId })
          .pipe(Effect.map((record) => ({ ...record })))
      )),
  defineExecutable(extensionEnableContract, ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .enableExtension({ actor: requireActor(actor, "extension.enable"), extensionId: input.extensionId })
          .pipe(Effect.map((record) => ({ ...record })))
      )),
  defineExecutable(extensionRollbackContract, ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .rollbackExtension({
            actor: requireActor(actor, "extension.rollback"),
            extensionId: input.extensionId,
            version: input.version
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )),
  defineExecutable(extensionContributionsContract, () => ExtensionRegistryService.use((s) => s.contributions().pipe(Effect.map((items) => items.map((item) => ({ ...item })))))),
]

