import { describe, expect, it } from "vitest"
import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { CAPABILITY_CATALOGUE } from "../src/capabilities/catalogue.ts"
import { fingerprintNames, fingerprintSchemas } from "../src/contracts/contract-fingerprint.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const checkerPath = path.join(repoRoot, "tools/check-features.mjs")
const generatorPath = path.join(repoRoot, "tools/generate-capabilities.mjs")

const EXPECTED_CAPABILITY_COUNT = 187
const EXPECTED_NAMES_SHA256 = "ff28fb6772b8301ff3592ddb9ba5b7059ee10eb1c95271b1a121434896c98f83"
const EXPECTED_SCHEMAS_SHA256 = "cb5a719d4d0173556c8639c5e151a461955ea7f26cda61b41c6a67ddcbf1087b"

const FEATURE_FILES = ["contract.ts", "service.ts", "capabilities.ts", "public.ts"] as const

interface FeatureViolation {
  readonly file: string
  readonly line: number
  readonly rule: string
  readonly source: string
  readonly message: string
}

interface FeatureReport {
  readonly ok: boolean
  readonly root: string
  readonly violations: ReadonlyArray<FeatureViolation>
}

const runChecker = (root: string = repoRoot): FeatureReport => {
  const result = spawnSync(process.execPath, [checkerPath, "--json", "--root", root], {
    cwd: repoRoot,
    encoding: "utf8"
  })
  expect(result.error, "check-features.mjs must exist and run").toBeUndefined()
  const stdout = result.stdout.trim()
  expect(stdout, result.stderr).not.toBe("")
  return JSON.parse(stdout) as FeatureReport
}

const runGenerator = (args: ReadonlyArray<string>) =>
  spawnSync(process.execPath, [generatorPath, ...args], { cwd: repoRoot, encoding: "utf8" })

const collectSourceFiles = (directory: string): ReadonlyArray<string> => {
  const files: Array<string> = []
  const visit = (absolute: string): void => {
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      const next = path.join(absolute, entry.name)
      if (entry.isDirectory()) {
        visit(next)
        continue
      }
      if (entry.isFile() && entry.name.endsWith(".ts")) files.push(next)
    }
  }
  visit(directory)
  return files
}

const capabilityNamesIn = (file: string): ReadonlyArray<string> =>
  [...fs.readFileSync(file, "utf8").matchAll(/\bname:\s*"([^"]+)"/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]]
  )

describe("Step 3: feature anatomy", () => {
  it("gives every feature a real contract, service, capabilities and public boundary", () => {
    const featureRoot = path.join(repoRoot, "src/features")
    const features = fs.readdirSync(featureRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    expect(features.length).toBeGreaterThanOrEqual(31)
    for (const feature of features) {
      for (const file of FEATURE_FILES) {
        expect(fs.existsSync(path.join(featureRoot, feature, file)), `${feature}/${file}`).toBe(true)
      }
    }
  })

  it("keeps the old service and capability module paths deleted", () => {
    for (const relative of [
      "src/services/DocumentService.ts",
      "src/services/DocumentExtraction.ts",
      "src/services/FileBrokerService.ts",
      "src/services/MaverickSupervisor.ts",
      "src/features/documents/FileBrokerService.ts",
      "apps/desktop/src/client/desktop-client.ts",
      "src/services/MatterService.ts",
      "src/services/MatterContextService.ts",
      "src/services/LegalContextResolver.ts",
      "src/services/ReviewTableService.ts",
      "src/capabilities/domains/document.ts",
      "src/capabilities/domains/matter.ts",
      "src/capabilities/domains/shared-review-tables-stage-17.ts",
      "src/db/errors.ts"
    ]) {
      expect(fs.existsSync(path.join(repoRoot, relative)), relative).toBe(false)
    }
  })
})

describe("Step 3: feature capability ownership", () => {
  it("assigns document.*, matter.*, matterType.*, practiceArea.* and reviewTable.* to exactly one feature", () => {
    const documents = capabilityNamesIn(path.join(repoRoot, "src/features/documents/contract.ts"))
    const matters = capabilityNamesIn(path.join(repoRoot, "src/features/matters/contract.ts"))
    const reviewTables = capabilityNamesIn(path.join(repoRoot, "src/features/review-tables/contract.ts"))

    expect(documents).toHaveLength(18)
    expect(matters).toHaveLength(30)
    expect(reviewTables).toHaveLength(6)
    expect(documents.every((name) => name.startsWith("document."))).toBe(true)
    expect(matters.every((name) =>
      ["matter.", "matterType.", "practiceArea."].some((prefix) => name.startsWith(prefix))
    )).toBe(true)
    expect(matters.some((name) => name.startsWith("matterType."))).toBe(true)
    expect(matters.some((name) => name.startsWith("practiceArea."))).toBe(true)
    expect(reviewTables.every((name) => name.startsWith("reviewTable."))).toBe(true)

    const legacyNames = collectSourceFiles(path.join(repoRoot, "src/capabilities/domains")).flatMap(capabilityNamesIn)
    expect(legacyNames).toEqual([])
  })

  it("keeps every capability name and schema pinned", () => {
    expect(CAPABILITY_CATALOGUE).toHaveLength(EXPECTED_CAPABILITY_COUNT)
    expect(fingerprintNames(CAPABILITY_CATALOGUE)).toBe(EXPECTED_NAMES_SHA256)
    expect(fingerprintSchemas(CAPABILITY_CATALOGUE)).toBe(EXPECTED_SCHEMAS_SHA256)
  })
})

describe("Step 3: import boundaries and cycles", () => {
  it("passes the feature checker on the real tree", () => {
    const report = runChecker()
    expect(report.violations).toEqual([])
    expect(report.ok).toBe(true)
  })

  it("builds a cycle-free runtime import graph", () => {
    const report = runChecker()
    expect(report.violations.filter((violation) => violation.rule === "no-cycles")).toEqual([])
  })

  it("keeps src/features free of src/db and AppLayer imports", () => {
    for (const file of collectSourceFiles(path.join(repoRoot, "src/features"))) {
      const content = fs.readFileSync(file, "utf8")
      for (const match of content.matchAll(/from\s+["']([^"']+)["']/g)) {
        const source = match[1]
        if (source === undefined) continue
        expect(source, file).not.toMatch(/(^|\/)db(\/|$)/)
        expect(source, file).not.toMatch(/services\/AppLayer/)
      }
    }
  })

  it("catches a synthetic cross-feature internal import", () => {
    const report = runChecker(path.join(repoRoot, "tools/fixtures/step3/cross-feature-import"))
    expect(report.ok).toBe(false)
    expect(report.violations.map((violation) => violation.rule)).toContain("no-feature-internal-import")
  })

  it("catches a synthetic runtime import cycle", () => {
    const report = runChecker(path.join(repoRoot, "tools/fixtures/step3/cycle"))
    expect(report.ok).toBe(false)
    expect(report.violations.map((violation) => violation.rule)).toContain("no-cycles")
  })

  it("catches a feature folder missing its anatomy", () => {
    const report = runChecker(path.join(repoRoot, "tools/fixtures/step7/missing-anatomy"))
    expect(report.ok).toBe(false)
    expect(report.violations.map((violation) => violation.rule)).toContain("feature-anatomy")
  })

  it("accepts a feature that owns multiple declared namespaces", () => {
    const report = runChecker(path.join(repoRoot, "tools/fixtures/step7/mixed-namespace"))
    expect(report.ok).toBe(true)
    expect(report.violations).toEqual([])
  })

  it("catches a capability prefix owned by two feature folders", () => {
    const report = runChecker(path.join(repoRoot, "tools/fixtures/step7/duplicate-prefix"))
    expect(report.ok).toBe(false)
    expect(report.violations.map((violation) => violation.rule)).toContain("feature-capability-duplicate")
  })

  it("catches a legacy capability whose prefix is owned", () => {
    const report = runChecker(path.join(repoRoot, "tools/fixtures/step7/legacy-owned-prefix"))
    expect(report.ok).toBe(false)
    expect(report.violations.map((violation) => violation.rule)).toContain("feature-capability-ownership")
  })

  it("catches a capability that matches no declared prefix", () => {
    const report = runChecker(path.join(repoRoot, "tools/fixtures/step7/undeclared-namespace"))
    expect(report.ok).toBe(false)
    expect(report.violations.map((violation) => violation.rule)).toContain("feature-capability-ownership")
  })
})

describe("Step 3: generated composition", () => {
  it("keeps generated artifacts deterministic, committed and catalog-identical", () => {
    const first = runGenerator(["--check"])
    expect(first.status).toBe(0)
    expect(first.stdout).toContain("check:generated: OK")
    const second = runGenerator(["--check"])
    expect(second.status).toBe(0)
    expect(second.stdout).toBe(first.stdout)
  })
})
