import { describe, expect, it } from "@effect/vitest"
import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { SessionManager } from "maverick"

const CLI_BIN = path.resolve("src/cli/bin.ts")

interface CliResult {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
}

const runCliProc = (args: ReadonlyArray<string>): Promise<CliResult> =>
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

const runJson = async <T = unknown>(args: ReadonlyArray<string>) => {
  const res = await runCliProc([...args, "--json"])
  const parsed = JSON.parse(res.stdout) as {
    readonly ok: boolean
    readonly data?: T
    readonly error?: { readonly tag: string; readonly code: number; readonly message: string }
  }
  return { code: res.code, stderr: res.stderr, envelope: parsed }
}

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s2c-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace"),
    runtimeFile: path.join(baseDir, "runtime.json"),
    agentDir: path.join(baseDir, "maverick-agent")
  }
}

describe("Stage 2C — mvryks agent CLI & Sole Public CLI Packaging", () => {
  it("runs service start -> agent start/status/new-session/stop -> session list/show/fork -> service stop via CLI", async () => {
    const env = makeTempEnv()
    fs.mkdirSync(env.agentDir, { recursive: true })
    const baseFlags = ["--db", env.dbPath, "--runtime-file", env.runtimeFile]

    try {
      // 1. agent status without running service fails crisply with exit code 2
      const noSvc = await runJson(["agent", "status", ...baseFlags])
      expect(noSvc.code).toBe(2)
      expect(noSvc.envelope.ok).toBe(false)
      expect(noSvc.envelope.error?.message).toContain("mvryks service start")

      // 2. Start headless service via CLI
      const svcStart = await runJson<{ readonly started: boolean; readonly pid: number; readonly port: number }>([
        "service",
        "start",
        ...baseFlags
      ])
      expect(svcStart.code).toBe(0)
      expect(svcStart.envelope.data?.started).toBe(true)
      expect(svcStart.envelope.data?.pid).toBeGreaterThan(0)
      expect(svcStart.envelope.data?.port).toBeGreaterThan(0)

      const svcStatus = await runJson<{ readonly running: boolean }>(["service", "status", ...baseFlags])
      expect(svcStatus.code).toBe(0)
      expect(svcStatus.envelope.data?.running).toBe(true)

      // 3. Init workspace + open matter through live daemon
      expect(
        (
          await runJson([
            "workspace",
            "init",
            ...baseFlags,
            "--firm",
            "Agent Chambers",
            "--root",
            env.rootPath,
            "--owner-handle",
            "owner",
            "--owner-name",
            "Owner"
          ])
        ).code
      ).toBe(0)

      const matter = await runJson<{ readonly id: string }>([
        "matter",
        "open",
        ...baseFlags,
        "--actor",
        "owner",
        "--title",
        "Agent Matter"
      ])
      expect(matter.code).toBe(0)
      const matterId = matter.envelope.data!.id

      // 4. Start supervised Maverick session via `mvryks agent start`
      const agStart = await runJson<{ readonly sessionId: string; readonly isStreaming: boolean }>([
        "agent",
        "start",
        ...baseFlags,
        "--actor",
        "owner",
        "--matter",
        matterId,
        "--cwd",
        env.baseDir,
        "--agent-dir",
        env.agentDir,
        "--no-extensions",
        "--no-session"
      ])
      expect(agStart.code).toBe(0)
      expect(typeof agStart.envelope.data?.sessionId).toBe("string")
      expect(agStart.envelope.data?.isStreaming).toBe(false)

      const agStatus = await runJson<{
        readonly status: string
        readonly actorHandle: string
        readonly matterId: string
        readonly session: { readonly sessionId: string }
      }>(["agent", "status", ...baseFlags])
      expect(agStatus.code).toBe(0)
      expect(agStatus.envelope.data?.status).toBe("running")
      expect(agStatus.envelope.data?.actorHandle).toBe("owner")
      expect(agStatus.envelope.data?.matterId).toBe(matterId)
      expect(agStatus.envelope.data?.session.sessionId).toBe(agStart.envelope.data?.sessionId)

      const agNew = await runJson<{ readonly started: boolean }>(["agent", "new-session", ...baseFlags])
      expect(agNew.code).toBe(0)
      expect(agNew.envelope.data?.started).toBe(true)

      const agStop = await runJson<{ readonly stopped: boolean }>(["agent", "stop", ...baseFlags])
      expect(agStop.code).toBe(0)
      expect(agStop.envelope.data?.stopped).toBe(true)

      // 5. Session list / show / fork via `mvryks agent session`
      const encodeCwd = `--${path.resolve(env.baseDir).replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`
      const sessionDir = path.join(env.agentDir, "sessions", encodeCwd)
      const sm = SessionManager.create(env.baseDir, sessionDir)
      sm.appendMessage({
        role: "user",
        content: [{ type: "text", text: "Summarize pleadings" }],
        timestamp: Date.now()
      })
      const createdSessionId = sm.getSessionId()

      const sessList = await runJson<ReadonlyArray<{ readonly id: string }>>([
        "agent",
        "session",
        "list",
        ...baseFlags,
        "--cwd",
        env.baseDir,
        "--agent-dir",
        env.agentDir
      ])
      expect(sessList.code).toBe(0)
      expect(sessList.envelope.data?.map((s) => s.id)).toContain(createdSessionId)

      const sessShow = await runJson<{ readonly id: string; readonly entries: ReadonlyArray<unknown> }>([
        "agent",
        "session",
        "show",
        createdSessionId,
        ...baseFlags,
        "--cwd",
        env.baseDir,
        "--agent-dir",
        env.agentDir
      ])
      expect(sessShow.code).toBe(0)
      expect(sessShow.envelope.data?.id).toBe(createdSessionId)
      expect(sessShow.envelope.data?.entries.length).toBeGreaterThanOrEqual(1)

      const sessFork = await runJson<{ readonly sourceSessionId: string; readonly id: string }>([
        "agent",
        "session",
        "fork",
        createdSessionId,
        ...baseFlags,
        "--cwd",
        env.baseDir,
        "--agent-dir",
        env.agentDir
      ])
      expect(sessFork.code).toBe(0)
      expect(sessFork.envelope.data?.id).not.toBe(createdSessionId)

      // 6. Stop service cleanly via CLI
      const svcStop = await runJson<{ readonly stopped: boolean }>(["service", "stop", ...baseFlags])
      expect(svcStop.code).toBe(0)
      expect(svcStop.envelope.data?.stopped).toBe(true)
      expect(fs.existsSync(env.runtimeFile)).toBe(false)
    } finally {
      await runCliProc(["service", "stop", ...baseFlags]).catch(() => undefined)
      fs.rmSync(env.baseDir, { recursive: true, force: true })
    }
  }, 45_000)

  it("exposes mvryks as the sole public CLI bin and retires public maverick bin", () => {
    const rootPkg = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as {
      readonly bin?: Record<string, string>
    }
    const mavPkg = JSON.parse(fs.readFileSync(path.resolve("packages/maverick/package.json"), "utf8")) as {
      readonly bin?: Record<string, string>
    }

    expect(rootPkg.bin?.mvryks).toBe("./src/cli/bin.ts")
    expect(mavPkg.bin).toBeUndefined()
  })
})
