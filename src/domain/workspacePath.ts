import * as nodePath from "node:path"

/** Reject Windows UNC/device paths and POSIX network-style roots. */
export const isUncPath = (value: string): boolean =>
  /^[\\/]{2}/.test(value) || /^[A-Za-z]:[\\/]{2}/.test(value)

/**
 * A firm workspace must be an ordinary local folder outside the installed code
 * tree. We reject roots inside the install/CWD (which would mix mutable records
 * with program files) and drive roots, but allow a parent such as `C:\dev`.
 */
export function isUnsafeWorkspaceRoot(rootPath: string, installRoot: string): boolean {
  if (rootPath.trim().length === 0) return true
  if (isUncPath(rootPath)) return true
  const root = nodePath.resolve(rootPath)
  const install = nodePath.resolve(installRoot)
  if (root === nodePath.parse(root).root) return true
  const rel = nodePath.relative(install, root)
  return rel === "" || (!rel.startsWith("..") && !nodePath.isAbsolute(rel))
}
