import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach } from "vitest"
import { makeScopedMcpServerConfig } from "../packages/maverick-runtime/src/sdk-host.ts"
import {
  ensureLiveService,
  getServiceStatusSnapshot,
  stopServiceDaemonProcess,
  type CliContext
} from "../src/cli/runtime.ts"
import { makeDatabaseLayer } from "../src/db/Sqlite.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const tempDirs: Array<string> = []

const makeTempDir = (prefix = "mvryks-step1-"): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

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

describe("SQLite persistence owner configuration", () => {
  it.effect("configures WAL, busy timeout, foreign keys, and NORMAL synchronous mode", () => {
    const baseDir = makeTempDir("mvryks-step1-pragma-")
    const layer = makeDatabaseLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient

      const journal = yield* sql<{ readonly journal_mode: string }>`PRAGMA journal_mode`
      expect(journal[0]?.journal_mode).toBe("wal")

      const busy = yield* sql<{ readonly timeout: number }>`PRAGMA busy_timeout`
      expect(busy[0]?.timeout).toBe(5000)

      const foreignKeys = yield* sql<{ readonly foreign_keys: number }>`PRAGMA foreign_keys`
      expect(foreignKeys[0]?.foreign_keys).toBe(1)

      const synchronous = yield* sql<{ readonly synchronous: number }>`PRAGMA synchronous`
      expect(synchronous[0]?.synchronous).toBe(1)

      yield* sql`CREATE TABLE slice1_counter (id TEXT PRIMARY KEY, value INTEGER NOT NULL)`
      yield* sql`INSERT INTO slice1_counter (id, value) VALUES ('counter', 0)`

      yield* Effect.forEach(
        Array.from({ length: 25 }, (_, index) => index),
        () => sql.withTransaction(sql`UPDATE slice1_counter SET value = value + 1 WHERE id = 'counter'`),
        { concurrency: "unbounded" }
      )

      const rows = yield* sql<{ readonly value: number }>`
        SELECT value FROM slice1_counter WHERE id = 'counter'
      `
      expect(rows[0]?.value).toBe(25)
    }).pipe(Effect.provide(layer))
  })
})

describe("CLI is a daemon-only HTTP client", () => {
  it(
    "auto-starts the daemon, bootstraps with the service token, then uses user.token for metadata and capabilities",
    { timeout: 120_000 },
    async () => {
      const baseDir = makeTempDir("mvryks-step1-cli-")
      const ctx = cliContext(baseDir)
      const firmRoot = path.join(baseDir, "firm")

      try {
        const bootstrapped = await Effect.runPromise(ensureLiveService(ctx))
        expect(bootstrapped.health.dbPath).toBe(ctx.dbPath)
        expect(bootstrapped.token.length).toBeGreaterThan(0)

        await bootstrapped.client.promise.executeCapability({
          capability: "workspace.init",
          payload: {
            firmName: "Slice 1 Chambers",
            rootPath: firmRoot,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })

        const userTokenFile = path.join(baseDir, "user.token")
        expect(fs.existsSync(userTokenFile)).toBe(true)
        const userToken = fs.readFileSync(userTokenFile, "utf8").trim()
        expect(userToken.length).toBeGreaterThan(0)
        expect(userToken).not.toBe(bootstrapped.token)

        const resolved = await Effect.runPromise(ensureLiveService(ctx))
        expect(resolved.token).toBe(userToken)

        const capabilities = await resolved.client.promise.listCapabilities({})
        expect(capabilities.length).toBeGreaterThan(140)

        const described = await resolved.client.promise.describeCapability("matter.open")
        expect(described).toBeTruthy()

        await resolved.client.promise.executeCapability({
          capability: "matter.open",
          payload: { title: "Slice 1 Matter" }
        })

        const snapshot = await Effect.runPromise(getServiceStatusSnapshot(ctx))
        expect(snapshot.running).toBe(true)
        expect(snapshot.workspace).toBeTruthy()
      } finally {
        await Effect.runPromise(stopServiceDaemonProcess(ctx)).catch(() => undefined)
      }
    }
  )

  it("reports a stopped service without opening SQLite", async () => {
    const baseDir = makeTempDir("mvryks-step1-status-")
    const ctx = cliContext(baseDir)

    const snapshot = await Effect.runPromise(getServiceStatusSnapshot(ctx))
    expect(snapshot.running).toBe(false)
    expect(snapshot.workspace).toBeUndefined()
    expect(fs.existsSync(ctx.dbPath)).toBe(false)
  })
})

describe("MCP stdio and runtime non-SQLite boundary", () => {
  it("only builds a scoped HTTP MCP configuration and never a SQLite stdio command", () => {
    expect(makeScopedMcpServerConfig({ exposure: "codemode" })).toBeNull()

    const headers = {
      Authorization: "Bearer mvrkw_test",
      "x-mvryks-assignment": "asg_test"
    }
    const config = makeScopedMcpServerConfig({
      exposure: "codemode",
      mcpServerUrl: "http://127.0.0.1:4321/mcp",
      mcpServerHeaders: headers
    })

    expect(config).toMatchObject({
      url: "http://127.0.0.1:4321/mcp",
      headers,
      exposure: "codemode"
    })
    const serialized = JSON.stringify(config)
    expect(serialized).not.toContain("MVRYKS_DB")
    expect(serialized).not.toContain("\"command\"")
  })

  it("does not ship a stdio MCP binary or a runtime MVRYKS_DB fallback", () => {
    expect(fs.existsSync(path.join(repoRoot, "src/mcp/bin.ts"))).toBe(false)

    const runtimeDir = path.join(repoRoot, "packages/maverick-runtime/src")
    const offenders: Array<string> = []
    const visit = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const absolute = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          visit(absolute)
          continue
        }
        if (!entry.isFile() || !absolute.endsWith(".ts")) continue
        if (/\bMVRYKS_DB\b/.test(fs.readFileSync(absolute, "utf8"))) {
          offenders.push(path.relative(repoRoot, absolute))
        }
      }
    }
    visit(runtimeDir)
    expect(offenders).toEqual([])
  })
})

describe("mechanical DB ownership gate", () => {
  const runChecker = (root: string) => {
    const result = spawnSync(
      process.execPath,
      [path.join(repoRoot, "tools/check-db-owner.mjs"), "--root", root, "--json"],
      { encoding: "utf8" }
    )
    return {
      status: result.status,
      report: JSON.parse(result.stdout) as {
        readonly ok: boolean
        readonly violations: ReadonlyArray<{
          readonly file: string
          readonly rule: string
          readonly source: string
        }>
      }
    }
  }

  it("passes on the clean repository", () => {
    const result = runChecker(repoRoot)
    expect(result.status).toBe(0)
    expect(result.report.ok).toBe(true)
    expect(result.report.violations).toEqual([])
  })

  it("catches synthetic CLI, MCP, transport, desktop, and runtime offenders", () => {
    const fixture = makeTempDir("mvryks-step1-gate-")
    const files: Record<string, string> = {
      "src/cli/bad.ts": 'import { makeAppLayer } from "../services/AppLayer.ts"\n',
      "src/mcp/bin.ts": 'import { makeAppLayer } from "../services/AppLayer.ts"\n',
      "src/transport/bad.ts": 'import { makeDatabaseLayer } from "../db/Sqlite.ts"\n',
      "apps/desktop/src/bad.ts": 'import { makeAppLayer } from "../../../src/services/AppLayer.ts"\n',
      "packages/maverick-runtime/src/bad.ts":
        'import { makeAppLayer } from "../../../src/services/AppLayer.ts"\nconst db = process.env.MVRYKS_DB\n',
      "src/service/Server.ts": 'import { makeRuntimeAppLayer } from "../services/AppLayer.ts"\n',
      "tests/allowed.test.ts": 'import { makeCoreAppLayer } from "../src/services/AppLayer.ts"\n'
    }

    for (const [relative, content] of Object.entries(files)) {
      const absolute = path.join(fixture, relative)
      fs.mkdirSync(path.dirname(absolute), { recursive: true })
      fs.writeFileSync(absolute, content, "utf8")
    }

    const result = runChecker(fixture)
    expect(result.status).toBe(1)
    expect(result.report.ok).toBe(false)

    const byFile = new Map(result.report.violations.map((violation) => [violation.file, violation]))
    expect(byFile.get("src/cli/bad.ts")?.rule).toBe("no-cli-db")
    expect(byFile.get("src/mcp/bin.ts")?.rule).toBe("no-mcp-db")
    expect(byFile.get("src/transport/bad.ts")?.rule).toBe("no-transport-db")
    expect(byFile.get("apps/desktop/src/bad.ts")?.rule).toBe("no-desktop-db")
    expect(byFile.get("packages/maverick-runtime/src/bad.ts")?.rule).toBe("no-runtime-db")
    expect(byFile.has("src/service/Server.ts")).toBe(false)
    expect(byFile.has("tests/allowed.test.ts")).toBe(false)
  })
})
