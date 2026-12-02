import { Schema } from "effect"

export class Unauthorized extends Schema.TaggedError<Unauthorized, { readonly brand: unique symbol }>()(
  "Unauthorized",
  {
    actorId: Schema.String,
    action: Schema.String,
    reason: Schema.String
  }
) {}

export class NotFound extends Schema.TaggedError<NotFound, { readonly brand: unique symbol }>()(
  "NotFound",
  {
    entity: Schema.String,
    id: Schema.String
  }
) {}

export class ValidationFailed extends Schema.TaggedError<ValidationFailed, { readonly brand: unique symbol }>()(
  "ValidationFailed",
  {
    field: Schema.String,
    reason: Schema.String
  }
) {}

export class ShareUnavailable extends Schema.TaggedError<ShareUnavailable, { readonly brand: unique symbol }>()(
  "ShareUnavailable",
  {
    path: Schema.String,
    reason: Schema.String
  }
) {}

export class FileConflict extends Schema.TaggedError<FileConflict, { readonly brand: unique symbol }>()(
  "FileConflict",
  {
    documentId: Schema.String,
    relativePath: Schema.String,
    expectedSha256: Schema.String,
    actualSha256: Schema.String
  }
) {}

export class ApprovalRequired extends Schema.TaggedError<ApprovalRequired, { readonly brand: unique symbol }>()(
  "ApprovalRequired",
  {
    subjectKind: Schema.String,
    subjectId: Schema.String,
    action: Schema.String,
    contentHash: Schema.optional(Schema.String),
    targetDocId: Schema.optional(Schema.String),
    targetVersion: Schema.optional(Schema.Finite)
  }
) {}

export class StorageError extends Schema.TaggedError<StorageError, { readonly brand: unique symbol }>()(
  "StorageError",
  {
    operation: Schema.String,
    detail: Schema.String
  }
) {}

export type DomainError =
  | Unauthorized
  | NotFound
  | ValidationFailed
  | ShareUnavailable
  | FileConflict
  | ApprovalRequired
  | StorageError
