import { describe, expect, it } from "@effect/vitest"
import { spawn, type ChildProcess } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Tool from "effect/ai/Tool"
import {
  CAPABILITY_CATALOGUE,
  describeCapability,
  executeCapability,
  listCapabilities,
  searchCapabilities
} from "../src/capabilities/catalogue.ts"
import { CAPABILITY_REGISTRY } from "../src/cli/capabilities.ts"
import { invokeDesktopChannel } from "../src/desktop/bridge.ts"
import { Unauthorized, ValidationFailed } from "../src/domain/errors.ts"
import { MvryksToolkit } from "../src/mcp/server.ts"
import { readRuntimeDiscovery, type RuntimeDiscoveryInfo } from "../src/service/Server.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { MaverickSupervisor } from "../src/services/MaverickSupervisor.ts"

const CLI_BIN = path.resolve("src/cli/bin.ts")
const SERVICE_BIN = path.resolve("src/service/bin.ts")

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s3-cat-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace"),
    runtimeFile: path.join(baseDir, "runtime.json")
  }
}

const runCliProc = (args: ReadonlyArray<string>): Promise<{
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
}> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_BIN, ...args], {
      cwd: path.resolve("."),
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"]
    })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (d) => {
      stdout += String(d)
    })
    child.stderr.on("data", (d) => {
      stderr += String(d)
    })
    child.on("error", reject)
    child.on("close", (code) => {
      resolve({ code, stdout, stderr })
    })
  })

const runCliJson = async <T = unknown>(args: ReadonlyArray<string>) => {
  const res = await runCliProc([...args, "--json"])
  const parsed = JSON.parse(res.stdout) as {
    readonly ok: boolean
    readonly data?: T
    readonly error?: { readonly tag: string; readonly code: number; readonly message: string }
  }
  return { code: res.code, stderr: res.stderr, envelope: parsed }
}

const waitForRuntime = async (
  runtimeFile: string,
  child: ChildProcess,
  stderrRef: { text: string }
): Promise<RuntimeDiscoveryInfo> => {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`mvryks daemon exited prematurely (${child.exitCode}): ${stderrRef.text}`)
    }
    const info = readRuntimeDiscovery(runtimeFile)
    if (info) return info
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`Timed out waiting for runtime discovery file "${runtimeFile}". Stderr: ${stderrRef.text}`)
}

describe("Stage 3 — Canonical Capability Catalogue & Adapter Unification", () => {
  it("exports valid Draft 2020-12 and Draft-07 JSON Schemas and cliCommand for every capability", () => {
    expect(CAPABILITY_CATALOGUE.length).toBeGreaterThan(40)
    expect(CAPABILITY_REGISTRY.map((c) => c.name)).toEqual(CAPABILITY_CATALOGUE.map((c) => c.name))

    for (const def of CAPABILITY_CATALOGUE) {
      expect(def.cliCommand.startsWith("mvryks ")).toBe(true)
      const desc = describeCapability(def.name)
      expect(desc).not.toBeNull()
      expect(desc!.inputJsonSchema.draft2020_12.dialect).toBe("draft-2020-12")
      expect(desc!.inputJsonSchema.draft07.dialect).toBe("draft-07")
      expect(desc!.outputJsonSchema.draft2020_12.dialect).toBe("draft-2020-12")
      expect(desc!.outputJsonSchema.draft07.dialect).toBe("draft-07")
      expect(desc!.inputJsonSchema.draft2020_12.schema.type).toBe("object")
      expect(desc!.inputJsonSchema.draft07.schema.type).toBe("object")
    }

    // MCP toolkit tools reuse canonical object schemas
    for (const tool of Object.values(MvryksToolkit.tools)) {
      const jsonSchema = Tool.getJsonSchema(tool)
      expect(jsonSchema.type).toBe("object")
    }
  })

  it("filters ownerOnly capabilities out of staff discovery in catalogue helpers", () => {
    const allNames = listCapabilities().map((c) => c.name)
    const ownerNames = listCapabilities({ actorRole: "owner" }).map((c) => c.name)
    const staffNames = listCapabilities({ actorRole: "staff" }).map((c) => c.name)

    expect(ownerNames).toEqual(allNames)
    expect(staffNames).not.toContain("actor.createStaff")
    expect(staffNames).not.toContain("actor.setUserActive")
    expect(staffNames).not.toContain("matter.assign")
    expect(staffNames).not.toContain("matter.unassign")
    expect(staffNames).not.toContain("matter.close")
    expect(staffNames).not.toContain("matter.archive")
    expect(staffNames).not.toContain("audit.listRecent")
    expect(staffNames).toContain("matter.open")
    expect(staffNames).toContain("document.exportPdf")

    const staffMatterSearch = searchCapabilities("matter", { actorRole: "staff" }).map((c) => c.name)
    expect(staffMatterSearch).toContain("matter.open")
    expect(staffMatterSearch).not.toContain("matter.assign")
    expect(staffMatterSearch).not.toContain("matter.close")

    expect(describeCapability("audit.listRecent", { actorRole: "staff" })).toBeNull()
    expect(describeCapability("audit.listRecent", { actorRole: "owner" })).not.toBeNull()
  })

  it.effect("executes canonical capabilities identically via executeCapability and desktop bridge", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = Layer.mergeAll(makeCoreAppLayer(env.dbPath), MaverickSupervisor.layer())

      try {
        const out = yield* Effect.gen(function*() {
          yield* executeCapability("workspace.init", undefined, {
            firmName: "Catalogue Chambers",
            rootPath: env.rootPath,
            ownerHandle: "owner",
            ownerDisplayName: "Lead Owner"
          })
          yield* executeCapability("actor.createStaff", "owner", {
            handle: "asha",
            displayName: "Asha"
          })

          // Staff rejected on ownerOnly capability via executeCapability AND bridge
          const staffAuditErr = yield* Effect.flip(
            executeCapability("audit.listRecent", "asha", { limit: 5 }).pipe(Effect.asVoid)
          )
          const staffAssignBridgeErr = yield* Effect.flip(
            invokeDesktopChannel("mvryks:matter:assign", {
              actor: "asha",
              matterId: "mat_any",
              user: "asha"
            }).pipe(Effect.asVoid)
          )

          // Invalid payload rejected via canonical schema in both executeCapability and bridge
          const badPayloadErr = yield* Effect.flip(
            executeCapability("matter.open", "owner", { title: 123 }).pipe(Effect.asVoid)
          )
          const badBridgePayloadErr = yield* Effect.flip(
            invokeDesktopChannel("mvryks:matter:open", { actor: "owner", title: 123 }).pipe(Effect.asVoid)
          )

          // Valid execution through bridge + executeCapability
          const opened = (yield* invokeDesktopChannel("mvryks:matter:open", {
            actor: "owner",
            title: "Shared Catalogue Matter"
          })) as { readonly id: string; readonly title: string }

          const listed = (yield* executeCapability("matter.list", "owner", {})) as ReadonlyArray<{
            readonly id: string
          }>

          const unassignRes = (yield* executeCapability("matter.unassign", "owner", {
            matterId: opened.id,
            user: "asha"
          })) as { readonly unassigned: boolean }

          return {
            staffAuditErr,
            staffAssignBridgeErr,
            badPayloadErr,
            badBridgePayloadErr,
            opened,
            listed,
            unassignRes
          }
        }).pipe(Effect.provide(layer))

        expect(out.staffAuditErr).toBeInstanceOf(Unauthorized)
        expect(out.staffAssignBridgeErr).toBeInstanceOf(Unauthorized)
        expect(out.badPayloadErr).toBeInstanceOf(ValidationFailed)
        expect(out.badBridgePayloadErr).toBeInstanceOf(ValidationFailed)
        expect(out.listed.map((m) => m.id)).toContain(out.opened.id)
        expect(out.unassignRes.unassigned).toBe(true)
      } finally {
        fs.rmSync(env.baseDir, { recursive: true, force: true })
      }
    })
  )

  it("enforces --actor visibility and JSON Schema export in CLI and Server /capabilities endpoints", async () => {
    const env = makeTempEnv()
    const stderrRef = { text: "" }
    const daemon = spawn(process.execPath, [SERVICE_BIN], {
      cwd: path.resolve("."),
      env: {
        ...process.env,
        MVRYKS_DB: env.dbPath,
        MVRYKS_RUNTIME_FILE: env.runtimeFile,
        MVRYKS_PORT: "0"
      },
      stdio: ["ignore", "pipe", "pipe"]
    })
    daemon.stderr?.on("data", (d) => {
      stderrRef.text += String(d)
    })

    try {
      const runtime = await waitForRuntime(env.runtimeFile, daemon, stderrRef)
      const baseFlags = ["--db", env.dbPath, "--runtime-file", env.runtimeFile]
      const baseUrl = `http://127.0.0.1:${runtime.port}`
      const authHeaders = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${runtime.token}`
      }

      // Init workspace & staff via CLI (live daemon auto-discovery)
      expect(
        (
          await runCliJson([
            "workspace",
            "init",
            ...baseFlags,
            "--firm",
            "Schema Chambers",
            "--root",
            env.rootPath,
            "--owner-handle",
            "owner",
            "--owner-name",
            "Owner"
          ])
        ).code
      ).toBe(0)
      expect(
        (
          await runCliJson([
            "staff",
            "add",
            ...baseFlags,
            "--actor",
            "owner",
            "--handle",
            "asha",
            "--name",
            "Asha"
          ])
        ).code
      ).toBe(0)

      // CLI capabilities list as staff excludes ownerOnly
      const staffCliList = await runCliJson<ReadonlyArray<{ readonly name: string }>>([
        "capabilities",
        "list",
        ...baseFlags,
        "--actor",
        "asha"
      ])
      expect(staffCliList.code).toBe(0)
      const staffCliNames = staffCliList.envelope.data!.map((c) => c.name)
      expect(staffCliNames).toContain("matter.open")
      expect(staffCliNames).not.toContain("audit.listRecent")
      expect(staffCliNames).not.toContain("matter.assign")

      // CLI capabilities describe includes real Draft 2020-12 & Draft-07 schemas
      const descCli = await runCliJson<{
        readonly cliCommand: string
        readonly executionType: string
        readonly errorTags: ReadonlyArray<string>
        readonly permissions: { readonly ownerOnly: boolean }
        readonly inputJsonSchema: {
          readonly draft2020_12: { readonly dialect: string; readonly schema: { readonly type: string } }
          readonly draft07: { readonly dialect: string; readonly schema: { readonly type: string } }
        }
        readonly outputJsonSchema: {
          readonly draft2020_12: { readonly dialect: string }
          readonly draft07: { readonly dialect: string }
        }
      }>(["capabilities", "describe", "matter.open", ...baseFlags, "--actor", "asha"])
      expect(descCli.code).toBe(0)
      expect(descCli.envelope.data?.cliCommand).toBe("mvryks matter open")
      expect(descCli.envelope.data?.executionType).toBe("sync")
      expect(descCli.envelope.data?.errorTags).toContain("ValidationFailed")
      expect(descCli.envelope.data?.permissions.ownerOnly).toBe(false)
      expect(descCli.envelope.data?.inputJsonSchema.draft2020_12.dialect).toBe("draft-2020-12")
      expect(descCli.envelope.data?.inputJsonSchema.draft07.dialect).toBe("draft-07")
      expect(descCli.envelope.data?.outputJsonSchema.draft2020_12.dialect).toBe("draft-2020-12")
      expect(descCli.envelope.data?.outputJsonSchema.draft07.dialect).toBe("draft-07")

      // Staff describing ownerOnly capability fails with Unauthorized (exit 3)
      const staffDescDenied = await runCliJson([
        "capabilities",
        "describe",
        "audit.listRecent",
        ...baseFlags,
        "--actor",
        "asha"
      ])
      expect(staffDescDenied.code).toBe(3)
      expect(staffDescDenied.envelope.error?.tag).toBe("Unauthorized")

      // HTTP GET /capabilities?actor=asha and GET /capabilities/:name
      const httpListRes = await fetch(`${baseUrl}/capabilities?actor=asha`, { headers: authHeaders })
      expect(httpListRes.status).toBe(200)
      const httpListJson = (await httpListRes.json()) as {
        readonly ok: boolean
        readonly data: ReadonlyArray<{ readonly name: string }>
      }
      expect(httpListJson.ok).toBe(true)
      expect(httpListJson.data.map((c) => c.name)).not.toContain("actor.createStaff")

      const httpDescDenied = await fetch(`${baseUrl}/capabilities/audit.listRecent?actor=asha`, {
        headers: authHeaders
      })
      expect(httpDescDenied.status).toBe(403)

      // Stop daemon
      expect((await runCliJson(["service", "stop", ...baseFlags])).code).toBe(0)
    } finally {
      if (daemon.exitCode === null) {
        daemon.kill("SIGKILL")
      }
      fs.rmSync(env.baseDir, { recursive: true, force: true })
    }
  }, 30_000)
})
