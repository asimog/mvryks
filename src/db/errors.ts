import { StorageError } from "../domain/errors.ts"

export const toStorageError =
  (operation: string) =>
  (cause: unknown): StorageError =>
    new StorageError({
      operation,
      detail: cause instanceof Error ? cause.message : String(cause)
    })

export const isUniqueConstraintError = (cause: unknown): boolean => {
  if (typeof cause !== "object" || cause === null) return false
  const text = JSON.stringify(cause)
  return text.includes("UNIQUE") || text.includes("ConstraintError") || text.includes("UniqueViolation")
}
