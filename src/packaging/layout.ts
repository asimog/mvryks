import * as path from "node:path"

export interface DataLayoutInput {
  readonly installDir: string
  readonly homeDir: string
  readonly env?: Readonly<Record<string, string | undefined>>
}

export interface DataLayout {
  readonly installDir: string
  readonly databasePath: string
  readonly maverickDataRoot: string
  readonly agentDir: string
  readonly extensionsRoot: string
  readonly runtimeFile: string
}

/**
 * Clean-install invariant: every mutable artifact lives outside the installation directory so an
 * upgrade can replace program files without touching firm data.
 */
export const resolveDataLayout = (input: DataLayoutInput): DataLayout => {
  const env = input.env ?? {}
  const installDir = path.resolve(input.installDir)
  const userRoot = env.MVRYKS_HOME?.trim()
    ? path.resolve(env.MVRYKS_HOME.trim())
    : path.join(path.resolve(input.homeDir), ".mvryks")
  const databasePath = env.MVRYKS_DB?.trim()
    ? path.resolve(env.MVRYKS_DB.trim())
    : path.join(userRoot, "mvryks.db")
  const maverickDataRoot = path.join(userRoot, "MaverickData")
  const agentDir = env.MAVERICK_CODING_AGENT_DIR?.trim()
    ? path.resolve(env.MAVERICK_CODING_AGENT_DIR.trim())
    : path.join(path.resolve(input.homeDir), ".maverick", "agent")
  const extensionsRoot = path.join(userRoot, "Extensions")
  const runtimeFile = env.MVRYKS_RUNTIME_FILE?.trim()
    ? path.resolve(env.MVRYKS_RUNTIME_FILE.trim())
    : path.join(userRoot, "runtime.json")
  return { installDir, databasePath, maverickDataRoot, agentDir, extensionsRoot, runtimeFile }
}

export const isOutsideInstallDir = (layout: DataLayout): boolean => {
  const relative = (target: string) => path.relative(layout.installDir, target)
  return [layout.databasePath, layout.maverickDataRoot, layout.agentDir, layout.extensionsRoot, layout.runtimeFile].every(
    (target) => {
      const rel = relative(target)
      return rel.startsWith("..") || path.isAbsolute(rel)
    }
  )
}
