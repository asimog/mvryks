/** Generated capability domain: Extension Platform (Stage 12). */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { EmptyInputSchema, GenericArrayOutputSchema, ExtensionIdInputSchema, GenericRecordOutputSchema, ExtensionValidateInputSchema, ExtensionCandidateInputSchema, ExtensionStagingInputSchema, ExtensionProposeInputSchema, ExtensionInstallInputSchema, ExtensionVersionInputSchema } from "../schemas.ts";
import { ExtensionRegistryService } from "../../services/ExtensionRegistryService.ts";
import * as Effect from "effect/Effect";
import * as path from "node:path";
import { ExtensionLifecycleService } from "../../services/ExtensionLifecycleService.ts";
import { WorkspaceService } from "../../services/WorkspaceService.ts";
import { WorkerWorkspaceService } from "../../services/WorkerWorkspaceService.ts";
import { resolveAppRoot } from "../../services/RuntimePaths.ts";

const resolveExtensionAllowedRoots = (assignmentId?: string) =>
  Effect.gen(function*() {
    const ws = yield* WorkspaceService.use((w) => w.getWorkspace);
    const maverickDataRoot = yield* WorkerWorkspaceService.use((w) => w.getMaverickDataRoot());
    const bundledRoot = path.join(resolveAppRoot(), "packages", "extensions");
    if (assignmentId) {
      return [path.join(maverickDataRoot, "creator", assignmentId), path.join(ws.rootPath, "Extensions"), bundledRoot];
    }
    return [ws.rootPath, path.join(maverickDataRoot, "creator"), bundledRoot];
  });

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Extension Platform (Stage 12)
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "extension.list",
      category: "extension",
      description: "List installed extensions, versions, trust levels, and lifecycle status",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension list",
      desktopChannel: "mvryks:extension:list",
      mcpExposedByDefault: false
    },
    () => ExtensionRegistryService.use((s) => s.list)
  ),
  defineExecutable(
    {
      name: "extension.inspect",
      category: "extension",
      description: "Inspect one installed extension, its versions, and its contributions",
      inputSchema: ExtensionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension inspect",
      mcpExposedByDefault: false
    },
    ({ input }) => ExtensionRegistryService.use((s) => s.inspect(input.extensionId).pipe(Effect.map((item) => ({ ...item }))))
  ),
  defineExecutable(
    {
      name: "extension.validate",
      category: "extension",
      description: "Validate an extension manifest, contributions, and artifact hash from a local path",
      inputSchema: ExtensionValidateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension validate",
      mcpExposedByDefault: false
    },
    ({ input, assignment }) =>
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
      })
  ),
  defineExecutable(
    {
      name: "extension.candidate.create",
      category: "extension",
      description: "Copy an extension source into the creator staging workspace as an install candidate",
      inputSchema: ExtensionCandidateInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension candidate",
      mcpExposedByDefault: false
    },
    ({ input, actor, assignment }) =>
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
      })
  ),
  defineExecutable(
    {
      name: "extension.stage",
      category: "extension",
      description: "Validate and stage an extension candidate in the isolated staging workspace",
      inputSchema: ExtensionStagingInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension stage",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        Effect.gen(function*() {
          const acting = requireActor(actor, "extension.stage")
          yield* s.validateCandidate({ actor: acting, stagingId: input.stagingId })
          const staged = yield* s.stageCandidate({ actor: acting, stagingId: input.stagingId })
          return { ...staged }
        })
      )
  ),
  defineExecutable(
    {
      name: "extension.propose",
      category: "extension",
      description: "Propose installation of a staged extension version for human owner approval",
      inputSchema: ExtensionProposeInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension propose",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .proposeInstall({ actor: requireActor(actor, "extension.propose"), stagingId: input.stagingId })
          .pipe(Effect.map((result) => ({ staging: { ...result.staging }, approval: { ...result.approval } })))
      )
  ),
  defineExecutable(
    {
      name: "extension.install",
      category: "extension",
      description: "Install an approved staged extension version (owner only, hash-bound approval required)",
      inputSchema: ExtensionInstallInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "Unauthorized", "ApprovalRequired", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: true },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension install",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .install({
            actor: requireActor(actor, "extension.install"),
            stagingId: input.stagingId,
            approvalId: input.approvalId,
            ...(input.activate !== undefined ? { activate: input.activate } : {})
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "extension.disable",
      category: "extension",
      description: "Disable an extension, deactivating contributions while preserving contributed data",
      inputSchema: ExtensionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension disable",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .disableExtension({ actor: requireActor(actor, "extension.disable"), extensionId: input.extensionId })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "extension.enable",
      category: "extension",
      description: "Re-enable a disabled extension and restore its contributed fields",
      inputSchema: ExtensionIdInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension enable",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .enableExtension({ actor: requireActor(actor, "extension.enable"), extensionId: input.extensionId })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "extension.rollback",
      category: "extension",
      description: "Roll an extension back to a previously installed version",
      inputSchema: ExtensionVersionInputSchema,
      outputSchema: GenericRecordOutputSchema,
      errorTags: ["NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: true, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks extension rollback",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      ExtensionLifecycleService.use((s) =>
        s
          .rollbackExtension({
            actor: requireActor(actor, "extension.rollback"),
            extensionId: input.extensionId,
            version: input.version
          })
          .pipe(Effect.map((record) => ({ ...record })))
      )
  ),
  defineExecutable(
    {
      name: "extension.contributions",
      category: "extension",
      description: "List active extension contributions grouped by public contract",
      inputSchema: EmptyInputSchema,
      outputSchema: GenericArrayOutputSchema,
      errorTags: ["StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call extension.contributions",
      mcpExposedByDefault: false
    },
    () => ExtensionRegistryService.use((s) => s.contributions().pipe(Effect.map((items) => items.map((item) => ({ ...item })))))
  ),





];
