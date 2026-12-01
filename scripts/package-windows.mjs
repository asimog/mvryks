#!/usr/bin/env node
/**
 * Builds a clean Windows install layout for mvryks + maverick-runtime + desktop + first-party packs.
 *
 * Program files are copied into `<out>/app`; mutable firm data is never placed there. At runtime the
 * packaged app resolves `~/.mvryks` (or MVRYKS_HOME) for SQLite, MaverickData, extensions and the
 * runtime discovery file, so upgrades cannot overwrite firm records.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import * as path from "node:path"

const root = path.resolve(process.argv[2] ?? process.cwd())
const outRoot = path.resolve(process.argv[3] ?? path.join(root, "dist-package", "mvryks"))
const appDir = path.join(outRoot, "app")

const packageJson = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
const runtimePackage = JSON.parse(
  readFileSync(path.join(root, "packages", "maverick-runtime", "package.json"), "utf8")
)

const required = [
  "src",
  "packages/maverick-runtime/dist",
  "packages/extensions",
  "package.json",
  "package-lock.json"
]
const missing = required.filter((entry) => !existsSync(path.join(root, entry)))
if (missing.length > 0) {
  console.error(`Cannot package: missing ${missing.join(", ")}. Run the builds first.`)
  process.exit(1)
}

rmSync(outRoot, { recursive: true, force: true })
mkdirSync(appDir, { recursive: true })

for (const entry of required) {
  const source = path.join(root, entry)
  const relative = entry.replace(/[\\/]/g, path.sep)
  cpSync(source, path.join(appDir, relative), { recursive: true })
}

for (const candidate of ["dist/desktop-renderer", "dist-renderer", "apps/desktop/dist", "apps/desktop/dist-renderer"]) {
  const source = path.join(root, candidate)
  if (existsSync(source)) {
    cpSync(source, path.join(appDir, "desktop-renderer"), { recursive: true })
    break
  }
}

const manifest = {
  schemaVersion: 1,
  packagedAt: new Date().toISOString(),
  product: packageJson.name,
  version: packageJson.version,
  runtime: { name: runtimePackage.name, version: runtimePackage.version },
  layout: {
    appDir,
    dataRoot: "%USERPROFILE%/.mvryks",
    database: "%USERPROFILE%/.mvryks/mvryks.db",
    maverickData: "%USERPROFILE%/.mvryks/MaverickData",
    agentDir: "%USERPROFILE%/.maverick/agent",
    extensions: "%USERPROFILE%/.mvryks/Extensions"
  },
  packs: ["knowledge-rag", "research-studio", "india-legal", "litigation-practice", "contract-practice"]
}

writeFileSync(path.join(outRoot, "build-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8")
console.log(`Packaged ${manifest.product}@${manifest.version} -> ${outRoot}`)
console.log("Mutable data stays under %USERPROFILE%\\.mvryks (never inside app/).")
