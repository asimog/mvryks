import { randomUUID, createHash } from "node:crypto"
import * as nodePath from "node:path"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Result from "effect/Result"
import * as SqlClient from "effect/sql/SqlClient"
import { isUniqueConstraintError, toStorageError } from "../../domain/storageErrors.ts"
import type { TrustedAssignmentContext } from "../../domain/assignment.ts"
import {
  ApprovalRequired,
  FileConflict,
  NotFound,
  StorageError,
  Unauthorized,
  ValidationFailed
} from "../../domain/errors.ts"
import {
  asAnchorId,
  asAnchorReplyId,
  asApprovalId,
  asDocumentId,
  asDocumentMergeId,
  asDocumentVersionId,
  asMatterId,
  asUserId,
  makeId
} from "../../domain/ids.ts"
import type {
  ActorContext,
  AnchorKind,
  AnchorLocator,
  AnchorStatus,
  Approval,
  ArtifactRole,
  Document,
  DocumentAnchor,
  DocumentAnchorReply,
  DocumentLifecycleState,
  DocumentMerge,
  DocumentMergeStatus,
  DocumentReviewStatus,
  DocumentScopeKind,
  DocumentStatus,
  DocumentVersion,
  Matter
} from "../../domain/models.ts"
import { ApprovalService } from "../../services/ApprovalService.ts"
import { AuditService } from "../../services/AuditService.ts"
import { type ContentScope, requireContentScopeAccess, requireMatterAccess, requireMatterAuthority, requireOwner } from "../../services/Authorization.ts"
import { ConverterService } from "../../services/ConverterService.ts"
import { computeLineDiff, type DiffHunk, reanchorLocator } from "./anchors.ts"
import { type ExtractedTextPage, extractTextFromDocumentBytes } from "./DocumentExtraction.ts"
import { PolicyService } from "../../services/PolicyService.ts"
import { resolveSafeSubpath } from "../../services/WorkerWorkspaceService.ts"
import { WorkspaceService } from "../workspace/public.ts"

export type DocumentTemplateKind = "docx" | "xlsx"

export interface DocumentScopeSelection {
  readonly scopeKind?: DocumentScopeKind
  readonly matterId?: string
  readonly legalSourceId?: string
}

export const SAFE_LEGAL_SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

export const normalizeDocumentScope = (
  actor: ActorContext,
  input: DocumentScopeSelection
): Effect.Effect<ContentScope, ValidationFailed> => {
  const scopeKind = input.scopeKind ?? "matter"
  if (scopeKind === "matter") {
    const matterId = input.matterId?.trim()
    if (!matterId) {
      return Effect.fail(new ValidationFailed({ field: "matterId", reason: "matterId is required for matter scope" }))
    }
    if (input.legalSourceId !== undefined) {
      return Effect.fail(
        new ValidationFailed({ field: "legalSourceId", reason: "legalSourceId is only valid for legal_source scope" })
      )
    }
    return Effect.succeed({ kind: "matter", matterId })
  }
  if (scopeKind === "personal") {
    if (input.matterId !== undefined || input.legalSourceId !== undefined) {
      return Effect.fail(
        new ValidationFailed({ field: "scopeKind", reason: "personal scope does not accept matterId or legalSourceId" })
      )
    }
    return Effect.succeed({ kind: "personal", ownerId: actor.userId })
  }
  if (scopeKind === "firm") {
    if (input.matterId !== undefined || input.legalSourceId !== undefined) {
      return Effect.fail(
        new ValidationFailed({ field: "scopeKind", reason: "firm scope does not accept matterId or legalSourceId" })
      )
    }
    return Effect.succeed({ kind: "firm" })
  }
  const legalSourceId = input.legalSourceId?.trim()
  if (
    !legalSourceId ||
    legalSourceId === "." ||
    legalSourceId === ".." ||
    !SAFE_LEGAL_SOURCE_ID.test(legalSourceId)
  ) {
    return Effect.fail(
      new ValidationFailed({ field: "legalSourceId", reason: "legalSourceId must be a safe single path segment" })
    )
  }
  if (input.matterId !== undefined) {
    return Effect.fail(
      new ValidationFailed({ field: "matterId", reason: "matterId is not valid for legal_source scope" })
    )
  }
  return Effect.succeed({ kind: "legal_source", legalSourceId })
}

export const scopeSelectionFor = (scope: ContentScope): DocumentScopeSelection => {
  if (scope.kind === "matter") return { scopeKind: "matter", matterId: scope.matterId }
  if (scope.kind === "personal") return { scopeKind: "personal" }
  if (scope.kind === "firm") return { scopeKind: "firm" }
  return { scopeKind: "legal_source", legalSourceId: scope.legalSourceId }
}

export const contentScopeForDocument = (document: Document): ContentScope => {
  if (document.scopeKind === "matter") return { kind: "matter", matterId: document.matterId ?? "" }
  if (document.scopeKind === "personal") return { kind: "personal", ownerId: document.scopeOwnerId ?? "" }
  if (document.scopeKind === "firm") return { kind: "firm" }
  return { kind: "legal_source", legalSourceId: document.legalSourceId ?? "" }
}

export interface RegisterDocumentInput extends DocumentScopeSelection {
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly content?: string
  readonly bytes?: Uint8Array
  readonly template?: DocumentTemplateKind
  readonly artifactRole?: ArtifactRole
  readonly lifecycleState?: DocumentLifecycleState
  readonly originKind?: string
  readonly assignment?: TrustedAssignmentContext
  readonly parentDocumentId?: string
  readonly parentVersionNo?: number
}

export type LegalSourceIngestionAuthorization =
  | {
      readonly kind: "owner_or_delegated_human"
      readonly actor: ActorContext
      readonly policyGrantId?: string
    }
  | {
      readonly kind: "trusted_provider_grant"
      readonly actor: ActorContext
      readonly grantId: string
      readonly extensionId: string
      readonly providerId: string
      readonly sourceKind: "statute" | "case_law"
    }

export interface RegisterLegalSourceDocumentInput {
  readonly authorization: LegalSourceIngestionAuthorization
  readonly legalSourceId: string
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly content?: string
  readonly bytes?: Uint8Array
  readonly originKind: string
}

interface ArtifactProjection {
  readonly lifecycle: DocumentLifecycleState
  readonly status: DocumentStatus
  readonly review: DocumentReviewStatus | null
}

const ARTIFACT_PROJECTION: Record<ArtifactRole, ArtifactProjection> = {
  original_evidence: { lifecycle: "original_evidence", status: "draft", review: "draft" },
  working_draft: { lifecycle: "agent_working", status: "draft", review: "draft" },
  proposed_change: { lifecycle: "proposed_change", status: "in_review", review: "in_review" },
  approved_artifact: { lifecycle: "approved_version", status: "approved", review: "approved" },
  filed_final: { lifecycle: "approved_version", status: "approved", review: "approved" },
  legal_source: { lifecycle: "original_evidence", status: "draft", review: null }
}

const ARTIFACT_FOR_LIFECYCLE: Record<DocumentLifecycleState, ArtifactRole> = {
  original_evidence: "original_evidence",
  lawyer_approved: "approved_artifact",
  agent_working: "working_draft",
  proposed_change: "proposed_change",
  approved_version: "approved_artifact"
}

const resolveArtifactRole = (
  scope: ContentScope,
  input: { readonly artifactRole?: ArtifactRole; readonly lifecycleState?: DocumentLifecycleState; readonly docType: string },
  fallback: ArtifactRole = "working_draft"
): Effect.Effect<ArtifactRole, ValidationFailed> => {
  const fromRole = input.artifactRole
  const fromLifecycle = input.lifecycleState !== undefined ? ARTIFACT_FOR_LIFECYCLE[input.lifecycleState] : undefined
  if (fromRole !== undefined && fromLifecycle !== undefined && fromRole !== fromLifecycle) {
    return Effect.fail(
      new ValidationFailed({
        field: "artifactRole",
        reason: `artifactRole "${fromRole}" conflicts with lifecycleState "${input.lifecycleState}"`
      })
    )
  }
  const role =
    fromRole ??
    fromLifecycle ??
    (scope.kind === "legal_source"
      ? "legal_source"
      : input.docType.trim().toLowerCase() === "evidence"
        ? "original_evidence"
        : fallback)
  if (scope.kind === "legal_source" && role !== "legal_source") {
    return Effect.fail(
      new ValidationFailed({ field: "artifactRole", reason: "legal_source scope requires the legal_source artifact role" })
    )
  }
  if (role === "legal_source" && scope.kind !== "legal_source") {
    return Effect.fail(
      new ValidationFailed({ field: "artifactRole", reason: "legal_source artifact role requires legal_source scope" })
    )
  }
  return Effect.succeed(role)
}

const isTerminalArtifactRole = (role: ArtifactRole): boolean =>
  role === "original_evidence" || role === "filed_final" || role === "legal_source"

const sameContentScope = (left: ContentScope, right: ContentScope): boolean => {
  if (left.kind !== right.kind) return false
  if (left.kind === "matter" && right.kind === "matter") return left.matterId === right.matterId
  if (left.kind === "personal" && right.kind === "personal") return left.ownerId === right.ownerId
  if (left.kind === "firm" && right.kind === "firm") return true
  if (left.kind === "legal_source" && right.kind === "legal_source") {
    return left.legalSourceId === right.legalSourceId
  }
  return false
}

export interface ExportDocumentPdfInput {
  readonly documentId: string
  readonly targetRelativePath?: string
}

export interface BrokerContext {
  readonly actor: ActorContext
  readonly assignment?: TrustedAssignmentContext | undefined
}

export interface BrokerReadFileResult {
  readonly document: Document
  readonly version: DocumentVersion
  readonly content: string
  readonly sha256: string
}

export interface BrokerAssignedFileEntry {
  readonly documentId: string
  readonly relativePath: string
  readonly title: string
  readonly docType: string
  readonly status: string
  readonly lifecycleState: string
  readonly ownerAssignmentId: string | null
}

export interface CommitDocumentVersionInput {
  readonly documentId: string
  readonly expectedSha256: string
  readonly newContent?: string
  readonly newBytes?: Uint8Array
  readonly source?: string
  readonly assignment?: TrustedAssignmentContext
  readonly approvalId?: string
}

export interface ApproveDocumentInput {
  readonly documentId: string
  readonly expectedSha256: string
  readonly targetLifecycleState?: "lawyer_approved" | "approved_version"
  readonly approvalId?: string
}

export interface DocumentWithVersions {
  readonly document: Document
  readonly versions: ReadonlyArray<DocumentVersion>
}

export interface DocumentBytesSnapshot {
  readonly document: Document
  readonly latestVersion: DocumentVersion
  readonly absPath: string
  readonly bytes: Uint8Array
}

export interface DocumentExtractedTextSnapshot {
  readonly document: Document
  readonly latestVersion: DocumentVersion
  readonly absPath: string
  readonly sha256: string
  readonly text: string
  readonly format: string
  readonly pages?: ReadonlyArray<ExtractedTextPage>
}

export interface OpenDocumentEditorSessionResult {
  readonly token: string
  readonly document: Document
  readonly latestVersion: DocumentVersion
  readonly absPath: string
  readonly bytes: Uint8Array
  readonly baseSha256: string
  readonly readOnly: boolean
}

export interface CreateAnchorInput {
  readonly documentId: string
  readonly kind?: AnchorKind
  readonly locator: AnchorLocator
  readonly quote?: string
  readonly title?: string
  readonly body?: string
  readonly expectedSha256?: string
}

export interface DiffDocumentsInput {
  readonly documentId: string
  readonly baseVersionNo?: number
  readonly targetVersionNo?: number
  readonly targetDocumentId?: string
}

export interface DocumentDiffResult {
  readonly leftDocumentId: string
  readonly leftVersionNo: number
  readonly leftSha256: string
  readonly rightDocumentId: string
  readonly rightVersionNo: number
  readonly rightSha256: string
  readonly added: number
  readonly removed: number
  readonly unchanged: number
  readonly hunks: ReadonlyArray<DiffHunk>
}

export interface ForkDocumentInput {
  readonly documentId: string
  readonly relativePath: string
  readonly title?: string
  readonly versionNo?: number
  readonly docType?: string
  readonly assignment?: TrustedAssignmentContext
}

export interface ProposeMergeInput {
  readonly sourceDocumentId: string
  readonly targetDocumentId: string
  readonly summary?: string
  readonly expectedTargetSha256?: string
}

export interface ApplyMergeInput {
  readonly mergeId: string
  readonly expectedTargetSha256: string
  readonly approvalId?: string
  readonly assignment?: TrustedAssignmentContext
}

export interface ApplyMergeResult {
  readonly merge: DocumentMerge
  readonly version: DocumentVersion
}

export interface ListMergesFilter extends DocumentScopeSelection {
  readonly documentId?: string
  readonly status?: DocumentMergeStatus
}

export interface RejectMergeInput {
  readonly mergeId: string
  readonly reason?: string
}

interface AnchorRow {
  readonly id: string
  readonly document_id: string
  readonly version_no: number
  readonly version_sha256: string
  readonly origin_version_no: number
  readonly origin_sha256: string
  readonly kind: AnchorKind
  readonly locator_json: string
  readonly quote: string
  readonly status: AnchorStatus
  readonly title: string
  readonly body: string
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

interface AnchorReplyRow {
  readonly id: string
  readonly anchor_id: string
  readonly document_id: string
  readonly body: string
  readonly created_by: string
  readonly created_at: string
}

interface MergeRow {
  readonly id: string
  readonly source_document_id: string
  readonly source_version_no: number
  readonly source_sha256: string
  readonly target_document_id: string
  readonly target_base_version_no: number
  readonly target_base_sha256: string
  readonly merged_version_no: number | null
  readonly merged_sha256: string | null
  readonly summary: string
  readonly status: DocumentMergeStatus
  readonly approval_id: string | null
  readonly proposed_by: string
  readonly decided_by: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapAnchorReply = (row: AnchorReplyRow): DocumentAnchorReply => ({
  id: asAnchorReplyId(row.id),
  anchorId: asAnchorId(row.anchor_id),
  documentId: asDocumentId(row.document_id),
  body: row.body,
  createdBy: asUserId(row.created_by),
  createdAt: row.created_at
})

const mapAnchor = (row: AnchorRow, replies: ReadonlyArray<DocumentAnchorReply> = []): DocumentAnchor => ({
  id: asAnchorId(row.id),
  documentId: asDocumentId(row.document_id),
  versionNo: row.version_no,
  versionSha256: row.version_sha256,
  originVersionNo: row.origin_version_no,
  originSha256: row.origin_sha256,
  kind: row.kind,
  locator: JSON.parse(row.locator_json) as AnchorLocator,
  quote: row.quote,
  status: row.status,
  title: row.title,
  body: row.body,
  createdBy: asUserId(row.created_by),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  replies
})

const mapMerge = (row: MergeRow): DocumentMerge => ({
  id: asDocumentMergeId(row.id),
  sourceDocumentId: asDocumentId(row.source_document_id),
  sourceVersionNo: row.source_version_no,
  sourceSha256: row.source_sha256,
  targetDocumentId: asDocumentId(row.target_document_id),
  targetBaseVersionNo: row.target_base_version_no,
  targetBaseSha256: row.target_base_sha256,
  mergedVersionNo: row.merged_version_no,
  mergedSha256: row.merged_sha256,
  summary: row.summary,
  status: row.status,
  approvalId: row.approval_id === null ? null : asApprovalId(row.approval_id),
  proposedBy: asUserId(row.proposed_by),
  decidedBy: row.decided_by === null ? null : asUserId(row.decided_by),
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const MAX_VERSION_TEXT_BYTES = 512 * 1024

interface DocumentRow {
  readonly id: string
  readonly scope_kind: DocumentScopeKind
  readonly matter_id: string | null
  readonly scope_owner_id: string | null
  readonly legal_source_id: string | null
  readonly relative_path: string
  readonly title: string
  readonly doc_type: string
  readonly artifact_role: ArtifactRole
  readonly review_status: DocumentReviewStatus | null
  readonly status: DocumentStatus
  readonly lifecycle_state: DocumentLifecycleState
  readonly origin_kind: string
  readonly owner_assignment_id: string | null
  readonly owner_worker_id: string | null
  readonly parent_document_id: string | null
  readonly parent_version_no: number | null
  readonly created_by: string
  readonly created_at: string
  readonly updated_at: string
}

interface VersionRow {
  readonly id: string
  readonly document_id: string
  readonly version_no: number
  readonly sha256: string
  readonly byte_size: number
  readonly mtime_ms: number
  readonly source: string
  readonly lifecycle_state: DocumentLifecycleState
  readonly assignment_id: string | null
  readonly worker_id: string | null
  readonly approval_id: string | null
  readonly created_by: string
  readonly created_at: string
}

const mapDoc = (row: DocumentRow): Document => ({
  id: asDocumentId(row.id),
  scopeKind: row.scope_kind,
  matterId: row.matter_id === null ? null : asMatterId(row.matter_id),
  scopeOwnerId: row.scope_owner_id === null ? null : asUserId(row.scope_owner_id),
  legalSourceId: row.legal_source_id,
  relativePath: row.relative_path,
  title: row.title,
  docType: row.doc_type,
  artifactRole: row.artifact_role,
  reviewStatus: row.review_status,
  status: row.status,
  lifecycleState: row.lifecycle_state,
  originKind: row.origin_kind,
  ownerAssignmentId: row.owner_assignment_id,
  ownerWorkerId: row.owner_worker_id,
  parentDocumentId: row.parent_document_id === null ? null : asDocumentId(row.parent_document_id),
  parentVersionNo: row.parent_version_no,
  createdBy: asUserId(row.created_by),
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const mapVersion = (row: VersionRow): DocumentVersion => ({
  id: asDocumentVersionId(row.id),
  documentId: asDocumentId(row.document_id),
  versionNo: row.version_no,
  sha256: row.sha256,
  byteSize: row.byte_size,
  mtimeMs: row.mtime_ms,
  source: row.source,
  lifecycleState: row.lifecycle_state,
  assignmentId: row.assignment_id,
  workerId: row.worker_id,
  approvalId: row.approval_id === null ? null : asApprovalId(row.approval_id),
  createdBy: asUserId(row.created_by),
  createdAt: row.created_at
})

const sha256Hex = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex")
const sha256Text = (text: string): string =>
  createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex")

const isProtectedDocument = (document: Document): boolean =>
  document.artifactRole === "original_evidence" ||
  document.artifactRole === "approved_artifact" ||
  document.artifactRole === "filed_final" ||
  document.artifactRole === "legal_source"

export class DocumentService extends Context.Service<
  DocumentService,
  {
    readonly registerDocument: (
      actor: ActorContext,
      input: RegisterDocumentInput
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly registerLegalSourceDocument: (
      input: RegisterLegalSourceDocumentInput
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly commitNewVersion: (
      actor: ActorContext,
      input: CommitDocumentVersionInput
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | FileConflict | ValidationFailed | StorageError>
    readonly approveDocument: (
      actor: ActorContext,
      input: ApproveDocumentInput
    ) => Effect.Effect<Document, NotFound | Unauthorized | ApprovalRequired | FileConflict | ValidationFailed | StorageError>
    readonly syncDocumentFromDisk: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly listDocuments: (
      actor: ActorContext,
      input: DocumentScopeSelection
    ) => Effect.Effect<ReadonlyArray<Document>, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly getDocumentHistory: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly resolveDocumentAbsolutePath: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<string, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly readDocumentBytes: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<DocumentBytesSnapshot, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly extractDocumentText: (
      actor: ActorContext,
      documentId: string,
      options?: { readonly verifyRecordedHash?: boolean }
    ) => Effect.Effect<DocumentExtractedTextSnapshot, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly exportDocumentPdf: (
      actor: ActorContext,
      input: ExportDocumentPdfInput
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | FileConflict | StorageError>
    readonly openEditorSession: (
      actor: ActorContext,
      input: {
        readonly documentId: string
        readonly readOnly?: boolean
        readonly approvalId?: string
        readonly policyVersion?: string
      }
    ) => Effect.Effect<OpenDocumentEditorSessionResult, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly saveEditorVersion: (
      actor: ActorContext,
      input: {
        readonly documentId: string
        readonly expectedSha256: string
        readonly bytes: Uint8Array
        readonly source?: string
        readonly approvalId?: string
        readonly assignment?: TrustedAssignmentContext
      }
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | FileConflict | ValidationFailed | StorageError>
    readonly createAnchor: (
      actor: ActorContext,
      input: CreateAnchorInput
    ) => Effect.Effect<DocumentAnchor, NotFound | Unauthorized | ValidationFailed | FileConflict | StorageError>
    readonly listAnchors: (
      actor: ActorContext,
      documentId: string
    ) => Effect.Effect<ReadonlyArray<DocumentAnchor>, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly replyToAnchor: (
      actor: ActorContext,
      input: { readonly anchorId: string; readonly body: string }
    ) => Effect.Effect<DocumentAnchorReply, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly resolveAnchor: (
      actor: ActorContext,
      input: { readonly anchorId: string; readonly resolved?: boolean }
    ) => Effect.Effect<DocumentAnchor, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly diffDocuments: (
      actor: ActorContext,
      input: DiffDocumentsInput
    ) => Effect.Effect<DocumentDiffResult, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly forkDocument: (
      actor: ActorContext,
      input: ForkDocumentInput
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly proposeMerge: (
      actor: ActorContext,
      input: ProposeMergeInput
    ) => Effect.Effect<DocumentMerge, NotFound | Unauthorized | ValidationFailed | FileConflict | StorageError>
    readonly applyMerge: (
      actor: ActorContext,
      input: ApplyMergeInput
    ) => Effect.Effect<ApplyMergeResult, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | FileConflict | StorageError>
    readonly listMerges: (
      actor: ActorContext,
      filter?: ListMergesFilter
    ) => Effect.Effect<ReadonlyArray<DocumentMerge>, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly rejectMerge: (
      actor: ActorContext,
      input: RejectMergeInput
    ) => Effect.Effect<DocumentMerge, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly listAssignedFiles: (
      ctx: BrokerContext,
      matterId: string
    ) => Effect.Effect<ReadonlyArray<BrokerAssignedFileEntry>, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly readEvidence: (
      ctx: BrokerContext,
      input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
    ) => Effect.Effect<BrokerReadFileResult, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly readDocument: (
      ctx: BrokerContext,
      input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
    ) => Effect.Effect<BrokerReadFileResult, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly extractText: (
      ctx: BrokerContext,
      input: { readonly matterId: string; readonly documentId: string }
    ) => Effect.Effect<
      {
        readonly documentId: string
        readonly sha256: string
        readonly extractedText: string
        readonly format?: string
        readonly pages?: ReadonlyArray<ExtractedTextPage>
      },
      NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError
    >
    readonly createDraft: (
      ctx: BrokerContext,
      input: {
        readonly matterId: string
        readonly relativePath: string
        readonly title: string
        readonly content: string
      }
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly editOwnDraft: (
      ctx: BrokerContext,
      input: {
        readonly documentId: string
        readonly expectedSha256: string
        readonly content: string
        readonly approvalId?: string
      }
    ) => Effect.Effect<DocumentVersion, NotFound | Unauthorized | ApprovalRequired | FileConflict | ValidationFailed | StorageError>
    readonly proposeDocumentChange: (
      ctx: BrokerContext,
      input: {
        readonly targetDocumentId: string
        readonly proposedContent: string
        readonly summary: string
        readonly relativePath?: string
      }
    ) => Effect.Effect<DocumentWithVersions, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
    readonly submitForApproval: (
      ctx: BrokerContext,
      input: {
        readonly documentId: string
        readonly operation: string
        readonly proposedContent?: string
        readonly targetDocId?: string
        readonly expiresAt?: string
      }
    ) => Effect.Effect<Approval, NotFound | Unauthorized | ApprovalRequired | ValidationFailed | StorageError>
  }
>()("mvryks/DocumentService") {
  static readonly layer: Layer.Layer<
    DocumentService,
    never,
    | SqlClient.SqlClient
    | FileSystem.FileSystem
    | Path.Path
    | AuditService
    | WorkspaceService
    | ConverterService
    | PolicyService
    | ApprovalService
  > = Layer.effect(
    DocumentService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const audit = yield* AuditService
      const workspace = yield* WorkspaceService
      const conv = yield* ConverterService
      const policy = yield* PolicyService
      const approvals = yield* ApprovalService

      const resolveSafePath = (scopeFolder: string, rawRelative: string) =>
        Effect.gen(function*() {
          const trimmed = rawRelative.trim().replaceAll("\\", "/")
          if (!trimmed || path.isAbsolute(trimmed) || trimmed.startsWith("/")) {
            return yield* new ValidationFailed({
              field: "relativePath",
              reason: "Document relativePath must be a non-empty path inside the scope folder"
            })
          }
          const resolvedMatter = path.resolve(scopeFolder)
          const resolvedFile = path.resolve(resolvedMatter, trimmed)
          if (!resolvedFile.startsWith(`${resolvedMatter}${path.sep}`)) {
            return yield* new ValidationFailed({
              field: "relativePath",
              reason: `Path "${rawRelative}" escapes the scope folder`
            })
          }
          const portable = path.relative(resolvedMatter, resolvedFile).replaceAll("\\", "/")
          return { absPath: resolvedFile, relativePath: portable }
        })

      const scopeFromRow = (row: DocumentRow): Effect.Effect<ContentScope, ValidationFailed> => {
        if (row.scope_kind === "matter") {
          return row.matter_id === null
            ? Effect.fail(new ValidationFailed({ field: "scopeKind", reason: "matter document is missing matter_id" }))
            : Effect.succeed({ kind: "matter", matterId: row.matter_id })
        }
        if (row.scope_kind === "personal") {
          return row.scope_owner_id === null
            ? Effect.fail(new ValidationFailed({ field: "scopeKind", reason: "personal document is missing scope_owner_id" }))
            : Effect.succeed({ kind: "personal", ownerId: row.scope_owner_id })
        }
        if (row.scope_kind === "firm") {
          return Effect.succeed({ kind: "firm" })
        }
        return row.legal_source_id === null
          ? Effect.fail(new ValidationFailed({ field: "scopeKind", reason: "legal-source document is missing legal_source_id" }))
          : Effect.succeed({ kind: "legal_source", legalSourceId: row.legal_source_id })
      }

      const scopeRootPath = (workspaceRoot: string, scope: ContentScope, matter: Matter | null): string => {
        if (scope.kind === "matter") {
          return path.join(workspaceRoot, "Matters", matter === null ? "" : matter.slug)
        }
        if (scope.kind === "personal") {
          return path.join(workspaceRoot, "Libraries", "personal", scope.ownerId)
        }
        if (scope.kind === "firm") {
          return path.join(workspaceRoot, "Libraries", "firm")
        }
        return path.join(workspaceRoot, "LegalSources", scope.legalSourceId)
      }

      const mergeSnapshotPath = (workspaceRoot: string, mergeId: string) =>
        Effect.gen(function*() {
          const mergesDir = path.resolve(workspaceRoot, ".mvryks", "merges")
          const snapshotPath = path.resolve(mergesDir, `${mergeId}.bin`)
          if (!snapshotPath.startsWith(`${mergesDir}${path.sep}`)) {
            return yield* new ValidationFailed({
              field: "mergeId",
              reason: "Invalid merge id"
            })
          }
          return { mergesDir, snapshotPath }
        })

      const statAndHash = (absPath: string) =>
        Effect.gen(function*() {
          const exists = yield* fs.exists(absPath).pipe(Effect.mapError(toStorageError("DocumentService.exists")))
          if (!exists) {
            return yield* new NotFound({ entity: "DocumentFile", id: absPath })
          }
          const bytes = yield* fs.readFile(absPath).pipe(Effect.mapError(toStorageError("DocumentService.readFile")))
          const info = yield* fs.stat(absPath).pipe(Effect.mapError(toStorageError("DocumentService.stat")))
          const mtimeMs = info.mtime._tag === "Some" ? Math.floor(info.mtime.value.getTime()) : Date.now()
          return {
            sha256: sha256Hex(bytes),
            byteSize: bytes.byteLength,
            mtimeMs
          }
        })

      const findDocAndLatest = (
        actor: ActorContext,
        documentId: string,
        action: string,
        mode: "read" | "write" = "read"
      ) =>
        Effect.gen(function*() {
          const docRows = yield* sql<DocumentRow>`
            SELECT id, scope_kind, matter_id, scope_owner_id, legal_source_id, relative_path, title, doc_type,
                   artifact_role, review_status, status, lifecycle_state, origin_kind,
                   owner_assignment_id, owner_worker_id, parent_document_id, parent_version_no,
                   created_by, created_at, updated_at
            FROM documents WHERE id = ${documentId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("DocumentService.findDoc")))
          const docRow = docRows[0]
          if (!docRow) {
            return yield* new NotFound({ entity: "Document", id: documentId })
          }
          const scope = yield* scopeFromRow(docRow)
          const matter = yield* requireContentScopeAccess(sql, actor, scope, mode, action)
          const versionRows = yield* sql<VersionRow>`
            SELECT id, document_id, version_no, sha256, byte_size, mtime_ms, source,
                   lifecycle_state, assignment_id, worker_id, approval_id, created_by, created_at
            FROM document_versions
            WHERE document_id = ${docRow.id}
            ORDER BY version_no DESC
          `.pipe(Effect.mapError(toStorageError("DocumentService.findVersions")))
          const ws = yield* workspace.getWorkspace
          const absPath = path.resolve(scopeRootPath(ws.rootPath, scope, matter), docRow.relative_path)
          return { docRow, versionRows, absPath, scope, matter }
        })

      const tryExtractTextFromFile = (relativePath: string, absPath: string) =>
        Effect.gen(function*() {
          const exists = yield* fs.exists(absPath).pipe(Effect.orElseSucceed(() => false))
          if (!exists) return null as string | null
          const bytesRes = yield* Effect.result(fs.readFile(absPath))
          if (Result.isFailure(bytesRes)) return null as string | null
          const extRes = yield* Effect.result(
            extractTextFromDocumentBytes({
              relativePath,
              bytes: bytesRes.success,
              convertLegacyToOoxml: (targetExt) => conv.convertToOoxmlBytes(absPath, targetExt)
            })
          )
          if (Result.isFailure(extRes)) return null as string | null
          const text = extRes.success.text
          return text.length > MAX_VERSION_TEXT_BYTES ? text.slice(0, MAX_VERSION_TEXT_BYTES) : text
        })

      const persistVersionText = (documentId: string, versionNo: number, sha256: string, text: string | null, now: string) =>
        text === null
          ? Effect.void
          : sql`
              INSERT INTO document_version_texts (document_id, version_no, sha256, extracted_text, created_at)
              VALUES (${documentId}, ${versionNo}, ${sha256}, ${text}, ${now})
              ON CONFLICT(document_id, version_no) DO UPDATE SET
                sha256 = excluded.sha256,
                extracted_text = excluded.extracted_text
            `

      const reanchorAnchorsInTx = (
        documentId: string,
        oldText: string | null,
        newText: string | null,
        nextVersionNo: number,
        nextSha256: string,
        now: string
      ) =>
        Effect.gen(function*() {
          const rows = yield* sql<AnchorRow>`
            SELECT id, document_id, version_no, version_sha256, origin_version_no, origin_sha256,
                   kind, locator_json, quote, status, title, body, created_by, created_at, updated_at
            FROM document_anchors
            WHERE document_id = ${documentId}
          `
          for (const row of rows) {
            const locator = JSON.parse(row.locator_json) as AnchorLocator
            const updated = reanchorLocator(
              {
                status: row.status,
                kind: row.kind,
                locator,
                quote: row.quote,
                versionNo: row.version_no,
                versionSha256: row.version_sha256
              },
              oldText,
              newText,
              nextVersionNo,
              nextSha256
            )
            yield* sql`
              UPDATE document_anchors
              SET version_no = ${updated.versionNo},
                  version_sha256 = ${updated.versionSha256},
                  locator_json = ${JSON.stringify(updated.locator)},
                  quote = ${updated.quote},
                  status = ${updated.status},
                  updated_at = ${now}
              WHERE id = ${row.id}
            `
          }
        })

      const persistNewDocument = (input: {
        readonly actor: ActorContext
        readonly scope: ContentScope
        readonly matter: Matter | null
        readonly title: string
        readonly docType: string
        readonly relativePath: string
        readonly artifactRole: ArtifactRole
        readonly content?: string
        readonly bytes?: Uint8Array
        readonly sourceOverride?: string
        readonly originKind: string
        readonly assignment?: TrustedAssignmentContext
        readonly parentDocumentId?: string
        readonly parentVersionNo?: number
        readonly auditAction: "document.registered" | "document.legal_source_registered"
        readonly extraProvenance?: Record<string, unknown>
        readonly forkCopy?: {
          readonly sourceDocumentId: string
          readonly sourceVersionNo: number
          readonly anchors: ReadonlyArray<DocumentAnchor>
        }
      }) =>
        Effect.gen(function*() {
          const projection = ARTIFACT_PROJECTION[input.artifactRole]
          const scopeOwnerId = input.scope.kind === "personal" ? input.scope.ownerId : null
          const ws = yield* workspace.getWorkspace
          const scopeRoot = scopeRootPath(ws.rootPath, input.scope, input.matter)
          const { absPath, relativePath } = yield* resolveSafePath(scopeRoot, input.relativePath)

          yield* fs
            .makeDirectory(path.dirname(absPath), { recursive: true })
            .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.mkdir")))

          const existedBefore = yield* fs.exists(absPath).pipe(Effect.orElseSucceed(() => true))
          let wroteDiskFile = false
          if (input.bytes !== undefined) {
            yield* fs
              .writeFile(absPath, input.bytes)
              .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.writeBytes")))
            wroteDiskFile = !existedBefore
          } else if (input.content !== undefined) {
            yield* fs
              .writeFileString(absPath, input.content)
              .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.writeContent")))
            wroteDiskFile = !existedBefore
          }

          const meta = yield* statAndHash(absPath)
          const initialText = yield* tryExtractTextFromFile(relativePath, absPath)
          const docId = makeId("doc")
          const verId = makeId("dvr")
          const now = new Date().toISOString()
          const source = input.forkCopy
            ? "fork"
            : input.sourceOverride !== undefined
              ? input.sourceOverride
              : input.bytes !== undefined
                ? "import"
                : input.content !== undefined
                  ? "created"
                  : "registered"
          const lifecycleState = projection.lifecycle
          const initialStatus = projection.status
          const reviewStatus = projection.review
          const ownerAssignmentId = input.assignment?.assignmentId ?? null
          const ownerWorkerId = input.assignment?.workerId ?? null
          const parentDocumentId = input.parentDocumentId ?? null
          const parentVersionNo = input.parentVersionNo ?? null
          const documentMatterId = input.matter === null ? null : input.matter.id
          const provenancePayload = {
            originKind: input.originKind,
            ...input.extraProvenance
          }

          yield* sql
            .withTransaction(
              Effect.gen(function*() {
                yield* sql`
                  INSERT INTO documents (
                    id, scope_kind, matter_id, scope_owner_id, legal_source_id, relative_path, title, doc_type,
                    artifact_role, review_status, status, lifecycle_state, origin_kind, owner_assignment_id,
                    owner_worker_id, parent_document_id, parent_version_no, created_by, created_at, updated_at
                  ) VALUES (
                    ${docId}, ${input.scope.kind}, ${documentMatterId}, ${scopeOwnerId},
                    ${input.scope.kind === "legal_source" ? input.scope.legalSourceId : null},
                    ${relativePath}, ${input.title}, ${input.docType}, ${input.artifactRole}, ${reviewStatus}, ${initialStatus},
                    ${lifecycleState}, ${input.originKind}, ${ownerAssignmentId}, ${ownerWorkerId},
                    ${parentDocumentId}, ${parentVersionNo}, ${input.actor.userId}, ${now}, ${now}
                  )
                `
                yield* sql`
                  INSERT INTO document_versions (
                    id, document_id, version_no, sha256, byte_size, mtime_ms, source,
                    lifecycle_state, assignment_id, worker_id, approval_id, provenance_json, created_by, created_at
                  ) VALUES (
                    ${verId}, ${docId}, 1, ${meta.sha256}, ${meta.byteSize}, ${meta.mtimeMs}, ${source},
                    ${lifecycleState}, ${ownerAssignmentId}, ${ownerWorkerId}, ${null}, ${JSON.stringify(provenancePayload)}, ${input.actor.userId}, ${now}
                  )
                `
                yield* persistVersionText(docId, 1, meta.sha256, initialText, now)
                yield* audit.append({
                  actorUserId: input.actor.userId,
                  performerKind: input.actor.performerKind,
                  matterId: documentMatterId,
                  action: input.auditAction,
                  subjectKind: "Document",
                  subjectId: docId,
                  correlationId: input.assignment?.correlationId ?? null,
                  assignmentId: ownerAssignmentId,
                  workerId: ownerWorkerId,
                  detail: {
                    scopeKind: input.scope.kind,
                    artifactRole: input.artifactRole,
                    reviewStatus,
                    relativePath,
                    sha256: meta.sha256,
                    versionNo: 1,
                    lifecycleState,
                    ...input.extraProvenance
                  }
                })

                if (input.forkCopy) {
                  let copiedAnchors = 0
                  let copiedReplies = 0
                  for (const anchor of input.forkCopy.anchors) {
                    if (anchor.status === "detached") continue
                    const nextAnchorId = makeId("anc")
                    copiedAnchors += 1
                    yield* sql`
                      INSERT INTO document_anchors (
                        id, document_id, version_no, version_sha256, origin_version_no, origin_sha256,
                        kind, locator_json, quote, status, title, body, created_by, created_at, updated_at
                      ) VALUES (
                        ${nextAnchorId}, ${docId}, 1, ${meta.sha256},
                        ${anchor.originVersionNo}, ${anchor.originSha256},
                        ${anchor.kind}, ${JSON.stringify(anchor.locator)}, ${anchor.quote}, ${anchor.status},
                        ${anchor.title}, ${anchor.body}, ${anchor.createdBy}, ${now}, ${now}
                      )
                    `
                    for (const reply of anchor.replies ?? []) {
                      copiedReplies += 1
                      yield* sql`
                        INSERT INTO document_anchor_replies (
                          id, anchor_id, document_id, body, created_by, created_at
                        ) VALUES (
                          ${makeId("anr")}, ${nextAnchorId}, ${docId}, ${reply.body}, ${reply.createdBy}, ${reply.createdAt}
                        )
                      `
                    }
                  }
                  yield* audit.append({
                    actorUserId: input.actor.userId,
                    performerKind: input.actor.performerKind,
                    matterId: documentMatterId,
                    action: "document.forked",
                    subjectKind: "Document",
                    subjectId: docId,
                    correlationId: input.assignment?.correlationId ?? null,
                    assignmentId: ownerAssignmentId,
                    workerId: ownerWorkerId,
                    detail: {
                      parentDocumentId: input.forkCopy.sourceDocumentId,
                      parentVersionNo: input.forkCopy.sourceVersionNo,
                      copiedAnchors,
                      copiedReplies
                    }
                  })
                }
              })
            )
            .pipe(
              Effect.tapError(() =>
                wroteDiskFile ? Effect.ignore(fs.remove(absPath)) : Effect.void
              ),
              Effect.mapError((err) => {
                if (err instanceof StorageError) return err
                if (isUniqueConstraintError(err)) {
                  const scopeLabel =
                    input.scope.kind === "matter"
                      ? `Matter "${input.matter === null ? "" : input.matter.slug}"`
                      : input.scope.kind === "personal"
                        ? "the personal library"
                        : input.scope.kind === "firm"
                          ? "the firm library"
                          : `legal source "${input.scope.legalSourceId}"`
                  return new ValidationFailed({
                    field: "relativePath",
                    reason: `Document "${relativePath}" is already registered in ${scopeLabel}`
                  })
                }
                return toStorageError("DocumentService.registerDocument.tx")(err)
              })
            )

          const doc: Document = {
            id: asDocumentId(docId),
            scopeKind: input.scope.kind,
            matterId: documentMatterId === null ? null : asMatterId(documentMatterId),
            scopeOwnerId: input.scope.kind === "personal" ? asUserId(input.scope.ownerId) : null,
            legalSourceId: input.scope.kind === "legal_source" ? input.scope.legalSourceId : null,
            relativePath,
            title: input.title,
            docType: input.docType,
            artifactRole: input.artifactRole,
            reviewStatus,
            status: initialStatus,
            lifecycleState,
            originKind: input.originKind,
            ownerAssignmentId,
            ownerWorkerId,
            parentDocumentId: parentDocumentId === null ? null : asDocumentId(parentDocumentId),
            parentVersionNo,
            createdBy: input.actor.userId,
            createdAt: now,
            updatedAt: now
          }
          const version: DocumentVersion = {
            id: asDocumentVersionId(verId),
            documentId: doc.id,
            versionNo: 1,
            sha256: meta.sha256,
            byteSize: meta.byteSize,
            mtimeMs: meta.mtimeMs,
            source,
            lifecycleState,
            assignmentId: ownerAssignmentId,
            workerId: ownerWorkerId,
            approvalId: null,
            createdBy: input.actor.userId,
            createdAt: now
          }
          return { document: doc, versions: [version] }
        })

      const registerDocumentInternal = (
        actor: ActorContext,
        input: RegisterDocumentInput,
        forkCopy?: {
          readonly sourceDocumentId: string
          readonly sourceVersionNo: number
          readonly anchors: ReadonlyArray<DocumentAnchor>
        }
      ) =>
        Effect.gen(function*() {
          const scope = yield* normalizeDocumentScope(actor, input)
          const matter = yield* requireContentScopeAccess(sql, actor, scope, "write", "document.register")
          const title = input.title.trim()
          const docType = input.docType.trim()
          if (!title) {
            return yield* new ValidationFailed({ field: "title", reason: "Document title is required" })
          }
          if (!docType) {
            return yield* new ValidationFailed({ field: "docType", reason: "Document type is required" })
          }
          const artifactRole = yield* resolveArtifactRole(scope, { ...input, docType })
          const projection = ARTIFACT_PROJECTION[artifactRole]
          const scopeOwnerId = scope.kind === "personal" ? scope.ownerId : null
          yield* policy.enforce({
            assignment: input.assignment,
            actor,
            capability: "document.register",
            action: "document.register",
            resource: {
              kind: "Document",
              matterId: matter === null ? null : matter.id,
              scopeKind: scope.kind,
              scopeOwnerId,
              relativePath: input.relativePath,
              docState: projection.lifecycle,
              docStatus: projection.status
            }
          })
          let resolvedBytes = input.bytes
          let sourceOverride: string | undefined
          if (resolvedBytes === undefined && input.content === undefined && input.template !== undefined) {
            const eoRoot = yield* conv.getEuroOfficeRoot
            const templateRoot = path.resolve(eoRoot, "converter", "empty", "en-US")
            const templateFile = path.resolve(templateRoot, `new.${input.template}`)
            if (!templateFile.startsWith(`${templateRoot}${path.sep}`)) {
              return yield* new ValidationFailed({
                field: "template",
                reason: `Invalid document template "${input.template}"`
              })
            }
            const exists = yield* fs
              .exists(templateFile)
              .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.templateExists")))
            if (!exists) {
              return yield* new NotFound({ entity: "DocumentTemplate", id: input.template })
            }
            resolvedBytes = yield* fs
              .readFile(templateFile)
              .pipe(Effect.mapError(toStorageError("DocumentService.registerDocument.readTemplate")))
            sourceOverride = "template"
          }
          return yield* persistNewDocument({
            actor,
            scope,
            matter,
            title,
            docType,
            relativePath: input.relativePath,
            artifactRole,
            ...(input.content !== undefined ? { content: input.content } : {}),
            ...(resolvedBytes !== undefined ? { bytes: resolvedBytes } : {}),
            ...(sourceOverride !== undefined ? { sourceOverride } : {}),
            originKind: input.originKind?.trim() || (input.assignment ? "agent" : actor.performerKind),
            ...(input.assignment !== undefined ? { assignment: input.assignment } : {}),
            ...(input.parentDocumentId !== undefined ? { parentDocumentId: input.parentDocumentId } : {}),
            ...(input.parentVersionNo !== undefined ? { parentVersionNo: input.parentVersionNo } : {}),
            auditAction: "document.registered",
            ...(forkCopy !== undefined ? { forkCopy } : {})
          })
        })

      const registerLegalSourceDocument = Effect.fn("DocumentService.registerLegalSourceDocument")(function*(
        input: RegisterLegalSourceDocumentInput
      ) {
        const auth = input.authorization
        const actor = auth.actor
        if (auth.kind === "owner_or_delegated_human") {
          if (actor.performerKind !== "human") {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "document.registerLegalSource",
              reason: "Human actor required for manual or delegated legal-source registration"
            })
          }
          if (actor.role !== "owner" && !auth.policyGrantId?.trim()) {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "document.registerLegalSource",
              reason: "Delegated staff legal-source registration requires an explicit policyGrantId"
            })
          }
        } else {
          if (actor.performerKind === "agent") {
            return yield* new Unauthorized({
              actorId: actor.userId,
              action: "document.registerLegalSource",
              reason: "Agent principals cannot bypass trusted provider grant registration"
            })
          }
          if (!auth.grantId.trim() || !auth.extensionId.trim() || !auth.providerId.trim()) {
            return yield* new ValidationFailed({
              field: "authorization",
              reason: "Trusted provider legal-source registration requires grantId, extensionId, and providerId"
            })
          }
        }
        const title = input.title.trim()
        const docType = input.docType.trim()
        const originKind = input.originKind.trim()
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Document title is required" })
        }
        if (!docType) {
          return yield* new ValidationFailed({ field: "docType", reason: "Document type is required" })
        }
        if (!originKind) {
          return yield* new ValidationFailed({ field: "originKind", reason: "Document originKind is required" })
        }
        if (input.bytes === undefined && input.content === undefined) {
          return yield* new ValidationFailed({
            field: "content",
            reason: "Legal-source document registration requires bytes or content"
          })
        }
        const scope = yield* normalizeDocumentScope(actor, {
          scopeKind: "legal_source",
          legalSourceId: input.legalSourceId
        })
        const extraProvenance =
          auth.kind === "owner_or_delegated_human"
            ? {
                ingestionMode: "owner_or_delegated_human",
                ...(auth.policyGrantId ? { policyGrantId: auth.policyGrantId } : {})
              }
            : {
                ingestionMode: "trusted_provider_grant",
                grantId: auth.grantId,
                extensionId: auth.extensionId,
                providerId: auth.providerId,
                sourceKind: auth.sourceKind
              }
        return yield* persistNewDocument({
          actor,
          scope,
          matter: null,
          title,
          docType,
          relativePath: input.relativePath,
          artifactRole: "legal_source",
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.bytes !== undefined ? { bytes: input.bytes } : {}),
          originKind,
          auditAction: "document.legal_source_registered",
          extraProvenance
        })
      })

      const registerDocument = Effect.fn("DocumentService.registerDocument")(function*(
        actor: ActorContext,
        input: RegisterDocumentInput
      ) {
        return yield* registerDocumentInternal(actor, input)
      })

      const commitNewVersion = Effect.fn("DocumentService.commitNewVersion")(function*(
        actor: ActorContext,
        input: CommitDocumentVersionInput
      ) {
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(
          actor,
          input.documentId,
          "document.commitVersion",
          "write"
        )
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }
        if (isTerminalArtifactRole(docRow.artifact_role)) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.commitVersion",
            reason: `Artifact role "${docRow.artifact_role}" is terminal; fork the document to create a working copy`
          })
        }

        const diskBefore = yield* statAndHash(absPath)
        if (diskBefore.sha256 !== input.expectedSha256) {
          return yield* new FileConflict({
            documentId: docRow.id,
            relativePath: docRow.relative_path,
            expectedSha256: input.expectedSha256,
            actualSha256: diskBefore.sha256
          })
        }

        const proposedBytes =
          input.newBytes !== undefined
            ? input.newBytes
            : input.newContent !== undefined
              ? new TextEncoder().encode(input.newContent)
              : null
        const targetContentHash = proposedBytes ? sha256Hex(proposedBytes) : diskBefore.sha256

        yield* policy.enforce(
          {
            assignment: input.assignment,
            actor,
            capability: "document.commitVersion",
            action:
              docRow.lifecycle_state === "lawyer_approved" || docRow.lifecycle_state === "approved_version"
                ? "document.modify_approved"
                : "document.commitVersion",
            resource: {
              kind: "Document",
              id: docRow.id,
              matterId: docRow.matter_id,
              scopeKind: docRow.scope_kind,
              scopeOwnerId: docRow.scope_owner_id,
              relativePath: docRow.relative_path,
              docState: docRow.lifecycle_state,
              docStatus: docRow.status
            },
            ownership: {
              createdBy: docRow.created_by,
              ownerAssignmentId: docRow.owner_assignment_id
            }
          },
          {
            targetDocId: docRow.id,
            targetVersion: latest.version_no,
            contentHash: targetContentHash,
            ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
          }
        )

        const hasWrite = input.newBytes !== undefined || input.newContent !== undefined
        const oldText = hasWrite ? yield* tryExtractTextFromFile(docRow.relative_path, absPath) : null

        if (input.newBytes !== undefined) {
          yield* fs
            .writeFile(absPath, input.newBytes)
            .pipe(Effect.mapError(toStorageError("DocumentService.commitNewVersion.writeBytes")))
        } else if (input.newContent !== undefined) {
          yield* fs
            .writeFileString(absPath, input.newContent)
            .pipe(Effect.mapError(toStorageError("DocumentService.commitNewVersion.write")))
        }

        const diskAfter = hasWrite ? yield* statAndHash(absPath) : diskBefore
        if (diskAfter.sha256 === latest.sha256) {
          return mapVersion(latest)
        }
        const newText = yield* tryExtractTextFromFile(docRow.relative_path, absPath)

        const nextNo = latest.version_no + 1
        const verId = makeId("dvr")
        const now = new Date().toISOString()
        const source = input.source?.trim() || "commit"
        const reopenedFromApproved = docRow.status === "approved"
        const nextArtifactRole: ArtifactRole = input.approvalId
          ? "approved_artifact"
          : reopenedFromApproved
            ? "working_draft"
            : docRow.artifact_role
        const nextProjection = ARTIFACT_PROJECTION[nextArtifactRole]
        const nextStatus: DocumentStatus = nextProjection.status
        const nextReviewStatus: DocumentReviewStatus | null = nextProjection.review
        const nextLifecycle: DocumentLifecycleState = nextProjection.lifecycle
        const assignmentId = input.assignment?.assignmentId ?? null
        const workerId = input.assignment?.workerId ?? null
        const approvalId = input.approvalId ?? null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_versions (
                  id, document_id, version_no, sha256, byte_size, mtime_ms, source,
                  lifecycle_state, assignment_id, worker_id, approval_id, provenance_json, created_by, created_at
                )
                VALUES (
                  ${verId}, ${docRow.id}, ${nextNo}, ${diskAfter.sha256}, ${diskAfter.byteSize}, ${diskAfter.mtimeMs}, ${source},
                  ${nextLifecycle}, ${assignmentId}, ${workerId}, ${approvalId}, ${JSON.stringify({ previousVersionNo: latest.version_no })}, ${actor.userId}, ${now}
                )
              `
              yield* sql`
                UPDATE documents
                SET status = ${nextStatus}, lifecycle_state = ${nextLifecycle},
                    artifact_role = ${nextArtifactRole}, review_status = ${nextReviewStatus}, updated_at = ${now}
                WHERE id = ${docRow.id}
              `
              yield* persistVersionText(docRow.id, nextNo, diskAfter.sha256, newText, now)
              yield* reanchorAnchorsInTx(docRow.id, oldText, newText, nextNo, diskAfter.sha256, now)
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: reopenedFromApproved ? "document.reopened_from_approved" : "document.version_committed",
                subjectKind: "Document",
                subjectId: docRow.id,
                correlationId: input.assignment?.correlationId ?? null,
                assignmentId,
                workerId,
                detail: {
                  versionNo: nextNo,
                  sha256: diskAfter.sha256,
                  source,
                  previousStatus: docRow.status,
                  nextStatus,
                  previousLifecycleState: docRow.lifecycle_state,
                  nextLifecycleState: nextLifecycle,
                  nextArtifactRole,
                  nextReviewStatus,
                  approvalId
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.commitNewVersion.tx")(err)
            )
          )

        return {
          id: asDocumentVersionId(verId),
          documentId: asDocumentId(docRow.id),
          versionNo: nextNo,
          sha256: diskAfter.sha256,
          byteSize: diskAfter.byteSize,
          mtimeMs: diskAfter.mtimeMs,
          source,
          lifecycleState: nextLifecycle,
          assignmentId,
          workerId,
          approvalId: approvalId === null ? null : asApprovalId(approvalId),
          createdBy: actor.userId,
          createdAt: now
        }
      })

      const approveDocument = Effect.fn("DocumentService.approveDocument")(function*(
        actor: ActorContext,
        input: ApproveDocumentInput
      ) {
        if (actor.performerKind !== "human") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.approve",
            reason: "Only a human authority may approve a document"
          })
        }
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(
          actor,
          input.documentId,
          "document.approve",
          "write"
        )
        if (docRow.matter_id) {
          yield* requireMatterAuthority(sql, actor, docRow.matter_id, "document.approve")
        } else {
          yield* requireOwner(actor, "document.approve")
        }
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }
        if (isTerminalArtifactRole(docRow.artifact_role)) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.approve",
            reason: `Artifact role "${docRow.artifact_role}" cannot be approved`
          })
        }
        const disk = yield* statAndHash(absPath)
        if (disk.sha256 !== input.expectedSha256) {
          return yield* new FileConflict({
            documentId: docRow.id,
            relativePath: docRow.relative_path,
            expectedSha256: input.expectedSha256,
            actualSha256: disk.sha256
          })
        }
        if (input.approvalId) {
          yield* approvals.verifyAndConsume({
            approvalId: input.approvalId,
            actorId: actor.userId,
            matterId: docRow.matter_id ?? null,
            resource: "Document",
            operation: "document.approve",
            targetDocId: docRow.id,
            targetVersion: latest.version_no,
            contentHash: disk.sha256,
            policyVersion: "v1"
          })
        }
        const nextLifecycle: DocumentLifecycleState = input.targetLifecycleState ?? "lawyer_approved"
        const now = new Date().toISOString()
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE documents
                SET status = 'approved', lifecycle_state = ${nextLifecycle},
                    artifact_role = 'approved_artifact', review_status = 'approved', updated_at = ${now}
                WHERE id = ${docRow.id}
              `
              yield* sql`
                UPDATE document_versions
                SET lifecycle_state = ${nextLifecycle}, approval_id = ${input.approvalId ?? null}
                WHERE id = ${latest.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: "document.approved",
                subjectKind: "Document",
                subjectId: docRow.id,
                detail: {
                  versionNo: latest.version_no,
                  sha256: disk.sha256,
                  lifecycleState: nextLifecycle,
                  approvalId: input.approvalId ?? null
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.approveDocument.tx")(err)
            )
          )
        return mapDoc({
          ...docRow,
          artifact_role: "approved_artifact",
          review_status: "approved",
          status: "approved",
          lifecycle_state: nextLifecycle,
          updated_at: now
        })
      })

      const syncDocumentFromDisk = Effect.fn("DocumentService.syncDocumentFromDisk")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(actor, documentId, "document.sync", "write")
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: documentId })
        }
        if (isTerminalArtifactRole(docRow.artifact_role)) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.sync",
            reason: `Artifact role "${docRow.artifact_role}" is terminal`
          })
        }

        yield* policy.enforce({
          actor,
          capability: "document.sync",
          action: "document.sync",
          resource: {
            kind: "Document",
            id: docRow.id,
            matterId: docRow.matter_id,
            scopeKind: docRow.scope_kind,
            scopeOwnerId: docRow.scope_owner_id,
            relativePath: docRow.relative_path,
            docState: docRow.lifecycle_state,
            docStatus: docRow.status
          }
        })

        const disk = yield* statAndHash(absPath)
        if (disk.sha256 === latest.sha256) {
          return mapVersion(latest)
        }

        const prevTextRows = yield* sql<{ readonly extracted_text: string }>`
          SELECT extracted_text FROM document_version_texts
          WHERE document_id = ${docRow.id} AND version_no = ${latest.version_no} LIMIT 1
        `.pipe(Effect.orElseSucceed(() => []))
        const oldText = prevTextRows[0]?.extracted_text ?? null
        const newText = yield* tryExtractTextFromFile(docRow.relative_path, absPath)

        const nextNo = latest.version_no + 1
        const verId = makeId("dvr")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_versions (id, document_id, version_no, sha256, byte_size, mtime_ms, source, created_by, created_at)
                VALUES (${verId}, ${docRow.id}, ${nextNo}, ${disk.sha256}, ${disk.byteSize}, ${disk.mtimeMs}, 'disk_sync', ${actor.userId}, ${now})
              `
              yield* sql`UPDATE documents SET updated_at = ${now} WHERE id = ${docRow.id}`
              yield* persistVersionText(docRow.id, nextNo, disk.sha256, newText, now)
              yield* reanchorAnchorsInTx(docRow.id, oldText, newText, nextNo, disk.sha256, now)
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: "document.synced_from_disk",
                subjectKind: "Document",
                subjectId: docRow.id,
                detail: { versionNo: nextNo, sha256: disk.sha256 }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.syncDocumentFromDisk.tx")(err)
            )
          )

        return {
          id: asDocumentVersionId(verId),
          documentId: asDocumentId(docRow.id),
          versionNo: nextNo,
          sha256: disk.sha256,
          byteSize: disk.byteSize,
          mtimeMs: disk.mtimeMs,
          source: "disk_sync",
          createdBy: actor.userId,
          createdAt: now
        }
      })

      const listDocuments = Effect.fn("DocumentService.listDocuments")(function*(
        actor: ActorContext,
        input: DocumentScopeSelection
      ) {
        const scope = yield* normalizeDocumentScope(actor, input)
        const matter = yield* requireContentScopeAccess(sql, actor, scope, "read", "document.list")
        const select = sql<DocumentRow>`
          SELECT id, scope_kind, matter_id, scope_owner_id, legal_source_id, relative_path, title, doc_type,
                 artifact_role, review_status, status, lifecycle_state, origin_kind,
                 owner_assignment_id, owner_worker_id, parent_document_id, parent_version_no,
                 created_by, created_at, updated_at
          FROM documents
        `
        const query =
          scope.kind === "matter"
            ? sql<DocumentRow>`
                ${select}
                WHERE scope_kind = 'matter' AND matter_id = ${matter === null ? "" : matter.id}
                ORDER BY updated_at DESC
              `
            : scope.kind === "personal"
              ? sql<DocumentRow>`
                  ${select}
                  WHERE scope_kind = 'personal' AND scope_owner_id = ${scope.ownerId}
                  ORDER BY updated_at DESC
                `
              : scope.kind === "firm"
                ? sql<DocumentRow>`
                    ${select}
                    WHERE scope_kind = 'firm'
                    ORDER BY updated_at DESC
                  `
                : sql<DocumentRow>`
                    ${select}
                    WHERE scope_kind = 'legal_source' AND legal_source_id = ${scope.legalSourceId}
                    ORDER BY updated_at DESC
                  `
        const rows = yield* query.pipe(Effect.mapError(toStorageError("DocumentService.listDocuments")))
        return rows.map(mapDoc)
      })

      const getDocumentHistory = Effect.fn("DocumentService.getDocumentHistory")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { docRow, versionRows } = yield* findDocAndLatest(actor, documentId, "document.history")
        return {
          document: mapDoc(docRow),
          versions: versionRows.map(mapVersion)
        }
      })

      const resolveDocumentAbsolutePath = Effect.fn("DocumentService.resolveDocumentAbsolutePath")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { absPath } = yield* findDocAndLatest(actor, documentId, "document.resolvePath")
        return absPath
      })

      const readDocumentBytes = Effect.fn("DocumentService.readDocumentBytes")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(
          actor,
          documentId,
          "document.readBytes"
        )
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: documentId })
        }
        const exists = yield* fs.exists(absPath).pipe(Effect.mapError(toStorageError("DocumentService.readBytes.exists")))
        if (!exists) {
          return yield* new NotFound({ entity: "DocumentFile", id: absPath })
        }
        const bytes = yield* fs.readFile(absPath).pipe(Effect.mapError(toStorageError("DocumentService.readBytes.read")))
        return {
          document: mapDoc(docRow),
          latestVersion: mapVersion(latest),
          absPath,
          bytes
        }
      })

      const extractDocumentText = Effect.fn("DocumentService.extractDocumentText")(function*(
        actor: ActorContext,
        documentId: string,
        options?: { readonly verifyRecordedHash?: boolean }
      ) {
        const snap = yield* readDocumentBytes(actor, documentId)
        if (options?.verifyRecordedHash || snap.document.lifecycleState === "original_evidence") {
          const actualSha = sha256Hex(snap.bytes)
          if (actualSha !== snap.latestVersion.sha256) {
            return yield* new StorageError({
              operation: "DocumentService.extractDocumentText.verifyHash",
              detail: `Document "${snap.document.relativePath}" SHA-256 mismatch (expected ${snap.latestVersion.sha256}, actual ${actualSha})`
            })
          }
        }
        const extracted = yield* extractTextFromDocumentBytes({
          relativePath: snap.document.relativePath,
          bytes: snap.bytes,
          convertLegacyToOoxml: (targetExt) => conv.convertToOoxmlBytes(snap.absPath, targetExt)
        })
        return {
          document: snap.document,
          latestVersion: snap.latestVersion,
          absPath: snap.absPath,
          sha256: snap.latestVersion.sha256,
          text: extracted.text,
          format: extracted.format,
          ...(extracted.pages !== undefined ? { pages: extracted.pages } : {})
        } satisfies DocumentExtractedTextSnapshot
      })

      const exportDocumentPdf = Effect.fn("DocumentService.exportDocumentPdf")(function*(
        actor: ActorContext,
        input: ExportDocumentPdfInput
      ) {
        const { docRow, scope, matter, absPath } = yield* findDocAndLatest(
          actor,
          input.documentId,
          "document.exportPdf",
          "write"
        )
        if (docRow.artifact_role === "legal_source") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.exportPdf",
            reason: "Legal-source documents cannot be exported to PDF"
          })
        }
        const parsed = nodePath.posix.parse(docRow.relative_path)
        const rawTarget =
          input.targetRelativePath?.trim() ||
          nodePath.posix.join(parsed.dir, `${parsed.name}.pdf`)

        const ws = yield* workspace.getWorkspace
        const scopeRoot = scopeRootPath(ws.rootPath, scope, matter)
        const { relativePath: pdfRelPath } = yield* resolveSafePath(scopeRoot, rawTarget)

        const pdfBytes = yield* Effect.acquireUseRelease(
          fs
            .makeTempDirectory({ prefix: "mvryks-export-" })
            .pipe(Effect.mapError(toStorageError("DocumentService.exportDocumentPdf.mkdtemp"))),
          (tmpDir) =>
            Effect.gen(function*() {
              const tmpPdf = path.join(tmpDir, `${parsed.name || "export"}.pdf`)
              yield* conv.exportToPdf(absPath, tmpPdf)
              return yield* fs
                .readFile(tmpPdf)
                .pipe(Effect.mapError(toStorageError("DocumentService.exportDocumentPdf.readPdf")))
            }),
          (tmpDir) => Effect.ignore(fs.remove(tmpDir, { recursive: true }))
        )

        const selection = scopeSelectionFor(scope)
        const existing = yield* listDocuments(actor, selection)
        const match = existing.find((d) => d.relativePath === pdfRelPath)

        let result: DocumentWithVersions
        if (match) {
          const matchHistory = yield* getDocumentHistory(actor, match.id)
          const latest = matchHistory.versions[0]
          if (latest) {
            yield* commitNewVersion(actor, {
              documentId: match.id,
              expectedSha256: latest.sha256,
              newBytes: pdfBytes,
              source: "pdf_export"
            })
            result = yield* getDocumentHistory(actor, match.id)
          } else {
            result = yield* registerDocument(actor, {
              ...selection,
              relativePath: pdfRelPath,
              title: `${docRow.title} (PDF)`,
              docType: "pdf_export",
              bytes: pdfBytes
            })
          }
        } else {
          result = yield* registerDocument(actor, {
            ...selection,
            relativePath: pdfRelPath,
            title: `${docRow.title} (PDF)`,
            docType: "pdf_export",
            bytes: pdfBytes
          })
        }

        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: docRow.matter_id,
          action: "document.exported_pdf",
          subjectKind: "Document",
          subjectId: result.document.id,
          detail: {
            sourceDocumentId: docRow.id,
            targetRelativePath: result.document.relativePath,
            versionNo: result.versions[0]?.versionNo ?? 1
          }
        })

        return result
      })

      const openEditorSession = Effect.fn("DocumentService.openEditorSession")(function*(
        actor: ActorContext,
        input: {
          readonly documentId: string
          readonly readOnly?: boolean
          readonly approvalId?: string
          readonly policyVersion?: string
        }
      ) {
        const snap = yield* readDocumentBytes(actor, input.documentId)
        const isTerminal =
          snap.document.artifactRole === "original_evidence" ||
          snap.document.artifactRole === "filed_final" ||
          snap.document.artifactRole === "legal_source"
        const writeAccess = yield* Effect.result(
          requireContentScopeAccess(
            sql,
            actor,
            contentScopeForDocument(snap.document),
            "write",
            "document.openEditorSession"
          )
        )
        let effectiveReadOnly: boolean
        if (isTerminal || !Result.isSuccess(writeAccess)) {
          effectiveReadOnly = true
        } else if (isProtectedDocument(snap.document)) {
          if (input.readOnly === false && input.approvalId !== undefined) {
            yield* approvals.verifyAndConsume({
              approvalId: input.approvalId,
              actorId: actor.userId,
              matterId: snap.document.matterId ?? null,
              resource: "Document",
              operation: "document.modify_approved",
              targetDocId: snap.document.id,
              targetVersion: snap.latestVersion.versionNo,
              contentHash: snap.latestVersion.sha256,
              policyVersion: input.policyVersion ?? "v1",
              consume: false
            })
            effectiveReadOnly = false
          } else {
            effectiveReadOnly = true
          }
        } else {
          effectiveReadOnly = input.readOnly ?? false
        }
        return {
          token: randomUUID(),
          document: snap.document,
          latestVersion: snap.latestVersion,
          absPath: snap.absPath,
          bytes: snap.bytes,
          baseSha256: snap.latestVersion.sha256,
          readOnly: effectiveReadOnly
        } satisfies OpenDocumentEditorSessionResult
      })

      const saveEditorVersion = Effect.fn("DocumentService.saveEditorVersion")(function*(
        actor: ActorContext,
        input: {
          readonly documentId: string
          readonly expectedSha256: string
          readonly bytes: Uint8Array
          readonly source?: string
          readonly approvalId?: string
          readonly assignment?: TrustedAssignmentContext
        }
      ) {
        return yield* commitNewVersion(actor, {
          documentId: input.documentId,
          expectedSha256: input.expectedSha256,
          newBytes: input.bytes,
          source: input.source ?? "editor_save",
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {}),
          ...(input.assignment !== undefined ? { assignment: input.assignment } : {})
        })
      })

      const loadAnchorRow = (actor: ActorContext, anchorId: string, action: string, mode: "read" | "write") =>
        Effect.gen(function*() {
          const rows = yield* sql<AnchorRow>`
            SELECT id, document_id, version_no, version_sha256, origin_version_no, origin_sha256,
                   kind, locator_json, quote, status, title, body, created_by, created_at, updated_at
            FROM document_anchors WHERE id = ${anchorId} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("DocumentService.loadAnchor")))
          const row = rows[0]
          if (!row) {
            return yield* new NotFound({ entity: "DocumentAnchor", id: anchorId })
          }
          const { docRow } = yield* findDocAndLatest(actor, row.document_id, action, mode)
          return { row, docRow }
        })

      const loadRepliesForAnchor = (anchorId: string) =>
        sql<AnchorReplyRow>`
          SELECT id, anchor_id, document_id, body, created_by, created_at
          FROM document_anchor_replies
          WHERE anchor_id = ${anchorId}
          ORDER BY created_at ASC
        `.pipe(
          Effect.map((rows) => rows.map(mapAnchorReply)),
          Effect.mapError(toStorageError("DocumentService.loadAnchorReplies"))
        )

      const createAnchor = Effect.fn("DocumentService.createAnchor")(function*(
        actor: ActorContext,
        input: CreateAnchorInput
      ) {
        const { docRow, versionRows, absPath } = yield* findDocAndLatest(
          actor,
          input.documentId,
          "document.anchor.create",
          "write"
        )
        const latest = versionRows[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }
        if (input.expectedSha256 !== undefined && input.expectedSha256 !== latest.sha256) {
          return yield* new FileConflict({
            documentId: docRow.id,
            relativePath: docRow.relative_path,
            expectedSha256: input.expectedSha256,
            actualSha256: latest.sha256
          })
        }

        const quote = (input.quote ?? input.locator.quote ?? "").trim()
        const kind: AnchorKind = input.kind ?? "text_range"
        let locator: AnchorLocator = {
          ...input.locator,
          ...(quote ? { quote } : {})
        }

        if (quote.length > 0 && locator.startOffset === undefined) {
          const text = yield* tryExtractTextFromFile(docRow.relative_path, absPath)
          if (text !== null) {
            const idx = text.indexOf(quote)
            if (idx >= 0) {
              const end = idx + quote.length
              locator = {
                ...locator,
                startOffset: idx,
                endOffset: end,
                prefix: locator.prefix ?? text.slice(Math.max(0, idx - 32), idx),
                suffix: locator.suffix ?? text.slice(end, end + 32)
              }
            }
          }
        }

        if (
          quote.length === 0 &&
          !locator.headingPath &&
          locator.paragraphIndex === undefined &&
          locator.pageNumber === undefined &&
          !locator.cellRange
        ) {
          return yield* new ValidationFailed({
            field: "locator",
            reason: "Anchor must supply a quote or structural/page/cell locator"
          })
        }

        const anchorId = makeId("anc")
        const now = new Date().toISOString()
        const title = input.title?.trim() ?? ""
        const body = input.body?.trim() ?? ""

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_anchors (
                  id, document_id, version_no, version_sha256, origin_version_no, origin_sha256,
                  kind, locator_json, quote, status, title, body, created_by, created_at, updated_at
                ) VALUES (
                  ${anchorId}, ${docRow.id}, ${latest.version_no}, ${latest.sha256},
                  ${latest.version_no}, ${latest.sha256},
                  ${kind}, ${JSON.stringify(locator)}, ${quote}, 'anchored',
                  ${title}, ${body}, ${actor.userId}, ${now}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: "document.anchor_created",
                subjectKind: "DocumentAnchor",
                subjectId: anchorId,
                detail: {
                  documentId: docRow.id,
                  versionNo: latest.version_no,
                  versionSha256: latest.sha256,
                  kind
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.createAnchor.tx")(err)
            )
          )

        return {
          id: asAnchorId(anchorId),
          documentId: asDocumentId(docRow.id),
          versionNo: latest.version_no,
          versionSha256: latest.sha256,
          originVersionNo: latest.version_no,
          originSha256: latest.sha256,
          kind,
          locator,
          quote,
          status: "anchored",
          title,
          body,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now,
          replies: []
        } satisfies DocumentAnchor
      })

      const listAnchors = Effect.fn("DocumentService.listAnchors")(function*(
        actor: ActorContext,
        documentId: string
      ) {
        const { docRow } = yield* findDocAndLatest(actor, documentId, "document.anchor.list")
        const anchorRows = yield* sql<AnchorRow>`
          SELECT id, document_id, version_no, version_sha256, origin_version_no, origin_sha256,
                 kind, locator_json, quote, status, title, body, created_by, created_at, updated_at
          FROM document_anchors
          WHERE document_id = ${docRow.id}
          ORDER BY created_at ASC
        `.pipe(Effect.mapError(toStorageError("DocumentService.listAnchors")))
        const replyRows = yield* sql<AnchorReplyRow>`
          SELECT id, anchor_id, document_id, body, created_by, created_at
          FROM document_anchor_replies
          WHERE document_id = ${docRow.id}
          ORDER BY created_at ASC
        `.pipe(Effect.mapError(toStorageError("DocumentService.listAnchors.replies")))
        const repliesByAnchor = new Map<string, Array<DocumentAnchorReply>>()
        for (const reply of replyRows) {
          const list = repliesByAnchor.get(reply.anchor_id) ?? []
          list.push(mapAnchorReply(reply))
          repliesByAnchor.set(reply.anchor_id, list)
        }
        return anchorRows.map((row) => mapAnchor(row, repliesByAnchor.get(row.id) ?? []))
      })

      const replyToAnchor = Effect.fn("DocumentService.replyToAnchor")(function*(
        actor: ActorContext,
        input: { readonly anchorId: string; readonly body: string }
      ) {
        const body = input.body.trim()
        if (!body) {
          return yield* new ValidationFailed({ field: "body", reason: "Reply body is required" })
        }
        const { row, docRow } = yield* loadAnchorRow(actor, input.anchorId, "document.anchor.reply", "write")
        const replyId = makeId("anr")
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_anchor_replies (id, anchor_id, document_id, body, created_by, created_at)
                VALUES (${replyId}, ${row.id}, ${row.document_id}, ${body}, ${actor.userId}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: "document.anchor_replied",
                subjectKind: "DocumentAnchor",
                subjectId: row.id,
                detail: { replyId, documentId: row.document_id }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.replyToAnchor.tx")(err)
            )
          )

        return {
          id: asAnchorReplyId(replyId),
          anchorId: asAnchorId(row.id),
          documentId: asDocumentId(row.document_id),
          body,
          createdBy: actor.userId,
          createdAt: now
        } satisfies DocumentAnchorReply
      })

      const resolveAnchor = Effect.fn("DocumentService.resolveAnchor")(function*(
        actor: ActorContext,
        input: { readonly anchorId: string; readonly resolved?: boolean }
      ) {
        const { row, docRow } = yield* loadAnchorRow(actor, input.anchorId, "document.anchor.resolve", "write")
        const nextStatus: AnchorStatus = input.resolved === false ? "anchored" : "resolved"
        const now = new Date().toISOString()

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE document_anchors SET status = ${nextStatus}, updated_at = ${now}
                WHERE id = ${row.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: docRow.matter_id,
                action: nextStatus === "resolved" ? "document.anchor_resolved" : "document.anchor_reopened",
                subjectKind: "DocumentAnchor",
                subjectId: row.id,
                detail: { documentId: row.document_id, status: nextStatus }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.resolveAnchor.tx")(err)
            )
          )

        const replies = yield* loadRepliesForAnchor(row.id)
        return mapAnchor({ ...row, status: nextStatus, updated_at: now }, replies)
      })

      const loadVersionText = (
        documentId: string,
        versionNo: number,
        relativePath: string,
        absPath: string,
        isLatest: boolean
      ) =>
        Effect.gen(function*() {
          const cached = yield* sql<{ readonly extracted_text: string }>`
            SELECT extracted_text FROM document_version_texts
            WHERE document_id = ${documentId} AND version_no = ${versionNo} LIMIT 1
          `.pipe(Effect.mapError(toStorageError("DocumentService.loadVersionText")))
          if (cached[0] !== undefined) return cached[0].extracted_text
          if (isLatest) {
            const extracted = yield* tryExtractTextFromFile(relativePath, absPath)
            if (extracted !== null) return extracted
          }
          return yield* new ValidationFailed({
            field: "versionNo",
            reason: `Extracted text unavailable for document "${documentId}" version ${versionNo}`
          })
        })

      const diffDocuments = Effect.fn("DocumentService.diffDocuments")(function*(
        actor: ActorContext,
        input: DiffDocumentsInput
      ) {
        const leftDoc = yield* findDocAndLatest(actor, input.documentId, "document.diff")
        const leftLatest = leftDoc.versionRows[0]
        if (!leftLatest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }

        if (input.targetDocumentId && input.targetDocumentId !== input.documentId) {
          const rightDoc = yield* findDocAndLatest(actor, input.targetDocumentId, "document.diff")
          const rightLatest = rightDoc.versionRows[0]
          if (!rightLatest) {
            return yield* new NotFound({ entity: "DocumentVersion", id: input.targetDocumentId })
          }
          const leftVNo = input.baseVersionNo ?? leftLatest.version_no
          const rightVNo = input.targetVersionNo ?? rightLatest.version_no
          const leftVer = leftDoc.versionRows.find((v) => v.version_no === leftVNo)
          const rightVer = rightDoc.versionRows.find((v) => v.version_no === rightVNo)
          if (!leftVer) return yield* new NotFound({ entity: "DocumentVersion", id: `${leftDoc.docRow.id}@v${leftVNo}` })
          if (!rightVer) return yield* new NotFound({ entity: "DocumentVersion", id: `${rightDoc.docRow.id}@v${rightVNo}` })

          const leftText = yield* loadVersionText(
            leftDoc.docRow.id,
            leftVer.version_no,
            leftDoc.docRow.relative_path,
            leftDoc.absPath,
            leftVer.version_no === leftLatest.version_no
          )
          const rightText = yield* loadVersionText(
            rightDoc.docRow.id,
            rightVer.version_no,
            rightDoc.docRow.relative_path,
            rightDoc.absPath,
            rightVer.version_no === rightLatest.version_no
          )
          const diff = computeLineDiff(leftText, rightText)
          return {
            leftDocumentId: leftDoc.docRow.id,
            leftVersionNo: leftVer.version_no,
            leftSha256: leftVer.sha256,
            rightDocumentId: rightDoc.docRow.id,
            rightVersionNo: rightVer.version_no,
            rightSha256: rightVer.sha256,
            ...diff
          } satisfies DocumentDiffResult
        }

        const rightVNo = input.targetVersionNo ?? leftLatest.version_no
        const leftVNo = input.baseVersionNo ?? Math.max(1, rightVNo - 1)
        const leftVer = leftDoc.versionRows.find((v) => v.version_no === leftVNo)
        const rightVer = leftDoc.versionRows.find((v) => v.version_no === rightVNo)
        if (!leftVer) return yield* new NotFound({ entity: "DocumentVersion", id: `${leftDoc.docRow.id}@v${leftVNo}` })
        if (!rightVer) return yield* new NotFound({ entity: "DocumentVersion", id: `${leftDoc.docRow.id}@v${rightVNo}` })

        const leftText = yield* loadVersionText(
          leftDoc.docRow.id,
          leftVer.version_no,
          leftDoc.docRow.relative_path,
          leftDoc.absPath,
          leftVer.version_no === leftLatest.version_no
        )
        const rightText = yield* loadVersionText(
          leftDoc.docRow.id,
          rightVer.version_no,
          leftDoc.docRow.relative_path,
          leftDoc.absPath,
          rightVer.version_no === leftLatest.version_no
        )
        const diff = computeLineDiff(leftText, rightText)
        return {
          leftDocumentId: leftDoc.docRow.id,
          leftVersionNo: leftVer.version_no,
          leftSha256: leftVer.sha256,
          rightDocumentId: leftDoc.docRow.id,
          rightVersionNo: rightVer.version_no,
          rightSha256: rightVer.sha256,
          ...diff
        } satisfies DocumentDiffResult
      })

      const forkDocument = Effect.fn("DocumentService.forkDocument")(function*(
        actor: ActorContext,
        input: ForkDocumentInput
      ) {
        const snap = yield* readDocumentBytes(actor, input.documentId)
        if (snap.document.scopeKind === "legal_source") {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.fork",
            reason: "Legal-source documents cannot be forked"
          })
        }
        const sourceVersionNo = input.versionNo ?? snap.latestVersion.versionNo
        if (sourceVersionNo !== snap.latestVersion.versionNo) {
          return yield* new ValidationFailed({
            field: "versionNo",
            reason: `Only the latest on-disk version (v${snap.latestVersion.versionNo}) can be forked directly`
          })
        }

        const sourceAnchors = yield* listAnchors(actor, snap.document.id)
        return yield* registerDocumentInternal(
          actor,
          {
            ...scopeSelectionFor(contentScopeForDocument(snap.document)),
            relativePath: input.relativePath,
            title: input.title?.trim() || `${snap.document.title} (Fork)`,
            docType: input.docType?.trim() || snap.document.docType,
            bytes: snap.bytes,
            artifactRole: "working_draft",
            originKind: input.assignment ? "agent" : actor.performerKind,
            ...(input.assignment !== undefined ? { assignment: input.assignment } : {}),
            parentDocumentId: snap.document.id,
            parentVersionNo: sourceVersionNo
          },
          {
            sourceDocumentId: snap.document.id,
            sourceVersionNo,
            anchors: sourceAnchors
          }
        )
      })

      const proposeMerge = Effect.fn("DocumentService.proposeMerge")(function*(
        actor: ActorContext,
        input: ProposeMergeInput
      ) {
        const source = yield* findDocAndLatest(actor, input.sourceDocumentId, "document.proposeMerge", "write")
        const target = yield* findDocAndLatest(actor, input.targetDocumentId, "document.proposeMerge", "write")
        if (!sameContentScope(source.scope, target.scope)) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.proposeMerge",
            reason: "Cannot propose a merge across different scopes"
          })
        }
        if (isTerminalArtifactRole(source.docRow.artifact_role) || isTerminalArtifactRole(target.docRow.artifact_role)) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.proposeMerge",
            reason: "Terminal artifacts cannot participate in merges"
          })
        }
        const sourceLatest = source.versionRows[0]
        const targetLatest = target.versionRows[0]
        if (!sourceLatest || !targetLatest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.targetDocumentId })
        }
        if (input.expectedTargetSha256 !== undefined && input.expectedTargetSha256 !== targetLatest.sha256) {
          return yield* new FileConflict({
            documentId: target.docRow.id,
            relativePath: target.docRow.relative_path,
            expectedSha256: input.expectedTargetSha256,
            actualSha256: targetLatest.sha256
          })
        }

        const sourceSnapshot = yield* readDocumentBytes(actor, source.docRow.id)
        const sourceBytesSha256 = sha256Hex(sourceSnapshot.bytes)
        if (sourceBytesSha256 !== sourceLatest.sha256) {
          return yield* new FileConflict({
            documentId: source.docRow.id,
            relativePath: source.docRow.relative_path,
            expectedSha256: sourceLatest.sha256,
            actualSha256: sourceBytesSha256
          })
        }

        const mergeId = makeId("dmg")
        const now = new Date().toISOString()
        const summary = input.summary?.trim() ?? ""
        const ws = yield* workspace.getWorkspace
        const { mergesDir, snapshotPath } = yield* mergeSnapshotPath(ws.rootPath, mergeId)
        yield* fs
          .makeDirectory(mergesDir, { recursive: true })
          .pipe(Effect.mapError(toStorageError("DocumentService.proposeMerge.snapshotDir")))
        yield* fs
          .writeFile(snapshotPath, sourceSnapshot.bytes)
          .pipe(Effect.mapError(toStorageError("DocumentService.proposeMerge.snapshot")))

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO document_merges (
                  id, source_document_id, source_version_no, source_sha256,
                  target_document_id, target_base_version_no, target_base_sha256,
                  merged_version_no, merged_sha256, summary, status, approval_id,
                  proposed_by, decided_by, created_at, updated_at
                ) VALUES (
                  ${mergeId}, ${source.docRow.id}, ${sourceLatest.version_no}, ${sourceLatest.sha256},
                  ${target.docRow.id}, ${targetLatest.version_no}, ${targetLatest.sha256},
                  ${null}, ${null}, ${summary}, 'proposed', ${null},
                  ${actor.userId}, ${null}, ${now}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: target.docRow.matter_id,
                action: "document.merge_proposed",
                subjectKind: "DocumentMerge",
                subjectId: mergeId,
                detail: {
                  sourceDocumentId: source.docRow.id,
                  sourceSha256: sourceLatest.sha256,
                  targetDocumentId: target.docRow.id,
                  targetBaseSha256: targetLatest.sha256
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.proposeMerge.tx")(err)
            ),
            Effect.onError(() => Effect.ignore(fs.remove(snapshotPath)))
          )

        return {
          id: asDocumentMergeId(mergeId),
          sourceDocumentId: asDocumentId(source.docRow.id),
          sourceVersionNo: sourceLatest.version_no,
          sourceSha256: sourceLatest.sha256,
          targetDocumentId: asDocumentId(target.docRow.id),
          targetBaseVersionNo: targetLatest.version_no,
          targetBaseSha256: targetLatest.sha256,
          mergedVersionNo: null,
          mergedSha256: null,
          summary,
          status: "proposed",
          approvalId: null,
          proposedBy: actor.userId,
          decidedBy: null,
          createdAt: now,
          updatedAt: now
        } satisfies DocumentMerge
      })

      const applyMerge = Effect.fn("DocumentService.applyMerge")(function*(
        actor: ActorContext,
        input: ApplyMergeInput
      ) {
        const rows = yield* sql<MergeRow>`
          SELECT id, source_document_id, source_version_no, source_sha256,
                 target_document_id, target_base_version_no, target_base_sha256,
                 merged_version_no, merged_sha256, summary, status, approval_id,
                 proposed_by, decided_by, created_at, updated_at
          FROM document_merges WHERE id = ${input.mergeId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("DocumentService.applyMerge.load")))
        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "DocumentMerge", id: input.mergeId })
        }
        const target = yield* findDocAndLatest(actor, row.target_document_id, "document.applyMerge", "write")
        if (row.status !== "proposed") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Merge "${row.id}" is already "${row.status}"`
          })
        }
        const source = yield* findDocAndLatest(actor, row.source_document_id, "document.applyMerge", "write")
        if (isTerminalArtifactRole(source.docRow.artifact_role) || isTerminalArtifactRole(target.docRow.artifact_role)) {
          return yield* new Unauthorized({
            actorId: actor.userId,
            action: "document.applyMerge",
            reason: "Terminal artifacts cannot participate in merges"
          })
        }
        const targetLatest = target.versionRows[0]
        if (!targetLatest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: row.target_document_id })
        }
        if (
          input.expectedTargetSha256 !== row.target_base_sha256 ||
          input.expectedTargetSha256 !== targetLatest.sha256
        ) {
          return yield* new FileConflict({
            documentId: target.docRow.id,
            relativePath: target.docRow.relative_path,
            expectedSha256: input.expectedTargetSha256,
            actualSha256: targetLatest.sha256
          })
        }

        const ws = yield* workspace.getWorkspace
        const { snapshotPath } = yield* mergeSnapshotPath(ws.rootPath, row.id)
        const snapshotExists = yield* fs.exists(snapshotPath).pipe(Effect.orElseSucceed(() => false))
        if (!snapshotExists) {
          return yield* new FileConflict({
            documentId: source.docRow.id,
            relativePath: source.docRow.relative_path,
            expectedSha256: row.source_sha256,
            actualSha256: ""
          })
        }
        const snapshotBytes = yield* fs
          .readFile(snapshotPath)
          .pipe(Effect.mapError(toStorageError("DocumentService.applyMerge.snapshot")))
        const snapshotSha256 = sha256Hex(snapshotBytes)
        if (snapshotSha256 !== row.source_sha256) {
          return yield* new FileConflict({
            documentId: source.docRow.id,
            relativePath: source.docRow.relative_path,
            expectedSha256: row.source_sha256,
            actualSha256: snapshotSha256
          })
        }

        const version = yield* commitNewVersion(actor, {
          documentId: target.docRow.id,
          expectedSha256: input.expectedTargetSha256,
          newBytes: snapshotBytes,
          source: `merge:${row.id}`,
          ...(input.assignment !== undefined ? { assignment: input.assignment } : {}),
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        })

        const now = new Date().toISOString()
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE document_merges
                SET status = 'applied',
                    merged_version_no = ${version.versionNo},
                    merged_sha256 = ${version.sha256},
                    approval_id = ${input.approvalId ?? null},
                    decided_by = ${actor.userId},
                    updated_at = ${now}
                WHERE id = ${row.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: target.docRow.matter_id,
                action: "document.merge_applied",
                subjectKind: "DocumentMerge",
                subjectId: row.id,
                detail: {
                  sourceDocumentId: row.source_document_id,
                  targetDocumentId: row.target_document_id,
                  mergedVersionNo: version.versionNo,
                  mergedSha256: version.sha256
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.applyMerge.tx")(err)
            )
          )

        yield* Effect.ignore(fs.remove(snapshotPath))

        return {
          merge: mapMerge({
            ...row,
            status: "applied",
            merged_version_no: version.versionNo,
            merged_sha256: version.sha256,
            approval_id: input.approvalId ?? null,
            decided_by: actor.userId,
            updated_at: now
          }),
          version
        } satisfies ApplyMergeResult
      })

      const listMerges = Effect.fn("DocumentService.listMerges")(function*(
        actor: ActorContext,
        filter?: ListMergesFilter
      ) {
        let scopeKind: DocumentScopeKind | null = null
        let matterFilter: string | null = null
        let ownerFilter: string | null = null
        let legalFilter: string | null = null
        if (
          filter?.scopeKind !== undefined ||
          filter?.matterId !== undefined ||
          filter?.legalSourceId !== undefined
        ) {
          const scope = yield* normalizeDocumentScope(actor, {
            ...(filter?.scopeKind !== undefined ? { scopeKind: filter.scopeKind } : {}),
            ...(filter?.matterId !== undefined ? { matterId: filter.matterId } : {}),
            ...(filter?.legalSourceId !== undefined ? { legalSourceId: filter.legalSourceId } : {})
          })
          yield* requireContentScopeAccess(sql, actor, scope, "read", "document.merge.list")
          scopeKind = scope.kind
          if (scope.kind === "matter") matterFilter = scope.matterId
          if (scope.kind === "personal") ownerFilter = scope.ownerId
          if (scope.kind === "legal_source") legalFilter = scope.legalSourceId
        }
        let docFilter: string | null = null
        if (filter?.documentId?.trim()) {
          const doc = yield* findDocAndLatest(actor, filter.documentId.trim(), "document.merge.list")
          docFilter = doc.docRow.id
        }
        const statusFilter = filter?.status ?? null
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const rows = yield* sql<MergeRow>`
          SELECT m.id, m.source_document_id, m.source_version_no, m.source_sha256,
                 m.target_document_id, m.target_base_version_no, m.target_base_sha256,
                 m.merged_version_no, m.merged_sha256, m.summary, m.status, m.approval_id,
                 m.proposed_by, m.decided_by, m.created_at, m.updated_at
          FROM document_merges m
          INNER JOIN documents d ON d.id = m.target_document_id
          WHERE (${scopeKind} IS NULL OR d.scope_kind = ${scopeKind})
            AND (${matterFilter} IS NULL OR d.matter_id = ${matterFilter})
            AND (${ownerFilter} IS NULL OR d.scope_owner_id = ${ownerFilter})
            AND (${legalFilter} IS NULL OR d.legal_source_id = ${legalFilter})
            AND (${docFilter} IS NULL OR m.target_document_id = ${docFilter} OR m.source_document_id = ${docFilter})
            AND (${statusFilter} IS NULL OR m.status = ${statusFilter})
            AND (${actorFilter} IS NULL OR d.scope_kind IN ('firm', 'legal_source') OR d.matter_id IN (
              SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}
            ))
          ORDER BY m.created_at DESC
        `.pipe(Effect.mapError(toStorageError("DocumentService.listMerges")))
        return rows.map(mapMerge)
      })

      const rejectMerge = Effect.fn("DocumentService.rejectMerge")(function*(
        actor: ActorContext,
        input: RejectMergeInput
      ) {
        const rows = yield* sql<MergeRow>`
          SELECT id, source_document_id, source_version_no, source_sha256,
                 target_document_id, target_base_version_no, target_base_sha256,
                 merged_version_no, merged_sha256, summary, status, approval_id,
                 proposed_by, decided_by, created_at, updated_at
          FROM document_merges WHERE id = ${input.mergeId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("DocumentService.rejectMerge.load")))
        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "DocumentMerge", id: input.mergeId })
        }
        const target = yield* findDocAndLatest(actor, row.target_document_id, "document.merge.reject", "write")
        if (row.status !== "proposed") {
          return yield* new ValidationFailed({
            field: "status",
            reason: `Merge "${row.id}" is already "${row.status}"`
          })
        }
        const ws = yield* workspace.getWorkspace
        const { snapshotPath } = yield* mergeSnapshotPath(ws.rootPath, row.id)
        const now = new Date().toISOString()
        const reason = input.reason?.trim() ?? ""
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                UPDATE document_merges
                SET status = 'rejected',
                    decided_by = ${actor.userId},
                    updated_at = ${now}
                WHERE id = ${row.id}
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId: target.docRow.matter_id,
                action: "document.merge_rejected",
                subjectKind: "DocumentMerge",
                subjectId: row.id,
                detail: {
                  sourceDocumentId: row.source_document_id,
                  targetDocumentId: row.target_document_id,
                  reason
                }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("DocumentService.rejectMerge.tx")(err)
            )
          )

        yield* Effect.ignore(fs.remove(snapshotPath))

        return mapMerge({
          ...row,
          status: "rejected",
          decided_by: actor.userId,
          updated_at: now
        })
      })

      const resolveDocumentInMatter = (
        ctx: BrokerContext,
        matterId: string,
        documentId?: string,
        relativePath?: string
      ) =>
        Effect.gen(function*() {
          const matter = yield* requireMatterAccess(sql, ctx.actor, matterId, "file_broker.resolve")
          if (documentId?.trim()) {
            const hist = yield* getDocumentHistory(ctx.actor, documentId.trim())
            if (hist.document.scopeKind !== "matter" || hist.document.matterId !== matter.id) {
              return yield* new Unauthorized({
                actorId: ctx.actor.userId,
                action: "file_broker.resolve",
                reason: `Document "${documentId}" does not belong to Matter "${matter.id}"`
              })
            }
            return { matter, hist }
          }
          if (relativePath?.trim()) {
            const ws = yield* workspace.getWorkspace
            const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matter.slug)
            const absCandidate = yield* resolveSafeSubpath(matterFolder, relativePath)
            const relPortable = nodePath.relative(matterFolder, absCandidate).replaceAll("\\", "/")
            const docs = yield* listDocuments(ctx.actor, { scopeKind: "matter", matterId: matter.id })
            const found = docs.find((d) => d.relativePath === relPortable)
            if (!found) {
              return yield* new NotFound({ entity: "Document", id: relPortable })
            }
            const hist = yield* getDocumentHistory(ctx.actor, found.id)
            return { matter, hist }
          }
          return yield* new ValidationFailed({
            field: "documentId",
            reason: "Either documentId or relativePath is required"
          })
        })

      const extractValidatedText = (
        ctx: BrokerContext,
        matterSlug: string,
        doc: Document,
        options?: { readonly verifyRecordedHash?: boolean }
      ) =>
        Effect.gen(function*() {
          const ws = yield* workspace.getWorkspace
          const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matterSlug)
          const safeAbs = yield* resolveSafeSubpath(matterFolder, doc.relativePath)
          const extracted = yield* extractDocumentText(ctx.actor, doc.id, options)
          if (nodePath.resolve(extracted.absPath) !== safeAbs) {
            return yield* new Unauthorized({
              actorId: ctx.actor.userId,
              action: "file_broker.read",
              reason: "Canonical path mismatch"
            })
          }
          return extracted
        })

      const listAssignedFiles = Effect.fn("DocumentService.listAssignedFiles")(function*(
        ctx: BrokerContext,
        matterId: string
      ) {
        const matter = yield* requireMatterAccess(sql, ctx.actor, matterId, "matter.list_assigned_files")
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.list_assigned_files",
          action: "matter.list_assigned_files",
          resource: { kind: "Matter", id: matter.id, matterId: matter.id }
        })

        const docs = yield* listDocuments(ctx.actor, { scopeKind: "matter", matterId: matter.id })
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.list_assigned_files",
            subjectKind: "Matter",
            subjectId: matter.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { count: docs.length }
          })
        )
        return docs.map((d) => ({
          documentId: d.id,
          relativePath: d.relativePath,
          title: d.title,
          docType: d.docType,
          status: d.status,
          lifecycleState: d.lifecycleState ?? "agent_working",
          ownerAssignmentId: d.ownerAssignmentId ?? null
        }))
      })

      const readEvidence = Effect.fn("DocumentService.readEvidence")(function*(
        ctx: BrokerContext,
        input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
      ) {
        const { matter, hist } = yield* resolveDocumentInMatter(
          ctx,
          input.matterId,
          input.documentId,
          input.relativePath
        )
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.read_evidence",
          action: "matter.read_evidence",
          resource: {
            kind: "Document",
            id: hist.document.id,
            matterId: matter.id,
            relativePath: hist.document.relativePath,
            docState: hist.document.lifecycleState ?? "original_evidence",
            docStatus: hist.document.status
          }
        })
        if (hist.document.lifecycleState !== "original_evidence" && hist.document.docType !== "evidence") {
          return yield* new ValidationFailed({
            field: "documentId",
            reason: `Document "${hist.document.id}" is not marked as original_evidence`
          })
        }
        const snap = yield* extractValidatedText(ctx, matter.slug, hist.document, {
          verifyRecordedHash: true
        })
        const content = snap.text
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.read_evidence",
            subjectKind: "Document",
            subjectId: hist.document.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { sha256: snap.latestVersion.sha256, format: snap.format }
          })
        )
        return {
          document: hist.document,
          version: snap.latestVersion,
          content,
          sha256: snap.latestVersion.sha256
        }
      })

      const readDocument = Effect.fn("DocumentService.readDocument")(function*(
        ctx: BrokerContext,
        input: { readonly matterId: string; readonly documentId?: string; readonly relativePath?: string }
      ) {
        const { matter, hist } = yield* resolveDocumentInMatter(
          ctx,
          input.matterId,
          input.documentId,
          input.relativePath
        )
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.read_document",
          action: "matter.read_document",
          resource: {
            kind: "Document",
            id: hist.document.id,
            matterId: matter.id,
            relativePath: hist.document.relativePath,
            docState: hist.document.lifecycleState ?? "agent_working",
            docStatus: hist.document.status
          }
        })
        const snap = yield* extractValidatedText(ctx, matter.slug, hist.document)
        const content = snap.text
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.read_document",
            subjectKind: "Document",
            subjectId: hist.document.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { sha256: snap.latestVersion.sha256, format: snap.format }
          })
        )
        return {
          document: hist.document,
          version: snap.latestVersion,
          content,
          sha256: snap.latestVersion.sha256
        }
      })

      const extractText = Effect.fn("DocumentService.extractText")(function*(
        ctx: BrokerContext,
        input: { readonly matterId: string; readonly documentId: string }
      ) {
        const { matter, hist } = yield* resolveDocumentInMatter(ctx, input.matterId, input.documentId)
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.extract_text",
          action: "matter.extract_text",
          resource: {
            kind: "Document",
            id: hist.document.id,
            matterId: matter.id,
            relativePath: hist.document.relativePath,
            docState: hist.document.lifecycleState ?? "original_evidence",
            docStatus: hist.document.status
          }
        })
        const snap = yield* extractValidatedText(ctx, matter.slug, hist.document)
        yield* Effect.ignore(
          audit.append({
            actorUserId: ctx.actor.userId,
            performerKind: ctx.actor.performerKind,
            matterId: matter.id,
            action: "file_broker.extract_text",
            subjectKind: "Document",
            subjectId: hist.document.id,
            correlationId: ctx.assignment?.correlationId ?? null,
            assignmentId: ctx.assignment?.assignmentId ?? null,
            workerId: ctx.assignment?.workerId ?? null,
            detail: { sha256: snap.latestVersion.sha256, format: snap.format, charCount: snap.text.length }
          })
        )
        return {
          documentId: hist.document.id,
          sha256: snap.latestVersion.sha256,
          extractedText: snap.text,
          format: snap.format,
          ...(snap.pages !== undefined ? { pages: snap.pages } : {})
        }
      })

      const createDraft = Effect.fn("DocumentService.createDraft")(function*(
        ctx: BrokerContext,
        input: {
          readonly matterId: string
          readonly relativePath: string
          readonly title: string
          readonly content: string
        }
      ) {
        const matter = yield* requireMatterAccess(sql, ctx.actor, input.matterId, "matter.create_draft")
        const ws = yield* workspace.getWorkspace
        const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matter.slug)
        const safeTarget = yield* resolveSafeSubpath(matterFolder, input.relativePath)
        const relPortable = nodePath.relative(matterFolder, safeTarget).replaceAll("\\", "/")

        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.create_draft",
          action: "matter.create_draft",
          resource: {
            kind: "Document",
            matterId: matter.id,
            relativePath: relPortable,
            docState: "agent_working"
          }
        })

        return yield* registerDocument(ctx.actor, {
          scopeKind: "matter",
          matterId: matter.id,
          relativePath: relPortable,
          title: input.title,
          docType: "draft",
          content: input.content,
          artifactRole: "working_draft",
          originKind: ctx.assignment ? "agent" : ctx.actor.performerKind,
          ...(ctx.assignment !== undefined ? { assignment: ctx.assignment } : {})
        })
      })

      const editOwnDraft = Effect.fn("DocumentService.editOwnDraft")(function*(
        ctx: BrokerContext,
        input: {
          readonly documentId: string
          readonly expectedSha256: string
          readonly content: string
          readonly approvalId?: string
        }
      ) {
        const hist = yield* getDocumentHistory(ctx.actor, input.documentId)
        const doc = hist.document
        const latest = hist.versions[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }
        if (doc.scopeKind !== "matter" || doc.matterId === null) {
          return yield* new Unauthorized({
            actorId: ctx.actor.userId,
            action: "matter.edit_own_draft",
            reason: "The matter broker only edits matter-scoped documents"
          })
        }

        const contentHash = sha256Text(input.content)
        yield* policy.enforce(
          {
            assignment: ctx.assignment,
            actor: ctx.actor,
            capability: "matter.edit_own_draft",
            action: "matter.edit_own_draft",
            resource: {
              kind: "Document",
              id: doc.id,
              matterId: doc.matterId,
              relativePath: doc.relativePath,
              docState: doc.lifecycleState ?? "agent_working",
              docStatus: doc.status
            },
            ownership: {
              createdBy: doc.createdBy,
              ownerAssignmentId: doc.ownerAssignmentId ?? null
            }
          },
          input.approvalId !== undefined
            ? {
                approvalId: input.approvalId,
                targetDocId: doc.id,
                targetVersion: latest.versionNo,
                contentHash,
                consume: false
              }
            : undefined
        )

        return yield* commitNewVersion(ctx.actor, {
          documentId: doc.id,
          expectedSha256: input.expectedSha256,
          newContent: input.content,
          source: ctx.assignment ? "agent_working_edit" : "human_draft_edit",
          ...(ctx.assignment !== undefined ? { assignment: ctx.assignment } : {}),
          ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {})
        })
      })

      const proposeDocumentChange = Effect.fn("DocumentService.proposeDocumentChange")(function*(
        ctx: BrokerContext,
        input: {
          readonly targetDocumentId: string
          readonly proposedContent: string
          readonly summary: string
          readonly relativePath?: string
        }
      ) {
        const targetHist = yield* getDocumentHistory(ctx.actor, input.targetDocumentId)
        const targetDoc = targetHist.document
        const latest = targetHist.versions[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.targetDocumentId })
        }
        if (targetDoc.scopeKind !== "matter" || targetDoc.matterId === null) {
          return yield* new Unauthorized({
            actorId: ctx.actor.userId,
            action: "matter.propose_document_change",
            reason: "The matter broker only proposes changes to matter-scoped documents"
          })
        }

        if (isTerminalArtifactRole(targetDoc.artifactRole)) {
          return yield* new Unauthorized({
            actorId: ctx.actor.userId,
            action: "matter.propose_document_change",
            reason: "Terminal artifacts cannot be proposed for replacement"
          })
        }

        const matter = yield* requireMatterAccess(
          sql,
          ctx.actor,
          targetDoc.matterId,
          "matter.propose_document_change"
        )
        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.propose_document_change",
          action: "matter.propose_document_change",
          resource: {
            kind: "Document",
            id: targetDoc.id,
            matterId: matter.id,
            relativePath: targetDoc.relativePath,
            docState: "proposed_change"
          }
        })

        const parsed = nodePath.posix.parse(targetDoc.relativePath)
        const defaultRel = `Drafts/${parsed.name}.proposal-${Date.now()}${parsed.ext || ".txt"}`
        const ws = yield* workspace.getWorkspace
        const matterFolder = nodePath.resolve(ws.rootPath, "Matters", matter.slug)
        const safeTarget = yield* resolveSafeSubpath(matterFolder, input.relativePath?.trim() || defaultRel)
        const relPortable = nodePath.relative(matterFolder, safeTarget).replaceAll("\\", "/")

        return yield* registerDocument(ctx.actor, {
          scopeKind: "matter",
          matterId: matter.id,
          relativePath: relPortable,
          title: `${targetDoc.title} — Proposed Change (${input.summary.trim() || "Revision"})`,
          docType: "proposed_change",
          content: input.proposedContent,
          artifactRole: "proposed_change",
          originKind: ctx.assignment ? "agent_proposal" : "human_proposal",
          ...(ctx.assignment !== undefined ? { assignment: ctx.assignment } : {}),
          parentDocumentId: targetDoc.id,
          parentVersionNo: latest.versionNo
        })
      })

      const submitForApproval = Effect.fn("DocumentService.submitForApproval")(function*(
        ctx: BrokerContext,
        input: {
          readonly documentId: string
          readonly operation: string
          readonly proposedContent?: string
          readonly targetDocId?: string
          readonly expiresAt?: string
        }
      ) {
        const hist = yield* getDocumentHistory(ctx.actor, input.documentId)
        const doc = hist.document
        const latest = hist.versions[0]
        if (!latest) {
          return yield* new NotFound({ entity: "DocumentVersion", id: input.documentId })
        }
        if (doc.scopeKind !== "matter" || doc.matterId === null) {
          return yield* new Unauthorized({
            actorId: ctx.actor.userId,
            action: "matter.submit_for_approval",
            reason: "The matter broker only submits matter-scoped documents"
          })
        }

        yield* policy.enforce({
          assignment: ctx.assignment,
          actor: ctx.actor,
          capability: "matter.submit_for_approval",
          action: "matter.submit_for_approval",
          resource: {
            kind: "Document",
            id: doc.id,
            matterId: doc.matterId,
            scopeKind: "matter",
            relativePath: doc.relativePath,
            docState: doc.lifecycleState ?? "agent_working",
            docStatus: doc.status
          }
        })

        const targetDocId = input.targetDocId?.trim() || doc.parentDocumentId || doc.id
        let targetVersion = latest.versionNo
        if (targetDocId !== doc.id) {
          const targetHist = yield* getDocumentHistory(ctx.actor, targetDocId)
          targetVersion = targetHist.versions[0]?.versionNo ?? latest.versionNo
        }
        const contentHash =
          input.proposedContent !== undefined ? sha256Text(input.proposedContent) : latest.sha256

        return yield* approvals.requestApproval(ctx.actor, {
          assignmentId: ctx.assignment?.assignmentId ?? null,
          workerId: ctx.assignment?.workerId ?? null,
          matterId: doc.matterId,
          resource: "Document",
          operation: input.operation,
          targetDocId,
          targetVersion,
          contentHash,
          policyVersion: ctx.assignment?.policyVersion ?? "v1",
          expiresAt: input.expiresAt ?? null,
          correlationId: ctx.assignment?.correlationId ?? null
        })
      })

      return DocumentService.of({
        registerDocument,
        registerLegalSourceDocument,
        commitNewVersion,
        approveDocument,
        syncDocumentFromDisk,
        listDocuments,
        getDocumentHistory,
        resolveDocumentAbsolutePath,
        readDocumentBytes,
        extractDocumentText,
        exportDocumentPdf,
        openEditorSession,
        saveEditorVersion,
        createAnchor,
        listAnchors,
        replyToAnchor,
        resolveAnchor,
        diffDocuments,
        forkDocument,
        proposeMerge,
        applyMerge,
        listMerges,
        rejectMerge,
        listAssignedFiles,
        readEvidence,
        readDocument,
        extractText,
        createDraft,
        editOwnDraft,
        proposeDocumentChange,
        submitForApproval
      })
    })
  )
}
