import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { CAPABILITY_CATALOGUE } from "../src/capabilities/catalogue.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const generatorPath = path.join(repoRoot, "tools/generate-capabilities.mjs")
const featureCheckerPath = path.join(repoRoot, "tools/check-features.mjs")
const fixtureRoot = path.join(repoRoot, "tools/fixtures/step7/synthetic-feature")

const run = (script: string, args: ReadonlyArray<string>) =>
  spawnSync(process.execPath, [script, ...args], { cwd: repoRoot, encoding: "utf8" })

const read = (relative: string) => fs.readFileSync(path.join(repoRoot, relative), "utf8")

describe("FM-01.1 feature map", () => {
  it("keeps the canonical source and generated projections current", () => {
    const check = run(generatorPath, ["--check", "--only=feature-map"])
    expect(check.status, check.stderr).toBe(0)
    expect(check.stdout).toContain("check:generated: OK")
  })

  it("renders every roadmap item and the runtime feature index", () => {
    const source = JSON.parse(read("docs/architecture/feature-map.source.json")) as {
      readonly items: ReadonlyArray<{ readonly id: string; readonly group: string }>
    }
    const generated = JSON.parse(read("docs/architecture/feature-map.json")) as {
      readonly items: ReadonlyArray<{ readonly id: string; readonly group: string }>
      readonly runtimeFeatures: ReadonlyArray<{ readonly id: string; readonly capabilities: ReadonlyArray<string> }>
    }
    const markdown = read("docs/architecture/feature-map.md")

    expect(source.items).toHaveLength(35)
    expect(new Set(source.items.map((item) => item.group)).size).toBe(6)
    expect(generated.items).toHaveLength(35)
    expect(generated.items.map((item) => item.id)).toEqual(source.items.map((item) => item.id))
    expect(generated.runtimeFeatures.map((feature) => feature.id)).toEqual([
      "actors",
      "agents",
      "approvals",
      "audit",
      "auth",
      "capabilities",
      "clients",
      "codemode",
      "context",
      "custom-fields",
      "dashboard",
      "documents",
      "editor",
      "extensions",
      "jobs",
      "knowledge",
      "legal-sources",
      "matters",
      "memory",
      "notes",
      "parties",
      "practice",
      "review-tables",
      "scheduling",
      "system",
      "tasks",
      "threads",
      "verification",
      "workspace",
      "workspace-sessions"
    ])
    expect(markdown).toContain("<!-- BEGIN GENERATED FEATURE MAP -->")
    expect(markdown).toContain("<!-- END GENERATED FEATURE MAP -->")
    expect(markdown).toContain("# Runtime Feature Index")
    expect([...markdown.matchAll(/^## FM-\d{2}\.\d /gm)]).toHaveLength(35)
  })
})

describe("FM-01.1 generated desktop composition", () => {
  it("registers the current tabs, cards, and nav items", () => {
    const features = read("apps/desktop/src/generated/desktop-features.generated.ts")
    const cards = read("apps/desktop/src/generated/desktop-cards.generated.ts")

    for (const id of [
      "overview",
      "documents",
      "reviewTables",
      "verification",
      "knowledge",
      "viewer",
      "editor",
      "browser",
      "firm",
      "tasks",
      "threads",
      "options",
      "settings"
    ]) {
      expect(features).toContain(`id: "${id}"`)
    }
    for (const kind of ["approval", "document-preview", "verification"]) {
      expect(cards).toContain(`kind: "${kind}"`)
    }
    for (const id of ["home", "firm", "tasks", "threads", "options", "settings"]) {
      expect(features).toContain(`id: "${id}"`)
    }
  })

  it("keeps the shell and card host out of feature modules", () => {
    for (const relative of [
      "apps/desktop/src/shell/RightPane.tsx",
      "apps/desktop/src/shell/GlobalRail.tsx",
      "apps/desktop/src/shared/ConversationCardHost.tsx"
    ]) {
      const content = read(relative)
      expect(content).not.toMatch(/from "\.\.?\/.*features\//)
    }
    expect(read("apps/desktop/src/shared/ConversationCardHost.tsx")).toContain(
      'from "../generated/desktop-cards.generated"'
    )
  })

  it("projects every desktop capability once and keeps commands generated", () => {
    const commands = read("apps/desktop/src/client/commands.ts")
    const projected = [...commands.matchAll(/^  "([^"]+)": \{ name:/gm)].map((match) => match[1])
    const expected = CAPABILITY_CATALOGUE.filter((definition) => definition.desktopChannel !== undefined)
      .map((definition) => definition.name)
      .sort()
    expect(projected).toEqual(expected)
    expect(commands).not.toMatch(/["']mvryks:/)
    expect(commands).toContain("FEATURE_COMMANDS")
  })
})

describe("FM-01.1 synthetic feature discovery", () => {
  it("produces capability, desktop, command, and feature-map entries from one feature folder", () => {
    const outRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-fm011-"))
    try {
      const first = run(generatorPath, ["--root", fixtureRoot, "--out", outRoot])
      expect(first.status, first.stderr).toBe(0)
      const readOut = (relative: string) => fs.readFileSync(path.join(outRoot, relative), "utf8")

      expect(readOut("src/contracts/index.generated.ts")).toContain("procedure.list")
      expect(readOut("src/transport/desktop-channels.generated.ts")).toContain("mvryks:procedure:list")
      expect(readOut("packages/maverick-runtime/src/generated/mcp-tools.generated.ts")).toContain('"procedure_list"')
      expect(readOut("apps/desktop/src/generated/desktop-features.generated.ts")).toContain("ProceduresPanel")
      expect(readOut("apps/desktop/src/generated/desktop-features.generated.ts")).toContain('id: "procedures"')
      expect(readOut("apps/desktop/src/client/commands.ts")).toContain('"procedures": ["procedure.list"]')
      const map = JSON.parse(readOut("docs/architecture/feature-map.json")) as {
        readonly runtimeFeatures: ReadonlyArray<{ readonly id: string; readonly capabilities: ReadonlyArray<string> }>
      }
      expect(map.runtimeFeatures).toEqual([
        { id: "procedures", capabilities: ["procedure.list"], desktop: { tabs: ["procedures"], cards: [], navItems: [], commands: ["procedure.list"] } }
      ])

      const featureCheck = run(featureCheckerPath, ["--json", "--root", fixtureRoot])
      expect(featureCheck.status, featureCheck.stderr).toBe(0)
      expect(JSON.parse(featureCheck.stdout)).toMatchObject({ ok: true })

      const snapshot = new Map<string, string>()
      for (const file of fs.readdirSync(outRoot, { recursive: true })) {
        const absolute = path.join(outRoot, String(file))
        if (fs.statSync(absolute).isFile()) snapshot.set(String(file), fs.readFileSync(absolute, "utf8"))
      }
      const second = run(generatorPath, ["--root", fixtureRoot, "--out", outRoot])
      expect(second.status, second.stderr).toBe(0)
      expect(second.stdout).toContain("check:generated: OK")
      for (const [relative, content] of snapshot) {
        expect(fs.readFileSync(path.join(outRoot, relative), "utf8")).toBe(content)
      }
    } finally {
      fs.rmSync(outRoot, { recursive: true, force: true })
    }
  })
})
