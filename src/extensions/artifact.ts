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

const normalizeForCompare = (value: string): string => {
  const resolved = path.resolve(value)
  return process.platform === "win32" ? resolved.toLowerCase() : resolved
}

const isContained = (root: string, candidate: string): boolean => {
  const r = normalizeForCompare(root)
  const c = normalizeForCompare(candidate)
  const rel = path.relative(r, c)
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))
}

const assertSafeFile = (root: string, target: string): string => {
  const lstat = fs.lstatSync(target)
  if (lstat.isSymbolicLink() || !lstat.isFile()) {
    throw new Error(`Unsafe file or symbolic link at "${target}"`)
  }
  const realRoot = fs.realpathSync(root)
  const realTarget = fs.realpathSync(target)
  if (!isContained(realRoot, realTarget)) {
    throw new Error(`Path "${realTarget}" escapes "${realRoot}"`)
  }
  return realTarget
}

const listFiles = (root: string, current: string): Array<string> => {
  const realRoot = fs.realpathSync(root)
  const entries = fs.readdirSync(current, { withFileTypes: true })
  const files: Array<string> = []
  for (const entry of entries) {
    const absolute = path.join(current, entry.name)
    if (entry.isSymbolicLink() || fs.lstatSync(absolute).isSymbolicLink()) {
      throw new Error(`Symbolic links are not permitted in extension artifacts: "${absolute}"`)
    }
    const realEntry = fs.realpathSync(absolute)
    if (!isContained(realRoot, realEntry)) {
      throw new Error(`Extension artifact entry "${realEntry}" escapes root "${realRoot}"`)
    }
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
      const resolved = path.resolve(directory)
      if (!fs.existsSync(resolved)) {
        throw new Error(`Extension directory "${directory}" does not exist`)
      }
      const lstat = fs.lstatSync(resolved)
      if (lstat.isSymbolicLink() || !lstat.isDirectory()) {
        throw new Error(`Extension directory "${directory}" must be a regular non-symlink directory`)
      }
      const root = fs.realpathSync(resolved)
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
        filter: (src) => {
          if (IGNORED_DIRECTORIES.has(path.basename(src))) return false
          if (fs.lstatSync(src).isSymbolicLink()) {
            throw new Error(`Symbolic link forbidden when copying extension artifact: "${src}"`)
          }
          return true
        }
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
      const lstat = fs.lstatSync(resolved)
      if (lstat.isSymbolicLink()) {
        throw new Error(`Extension manifest path cannot be a symbolic link: "${targetPath}"`)
      }
      const canonical = fs.realpathSync(resolved)
      if (lstat.isDirectory()) {
        const yamlPath = path.join(canonical, "extension.yaml")
        const yamlAltPath = path.join(canonical, "manifest.yaml")
        const jsonPath = path.join(canonical, "extension.json")
        if (fs.existsSync(yamlPath)) {
          const safe = assertSafeFile(canonical, yamlPath)
          return { text: fs.readFileSync(safe, "utf8"), format: "yaml" as const, directory: canonical }
        }
        if (fs.existsSync(yamlAltPath)) {
          const safe = assertSafeFile(canonical, yamlAltPath)
          return { text: fs.readFileSync(safe, "utf8"), format: "yaml" as const, directory: canonical }
        }
        if (fs.existsSync(jsonPath)) {
          const safe = assertSafeFile(canonical, jsonPath)
          return { text: fs.readFileSync(safe, "utf8"), format: "json" as const, directory: canonical }
        }
        throw new Error(`No extension.yaml or extension.json found in "${canonical}"`)
      }
      const dir = path.dirname(canonical)
      const safe = assertSafeFile(dir, canonical)
      const format = safe.toLowerCase().endsWith(".json") ? ("json" as const) : ("yaml" as const)
      return { text: fs.readFileSync(safe, "utf8"), format, directory: dir }
    },
    catch: (err) =>
      new StorageError({
        operation: "ExtensionArtifact.readManifestText",
        detail: err instanceof Error ? err.message : String(err)
      })
  })
