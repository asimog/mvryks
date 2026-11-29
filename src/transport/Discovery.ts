import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"

export interface RuntimeDiscoveryInfo {
  readonly pid: number
  readonly port: number
  readonly dbPath: string
  readonly token: string
  readonly startedAt: string
}

export const resolveRuntimeFilePath = (override?: string): string =>
  override?.trim() ||
  process.env.MVRYKS_RUNTIME_FILE?.trim() ||
  path.join(os.homedir(), ".mvryks", "runtime.json")

export const readRuntimeDiscovery = (runtimeFile?: string): RuntimeDiscoveryInfo | null => {
  const target = resolveRuntimeFilePath(runtimeFile)
  try {
    if (!fs.existsSync(target)) return null
    const raw = JSON.parse(fs.readFileSync(target, "utf8")) as Partial<RuntimeDiscoveryInfo>
    if (
      typeof raw.pid === "number" &&
      typeof raw.port === "number" &&
      typeof raw.dbPath === "string" &&
      typeof raw.token === "string" &&
      typeof raw.startedAt === "string"
    ) {
      return raw as RuntimeDiscoveryInfo
    }
    return null
  } catch {
    return null
  }
}

export const pathsMatch = (a: string, b: string): boolean => {
  const ra = path.resolve(a)
  const rb = path.resolve(b)
  return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb
}
