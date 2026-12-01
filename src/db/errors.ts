import { StorageError } from "../domain/errors.ts"

const describeCause = (cause: unknown): string => {
  const parts: Array<string> = []
  let current: unknown = cause
  for (let depth = 0; depth < 4; depth++) {
    if (current instanceof Error) {
      if (current.message) parts.push(current.message)
      current = (current as { readonly cause?: unknown }).cause
      continue
    }
    if (typeof current === "object" && current !== null) {
      const record = current as Record<string, unknown>
      const message =
        typeof record.detail === "string"
          ? record.detail
          : typeof record.message === "string"
            ? record.message
            : undefined
      if (message) parts.push(message)
      current = record.cause ?? record.reason
      continue
    }
    if (typeof current === "string" && current) parts.push(current)
    break
  }
  return parts.filter((part) => part.length > 0).join(": ") || String(cause)
}

export const toStorageError =
  (operation: string) =>
  (cause: unknown): StorageError =>
    new StorageError({
      operation,
      detail: describeCause(cause)
    })

export const isUniqueConstraintError = (cause: unknown): boolean => {
  if (typeof cause !== "object" || cause === null) return false
  const text = JSON.stringify(cause)
  return text.includes("UNIQUE") || text.includes("ConstraintError") || text.includes("UniqueViolation")
}
