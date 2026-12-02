/** Cross-feature surface for the documents feature. */
export { DocumentService } from "./service.ts"
export { FileBrokerService } from "./FileBrokerService.ts"
export { reanchorLocator, computeLineDiff } from "./anchors.ts"
export type {
  ApplyMergeInput,
  ApplyMergeResult,
  CreateAnchorInput,
  DiffDocumentsInput,
  DocumentDiffResult,
  DocumentWithVersions,
  ForkDocumentInput,
  ListMergesFilter,
  OpenDocumentEditorSessionResult,
  ProposeMergeInput,
  RejectMergeInput
} from "./service.ts"
export type { BrokerAssignedFileEntry, BrokerContext, BrokerReadFileResult } from "./FileBrokerService.ts"
export type { ExtractedTextPage } from "./DocumentExtraction.ts"
export type { AnchorReanchorInput, AnchorReanchorResult, DiffHunk, DocumentDiffSummary } from "./anchors.ts"
