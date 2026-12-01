import { createHash } from "node:crypto"
import * as fs from "node:fs"
import * as path from "node:path"
import * as Effect from "effect/Effect"
import { StorageError } from "../domain/errors.ts"

export const sha256Hex = (value: string | Uint8Array): string =>
  createHash("sha256").update(value).digest("hex")

export interface ArtifactFile {
  readonly relativePath: string
  readonly sha256: string
  readonly byteSize: number
}

export interface ArtifactDigest {
  readonly artifactHash: string
  readonly files: ReadonlyArray<ArtifactFile>
}

const IGNORED_DIRECTORIES = new Set(["node_modules", ".git", "dist", "coverage"])

const listFiles = (root: string, current: string): Array<string> => {
  const entries = fs.readdirSync(current, { withFileTypes: true })
  const files: Array<string> = []
  for (const entry of entries) {
    const absolute = path.join(current, entry.name)
    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORIES.has(entry.name)) continue
      files.push(...listFiles(root, absolute))
    } else if (entry.isFile()) {
      files.push(path.relative(root, absolute).replaceAll("\\", "/"))
    }
  }
  return files
}

/**
 * Deterministic artifact digest: SHA-256 over sorted `relativePath\0sha256\n` rows.
 * Used to bind an approval and an installed version to exact extension bytes.
 */
export const hashDirectory = (directory: string): Effect.Effect<ArtifactDigest, StorageError> =>
  Effect.try({
    try: () => {
      const root = path.resolve(directory)
      if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
        throw new Error(`Extension directory "${directory}" does not exist`)
      }
      const relativePaths = listFiles(root, root).sort()
      const files: Array<ArtifactFile> = relativePaths.map((relativePath) => {
        const bytes = fs.readFileSync(path.join(root, relativePath))
        return {
          relativePath,
          sha256: sha256Hex(bytes),
          byteSize: bytes.byteLength
        }
      })
      const digest = files.map((file) => `${file.relativePath}\0${file.sha256}`).join("\n")
      return { artifactHash: sha256Hex(digest), files }
    },
    catch: (err) =>
      new StorageError({
        operation: "ExtensionArtifact.hashDirectory",
        detail: err instanceof Error ? err.message : String(err)
      })
  })

export const copyDirectory = (source: string, target: string): Effect.Effect<void, StorageError> =>
  Effect.try({
    try: () => {
      fs.rmSync(target, { recursive: true, force: true })
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.cpSync(source, target, {
        recursive: true,
        filter: (src) => !IGNORED_DIRECTORIES.has(path.basename(src))
      })
    },
    catch: (err) =>
      new StorageError({
        operation: "ExtensionArtifact.copyDirectory",
        detail: err instanceof Error ? err.message : String(err)
      })
  })

export const readManifestText = (
  targetPath: string
): Effect.Effect<{ text: string; format: "yaml" | "json"; directory: string }, StorageError> =>
  Effect.try({
    try: () => {
      const resolved = path.resolve(targetPath)
      const stat = fs.statSync(resolved)
      if (stat.isDirectory()) {
        const yamlPath = path.join(resolved, "extension.yaml")
        const yamlAltPath = path.join(resolved, "manifest.yaml")
        const jsonPath = path.join(resolved, "extension.json")
        if (fs.existsSync(yamlPath)) {
          return { text: fs.readFileSync(yamlPath, "utf8"), format: "yaml" as const, directory: resolved }
        }
        if (fs.existsSync(yamlAltPath)) {
          return { text: fs.readFileSync(yamlAltPath, "utf8"), format: "yaml" as const, directory: resolved }
        }
        if (fs.existsSync(jsonPath)) {
          return { text: fs.readFileSync(jsonPath, "utf8"), format: "json" as const, directory: resolved }
        }
        throw new Error(`No extension.yaml or extension.json found in "${resolved}"`)
      }
      const format = resolved.toLowerCase().endsWith(".json") ? ("json" as const) : ("yaml" as const)
      return { text: fs.readFileSync(resolved, "utf8"), format, directory: path.dirname(resolved) }
    },
    catch: (err) =>
      new StorageError({
        operation: "ExtensionArtifact.readManifestText",
        detail: err instanceof Error ? err.message : String(err)
      })
  })
