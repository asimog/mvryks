/** Cross-feature surface for the documents feature. */
export {
  DocumentService,
  contentScopeForDocument,
  normalizeDocumentScope,
  scopeSelectionFor
} from "./service.ts"
export { reanchorLocator, computeLineDiff } from "./anchors.ts"
export type {
  DocumentScopeSelection,
  LegalSourceIngestionAuthorization,
  RegisterLegalSourceDocumentInput,
  ApplyMergeInput,
  ApplyMergeResult,
  BrokerAssignedFileEntry,
  BrokerContext,
  BrokerReadFileResult,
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
export type { ExtractedTextPage } from "./DocumentExtraction.ts"
export type { AnchorReanchorInput, AnchorReanchorResult, DiffHunk, DocumentDiffSummary } from "./anchors.ts"