#!/usr/bin/env node
/*
 * Documentation drift gate.
 *
 * Checks the docs restructure, not product code:
 *  - feature-map.md and feature-map.json agree on FM IDs, sequence, prereqs
 *  - every FM card has the required fields and links
 *  - every Decision ID exists in the architecture index and decision record
 *  - every architecture section link resolves to a real heading
 *  - no legacy filenames or stale phase labels remain
 *  - AGENTS.md stays two lines
 *  - every spec link points at the expected path (missing specs are warnings
 *    until the spec phase; use --strict-specs to make them errors)
 */
import { existsSync, readFileSync, readdirSync } from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const architectureDir = path.join(root, "docs", "architecture")
const specsDir = path.join(root, "docs", "specs")
const strictSpecs = process.argv.includes("--strict-specs")

const errors = []
const warnings = []
const fail = (message) => errors.push(message)
const warn = (message) => warnings.push(message)
const rel = (file) => path.relative(root, file).replaceAll("\\", "/")
const read = (file) => readFileSync(file, "utf8")

const slug = (heading) =>
  heading
    .toLowerCase()
    .replaceAll("`", "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")

const listMarkdown = (dir) => {
  const files = []
  const visit = (absolute) => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const child = path.join(absolute, entry.name)
      if (entry.isDirectory()) visit(child)
      else if (entry.isFile() && entry.name.endsWith(".md")) files.push(child)
    }
  }
  visit(dir)
  return files.sort((a, b) => a.localeCompare(b))
}

const requiredFiles = [
  "docs/architecture/README.md",
  "docs/architecture/architecture.md",
  "docs/architecture/feature-map.md",
  "docs/architecture/feature-map.json",
  "docs/architecture/exceptions.md",
  "docs/architecture/decisions.md",
  "docs/architecture/history/exploration-report.md",
  "docs/specs/README.md",
  "docs/tech-stack.md",
  "AGENTS.md"
]

const legacyFiles = [
  "docs/architecture/phase-d-canonical-architecture.md",
  "docs/architecture/phase-d-sequential-feature-map.md",
  "docs/architecture/architecture-exceptions.md",
  "docs/architecture/phase-d-exploration-report.md",
  "docs/architecture/phase-d-decision-register.md"
]

for (const file of requiredFiles) {
  if (!existsSync(path.join(root, file))) fail(`missing required file: ${file}`)
}
for (const file of legacyFiles) {
  if (existsSync(path.join(root, file))) fail(`legacy file still exists: ${file}`)
}

const architecturePath = path.join(architectureDir, "architecture.md")
const featureMapPath = path.join(architectureDir, "feature-map.md")
const featureMapJsonPath = path.join(architectureDir, "feature-map.json")
const decisionsPath = path.join(architectureDir, "decisions.md")

const architecture = existsSync(architecturePath) ? read(architecturePath) : ""
const featureMap = existsSync(featureMapPath) ? read(featureMapPath) : ""
const decisions = existsSync(decisionsPath) ? read(decisionsPath) : ""

const architectureAnchors = new Set()
let inFence = false
for (const line of architecture.split(/\r?\n/)) {
  if (line.trimStart().startsWith("```")) {
    inFence = !inFence
    continue
  }
  if (inFence) continue
  const match = /^(#{2,4})\s+(.+?)\s*$/.exec(line)
  if (match) architectureAnchors.add(slug(match[2]))
}

const architectureDecisionIds = new Set()
for (const match of architecture.matchAll(/^\|\s*(D-\d{2})\s*\|/gm)) architectureDecisionIds.add(match[1])
const historyDecisionIds = new Set()
for (const match of decisions.matchAll(/^##\s+(D-\d{2})\s+—/gm)) historyDecisionIds.add(match[1])
const decisionIds = new Set([...architectureDecisionIds, ...historyDecisionIds])

if (architectureDecisionIds.size < 57) {
  fail(`expected at least 57 Decision IDs in the architecture index; found ${architectureDecisionIds.size}`)
}
if (historyDecisionIds.size < 57) {
  fail(`expected at least 57 Decision IDs in the decision record; found ${historyDecisionIds.size}`)
}
for (const id of architectureDecisionIds) {
  if (!historyDecisionIds.has(id)) fail(`Decision ID ${id} in architecture index is missing from decisions.md`)
}
for (const id of historyDecisionIds) {
  if (!architectureDecisionIds.has(id)) fail(`Decision ID ${id} in decisions.md is missing from architecture index`)
}

let featureMapJson = null
if (existsSync(featureMapJsonPath)) {
  try {
    featureMapJson = JSON.parse(read(featureMapJsonPath))
  } catch (error) {
    fail(`feature-map.json is not valid JSON: ${error.message}`)
  }
}

const mdCards = new Map()
for (const chunk of featureMap.split(/\r?\n(?=##\s)/)) {
  const heading = /^##\s+(FM-\d{2}\.\d)\s+—\s+(.+?)\s*$/m.exec(chunk)
  if (!heading) continue
  const id = heading[1]
  if (mdCards.has(id)) fail(`duplicate FM card in feature-map.md: ${id}`)
  mdCards.set(id, { id, name: heading[2], chunk })
}

const requiredCardFields = [
  "**Sequence:**",
  "**Tier:**",
  "**Readiness:**",
  "**Status:**",
  "**Prerequisites:**",
  "**Owner:**",
  "**Public contract:**",
  "**State ownership:**",
  "**Surfaces:**",
  "**Verification:**",
  "**Decisions:**",
  "**Architecture:**",
  "**Spec:**"
]

for (const card of mdCards.values()) {
  for (const field of requiredCardFields) {
    if (!card.chunk.includes(field)) fail(`${card.id}: missing ${field}`)
  }
  for (const match of card.chunk.matchAll(/architecture\.md#([a-z0-9-]+)/g)) {
    if (!architectureAnchors.has(match[1])) {
      fail(`${card.id}: architecture section link does not resolve: #${match[1]}`)
    }
  }
  const spec = /\.\.\/specs\/(FM-\d{2}\.\d)\.md/.exec(card.chunk)
  if (!spec) fail(`${card.id}: missing ../specs/${card.id}.md link`)
  else if (spec[1] !== card.id) fail(`${card.id}: spec link points at ${spec[1]}`)
}

const readinessValues = new Set([
  "Implemented",
  "Partially implemented",
  "Architecture supported",
  "Requires extension",
  "Architectural conflict"
])
const statusValues = new Set(["current", "target", "deferred"])

if (featureMapJson) {
  const items = featureMapJson.items
  if (!Array.isArray(items)) fail("feature-map.json: items must be an array")
  else {
    const jsonIds = new Set()
    const sequences = new Set()
    for (const item of items) {
      if (!item.id) {
        fail("feature-map.json: item missing id")
        continue
      }
      if (jsonIds.has(item.id)) fail(`feature-map.json: duplicate id ${item.id}`)
      jsonIds.add(item.id)
      if (!mdCards.has(item.id)) fail(`feature-map.json: ${item.id} missing from feature-map.md`)
      else {
        const card = mdCards.get(item.id)
        if (card.name.toLowerCase() !== String(item.name).toLowerCase()) {
          fail(`${item.id}: name mismatch between markdown and JSON`)
        }
        const sequence = /\*\*Sequence:\*\*\s*(\d+)/.exec(card.chunk)
        if (!sequence || Number(sequence[1]) !== item.sequence) {
          fail(`${item.id}: sequence mismatch between markdown and JSON`)
        }
        const tier = /\*\*Tier:\*\*\s*([^·\n]+)/.exec(card.chunk)
        if (!tier || tier[1].trim() !== item.tier) {
          fail(`${item.id}: tier mismatch between markdown and JSON`)
        }
        const readiness = /\*\*Readiness:\*\*\s*([^·\n]+)/.exec(card.chunk)
        if (!readiness || readiness[1].trim() !== item.readiness) {
          fail(`${item.id}: readiness mismatch between markdown and JSON`)
        }
        const status = /\*\*Status:\*\*\s*([^·\n]+)/.exec(card.chunk)
        if (!status || status[1].trim() !== item.status) {
          fail(`${item.id}: status mismatch between markdown and JSON`)
        }
        const prereqText = (/\*\*Prerequisites:\*\*\s*(.+)/.exec(card.chunk)?.[1] ?? "").trim()
        const mdPrereqs =
          prereqText.toLowerCase() === "none"
            ? []
            : Array.from(prereqText.matchAll(/FM-\d{2}\.\d/g), (match) => match[0])
        const jsonPrereqs = item.prerequisites ?? []
        if (
          JSON.stringify([...mdPrereqs].sort((a, b) => a.localeCompare(b))) !== JSON.stringify([...jsonPrereqs].sort((a, b) => a.localeCompare(b)))
        ) {
          fail(`${item.id}: prerequisite mismatch between markdown and JSON`)
        }
        const decisionText = (/\*\*Decisions:\*\*\s*(.+)/.exec(card.chunk)?.[1] ?? "").trim()
        const mdDecisions = new Set(Array.from(decisionText.matchAll(/D-\d{2}/g), (match) => match[0]))
        const jsonDecisions = new Set([...(item.decisions ?? []), ...(item.conditionalDecisions ?? [])])
        if (
          [...mdDecisions].sort((a, b) => a.localeCompare(b)).join(",") !== [...jsonDecisions].sort((a, b) => a.localeCompare(b)).join(",")
        ) {
          fail(`${item.id}: decision mismatch between markdown and JSON`)
        }
      }
      if (!readinessValues.has(item.readiness)) fail(`${item.id}: invalid readiness "${item.readiness}"`)
      if (!statusValues.has(item.status)) fail(`${item.id}: invalid status "${item.status}"`)
      if (!Number.isInteger(item.sequence)) fail(`${item.id}: sequence must be an integer`)
      else if (sequences.has(item.sequence)) fail(`${item.id}: duplicate sequence ${item.sequence}`)
      else sequences.add(item.sequence)
      for (const field of [
        "owner",
        "publicContract",
        "stateOwnership",
        "surfaces",
        "verification",
        "decisions",
        "architectureSections",
        "spec"
      ]) {
        if (!Array.isArray(item[field]) && field !== "spec") fail(`${item.id}: ${field} must be an array`)
      }
      if (item.spec !== `${featureMapJson.specDirectory}/${item.id}.md`) {
        fail(`${item.id}: spec path "${item.spec}" does not match ${featureMapJson.specDirectory}/${item.id}.md`)
      }
      for (const decision of item.decisions ?? []) {
        if (!architectureDecisionIds.has(decision)) fail(`${item.id}: unknown decision ${decision}`)
      }
      for (const decision of item.conditionalDecisions ?? []) {
        if (!architectureDecisionIds.has(decision)) fail(`${item.id}: unknown conditional decision ${decision}`)
      }
      for (const anchor of item.architectureSections ?? []) {
        if (!architectureAnchors.has(String(anchor).replace(/^#/, ""))) {
          fail(`${item.id}: JSON architecture section does not resolve: ${anchor}`)
        }
      }
      for (const prerequisite of item.prerequisites ?? []) {
        if (!jsonIds.has(prerequisite) && !items.some((candidate) => candidate.id === prerequisite)) {
          fail(`${item.id}: unknown prerequisite ${prerequisite}`)
        }
      }
    }
    for (const id of mdCards.keys()) {
      if (!jsonIds.has(id)) fail(`feature-map.md: ${id} missing from feature-map.json`)
    }
    if (items.length !== mdCards.size) {
      fail(`FM count mismatch: ${mdCards.size} in markdown, ${items.length} in JSON`)
    }
    if (items.length > 0) {
      const expected = Array.from({ length: items.length }, (_, index) => index + 1)
      const actual = items.map((item) => item.sequence).sort((a, b) => a - b)
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        fail("feature-map.json: sequence values are not contiguous from 1")
      }
    }
  }
}

const legacyReferenceExempt = new Set(["docs/architecture/history/docs-restructure-report.md"])

for (const file of listMarkdown(architectureDir)) {
  const content = read(file)
  const fileRel = rel(file)
  if (!legacyReferenceExempt.has(fileRel)) {
    if (/phase-d-/i.test(content)) fail(`${fileRel}: stale "phase-d-" reference`)
    if (/architecture-exceptions\.md/i.test(content)) fail(`${fileRel}: stale "architecture-exceptions.md" reference`)
  }
  if (/Phase D|Phase 1|Phase-D|Phase-1/.test(content)) fail(`${fileRel}: stale phase label`)
  const head = content.split(/\r?\n/).slice(0, 10).join("\n")
  if (/supersedes/i.test(head)) fail(`${rel(file)}: "supersedes" in title/metadata`)
  if (/reasoning record/i.test(head)) fail(`${rel(file)}: "reasoning record" in title/metadata`)
}

for (const file of listMarkdown(architectureDir).concat([path.join(root, "docs", "tech-stack.md")])) {
  if (!existsSync(file)) continue
  const content = read(file)
  for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1].trim()
    if (/^(https?:|mailto:|#)/.test(target)) continue
    if (target.startsWith("../specs/FM-")) continue
    const filePart = target.split("#")[0]
    if (!filePart) continue
    const resolved = path.resolve(path.dirname(file), filePart)
    if (!existsSync(resolved)) fail(`${rel(file)}: broken local link ${target}`)
  }
}

const agentsPath = path.join(root, "AGENTS.md")
if (existsSync(agentsPath)) {
  const agents = read(agentsPath).trim().split(/\r?\n/)
  if (agents.length !== 2) fail(`AGENTS.md must stay two lines; found ${agents.length}`)
  if (agents.some((line) => /Phase D/i.test(line))) fail("AGENTS.md references a stale phase label")
}

let specsPresent = 0
let specsExpected = 0
const requiredSpecSections = [
  "Dune Boundary and Ownership",
  "Decision IDs and Canonical Sections",
  "Contracts, Permissions, and State",
  "Surfaces",
  "Files to Inspect and Change",
  "Tests and Verification",
  "Out of Scope",
  "Definition of Done"
]
for (const id of mdCards.keys()) {
  specsExpected += 1
  const specPath = path.join(specsDir, `${id}.md`)
  if (!existsSync(specPath)) {
    if (strictSpecs) fail(`missing spec pack: docs/specs/${id}.md`)
    else warn(`spec pack not authored yet: docs/specs/${id}.md`)
    continue
  }
  specsPresent += 1
  const spec = read(specPath)
  if (!new RegExp(`^#\\s+${id}\\b`, "m").test(spec)) fail(`docs/specs/${id}.md: missing ${id} title`)
  for (const field of ["**Owner:**", "**Readiness:**", "**Prerequisites:**", "**Baseline:**"]) {
    if (!spec.includes(field)) fail(`docs/specs/${id}.md: missing ${field}`)
  }
  for (const section of requiredSpecSections) {
    if (!new RegExp(`^##\\s+.*${section}`, "m").test(spec)) {
      fail(`docs/specs/${id}.md: missing section "${section}"`)
    }
  }
  const hasImplSequence = /^##\s+.*Implementation Sequence/m.test(spec)
  const hasLegacyPlanMode = /^##\s+.*Plan Mode Input/m.test(spec)
  if (!hasImplSequence) {
    if (hasLegacyPlanMode) {
      warn(`docs/specs/${id}.md: legacy section "Plan Mode Input" (rename to "Implementation Sequence")`)
    } else {
      fail(`docs/specs/${id}.md: missing section "Implementation Sequence"`)
    }
  }
  for (const match of spec.matchAll(/\b(D-\d{2})\b/g)) {
    if (!architectureDecisionIds.has(match[1])) fail(`docs/specs/${id}.md: unknown decision ${match[1]}`)
  }
  for (const match of spec.matchAll(/\.\.\/architecture\/architecture\.md#([a-z0-9-]+)/g)) {
    if (!architectureAnchors.has(match[1])) {
      fail(`docs/specs/${id}.md: architecture section link does not resolve: #${match[1]}`)
    }
  }
}

const printList = (label, list) => {
  if (list.length === 0) return
  console.log(`${label}:`)
  for (const message of list) console.log(`  - ${message}`)
}

console.log("docs drift check")
console.log(`  FM items: ${mdCards.size} markdown / ${featureMapJson?.items?.length ?? 0} JSON`)
console.log(`  Decision IDs: ${decisionIds.size}`)
console.log(`  Architecture anchors: ${architectureAnchors.size}`)
console.log(`  Spec packs present: ${specsPresent}/${specsExpected}${strictSpecs ? " (strict)" : ""}`)
printList("warnings", warnings)
printList("errors", errors)
if (errors.length > 0) {
  console.log("result: FAIL")
  process.exit(1)
}
console.log("result: PASS")
