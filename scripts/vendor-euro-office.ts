/**
 * Stage and reduce the official Euro-Office 9.3.8 DesktopEditors runtime for mvryks.
 *
 * Usage:
 *   node scripts/vendor-euro-office.ts --from <zip-or-dir>   stage & prune from local zip or extracted folder
 *   node scripts/vendor-euro-office.ts --verify                verify staged runtime in resources/euro-office/<platform>
 *   node scripts/vendor-euro-office.ts                         auto-detect local cache/temp zip or download release
 */
import { createHash } from "node:crypto"
import { createReadStream, createWriteStream, existsSync } from "node:fs"
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises"
import { spawn } from "node:child_process"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import * as os from "node:os"
import * as path from "node:path"
import { euroOfficePaths, platformKey, type PlatformKey } from "../src/services/EuroOfficePlatform.ts"

interface Manifest {
  readonly source: string
  readonly tag: string
  readonly commit: string
  readonly keepRoots: ReadonlyArray<string>
  readonly keepSdk: ReadonlyArray<string>
  readonly keepApps: ReadonlyArray<string>
  readonly keepEmptyTemplates: ReadonlyArray<string>
  readonly required: ReadonlyArray<string>
  readonly assets: Partial<Record<PlatformKey, { readonly name: string; readonly size: number; readonly sha256: string }>>
}

const repo = path.resolve(import.meta.dirname, "..")
const manifest = JSON.parse(await readFile(path.join(repo, "scripts", "euro-office.manifest.json"), "utf8")) as Manifest

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const fail = (message: string): never => {
  console.error(`vendor-euro-office: ${message}`)
  process.exit(1)
}

const sha256 = async (file: string): Promise<string> => {
  const hash = createHash("sha256")
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk as Buffer)
  }
  return hash.digest("hex")
}

const run = (cmd: string, args: ReadonlyArray<string>): Promise<void> =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, [...args], { stdio: ["ignore", "inherit", "inherit"] })
    child.on("error", reject)
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))))
  })

const tarBinary = (): string => {
  if (process.platform === "win32") {
    return path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe")
  }
  return "tar"
}

const download = async (url: string, target: string): Promise<void> => {
  console.log(`downloading ${url}`)
  const response = await fetch(url, { redirect: "follow" })
  if (!response.ok || !response.body) fail(`download failed: HTTP ${response.status}`)
  const part = `${target}.part`
  await pipeline(Readable.fromWeb(response.body as never), createWriteStream(part))
  await rename(part, target)
}

const keepSdkSet = new Set(manifest.keepSdk)
const keepAppsSet = new Set(manifest.keepApps)
const keepEmptySet = new Set(manifest.keepEmptyTemplates)
const keepRootSet = new Set(manifest.keepRoots)

const shouldKeepDir = (relParts: ReadonlyArray<string>): boolean => {
  if (relParts.length === 0) return true
  const root = relParts[0]
  if (!root || !keepRootSet.has(root)) return false

  if (root === "editors" && relParts.length >= 2) {
    if (relParts[1] === "sdkjs" && relParts.length >= 3) {
      if (relParts[2] === "develop" || !keepSdkSet.has(relParts[2]!)) return false
    }
    if (relParts[1] === "web-apps" && relParts.length >= 4 && relParts[2] === "apps") {
      if (!keepAppsSet.has(relParts[3]!)) return false
    }
  }

  if (root === "converter" && relParts.length >= 3) {
    if (relParts[1] === "templates") {
      if (relParts[2] !== "EN") return false
      if (relParts.length >= 4 && relParts[3] === "Presentation") return false
    }
    if (relParts[1] === "empty" && !keepEmptySet.has(relParts[2]!)) return false
  }

  if (root === "dictionaries" && relParts.length >= 2 && !relParts[1]!.startsWith("en_")) {
    return false
  }

  const helpIdx = relParts.indexOf("help")
  if (helpIdx >= 0 && relParts.length > helpIdx + 1) {
    const lang = relParts[helpIdx + 1]
    if (lang !== "en" && lang !== "images") return false
  }

  return true
}

const shouldKeepFile = (relParts: ReadonlyArray<string>, fileName: string): boolean => {
  if (!shouldKeepDir(relParts)) return false
  if (relParts[relParts.length - 1] === "locale" && fileName !== "en.json") return false
  if (relParts[relParts.length - 1] === "formula-lang" && !fileName.startsWith("en")) return false
  return true
}

const copyReducedTree = async (srcRoot: string, destRoot: string): Promise<{ files: number; bytes: number }> => {
  let files = 0
  let bytes = 0

  const walk = async (relParts: ReadonlyArray<string>): Promise<void> => {
    const curSrc = path.join(srcRoot, ...relParts)
    const entries = await readdir(curSrc, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const nextParts = [...relParts, entry.name]
        if (!shouldKeepDir(nextParts)) continue
        await mkdir(path.join(destRoot, ...nextParts), { recursive: true })
        await walk(nextParts)
      } else if (entry.isFile()) {
        if (!shouldKeepFile(relParts, entry.name)) continue
        const targetDir = path.join(destRoot, ...relParts)
        await mkdir(targetDir, { recursive: true })
        const srcFile = path.join(curSrc, entry.name)
        const dstFile = path.join(targetDir, entry.name)
        await copyFile(srcFile, dstFile)
        const st = await stat(dstFile)
        files += 1
        bytes += st.size
      }
    }
  }

  for (const root of manifest.keepRoots) {
    const rootDir = path.join(srcRoot, root)
    if (!existsSync(rootDir)) fail(`missing required folder "${root}" in source ${srcRoot}`)
    await mkdir(path.join(destRoot, root), { recursive: true })
    await walk([root])
  }

  return { files, bytes }
}

const verify = async (dest: string, key: PlatformKey): Promise<void> => {
  const p = euroOfficePaths(dest, key.startsWith("win") ? "win32" : "posix")
  const missing = [...manifest.required.map((r) => path.join(dest, r)), p.x2t].filter((f) => !existsSync(f))
  if (missing.length > 0) {
    fail(`missing in ${dest}:\n  ${missing.join("\n  ")}`)
  }
  const sdk = await readFile(path.join(dest, "editors", "sdkjs", "word", "sdk-all-min.js"), "utf8")
  for (const needle of ["getJsApi", "SetTrackRevisions"]) {
    if (!sdk.includes(needle)) fail(`Word engine missing ${needle}`)
  }
  console.log(`OK: ${dest} holds reduced Euro-Office ${manifest.tag} for ${key}`)
}

const key = platformKey()
const asset = manifest.assets[key]
if (!asset) fail(`no asset declared in manifest for ${key}`)
const dest = path.join(repo, "resources", "euro-office", key)

if (process.argv.includes("--verify")) {
  await verify(dest, key)
  process.exit(0)
}

const lockFile = euroOfficePaths(dest).lock
if (existsSync(lockFile) && !process.argv.includes("--force")) {
  const lock = JSON.parse(await readFile(lockFile, "utf8")) as { tag: string; sha256: string }
  if (lock.tag === manifest.tag && lock.sha256 === asset.sha256) {
    await verify(dest, key)
    process.exit(0)
  }
}

const localTempZip = path.join(
  os.homedir(),
  "AppData",
  "Local",
  "Temp",
  "opencode",
  "eurooffice-9.3.8",
  "windows-x64.zip"
)
const localCacheZip = path.join(repo, ".vendor-cache", asset.name)

let sourceInput = arg("--from")
if (!sourceInput) {
  if (existsSync(localCacheZip) && (await stat(localCacheZip)).size === asset.size) {
    sourceInput = localCacheZip
  } else if (existsSync(localTempZip) && (await stat(localTempZip)).size === asset.size) {
    sourceInput = localTempZip
  } else {
    await mkdir(path.dirname(localCacheZip), { recursive: true })
    await download(`${manifest.source}/releases/download/${manifest.tag}/${asset.name}`, localCacheZip)
    sourceInput = localCacheZip
  }
}

const work = path.join(repo, "resources", "euro-office", `.staging-${key}`)
await rm(work, { recursive: true, force: true })
const rawExtract = path.join(work, "raw")
const staging = path.join(work, "release")

let extractedRoot: string
const inputStat = await stat(sourceInput)
if (inputStat.isDirectory()) {
  extractedRoot = sourceInput
  console.log(`reducing from directory ${sourceInput}`)
} else {
  console.log(`checking sha256 of ${sourceInput}`)
  const actual = await sha256(sourceInput)
  if (actual !== asset.sha256) {
    fail(`sha256 mismatch for ${sourceInput}: expected ${asset.sha256}, got ${actual}`)
  }
  await mkdir(rawExtract, { recursive: true })
  console.log(`extracting ${manifest.keepRoots.join(", ")} from ${sourceInput}`)
  await run(tarBinary(), ["-xf", sourceInput, "-C", rawExtract, ...manifest.keepRoots])
  extractedRoot = rawExtract
}

const stats = await copyReducedTree(extractedRoot, staging)
await copyFile(path.join(repo, "NOTICE"), path.join(staging, "NOTICE"))
await writeFile(
  path.join(staging, "vendor.lock.json"),
  JSON.stringify(
    {
      source: manifest.source,
      tag: manifest.tag,
      commit: manifest.commit,
      platform: key,
      asset: asset.name,
      sha256: asset.sha256,
      reducedFiles: stats.files,
      reducedBytes: stats.bytes,
      stagedAt: new Date().toISOString()
    },
    null,
    2
  )
)

await verify(staging, key)
await rm(dest, { recursive: true, force: true })
await rename(staging, dest)
await rm(work, { recursive: true, force: true })
await verify(dest, key)
console.log(
  `Staged ${stats.files} files (${(stats.bytes / (1024 * 1024)).toFixed(1)} MiB) into ${dest}`
)
