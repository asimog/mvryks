import * as fs from "node:fs"
import { createRequire } from "node:module"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)

const findPackageRootUp = (startDir: string, expectedName?: string): string | null => {
  let dir = path.resolve(startDir)
  for (;;) {
    const pkgPath = path.join(dir, "package.json")
    if (fs.existsSync(pkgPath)) {
      if (!expectedName) return dir
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { readonly name?: unknown }
        if (parsed.name === expectedName) return dir
      } catch {
        // ignore invalid package.json
      }
    }
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

export const resolveAppRoot = (): string => {
  const selfDir = path.dirname(fileURLToPath(import.meta.url))
  return findPackageRootUp(selfDir, "mvryks") ?? path.resolve(selfDir, "../..")
}

export const resolveMaverickRuntimeRoot = (): string => {
  try {
    const pkgPath = require.resolve("@mvryks/maverick-runtime/package.json")
    return path.dirname(pkgPath)
  } catch {
    return path.join(resolveAppRoot(), "packages/maverick-runtime")
  }
}

export const resolveMaverickPackageRoot = (): string => {
  try {
    const entryPath = require.resolve("maverick")
    return findPackageRootUp(path.dirname(entryPath), "maverick") ?? path.resolve(path.dirname(entryPath), "..")
  } catch {
    return path.join(resolveAppRoot(), "packages/maverick")
  }
}
