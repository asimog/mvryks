import { describe, expect, it } from "vitest"
import * as Effect from "effect/Effect"
import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { CAPABILITY_CATALOGUE } from "../src/capabilities/catalogue.ts"
import { toCapabilityDescriptor } from "../src/capabilities/catalogue-core.ts"
import {
  ensureLiveService,
  stopServiceDaemonProcess,
  type CliContext
} from "../src/cli/runtime.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const cliBin = path.join(repoRoot, "src/cli/bin.ts")

const cliContext = (baseDir: string): CliContext => ({
  json: true,
  dbPath: path.join(baseDir, "mvryks.db"),
  dbExplicit: true,
  actorInput: undefined,
  serviceUrl: undefined,
  runtimeFile: path.join(baseDir, "runtime.json"),
  inputData: {},
  userToken: undefined
})

const runCli = (baseDir: string, args: ReadonlyArray<string>) =>
  spawnSync(
    process.execPath,
    [
      cliBin,
      ...args,
      "--db",
      path.join(baseDir, "mvryks.db"),
      "--runtime-file",
      path.join(baseDir, "runtime.json"),
      "--json"
    ],
    { cwd: repoRoot, encoding: "utf8" }
  )

describe("Step 2: HTTP and CLI parity against a live daemon", () => {
  it(
    "serves exactly the contract and executes the new CLI surfaces",
    { timeout: 180_000 },
    async () => {
      const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-step2-parity-"))
      const ctx = cliContext(baseDir)
      const firmRoot = path.join(baseDir, "firm")

      try {
        const live = await Effect.runPromise(ensureLiveService(ctx))
        await live.client.promise.executeCapability({
          capability: "workspace.init",
          payload: {
            firmName: "Parity Chambers",
            rootPath: firmRoot,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })

        const listed = await live.client.promise.listCapabilities({})
        expect(listed.map((entry) => entry.name).sort()).toEqual(
          CAPABILITY_CATALOGUE.map((definition) => definition.name).sort()
        )

        const definition = CAPABILITY_CATALOGUE.find((candidate) => candidate.name === "matter.open")
        expect(definition).toBeTruthy()
        const local = toCapabilityDescriptor(definition!)
        const described = await live.client.promise.describeCapability("matter.open")
        expect(described.name).toBe(local.name)
        expect(described.cliAlias).toBe(local.cliAlias)
        expect(described.desktopChannel).toBe(local.desktopChannel)
        expect(described.mcpExposedByDefault).toBe(local.mcpExposedByDefault)
        expect(described.permissions).toEqual(local.permissions)
        expect(described.inputFields).toEqual(local.inputFields)
        expect(described.inputJsonSchema.draft2020_12).toEqual(local.inputJsonSchema.draft2020_12)

        const executed = await live.client.promise.executeCapability({
          capability: "workspace.status"
        })
        expect(executed).toBeTruthy()

        const party = runCli(baseDir, ["party", "list", "--actor", "owner"])
        expect(party.status, party.stderr).toBe(0)
        expect(party.stdout).toContain('"ok": true')

        const context = runCli(baseDir, ["context", "assemble", "--actor", "owner"])
        expect(context.status, context.stderr).toBe(0)
        expect(context.stdout).toContain('"ok": true')

        const call = runCli(baseDir, ["call", "workspace.status"])
        expect(call.status, call.stderr).toBe(0)
        expect(call.stdout).toContain('"ok": true')

        const describedAlias = runCli(baseDir, ["call", "mvryks matter list", "--actor", "owner"])
        expect(describedAlias.status, describedAlias.stderr).toBe(0)
        expect(describedAlias.stdout).toContain('"ok": true')

        const invalidFlag = runCli(baseDir, [
          "document",
          "approve",
          "--document-id",
          "doc_missing",
          "--expected-sha256",
          "0000",
          "--target-state",
          "bogus",
          "--actor",
          "owner"
        ])
        expect(invalidFlag.status).toBe(2)
        expect(invalidFlag.stdout).toContain("InvalidValue")

        const approvalInput = path.join(baseDir, "approve.json")
        fs.writeFileSync(
          approvalInput,
          JSON.stringify({
            documentId: "doc_missing",
            expectedSha256: "0000",
            targetLifecycleState: "bogus"
          }),
          "utf8"
        )
        const invalidInput = runCli(baseDir, [
          "document",
          "approve",
          "--actor",
          "owner",
          "--input",
          approvalInput
        ])
        expect(invalidInput.status).toBe(2)
        expect(invalidInput.stdout).toContain("ValidationFailed")
        expect(invalidInput.stdout).toContain("targetLifecycleState")
      } finally {
        await Effect.runPromise(stopServiceDaemonProcess(ctx)).catch(() => undefined)
        try {
          fs.rmSync(baseDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
        } catch {
          // Best-effort temp cleanup; Windows may briefly hold the SQLite handle.
        }
      }
    }
  )
})
