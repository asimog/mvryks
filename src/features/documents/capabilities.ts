/** Capability handlers owned by the documents feature. */
import * as Effect from "effect/Effect"
import { defineExecutable, requireActor } from "../../capabilities/catalogue-core.ts"
import type { CapabilityEntry } from "../../capabilities/catalogue-core.ts"
import { ValidationFailed } from "../../domain/errors.ts"
import {
  documentAnchorCreateContract,
  documentAnchorListContract,
  documentAnchorReplyContract,
  documentAnchorResolveContract,
  documentApplyMergeContract,
  documentApproveContract,
  documentDiffContract,
  documentExportPdfContract,
  documentForkContract,
  documentHistoryContract,
  documentListContract,
  documentListMergesContract,
  documentProposeMergeContract,
  documentRegisterContract,
  documentRejectMergeContract,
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
          ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.legalSourceId !== undefined ? { legalSourceId: input.legalSourceId } : {}),
          relativePath: input.relativePath,
          title: input.title,
          docType: input.docType,
          ...(input.bytesBase64 !== undefined
            ? { bytes: Uint8Array.from(Buffer.from(input.bytesBase64, "base64")) }
            : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.template !== undefined ? { template: input.template } : {}),
          ...(input.artifactRole !== undefined ? { artifactRole: input.artifactRole } : {}),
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
    DocumentService.use((s) =>
      s.listDocuments(requireActor(actor, "document.list"), {
        ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
        ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
        ...(input.legalSourceId !== undefined ? { legalSourceId: input.legalSourceId } : {})
      })
    )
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
  ),
  defineExecutable(documentAnchorCreateContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.createAnchor(requireActor(actor, "document.anchor.create"), {
        documentId: input.documentId,
        locator: input.locator,
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.quote !== undefined ? { quote: input.quote } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.expectedSha256 !== undefined ? { expectedSha256: input.expectedSha256 } : {})
      })
    )
  ),
  defineExecutable(documentAnchorListContract, ({ input, actor }) =>
    DocumentService.use((s) => s.listAnchors(requireActor(actor, "document.anchor.list"), input.documentId))
  ),
  defineExecutable(documentAnchorReplyContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.replyToAnchor(requireActor(actor, "document.anchor.reply"), {
        anchorId: input.anchorId,
        body: input.body
      })
    )
  ),
  defineExecutable(documentAnchorResolveContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.resolveAnchor(requireActor(actor, "document.anchor.resolve"), {
        anchorId: input.anchorId,
        ...(input.resolved !== undefined ? { resolved: input.resolved } : {})
      })
    )
  ),
  defineExecutable(documentDiffContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.diffDocuments(requireActor(actor, "document.diff"), {
        documentId: input.documentId,
        ...(input.baseVersionNo !== undefined ? { baseVersionNo: input.baseVersionNo } : {}),
        ...(input.targetVersionNo !== undefined ? { targetVersionNo: input.targetVersionNo } : {}),
        ...(input.targetDocumentId !== undefined ? { targetDocumentId: input.targetDocumentId } : {})
      })
    )
  ),
  defineExecutable(documentForkContract, ({ input, actor, assignment }) =>
    DocumentService.use((s) =>
      s.forkDocument(requireActor(actor, "document.fork"), {
        documentId: input.documentId,
        relativePath: input.relativePath,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.versionNo !== undefined ? { versionNo: input.versionNo } : {}),
        ...(input.docType !== undefined ? { docType: input.docType } : {}),
        ...(assignment !== undefined ? { assignment } : {})
      })
    )
  ),
  defineExecutable(documentProposeMergeContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.proposeMerge(requireActor(actor, "document.proposeMerge"), {
        sourceDocumentId: input.sourceDocumentId,
        targetDocumentId: input.targetDocumentId,
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.expectedTargetSha256 !== undefined ? { expectedTargetSha256: input.expectedTargetSha256 } : {})
      })
    )
  ),
  defineExecutable(documentApplyMergeContract, ({ input, actor, assignment }) =>
    DocumentService.use((s) =>
      s.applyMerge(requireActor(actor, "document.applyMerge"), {
        mergeId: input.mergeId,
        expectedTargetSha256: input.expectedTargetSha256,
        ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {}),
        ...(assignment !== undefined ? { assignment } : {})
      })
    )
  ),
  defineExecutable(documentListMergesContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.listMerges(requireActor(actor, "document.merge.list"), {
        ...(input.documentId !== undefined ? { documentId: input.documentId } : {}),
        ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
        ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
        ...(input.legalSourceId !== undefined ? { legalSourceId: input.legalSourceId } : {}),
        ...(input.status !== undefined ? { status: input.status } : {})
      })
    )
  ),
  defineExecutable(documentRejectMergeContract, ({ input, actor }) =>
    DocumentService.use((s) =>
      s.rejectMerge(requireActor(actor, "document.merge.reject"), {
        mergeId: input.mergeId,
        ...(input.reason !== undefined ? { reason: input.reason } : {})
      })
    )
  )
]
