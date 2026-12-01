/** Generated capability domain: Editor Sessions. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { EditorOpenInputSchema, EditorOpenOutputSchema, EditorSaveInputSchema, EditorTokenInputSchema, EditorCloseOutputSchema, EditorSessionInfoOutputSchema } from "../schemas.ts";
import { EditorSessionService } from "../../services/EditorSessionService.ts";
import { DocumentVersion } from "../../domain/models.ts";
import * as Effect from "effect/Effect";

export const entries: ReadonlyArray<CapabilityEntry> = [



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
      cliAlias: "mvryks call editor.open",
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
      cliAlias: "mvryks call editor.saveBytes",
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
      errorTags: ["Unauthorized", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call editor.close",
      mcpExposedByDefault: false
    },
    ({ input, actor }) =>
      EditorSessionService.use((s) => s.closeSession(input.token, requireActor(actor, "editor.close"))).pipe(
        Effect.as({ closed: true })
      )
  ),
  defineExecutable(
    {
      name: "editor.getInfo",
      category: "editor",
      description: "Get metadata for an active Euro-Office editor session by token",
      inputSchema: EditorTokenInputSchema,
      outputSchema: EditorSessionInfoOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks call editor.getInfo",
      mcpExposedByDefault: false
    },
    ({ input, actor }) => EditorSessionService.use((s) => s.getSessionInfo(input.token, requireActor(actor, "editor.getInfo")))
  ),





];
