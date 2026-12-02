import * as fs from "node:fs"
import * as path from "node:path"

export type PlatformKey = "win-x64" | "win-arm64" | "linux-x64" | "linux-arm64" | "mac-arm64"

export type EditorDocKind = "word" | "cell" | "pdf" | "text"

export interface EuroOfficePaths {
  readonly root: string
  readonly editors: string
  readonly webApps: string
  readonly sdkjs: string
  readonly converter: string
  readonly x2t: string
  readonly fonts: string
  readonly dictionaries: string
  readonly lock: string
}

export const platformKey = (
  platform: string = process.platform,
  arch: string = process.arch
): PlatformKey => {
  if (platform === "win32" && arch === "x64") return "win-x64"
  if (platform === "win32" && arch === "arm64") return "win-arm64"
  if (platform === "linux" && arch === "x64") return "linux-x64"
  if (platform === "linux" && arch === "arm64") return "linux-arm64"
  if (platform === "darwin" && arch === "arm64") return "mac-arm64"
  return "win-x64"
}

export const euroOfficePaths = (
  root: string,
  platform: string = process.platform
): EuroOfficePaths => {
  const exe = platform === "win32" ? "x2t.exe" : "x2t"
  return {
    root,
    editors: path.join(root, "editors"),
    webApps: path.join(root, "editors", "web-apps"),
    sdkjs: path.join(root, "editors", "sdkjs"),
    converter: path.join(root, "converter"),
    x2t: path.join(root, "converter", exe),
    fonts: path.join(root, "fonts"),
    dictionaries: path.join(root, "dictionaries"),
    lock: path.join(root, "vendor.lock.json")
  }
}

export const resolveEuroOfficeRoot = (overrideRoot?: string): string => {
  if (overrideRoot && overrideRoot.trim().length > 0) {
    return path.resolve(overrideRoot.trim())
  }
  const envRoot = process.env.MVRYKS_EURO_OFFICE_ROOT?.trim()
  if (envRoot) {
    return path.resolve(envRoot)
  }
  const key = platformKey()
  const candidates = [
    path.resolve("resources", "euro-office", key),
    path.resolve("..", "..", "resources", "euro-office", key)
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return candidates[0]!
}

export const detectEditorDocKind = (relativePath: string): EditorDocKind | null => {
  const ext = path.extname(relativePath).toLowerCase()
  switch (ext) {
    case ".docx":
    case ".doc":
    case ".odt":
    case ".rtf":
      return "word"
    case ".xlsx":
    case ".xls":
    case ".ods":
    case ".csv":
      return "cell"
    case ".pdf":
      return "pdf"
    case ".txt":
    case ".md":
    case ".json":
    case ".xml":
    case ".yaml":
    case ".yml":
    case ".log":
    case ".html":
    case ".htm":
      return "text"
    default:
      return null
  }
}

export const isBinaryDocumentKind = (relativePath: string): boolean => {
  const ext = path.extname(relativePath).toLowerCase()
  return ext !== ".txt" && ext !== ".md" && ext !== ".csv"
}
