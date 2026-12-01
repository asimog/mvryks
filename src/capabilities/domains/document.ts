/** Generated capability domain: Document. */
import { defineExecutable, requireActor } from "../catalogue-core.ts";
import type { CapabilityEntry } from "../catalogue-core.ts";
import { RegisterDocumentInputSchema, DocumentWithVersionsOutputSchema, MatterIdInputSchema, DocumentListOutputSchema, DocumentIdInputSchema, DocumentSaveBytesInputSchema, DocumentApproveInputSchema, DocumentExportPdfInputSchema } from "../schemas.ts";
import { DocumentService } from "../../services/DocumentService.ts";
import { ValidationFailed } from "../../domain/errors.ts";
import { DocumentVersion, Document } from "../../domain/models.ts";
import * as Effect from "effect/Effect";
import { Schema } from "effect";

export const entries: ReadonlyArray<CapabilityEntry> = [



  // -------------------------------------------------------------------------
  // Document
  // -------------------------------------------------------------------------
  defineExecutable(
    {
      name: "document.register",
      category: "document",
      description: "Register, import from bytes, or create a tracked document from content or Euro-Office template",
      inputSchema: RegisterDocumentInputSchema,
      outputSchema: DocumentWithVersionsOutputSchema,
      errorTags: ["Unauthorized", "NotFound", "ValidationFailed", "StorageError"],
      permissions: { actorRequired: true, ownerOnly: false, approvalRequired: false },
      executionType: "sync",
      supportsCancellation: false,
      cliAlias: "mvryks document register",
      desktopChannel: "mvryks:document:register",
      mcpExposedByDefault: true
    },
    ({ input, actor, assignment }) =>
      DocumentService.use((s) =>
        s.registerDocument(requireActor(actor, "document.register"), {
          matterId: input.matterId,
          relativePath: input.relativePath,
          title: input.title,
          docType: input.docType,
          ...(input.bytesBase64 !== undefined
            ? { bytes: Uint8Array.from(Buffer.from(input.bytesBase64, "base64")) }
            : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.template !== undefined ? { template: input.template } : {}),
          ...(input.lifecycleState !== undefined ? { lifecycleState: input.lifecycleState } : {}),
          ...(assignment !== undefined ? { assignment } : {})
        })
      ),
    {
      rawCheck: (raw) => {
        if (typeof raw === "object" && raw !== null && "sourcePath" in raw && (raw as Record<string, unknown>).sourcePath !== undefined) {
          return Effect.fail(
            new ValidationFailed({
              field: "sourcePath",
              reason: "sourcePath has been removed; upload bytesBase64 instead"
            })
          )
        }
        return Effect.void
      }
    }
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
      cliAlias: "mvryks document list",
      desktopChannel: "mvryks:document:list",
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
      cliAlias: "mvryks document history",
      desktopChannel: "mvryks:document:history",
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
      cliAlias: "mvryks document sync",
      desktopChannel: "mvryks:document:sync",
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
      cliAlias: "mvryks document path",
      desktopChannel: "mvryks:document:resolvePath",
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
      cliAlias: "mvryks document save-bytes",
      desktopChannel: "mvryks:document:saveBytes",
      mcpExposedByDefault: true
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
      cliAlias: "mvryks document approve",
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
      cliAlias: "mvryks document export-pdf",
      desktopChannel: "mvryks:document:exportPdf",
      mcpExposedByDefault: true
    },
    ({ input, actor }) =>
      DocumentService.use((s) =>
        s.exportDocumentPdf(requireActor(actor, "document.exportPdf"), {
          documentId: input.documentId,
          ...(input.targetRelativePath !== undefined ? { targetRelativePath: input.targetRelativePath } : {})
        })
      )
  ),





];
