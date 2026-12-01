/** Capability handlers owned by the documents feature. */
import * as Effect from "effect/Effect"
import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { ValidationFailed } from "../../domain/errors.ts"
import {
  documentApproveContract,
  documentExportPdfContract,
  documentHistoryContract,
  documentListContract,
  documentRegisterContract,
  documentResolvePathContract,
  documentSaveBytesContract,
  documentSyncContract
} from "./contract.ts"
import { DocumentService } from "./service.ts"

export const entries: ReadonlyArray<CapabilityEntry> = [
  defineExecutable(
    documentRegisterContract,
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
        if (
          typeof raw === "object" &&
          raw !== null &&
          "sourcePath" in raw &&
          (raw as Record<string, unknown>).sourcePath !== undefined
        ) {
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
  defineExecutable(documentListContract, ({ input, actor }) =>
    DocumentService.use((s) => s.listDocuments(requireActor(actor, "document.list"), input.matterId))
  ),
  defineExecutable(documentHistoryContract, ({ input, actor }) =>
    DocumentService.use((s) => s.getDocumentHistory(requireActor(actor, "document.history"), input.documentId))
  ),
  defineExecutable(documentSyncContract, ({ input, actor }) =>
    DocumentService.use((s) => s.syncDocumentFromDisk(requireActor(actor, "document.sync"), input.documentId))
  ),
  defineExecutable(documentResolvePathContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.resolveDocumentAbsolutePath(requireActor(actor, "document.resolvePath"), input.documentId)
    )
  ),
  defineExecutable(documentSaveBytesContract, ({ input, actor, assignment }) =>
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
  defineExecutable(documentApproveContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.approveDocument(requireActor(actor, "document.approve"), {
        documentId: input.documentId,
        expectedSha256: input.expectedSha256,
        ...(input.targetLifecycleState !== undefined ? { targetLifecycleState: input.targetLifecycleState } : {}),
        ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
      })
    )
  ),
  defineExecutable(documentExportPdfContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.exportDocumentPdf(requireActor(actor, "document.exportPdf"), {
        documentId: input.documentId,
        ...(input.targetRelativePath !== undefined ? { targetRelativePath: input.targetRelativePath } : {})
      })
    )
  )
]
