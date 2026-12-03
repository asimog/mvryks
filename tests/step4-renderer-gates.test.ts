import { describe, expect, it } from "vitest"
import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const checkerPath = path.join(repoRoot, "tools/check-renderer.mjs")

interface RendererViolation {
  readonly file: string
  readonly line: number
  readonly rule: string
  readonly source: string
  readonly message: string
}

interface RendererReport {
  readonly ok: boolean
  readonly root: string
  readonly violations: ReadonlyArray<RendererViolation>
}

const runRendererChecker = (root: string = repoRoot): RendererReport => {
  const result = spawnSync(process.execPath, [checkerPath, "--json", "--root", root], {
    cwd: repoRoot,
    encoding: "utf8"
  })
  expect(result.error, "tools/check-renderer.mjs must exist and run").toBeUndefined()
  const stdout = result.stdout.trim()
  expect(stdout, result.stderr).not.toBe("")
  return JSON.parse(stdout) as RendererReport
}

const withSyntheticRoot = (files: Readonly<Record<string, string>>, run: (root: string) => void): void => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-step4-gate-"))
  try {
    for (const [relative, content] of Object.entries(files)) {
      const target = path.join(dir, relative)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, content, "utf8")
    }
    run(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

describe("Step 4: client-framework workspace package (D9 Option B)", () => {
  it("defines packages/client-framework as a private, source-only workspace package", () => {
    const pkgPath = path.join(repoRoot, "packages/client-framework/package.json")
    expect(fs.existsSync(pkgPath)).toBe(true)
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
      readonly name: string
      readonly private: boolean
      readonly main: string
      readonly dependencies?: Record<string, string>
    }
    expect(pkg.name).toBe("@mvryks/client-framework")
    expect(pkg.private).toBe(true)
    expect(pkg.main).toBe("./src/index.ts")
    expect(fs.existsSync(path.join(repoRoot, "packages/client-framework/src/index.ts"))).toBe(true)
    expect(pkg.dependencies ?? {}).toEqual({})
  })
})

describe("Step 4: renderer architecture and boundary gates", () => {
  it("passes check-renderer on the real repository", () => {
    const report = runRendererChecker()
    expect(report.violations).toEqual([])
    expect(report.ok).toBe(true)
  })

  it("enforces renderer directory topology (shell, client, features, shared)", () => {
    for (const rel of [
      "apps/desktop/shared/ipc.ts",
      "apps/desktop/shared/channels.ts",
      "apps/desktop/src/client/commands.ts",
      "apps/desktop/src/client/session.ts",
      "apps/desktop/src/client/events.ts",
      "apps/desktop/src/shell/AppShell.tsx",
      "apps/desktop/src/features/editor/bridge.ts"
    ]) {
      expect(fs.existsSync(path.join(repoRoot, rel)), rel).toBe(true)
    }
  })

  it("catches synthetic violations of framework, node, main-renderer, useEffect, raw-channel and cycle gates", () => {
    withSyntheticRoot(
      {
        "packages/client-framework/src/bad.ts":
          'import { AppShell } from "../../../apps/desktop/src/shell/AppShell"\nexport const x = AppShell\n',
        "apps/desktop/src/features/bad-node.tsx":
          'import * as fs from "node:fs"\nexport const bad = fs.existsSync\n',
        "apps/desktop/src/features/bad-bare-node.tsx":
          'import * as path from "path"\nexport const badPath = path.join\n',
        "apps/desktop/shared/bad-shared.ts":
          'import { readFileSync } from "fs"\nexport const badShared = readFileSync\n',
        "apps/desktop/src/features/bad-effect.tsx":
          'import { useEffect } from "react"\nexport function Bad() { useEffect(() => {}, []); return null }\n',
        "apps/desktop/src/features/bad-channel.tsx":
          'export async function bad() { return window.mvryks.invoke("mvryks:matter:list", {}) }\n',
        "apps/desktop/src/shell/bad-feature-import.tsx":
          'import { DocumentsPanel } from "../features/documents/DocumentsPanel"\nexport const badFeature = DocumentsPanel\n',
        "apps/desktop/electron/bad-main.ts":
          'import { AppShell } from "../src/shell/AppShell"\nexport const y = AppShell\n',
        "apps/desktop/src/shell/cycle-a.ts": 'import { b } from "./cycle-b"\nexport const a = () => b\n',
        "apps/desktop/src/shell/cycle-b.ts": 'import { a } from "./cycle-a"\nexport const b = () => a\n'
      },
      (root) => {
        const report = runRendererChecker(root)
        expect(report.ok).toBe(false)
        const rules = new Set(report.violations.map((v) => v.rule))
        expect(rules.has("no-framework-to-app")).toBe(true)
        expect(rules.has("no-renderer-node")).toBe(true)
        expect(rules.has("no-useeffect")).toBe(true)
        expect(rules.has("no-raw-channel-in-renderer")).toBe(true)
        expect(rules.has("no-shell-feature-import")).toBe(true)
        expect(rules.has("no-main-renderer")).toBe(true)
        expect(rules.has("no-cycles")).toBe(true)
      }
    )
  })
})
