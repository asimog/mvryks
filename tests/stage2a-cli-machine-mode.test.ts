import { describe, expect, it } from "@effect/vitest"
import { spawn, type ChildProcess } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { readRuntimeDiscovery, type RuntimeDiscoveryInfo } from "../src/service/Server.ts"

const CLI_BIN = path.resolve("src/cli/bin.ts")
const SERVICE_BIN = path.resolve("src/service/bin.ts")

interface CliResult {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
}

const runCliProc = (
  args: ReadonlyArray<string>,
  options?: { readonly env?: Record<string, string | undefined>; readonly stdin?: string }
): Promise<CliResult> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_BIN, ...args], {
      cwd: path.resolve("."),
      env: { ...process.env, ...options?.env },
      stdio: ["pipe", "pipe", "pipe"]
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
    if (options?.stdin !== undefined) {
      child.stdin.write(options.stdin)
    }
    child.stdin.end()
  })

const parseEnvelope = <T = unknown>(res: CliResult): { readonly ok: boolean; readonly data?: T; readonly error?: { readonly tag: string; readonly code: number; readonly message: string; readonly detail: unknown } } => {
  return JSON.parse(res.stdout) as {
    readonly ok: boolean
    readonly data?: T
    readonly error?: { readonly tag: string; readonly code: number; readonly message: string; readonly detail: unknown }
  }
}

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s2a-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    otherDbPath: path.join(baseDir, "other.db"),
    rootPath: path.join(baseDir, "workspace"),
    runtimeFile: path.join(baseDir, "runtime.json")
  }
}

const waitForRuntime = async (runtimeFile: string, child: ChildProcess): Promise<RuntimeDiscoveryInfo> => {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Daemon exited prematurely (${child.exitCode})`)
    }
    const info = readRuntimeDiscovery(runtimeFile)
    if (info) return info
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error("Timed out waiting for runtime discovery file")
}

describe("Stage 2A — CLI Machine-Mode Envelope, Exit Codes & Service Client Resolution", () => {
  it("supports --json envelope, --input file & stdin, MVRYKS_ACTOR fallback, and deterministic exit codes 0/2/3/4/5", async () => {
    const env = makeTempEnv()
    try {
      // 1. --input from file + --json success (exit 0)
      const initPayloadPath = path.join(env.baseDir, "init.json")
      fs.writeFileSync(
        initPayloadPath,
        JSON.stringify({
          firmName: "Machine Mode Chambers",
          rootPath: env.rootPath,
          ownerHandle: "owner",
          ownerDisplayName: "Owner Counsel"
        }),
        "utf8"
      )
      const initRes = await runCliProc([
        "workspace",
        "init",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--input",
        initPayloadPath,
        "--json"
      ])
      expect(initRes.code).toBe(0)
      expect(initRes.stderr).toBe("")
      const initEnv = parseEnvelope<{ readonly workspace: { readonly firmName: string } }>(initRes)
      expect(initEnv.ok).toBe(true)
      expect(initEnv.data?.workspace.firmName).toBe("Machine Mode Chambers")

      // 2. ValidationFailed -> exit code 2 (double workspace init)
      const doubleInitRes = await runCliProc([
        "workspace",
        "init",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--input",
        initPayloadPath,
        "--json"
      ])
      expect(doubleInitRes.code).toBe(2)
      expect(doubleInitRes.stderr).toBe("")
      const doubleInitEnv = parseEnvelope(doubleInitRes)
      expect(doubleInitEnv.ok).toBe(false)
      expect(doubleInitEnv.error?.tag).toBe("ValidationFailed")
      expect(doubleInitEnv.error?.code).toBe(2)

      // 3. CliError (unknown flag) -> exit code 2 with clean JSON stdout (no help dump)
      const badFlagRes = await runCliProc(["workspace", "status", "--unknown-flag", "--json"])
      expect(badFlagRes.code).toBe(2)
      expect(badFlagRes.stderr).toBe("")
      const badFlagEnv = parseEnvelope(badFlagRes)
      expect(badFlagEnv.ok).toBe(false)
      expect(badFlagEnv.error?.tag).toBe("CliError")
      expect(badFlagEnv.error?.code).toBe(2)

      // 4. --input - (stdin) + MVRYKS_ACTOR env fallback
      const staffRes = await runCliProc(
        ["staff", "add", "--db", env.dbPath, "--runtime-file", env.runtimeFile, "--json", "--input", "-"],
        {
          env: { MVRYKS_ACTOR: "owner" },
          stdin: JSON.stringify({ handle: "asha", displayName: "Asha Associate" })
        }
      )
      expect(staffRes.code).toBe(0)
      const staffEnv = parseEnvelope<{ readonly handle: string; readonly role: string }>(staffRes)
      expect(staffEnv.ok).toBe(true)
      expect(staffEnv.data?.handle).toBe("asha")

      // 5. Unauthorized -> exit code 3 (staff calling owner-only command)
      const unauthRes = await runCliProc([
        "staff",
        "add",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "asha",
        "--handle",
        "rogue",
        "--name",
        "Rogue",
        "--json"
      ])
      expect(unauthRes.code).toBe(3)
      const unauthEnv = parseEnvelope(unauthRes)
      expect(unauthEnv.ok).toBe(false)
      expect(unauthEnv.error?.tag).toBe("Unauthorized")
      expect(unauthEnv.error?.code).toBe(3)

      // 6. NotFound -> exit code 4
      const notFoundRes = await runCliProc([
        "matter",
        "get",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "owner",
        "--matter-id",
        "mat_does_not_exist",
        "--json"
      ])
      expect(notFoundRes.code).toBe(4)
      const notFoundEnv = parseEnvelope(notFoundRes)
      expect(notFoundEnv.ok).toBe(false)
      expect(notFoundEnv.error?.tag).toBe("NotFound")
      expect(notFoundEnv.error?.code).toBe(4)

      // 7. ShareUnavailable -> exit code 4 (unreachable explicit --service-url)
      const unreachableRes = await runCliProc([
        "workspace",
        "status",
        "--db",
        env.dbPath,
        "--service-url",
        "http://127.0.0.1:1",
        "--json"
      ])
      expect(unreachableRes.code).toBe(4)
      const unreachableEnv = parseEnvelope(unreachableRes)
      expect(unreachableEnv.ok).toBe(false)
      expect(unreachableEnv.error?.tag).toBe("ShareUnavailable")
      expect(unreachableEnv.error?.code).toBe(4)

      // 8. FileConflict -> exit code 5 (external PDF modification without sync before export-pdf overwrite)
      const openMatterRes = await runCliProc([
        "matter",
        "open",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "owner",
        "--title",
        "Conflict Matter",
        "--json"
      ])
      expect(openMatterRes.code).toBe(0)
      const matterId = parseEnvelope<{ readonly id: string }>(openMatterRes).data!.id

      const regDocxRes = await runCliProc([
        "document",
        "register",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "owner",
        "--matter-id",
        matterId,
        "--path",
        "Drafts/conflict-brief.docx",
        "--title",
        "Conflict Brief",
        "--type",
        "brief",
        "--template",
        "docx",
        "--json"
      ])
      expect(regDocxRes.code).toBe(0)
      const docxId = parseEnvelope<{ readonly document: { readonly id: string } }>(regDocxRes).data!.document.id

      const firstExportRes = await runCliProc([
        "document",
        "export-pdf",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "owner",
        "--document-id",
        docxId,
        "--json"
      ])
      expect(firstExportRes.code).toBe(0)
      const pdfId = parseEnvelope<{ readonly document: { readonly id: string } }>(firstExportRes).data!.document.id

      const pdfPathRes = await runCliProc([
        "document",
        "path",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "owner",
        "--document-id",
        pdfId,
        "--json"
      ])
      expect(pdfPathRes.code).toBe(0)
      const pdfAbsPath = parseEnvelope<string>(pdfPathRes).data!
      fs.writeFileSync(pdfAbsPath, "externally modified pdf bytes", "utf8")

      const conflictRes = await runCliProc([
        "document",
        "export-pdf",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "owner",
        "--document-id",
        docxId,
        "--json"
      ])
      expect(conflictRes.code).toBe(5)
      const conflictEnv = parseEnvelope(conflictRes)
      expect(conflictEnv.ok).toBe(false)
      expect(conflictEnv.error?.tag).toBe("FileConflict")
      expect(conflictEnv.error?.code).toBe(5)
    } finally {
      fs.rmSync(env.baseDir, { recursive: true, force: true })
    }
  }, 45_000)

  it("auto-discovers live daemon when DB matches and falls back to standalone when DB differs", async () => {
    const env = makeTempEnv()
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

    try {
      const runtime = await waitForRuntime(env.runtimeFile, daemon)

      // Initialize workspace via live daemon auto-discovery
      const initRes = await runCliProc([
        "workspace",
        "init",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--firm",
        "Daemon Dispatch Firm",
        "--root",
        env.rootPath,
        "--owner-handle",
        "owner",
        "--owner-name",
        "Owner",
        "--json"
      ])
      expect(initRes.code).toBe(0)
      expect(parseEnvelope(initRes).ok).toBe(true)

      // Open matter via live daemon -> audit event created inside running daemon
      const openRes = await runCliProc([
        "matter",
        "open",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--actor",
        "owner",
        "--title",
        "HTTP Dispatched Matter",
        "--json"
      ])
      expect(openRes.code).toBe(0)
      const matter = parseEnvelope<{ readonly id: string; readonly title: string }>(openRes).data!
      expect(matter.title).toBe("HTTP Dispatched Matter")

      // Verify daemon itself sees the matter via direct HTTP call
      const listHttp = await fetch(`http://127.0.0.1:${runtime.port}/capability`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${runtime.token}`
        },
        body: JSON.stringify({ capability: "matter.list", actor: "owner" })
      })
      const listJson = (await listHttp.json()) as { readonly ok: boolean; readonly data: ReadonlyArray<{ readonly id: string }> }
      expect(listJson.ok).toBe(true)
      expect(listJson.data.map((m) => m.id)).toContain(matter.id)

      // Mismatched --db with same --runtime-file must fall back cleanly to standalone DB!
      const otherInitRes = await runCliProc([
        "workspace",
        "init",
        "--db",
        env.otherDbPath,
        "--runtime-file",
        env.runtimeFile,
        "--firm",
        "Standalone Other Firm",
        "--root",
        path.join(env.baseDir, "other-ws"),
        "--owner-handle",
        "otherowner",
        "--owner-name",
        "Other Owner",
        "--json"
      ])
      expect(otherInitRes.code).toBe(0)
      const otherStatusRes = await runCliProc([
        "workspace",
        "status",
        "--db",
        env.otherDbPath,
        "--runtime-file",
        env.runtimeFile,
        "--json"
      ])
      expect(otherStatusRes.code).toBe(0)
      expect(parseEnvelope<{ readonly firmName: string }>(otherStatusRes).data?.firmName).toBe(
        "Standalone Other Firm"
      )

      // Shut down daemon via CLI
      const stopRes = await runCliProc([
        "service",
        "stop",
        "--db",
        env.dbPath,
        "--runtime-file",
        env.runtimeFile,
        "--json"
      ])
      expect(stopRes.code).toBe(0)
      expect(parseEnvelope<{ readonly stopped: boolean }>(stopRes).data?.stopped).toBe(true)
    } finally {
      if (daemon.exitCode === null) {
        daemon.kill("SIGKILL")
      }
      fs.rmSync(env.baseDir, { recursive: true, force: true })
    }
  }, 30_000)
})
