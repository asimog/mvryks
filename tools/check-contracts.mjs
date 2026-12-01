#!/usr/bin/env node
/**
 * Contract parity gate: capability contract <-> CLI, MCP, desktop, HTTP projections.
 *
 *   node tools/check-contracts.mjs
 *   node tools/check-contracts.mjs --json
 *   node tools/check-contracts.mjs --root <dir>
 */
import * as path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const main = async () => {
  const args = process.argv.slice(2)
  const rootFlag = args.indexOf("--root")
  const root = path.resolve(rootFlag >= 0 && args[rootFlag + 1] ? args[rootFlag + 1] : repoRoot)
  const json = args.includes("--json")

  const { buildContractModel } = await import(
    pathToFileURL(path.join(repoRoot, "src/contracts/contract-model.ts")).href
  )
  const { checkContractModel, formatContractViolation } = await import(
    pathToFileURL(path.join(repoRoot, "src/contracts/contract-parity.ts")).href
  )

  const model = buildContractModel(root)
  const violations = checkContractModel(model)

  if (json) {
    process.stdout.write(`${JSON.stringify({ ok: violations.length === 0, root, violations }, null, 2)}\n`)
  } else if (violations.length === 0) {
    process.stdout.write(
      `check:contracts: OK (${model.definitions.length} capabilities, ${model.cliPaths.length} CLI commands, ${model.mcpTools.length} MCP tools)\n`
    )
  } else {
    for (const violation of violations) process.stdout.write(`${formatContractViolation(violation)}\n`)
    process.stdout.write(`check:contracts: ${violations.length} violation(s)\n`)
  }
  process.exitCode = violations.length === 0 ? 0 : 1
}

await main()
