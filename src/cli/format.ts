import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import { CliError, CliOutput } from "effect/cli"
import type { DomainError } from "../domain/errors.ts"

export interface CliErrorPayload {
  readonly tag: string
  readonly code: number
  readonly message: string
  readonly detail: unknown
}

export type CliJsonEnvelope<T = unknown> =
  | {
      readonly ok: true
      readonly data: T
    }
  | {
      readonly ok: false
      readonly error: CliErrorPayload
    }

const isRecord = (u: unknown): u is Record<string, unknown> => typeof u === "object" && u !== null

const getDomainTag = (error: unknown): DomainError["_tag"] | null => {
  if (!isRecord(error) || typeof error._tag !== "string") return null
  switch (error._tag) {
    case "Unauthorized":
    case "NotFound":
    case "ValidationFailed":
    case "ShareUnavailable":
    case "FileConflict":
    case "ApprovalRequired":
    case "StorageError":
      return error._tag
    default:
      return null
  }
}

export const mapErrorToExitCode = (error: unknown): number => {
  if (CliError.isCliError(error)) {
    return 2
  }
  const tag = getDomainTag(error)
  switch (tag) {
    case "ValidationFailed":
      return 2
    case "Unauthorized":
    case "ApprovalRequired":
      return 3
    case "NotFound":
    case "ShareUnavailable":
      return 4
    case "FileConflict":
      return 5
    case "StorageError":
      return 1
    case null:
      return 1
  }
}

export const formatErrorPayload = (error: unknown): CliErrorPayload => {
  if (CliError.isCliError(error)) {
    if (error._tag === "ShowHelp") {
      const message =
        error.errors.length > 0
          ? error.errors.map((e) => e.message).join("; ")
          : `Incomplete or invalid command "${error.commandPath.join(" ")}"`
      return {
        tag: "CliError",
        code: 2,
        message,
        detail: {
          cliTag: error._tag,
          commandPath: error.commandPath,
          errors: error.errors.map((e) => ({ tag: e._tag, message: e.message }))
        }
      }
    }
    return {
      tag: "CliError",
      code: 2,
      message: error.message,
      detail: {
        cliTag: error._tag
      }
    }
  }

  const tag = getDomainTag(error)
  if (tag !== null) {
    const err = error as DomainError
    switch (err._tag) {
      case "Unauthorized":
        return {
          tag: err._tag,
          code: 3,
          message: err.reason,
          detail: { actorId: err.actorId, action: err.action, reason: err.reason }
        }
      case "ApprovalRequired":
        return {
          tag: err._tag,
          code: 3,
          message: `${err.action} on ${err.subjectKind} ${err.subjectId}`,
          detail: { subjectKind: err.subjectKind, subjectId: err.subjectId, action: err.action }
        }
      case "NotFound":
        return {
          tag: err._tag,
          code: 4,
          message: `${err.entity} "${err.id}" was not found`,
          detail: { entity: err.entity, id: err.id }
        }
      case "ShareUnavailable":
        return {
          tag: err._tag,
          code: 4,
          message: `${err.path}: ${err.reason}`,
          detail: { path: err.path, reason: err.reason }
        }
      case "ValidationFailed":
        return {
          tag: err._tag,
          code: 2,
          message: `${err.field}: ${err.reason}`,
          detail: { field: err.field, reason: err.reason }
        }
      case "FileConflict":
        return {
          tag: err._tag,
          code: 5,
          message: `${err.relativePath}: expected ${err.expectedSha256}, actual ${err.actualSha256}`,
          detail: {
            documentId: err.documentId,
            relativePath: err.relativePath,
            expectedSha256: err.expectedSha256,
            actualSha256: err.actualSha256
          }
        }
      case "StorageError":
        return {
          tag: err._tag,
          code: 1,
          message: `${err.operation}: ${err.detail}`,
          detail: { operation: err.operation, detail: err.detail }
        }
    }
  }

  const message = error instanceof Error ? error.message : String(error)
  const detail = error instanceof Error ? { name: error.name, message: error.message } : { cause: String(error) }
  return {
    tag: "UnexpectedError",
    code: 1,
    message,
    detail
  }
}

const formatScalar = (value: unknown): string => {
  if (value === null || value === undefined) return "-"
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value)
  }
  return JSON.stringify(value)
}

export const formatHumanValue = (data: unknown): string => {
  if (data === null || data === undefined) return "(none)"
  if (typeof data === "string" || typeof data === "number" || typeof data === "boolean") {
    return String(data)
  }
  if (Array.isArray(data)) {
    if (data.length === 0) return "(none)"
    if (data.every((item) => isRecord(item))) {
      const rows = data as ReadonlyArray<Record<string, unknown>>
      const preferredKeys = ["id", "name", "handle", "title", "slug", "status", "role", "kind", "at", "relativePath"]
      const firstKeys = Object.keys(rows[0] ?? {})
      const selectedKeys = [
        ...preferredKeys.filter((k) => firstKeys.includes(k)),
        ...firstKeys.filter((k) => !preferredKeys.includes(k))
      ].slice(0, 6)
      if (selectedKeys.length > 0) {
        const header = selectedKeys.join(" | ")
        const lines = rows.map((row) => selectedKeys.map((k) => formatScalar(row[k])).join(" | "))
        return [header, "-".repeat(Math.min(header.length, 80)), ...lines].join("\n")
      }
    }
    return JSON.stringify(data, null, 2)
  }
  return JSON.stringify(data, null, 2)
}

export const emitSuccess = (data: unknown, json: boolean): Effect.Effect<void> =>
  Console.log(json ? JSON.stringify({ ok: true, data }, null, 2) : formatHumanValue(data))

export const emitErrorSync = (error: unknown, json: boolean): number => {
  const payload = formatErrorPayload(error)
  if (json) {
    process.stdout.write(`${JSON.stringify({ ok: false, error: payload }, null, 2)}\n`)
  } else {
    process.stderr.write(`Error [${payload.tag}]: ${payload.message}\n`)
  }
  return payload.code
}

export const makeJsonSafePresenterLayer = (jsonMode: boolean) =>
  CliOutput.layerPresenter({
    present: (event) => {
      if (jsonMode) {
        if (event._tag === "InvalidInvocation" || (event._tag === "Help" && event.reason === "Implicit")) {
          return Effect.void
        }
        if (event._tag === "Version") {
          return Console.log(JSON.stringify({ ok: true, data: { name: event.name, version: event.version } }, null, 2))
        }
      }
      return CliOutput.defaultPresenter.present(event)
    }
  })
