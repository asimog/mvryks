import { describe, expect, it } from "@effect/vitest"
import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"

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
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s2b-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace"),
    runtimeFile: path.join(baseDir, "runtime.json")
  }
}

describe("Stage 2B — Full CLI Capability Parity & Staff Isolation", () => {
  it("covers status, workspace, staff, client, matter, audit, and capabilities commands", async () => {
    const env = makeTempEnv()
    const baseFlags = ["--db", env.dbPath, "--runtime-file", env.runtimeFile]

    try {
      const preStatus = await runJson<{ readonly workspace: unknown }>(["status", ...baseFlags])
      expect(preStatus.code).toBe(0)
      expect(preStatus.envelope.data?.workspace).toBeNull()

      const init = await runJson([
        "workspace",
        "init",
        ...baseFlags,
        "--firm",
        "Parity Chambers",
        "--root",
        env.rootPath,
        "--owner-handle",
        "owner",
        "--owner-name",
        "Lead Owner"
      ])
      expect(init.code).toBe(0)

      const wsStatus = await runJson<{ readonly firmName: string }>(["workspace", "status", ...baseFlags])
      expect(wsStatus.code).toBe(0)
      expect(wsStatus.envelope.data?.firmName).toBe("Parity Chambers")

      const addStaff = await runJson<{ readonly id: string }>([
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
      expect(addStaff.code).toBe(0)
      const ashaId = addStaff.envelope.data!.id

      const addBob = await runJson<{ readonly id: string }>([
        "staff",
        "add",
        ...baseFlags,
        "--actor",
        "owner",
        "--handle",
        "bob",
        "--name",
        "Bob"
      ])
      expect(addBob.code).toBe(0)

      const staffList = await runJson<ReadonlyArray<{ readonly handle: string }>>([
        "staff",
        "list",
        ...baseFlags,
        "--actor",
        "owner"
      ])
      expect(staffList.code).toBe(0)
      expect(staffList.envelope.data?.map((u) => u.handle)).toEqual(["owner", "asha", "bob"])

      const deact = await runJson<{ readonly active: boolean }>([
        "staff",
        "deactivate",
        ...baseFlags,
        "--actor",
        "owner",
        "--user-id",
        ashaId
      ])
      expect(deact.code).toBe(0)
      expect(deact.envelope.data?.active).toBe(false)

      const react = await runJson<{ readonly active: boolean }>([
        "staff",
        "activate",
        ...baseFlags,
        "--actor",
        "owner",
        "--user-id",
        ashaId
      ])
      expect(react.code).toBe(0)
      expect(react.envelope.data?.active).toBe(true)

      const cliCreate = await runJson<{ readonly id: string }>([
        "client",
        "create",
        ...baseFlags,
        "--actor",
        "owner",
        "--name",
        "Acme Legal Ltd",
        "--kind",
        "organisation",
        "--ref",
        "ACME-1"
      ])
      expect(cliCreate.code).toBe(0)
      const clientId = cliCreate.envelope.data!.id

      const cliGet = await runJson<{ readonly name: string }>([
        "client",
        "get",
        ...baseFlags,
        "--actor",
        "owner",
        "--client-id",
        clientId
      ])
      expect(cliGet.code).toBe(0)
      expect(cliGet.envelope.data?.name).toBe("Acme Legal Ltd")

      const cliList = await runJson<ReadonlyArray<{ readonly id: string }>>([
        "client",
        "list",
        ...baseFlags,
        "--actor",
        "owner"
      ])
      expect(cliList.code).toBe(0)
      expect(cliList.envelope.data).toHaveLength(1)

      const openShared = await runJson<{ readonly id: string }>([
        "matter",
        "open",
        ...baseFlags,
        "--actor",
        "owner",
        "--title",
        "Acme v State",
        "--client-id",
        clientId,
        "--summary",
        "Writ petition"
      ])
      expect(openShared.code).toBe(0)
      const sharedMatterId = openShared.envelope.data!.id

      const openPrivate = await runJson<{ readonly id: string }>([
        "matter",
        "open",
        ...baseFlags,
        "--actor",
        "owner",
        "--title",
        "Owner Confidential Matter"
      ])
      expect(openPrivate.code).toBe(0)
      const privateMatterId = openPrivate.envelope.data!.id

      expect(
        (
          await runJson([
            "matter",
            "assign",
            ...baseFlags,
            "--actor",
            "owner",
            "--matter-id",
            sharedMatterId,
            "--user",
            "asha"
          ])
        ).code
      ).toBe(0)

      const assignments = await runJson<ReadonlyArray<{ readonly userId: string }>>([
        "matter",
        "assignments",
        ...baseFlags,
        "--actor",
        "owner",
        "--matter-id",
        sharedMatterId
      ])
      expect(assignments.code).toBe(0)
      expect(assignments.envelope.data).toHaveLength(1)

      const mGet = await runJson<{ readonly title: string }>([
        "matter",
        "get",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(mGet.code).toBe(0)
      expect(mGet.envelope.data?.title).toBe("Acme v State")

      const mCtx = await runJson<{ readonly client: { readonly name: string } }>([
        "matter",
        "context",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(mCtx.code).toBe(0)
      expect(mCtx.envelope.data?.client.name).toBe("Acme Legal Ltd")

      const mSum = await runJson<{ readonly briefText: string }>([
        "matter",
        "summarize",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(mSum.code).toBe(0)
      expect(mSum.envelope.data?.briefText).toContain("Acme v State")

      const mFolder = await runJson<string>([
        "matter",
        "folder",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(mFolder.code).toBe(0)
      expect(fs.existsSync(mFolder.envelope.data!)).toBe(true)

      // Staff isolation: bob cannot view sharedMatterId
      const bobDeniedMatter = await runJson([
        "matter",
        "get",
        ...baseFlags,
        "--actor",
        "bob",
        "--matter-id",
        sharedMatterId
      ])
      expect(bobDeniedMatter.code).toBe(3)
      expect(bobDeniedMatter.envelope.error?.tag).toBe("Unauthorized")

      // Unassign, close, archive
      expect(
        (
          await runJson([
            "matter",
            "unassign",
            ...baseFlags,
            "--actor",
            "owner",
            "--matter-id",
            sharedMatterId,
            "--user",
            "asha"
          ])
        ).code
      ).toBe(0)
      expect(
        (
          await runJson([
            "matter",
            "close",
            ...baseFlags,
            "--actor",
            "owner",
            "--matter-id",
            sharedMatterId,
            "--disposition",
            "Settled"
          ])
        ).code
      ).toBe(0)
      expect(
        (
          await runJson([
            "matter",
            "archive",
            ...baseFlags,
            "--actor",
            "owner",
            "--matter-id",
            privateMatterId
          ])
        ).code
      ).toBe(0)

      // Audit list: owner succeeds, staff fails with Unauthorized (exit 3)
      const auditOwner = await runJson<ReadonlyArray<unknown>>([
        "audit",
        "list",
        ...baseFlags,
        "--actor",
        "owner",
        "--limit",
        "10"
      ])
      expect(auditOwner.code).toBe(0)
      expect(auditOwner.envelope.data?.length).toBeGreaterThan(0)

      const auditStaff = await runJson([
        "audit",
        "list",
        ...baseFlags,
        "--actor",
        "asha"
      ])
      expect(auditStaff.code).toBe(3)
      expect(auditStaff.envelope.error?.tag).toBe("Unauthorized")

      // Capabilities discovery
      const capList = await runJson<ReadonlyArray<{ readonly name: string }>>([
        "capabilities",
        "list",
        "--category",
        "matter"
      ])
      expect(capList.code).toBe(0)
      expect(capList.envelope.data?.some((c) => c.name === "matter.open")).toBe(true)

      const capSearch = await runJson<ReadonlyArray<{ readonly name: string }>>([
        "capabilities",
        "search",
        "export"
      ])
      expect(capSearch.code).toBe(0)
      expect(capSearch.envelope.data?.some((c) => c.name === "document.exportPdf")).toBe(true)

      const capDesc = await runJson<{ readonly cliCommand: string }>([
        "capabilities",
        "describe",
        "matter.open"
      ])
      expect(capDesc.code).toBe(0)
      expect(capDesc.envelope.data?.cliCommand).toBe("mvryks matter open")
    } finally {
      fs.rmSync(env.baseDir, { recursive: true, force: true })
    }
  }, 120_000)

  it("covers notes, tasks, hearings, calendar, today, documents, and jobs parity with staff isolation", async () => {
    const env = makeTempEnv()
    const baseFlags = ["--db", env.dbPath, "--runtime-file", env.runtimeFile]

    try {
      expect(
        (
          await runJson([
            "workspace",
            "init",
            ...baseFlags,
            "--firm",
            "Work Parity Chambers",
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
          await runJson([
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
      expect(
        (
          await runJson([
            "staff",
            "add",
            ...baseFlags,
            "--actor",
            "owner",
            "--handle",
            "bob",
            "--name",
            "Bob"
          ])
        ).code
      ).toBe(0)

      const openShared = await runJson<{ readonly id: string }>([
        "matter",
        "open",
        ...baseFlags,
        "--actor",
        "owner",
        "--title",
        "Work Matter"
      ])
      expect(openShared.code).toBe(0)
      const sharedMatterId = openShared.envelope.data!.id

      expect(
        (
          await runJson([
            "matter",
            "assign",
            ...baseFlags,
            "--actor",
            "owner",
            "--matter-id",
            sharedMatterId,
            "--user",
            "asha"
          ])
        ).code
      ).toBe(0)

      // Notes add & list
      expect(
        (
          await runJson([
            "note",
            "add",
            ...baseFlags,
            "--actor",
            "asha",
            "--matter-id",
            sharedMatterId,
            "--title",
            "Initial Note",
            "--body",
            "Drafted grounds"
          ])
        ).code
      ).toBe(0)
      const notesList = await runJson<ReadonlyArray<{ readonly title: string }>>([
        "note",
        "list",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(notesList.code).toBe(0)
      expect(notesList.envelope.data).toHaveLength(1)

      // Tasks assign, list, status, reschedule, today
      const tAssign = await runJson<{ readonly id: string }>([
        "task",
        "assign",
        ...baseFlags,
        "--actor",
        "owner",
        "--matter-id",
        sharedMatterId,
        "--title",
        "File Reply",
        "--assignee",
        "asha",
        "--due-at",
        "2026-12-20T10:00:00.000Z"
      ])
      expect(tAssign.code).toBe(0)
      const taskId = tAssign.envelope.data!.id

      expect(
        (
          await runJson([
            "task",
            "status",
            ...baseFlags,
            "--actor",
            "asha",
            "--task-id",
            taskId,
            "--status",
            "in_progress"
          ])
        ).code
      ).toBe(0)

      expect(
        (
          await runJson([
            "task",
            "reschedule",
            ...baseFlags,
            "--actor",
            "owner",
            "--task-id",
            taskId,
            "--due-at",
            "2026-12-22T10:00:00.000Z"
          ])
        ).code
      ).toBe(0)

      const tList = await runJson<ReadonlyArray<{ readonly status: string }>>([
        "task",
        "list",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(tList.code).toBe(0)
      expect(tList.envelope.data?.[0]?.status).toBe("in_progress")

      const tToday = await runJson<ReadonlyArray<{ readonly id: string }>>([
        "task",
        "today",
        ...baseFlags,
        "--actor",
        "asha"
      ])
      expect(tToday.code).toBe(0)
      expect(tToday.envelope.data?.map((t) => t.id)).toContain(taskId)

      // Hearings add, update, list, outcome + calendar upcoming + today
      const hAdd = await runJson<{ readonly id: string }>([
        "hearing",
        "add",
        ...baseFlags,
        "--actor",
        "owner",
        "--matter-id",
        sharedMatterId,
        "--forum",
        "Delhi High Court",
        "--scheduled-at",
        "2026-12-24T05:00:00.000Z",
        "--purpose",
        "Notice",
        "--case-number",
        "W.P.(C) 99/2026"
      ])
      expect(hAdd.code).toBe(0)
      const hearingId = hAdd.envelope.data!.id

      const hUpdate = await runJson<{ readonly purpose: string }>([
        "hearing",
        "update",
        ...baseFlags,
        "--actor",
        "owner",
        "--hearing-id",
        hearingId,
        "--matter-id",
        sharedMatterId,
        "--forum",
        "Delhi High Court",
        "--scheduled-at",
        "2026-12-25T05:00:00.000Z",
        "--purpose",
        "Final Arguments"
      ])
      expect(hUpdate.code).toBe(0)
      expect(hUpdate.envelope.data?.purpose).toBe("Final Arguments")

      const hOutcome = await runJson<{ readonly outcome: string }>([
        "hearing",
        "outcome",
        ...baseFlags,
        "--actor",
        "owner",
        "--hearing-id",
        hearingId,
        "--outcome",
        "Reserved for orders"
      ])
      expect(hOutcome.code).toBe(0)
      expect(hOutcome.envelope.data?.outcome).toBe("Reserved for orders")

      const hList = await runJson<ReadonlyArray<{ readonly id: string }>>([
        "hearing",
        "list",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(hList.code).toBe(0)
      expect(hList.envelope.data).toHaveLength(1)

      const cal = await runJson<ReadonlyArray<{ readonly kind: string }>>([
        "calendar",
        "upcoming",
        ...baseFlags,
        "--actor",
        "asha"
      ])
      expect(cal.code).toBe(0)
      expect(cal.envelope.data?.length).toBeGreaterThanOrEqual(2)

      const todayBundle = await runJson<{
        readonly calendar: ReadonlyArray<unknown>
        readonly openTasks: ReadonlyArray<unknown>
      }>(["today", ...baseFlags, "--actor", "asha"])
      expect(todayBundle.code).toBe(0)
      expect(todayBundle.envelope.data?.openTasks.length).toBeGreaterThanOrEqual(1)

      // Document register (--template docx), list, history, sync, path, export-pdf (--async + jobs)
      const docReg = await runJson<{ readonly document: { readonly id: string } }>([
        "document",
        "register",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId,
        "--path",
        "Drafts/petition.docx",
        "--title",
        "Petition Draft",
        "--type",
        "pleading",
        "--template",
        "docx"
      ])
      expect(docReg.code).toBe(0)
      const docId = docReg.envelope.data!.document.id

      const docList = await runJson<ReadonlyArray<{ readonly id: string }>>([
        "document",
        "list",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(docList.code).toBe(0)
      expect(docList.envelope.data).toHaveLength(1)

      const docHist = await runJson<{ readonly versions: ReadonlyArray<unknown> }>([
        "document",
        "history",
        ...baseFlags,
        "--actor",
        "asha",
        "--document-id",
        docId
      ])
      expect(docHist.code).toBe(0)
      expect(docHist.envelope.data?.versions).toHaveLength(1)

      const docPath = await runJson<string>([
        "document",
        "path",
        ...baseFlags,
        "--actor",
        "asha",
        "--document-id",
        docId
      ])
      expect(docPath.code).toBe(0)
      expect(fs.existsSync(docPath.envelope.data!)).toBe(true)

      const docSync = await runJson([
        "document",
        "sync",
        ...baseFlags,
        "--actor",
        "asha",
        "--document-id",
        docId
      ])
      expect(docSync.code).toBe(0)

      const pdfSyncExport = await runJson<{ readonly document: { readonly relativePath: string } }>([
        "document",
        "export-pdf",
        ...baseFlags,
        "--actor",
        "asha",
        "--document-id",
        docId
      ])
      expect(pdfSyncExport.code).toBe(0)
      expect(pdfSyncExport.envelope.data?.document.relativePath).toBe("Drafts/petition.pdf")

      const asyncExport = await runJson<{ readonly id: string }>([
        "document",
        "export-pdf",
        ...baseFlags,
        "--actor",
        "asha",
        "--document-id",
        docId,
        "--target",
        "Drafts/petition-async.pdf",
        "--async"
      ])
      expect(asyncExport.code).toBe(0)
      const jobId = asyncExport.envelope.data!.id

      const jobsList = await runJson<ReadonlyArray<{ readonly id: string }>>([
        "jobs",
        "list",
        ...baseFlags,
        "--actor",
        "asha",
        "--matter-id",
        sharedMatterId
      ])
      expect(jobsList.code).toBe(0)
      expect(jobsList.envelope.data?.map((j) => j.id)).toContain(jobId)

      const jobGet = await runJson<{ readonly status: string }>([
        "jobs",
        "get",
        ...baseFlags,
        "--actor",
        "asha",
        "--job-id",
        jobId
      ])
      expect(jobGet.code).toBe(0)

      const bobJobDenied = await runJson([
        "jobs",
        "get",
        ...baseFlags,
        "--actor",
        "bob",
        "--job-id",
        jobId
      ])
      expect(bobJobDenied.code).toBe(3)
    } finally {
      fs.rmSync(env.baseDir, { recursive: true, force: true })
    }
  }, 120_000)
})
