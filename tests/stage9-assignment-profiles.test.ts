import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import { spawn } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { invokeDesktopChannel } from "../src/desktop/bridge.ts"
import { readRuntimeDiscovery } from "../src/service/Server.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeRuntimeAppLayer } from "../src/services/AppLayer.ts"
import { AssignmentProfileService } from "../src/services/AssignmentProfileService.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { MaverickSupervisor } from "../src/services/MaverickSupervisor.ts"
import { PolicyService } from "../src/services/PolicyService.ts"
import { WorkerIsolationProvider } from "../src/services/WorkerIsolationProvider.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"
import { makeMvryksTransportClient } from "../src/transport/Client.ts"

const cliBin = path.resolve("src/cli/bin.ts")
const serviceBin = path.resolve("src/service/bin.ts")

const runCliJson = (args: ReadonlyArray<string>, env?: Record<string, string>) =>
  new Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string; readonly json: any }>(
    (resolve) => {
      const child = spawn(process.execPath, [cliBin, ...args, "--json"], {
        env: { ...process.env, ...env },
        windowsHide: true
      })
      let stdout = ""
      let stderr = ""
      child.stdout.on("data", (d) => {
        stdout += String(d)
      })
      child.stderr.on("data", (d) => {
        stderr += String(d)
      })
      child.on("exit", (code) => {
        let json: any = null
        try {
          json = JSON.parse(stdout.trim())
        } catch {
          json = null
        }
        resolve({ code: code ?? -1, stdout, stderr, json })
      })
    }
  )

const waitForRuntime = async (runtimeFile: string, timeoutMs = 15_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const disc = readRuntimeDiscovery(runtimeFile)
    if (disc) {
      try {
        const res = await fetch(`http://127.0.0.1:${disc.port}/health`)
        if (res.ok) return disc
      } catch {
        // retry
      }
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error("Timed out waiting for mvryks daemon")
}

const probePathFromWorker = (options: {
  readonly isolation: {
    readonly spawnIsolatedWorker: (
      spec: Parameters<ReturnType<typeof WorkerIsolationProvider["use"]> extends never ? never : any>[0]
    ) => any
  }
  readonly context: any
  readonly layout: any
  readonly workerSid: string
  readonly sharedAgentDir: string
  readonly targetPath: string
  readonly op: "read" | "write"
}) =>
  Effect.gen(function*() {
    const iso = yield* WorkerIsolationProvider
    const resultFile = path.join(options.layout.scratchDir, `probe-${Date.now()}-${Math.random().toString(16).slice(2)}.json`)
    const script =
      options.op === "read"
        ? `const fs=require('node:fs');let out;try{out={ok:true,len:fs.readFileSync(process.env.MVRYKS_PROBE_TARGET,'utf8').length}}catch(e){out={ok:false,code:e.code||e.message}};fs.writeFileSync(process.env.MVRYKS_PROBE_OUT,JSON.stringify(out));`
        : `const fs=require('node:fs');let out;try{fs.writeFileSync(process.env.MVRYKS_PROBE_TARGET,'tamper');out={ok:true}}catch(e){out={ok:false,code:e.code||e.message}};fs.writeFileSync(process.env.MVRYKS_PROBE_OUT,JSON.stringify(out));`

    const handle = yield* iso.spawnIsolatedWorker({
      context: options.context,
      layout: options.layout,
      workerSid: options.workerSid,
      executablePath: process.execPath,
      args: ["-e", script],
      cwd: options.layout.workspaceRoot,
      env: {
        MVRYKS_PROBE_TARGET: options.targetPath,
        MVRYKS_PROBE_OUT: resultFile
      },
      sharedAgentDir: options.sharedAgentDir,
      enforceOsIsolation: true
    })

    const deadline = Date.now() + 10_000
    while (Date.now() < deadline && !fs.existsSync(resultFile)) {
      yield* Effect.sleep("50 millis")
    }
    yield* iso.terminateWorker(handle).pipe(Effect.ignore)
    if (!fs.existsSync(resultFile)) {
      return { ok: false, code: "TIMEOUT" }
    }
    return JSON.parse(fs.readFileSync(resultFile, "utf8")) as { readonly ok: boolean; readonly code?: string; readonly len?: number }
  })

describe("Stage 9 — Extensible Assignment Profiles, Shared Provider Credentials & Unified CLI", () => {
  it.live(
    "runs maverick-legal, maverick-creator, and maverick-admin concurrently with shared Pi SDK auth & strict OS/policy isolation",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s9a-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "firm-root")
        const layer = makeRuntimeAppLayer(dbPath)

        try {
          const summary = yield* Effect.gen(function*() {
            const ws = yield* WorkspaceService
            const actors = yield* ActorService
            const matters = yield* MatterService
            const docs = yield* DocumentService
            const profiles = yield* AssignmentProfileService
            const policy = yield* PolicyService
            const supervisor = yield* MaverickSupervisor

            yield* ws.initWorkspace({
              firmName: "Stage 9 Chambers",
              rootPath,
              ownerHandle: "owner",
              ownerDisplayName: "Principal Owner"
            })
            const owner = yield* actors.resolveActor("owner")
            const matter = yield* matters.openMatter(owner, { title: "Confidential Client Matter" })
            const evidenceDoc = yield* docs.registerDocument(owner, {
              matterId: matter.id,
              relativePath: "Evidence/client-secret.txt",
              title: "Client Secret",
              docType: "evidence",
              content: "TOP SECRET CLIENT EVIDENCE"
            })

            // Shared Pi SDK credentials managed inside single shared AgentDir (never exposes secret on list)
            const setCred = yield* profiles.setProviderCredential({
              actorHandle: "owner",
              providerId: "anthropic",
              apiKey: "sk-ant-stage9-super-secret-value"
            })
            const listCreds = yield* profiles.listProviderCredentials()
            const anthropicCred = listCreds.credentials.find((c) => c.providerId === "anthropic")
            expect(anthropicCred?.configured).toBe(true)
            expect(anthropicCred?.source).toBe("auth.json")
            expect(JSON.stringify(listCreds)).not.toContain("sk-ant-stage9-super-secret-value")

            // Staff cannot overwrite shared credentials
            const staffCredAttempt = yield* profiles
              .setProviderCredential({
                actorHandle: "owner-not-staff",
                providerId: "openai",
                apiKey: "sk-fail"
              })
              .pipe(Effect.result)
            expect(Result.isFailure(staffCredAttempt)).toBe(true)

            // Extensible profile registration
            const custom = yield* profiles.registerProfile({
              actorHandle: "owner",
              profileId: "research",
              displayName: "Legal Research",
              description: "Custom read-only legal research profile",
              workspaceMode: "matter",
              capabilityAllowlist: ["matter.read_evidence", "matter.read_document", "matter.extract_text"]
            })
            expect(custom.profileId).toBe("research")
            expect(custom.builtin).toBe(false)

            // Spawn maverick-legal, maverick-creator, and maverick-admin concurrently
            const legal = yield* profiles.assignWorker({
              actorHandle: "owner",
              profileId: "maverick-legal",
              matterIds: [matter.id],
              dbPath,
              startWorker: true,
              noExtensions: true,
              enforceOsIsolation: true
            })
            const creator = yield* profiles.assignWorker({
              actorHandle: "owner",
              profileId: "maverick-creator",
              dbPath,
              startWorker: true,
              noExtensions: true,
              enforceOsIsolation: true
            })
            const admin = yield* profiles.assignWorker({
              actorHandle: "owner",
              profileId: "maverick-admin",
              dbPath,
              startWorker: true,
              noExtensions: true,
              enforceOsIsolation: true
            })

            const workers = yield* supervisor.listWorkers
            expect(workers.length).toBe(3)
            const pids = new Set(workers.map((w) => w.pid))
            expect(pids.size).toBe(3)
            expect(workers.every((w) => w.status === "running" && w.osIsolated)).toBe(true)

            // All 3 workers use the exact same shared Pi SDK auth.json (and Desktop channel sees it safely)
            const desktopCreds = (yield* invokeDesktopChannel("mvryks:provider:list", {})) as {
              readonly sharedAgentDir: string
              readonly credentials: ReadonlyArray<{ providerId: string; configured: boolean }>
            }
            expect(desktopCreds.sharedAgentDir).toBe(setCred.sharedAgentDir)
            expect(desktopCreds.credentials.some((c) => c.providerId === "anthropic" && c.configured)).toBe(true)

            // Real OS probe with each worker's restricted SID + ACLs:
            const sharedAuthFile = path.join(setCred.sharedAgentDir, "auth.json")
            const legalEvidencePath = path.join(legal.layout.evidenceDir!, "Evidence/client-secret.txt")

            // 1. All 3 can read shared auth.json, none can tamper with auth.json
            for (const w of [legal, creator, admin]) {
              const sid = w.worker!.workerSid
              const readAuth = yield* probePathFromWorker({
                isolation: {} as never,
                context: w.context,
                layout: w.layout,
                workerSid: sid,
                sharedAgentDir: w.sharedAgentDir,
                targetPath: sharedAuthFile,
                op: "read"
              })
              expect(readAuth.ok).toBe(true)
              if (process.platform === "win32") {
                const writeAuth = yield* probePathFromWorker({
                  isolation: {} as never,
                  context: w.context,
                  layout: w.layout,
                  workerSid: sid,
                  sharedAgentDir: w.sharedAgentDir,
                  targetPath: sharedAuthFile,
                  op: "write"
                })
                expect(writeAuth.ok).toBe(false)
                expect(writeAuth.code).toBe("EPERM")
              }
            }

            if (process.platform === "win32") {
              // 2. creator cannot read client matter files or SQLite DB
              const creatorReadMatter = yield* probePathFromWorker({
                isolation: {} as never,
                context: creator.context,
                layout: creator.layout,
                workerSid: creator.worker!.workerSid,
                sharedAgentDir: creator.sharedAgentDir,
                targetPath: legalEvidencePath,
                op: "read"
              })
              expect(creatorReadMatter.ok).toBe(false)
              expect(creatorReadMatter.code).toBe("EPERM")

              const creatorReadDb = yield* probePathFromWorker({
                isolation: {} as never,
                context: creator.context,
                layout: creator.layout,
                workerSid: creator.worker!.workerSid,
                sharedAgentDir: creator.sharedAgentDir,
                targetPath: dbPath,
                op: "read"
              })
              expect(creatorReadDb.ok).toBe(false)
              expect(creatorReadDb.code).toBe("EPERM")

              // 3. admin cannot read confidential matter documents
              const adminReadMatter = yield* probePathFromWorker({
                isolation: {} as never,
                context: admin.context,
                layout: admin.layout,
                workerSid: admin.worker!.workerSid,
                sharedAgentDir: admin.sharedAgentDir,
                targetPath: legalEvidencePath,
                op: "read"
              })
              expect(adminReadMatter.ok).toBe(false)
              expect(adminReadMatter.code).toBe("EPERM")

              // 4. legal can read assigned evidence, cannot read src/ or creator staging
              const legalReadEvidence = yield* probePathFromWorker({
                isolation: {} as never,
                context: legal.context,
                layout: legal.layout,
                workerSid: legal.worker!.workerSid,
                sharedAgentDir: legal.sharedAgentDir,
                targetPath: legalEvidencePath,
                op: "read"
              })
              expect(legalReadEvidence.ok).toBe(true)

              const legalReadSrc = yield* probePathFromWorker({
                isolation: {} as never,
                context: legal.context,
                layout: legal.layout,
                workerSid: legal.worker!.workerSid,
                sharedAgentDir: legal.sharedAgentDir,
                targetPath: path.resolve("src/domain/models.ts"),
                op: "read"
              })
              expect(legalReadSrc.ok).toBe(false)
              expect(legalReadSrc.code).toBe("EPERM")
            }

            // PolicyService denies admin reading confidential matter doc AND denies silent conflict approval
            const adminReadDocDecision = policy.evaluate({
              assignment: admin.context,
              actor: { ...owner, performerKind: "agent" },
              capability: "matter.read_document",
              action: "matter.read_document",
              resource: { kind: "document", id: evidenceDoc.document.id, matterId: matter.id }
            })
            expect(adminReadDocDecision.decision).toBe("DENY")

            const adminConflictDenied = policy.evaluate({
              assignment: admin.context,
              actor: { ...owner, performerKind: "agent" },
              capability: "conflict.approve",
              action: "conflict.approve",
              resource: { kind: "matter", matterId: matter.id }
            })
            expect(adminConflictDenied.decision).toBe("DENY")

            const adminConflictReqApproval = policy.evaluate({
              assignment: { ...admin.context, capabilities: ["*"] },
              actor: { ...owner, performerKind: "agent" },
              capability: "conflict.approve",
              action: "conflict.approve",
              resource: { kind: "crm" }
            })
            expect(adminConflictReqApproval.decision).toBe("REQUIRE_APPROVAL")

            // Clean stop all workers
            for (const w of [legal, creator, admin]) {
              const stopRes = yield* profiles.stopAssignment({
                actorHandle: "owner",
                assignmentId: w.context.assignmentId
              })
              expect(stopRes.stopped).toBe(true)
            }
            const remaining = yield* supervisor.listWorkers
            expect(remaining.length).toBe(0)

            return { matterId: matter.id, evidenceDocId: evidenceDoc.document.id }
          }).pipe(Effect.provide(layer))

          expect(summary.matterId).toBeTruthy()
        } finally {
          fs.rmSync(baseDir, { recursive: true, force: true })
        }
      }),
    45_000
  )

  it("operates assignments, workers, approvals, audit filters, and shared provider auth via unified mvryks CLI & daemon", async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s9b-"))
    const dbPath = path.join(baseDir, "mvryks.db")
    const rootPath = path.join(baseDir, "firm-root")
    const runtimeFile = path.join(baseDir, "runtime.json")
    const sharedAgentDir = path.join(baseDir, "shared-agent")

    // Bootstrap workspace + matter via CLI
    const initRes = await runCliJson([
      "--db",
      dbPath,
      "workspace",
      "init",
      "--firm",
      "CLI Chambers",
      "--root",
      rootPath,
      "--owner-handle",
      "owner",
      "--owner-name",
      "Owner"
    ])
    expect(initRes.code).toBe(0)

    const matterRes = await runCliJson([
      "--db",
      dbPath,
      "--actor",
      "owner",
      "matter",
      "open",
      "--title",
      "CLI Matter"
    ])
    expect(matterRes.code).toBe(0)
    const matterId = matterRes.json.data.id as string

    // Start live mvryks daemon server
    const daemon = spawn(process.execPath, [serviceBin], {
      env: {
        ...process.env,
        MVRYKS_DB: dbPath,
        MVRYKS_PORT: "0",
        MVRYKS_RUNTIME_FILE: runtimeFile,
        MVRYKS_SERVICE_TOKEN: "stage9-test-token",
        MVRYKS_SHARED_AGENT_DIR: sharedAgentDir
      },
      windowsHide: true
    })

    try {
      const disc = await waitForRuntime(runtimeFile)
      const client = makeMvryksTransportClient({
        baseUrl: `http://127.0.0.1:${disc.port}`,
        token: disc.token
      })

      // CLI talks directly to live daemon via discovery runtimeFile
      const env = { MVRYKS_RUNTIME_FILE: runtimeFile }

      // 1. Provider credential CLI commands
      const pSet = await runCliJson(
        ["--db", dbPath, "--actor", "owner", "provider", "set", "--provider-id", "openai", "--api-key", "sk-cli-test-key", "--shared-agent-dir", sharedAgentDir],
        env
      )
      expect(pSet.code).toBe(0)
      expect(pSet.json.data.configured).toBe(true)

      const pList = await runCliJson(
        ["--db", dbPath, "provider", "list", "--shared-agent-dir", sharedAgentDir],
        env
      )
      expect(pList.code).toBe(0)
      expect(JSON.stringify(pList.json)).not.toContain("sk-cli-test-key")
      expect(
        pList.json.data.credentials.some((c: any) => c.providerId === "openai" && c.configured)
      ).toBe(true)

      // 2. Profiles + assign + workers + stop via CLI against live daemon
      const profilesCli = await runCliJson(["--db", dbPath, "agent", "profiles"], env)
      expect(profilesCli.code).toBe(0)
      const profileIds = profilesCli.json.data.map((p: any) => p.profileId)
      expect(profileIds).toEqual(expect.arrayContaining(["maverick-legal", "maverick-creator", "maverick-admin"]))

      const assignCli = await runCliJson(
        ["--db", dbPath, "--actor", "owner", "agent", "assign", "--profile", "maverick-admin", "--no-start", "--shared-agent-dir", sharedAgentDir],
        env
      )
      expect(assignCli.code).toBe(0)
      const assignmentId = assignCli.json.data.context.assignmentId as string
      const correlationId = assignCli.json.data.context.correlationId as string

      const workersCli = await runCliJson(["--db", dbPath, "agent", "workers", "--profile", "maverick-admin"], env)
      expect(workersCli.code).toBe(0)
      expect(workersCli.json.data.some((a: any) => a.assignmentId === assignmentId)).toBe(true)

      const stopCli = await runCliJson(
        ["--db", dbPath, "--actor", "owner", "agent", "worker", "stop", "--assignment-id", assignmentId],
        env
      )
      expect(stopCli.code).toBe(0)

      // 3. Approval request / list / decide / revoke via CLI
      const reqCli = await runCliJson(
        [
          "--db",
          dbPath,
          "--actor",
          "owner",
          "approval",
          "request",
          "--matter-id",
          matterId,
          "--resource",
          "doc_test",
          "--operation",
          "document.approve",
          "--content-hash",
          "abc123hash"
        ],
        env
      )
      expect(reqCli.code).toBe(0)
      const approvalId = reqCli.json.data.id as string

      const listApr = await runCliJson(
        ["--db", dbPath, "--actor", "owner", "approval", "list", "--status", "pending", "--matter-id", matterId],
        env
      )
      expect(listApr.code).toBe(0)
      expect(listApr.json.data.some((a: any) => a.id === approvalId)).toBe(true)

      const decideApr = await runCliJson(
        [
          "--db",
          dbPath,
          "--actor",
          "owner",
          "approval",
          "decide",
          "--approval-id",
          approvalId,
          "--decision",
          "approved",
          "--rationale",
          "Verified via CLI"
        ],
        env
      )
      expect(decideApr.code).toBe(0)
      expect(decideApr.json.data.status).toBe("approved")

      const revokeApr = await runCliJson(
        ["--db", dbPath, "--actor", "owner", "approval", "revoke", "--approval-id", approvalId, "--rationale", "Superseded"],
        env
      )
      expect(revokeApr.code).toBe(0)
      expect(revokeApr.json.data.status).toBe("revoked")

      // 4. Filtered audit list via CLI
      const auditCli = await runCliJson(
        ["--db", dbPath, "--actor", "owner", "audit", "list", "--assignment-id", assignmentId, "--correlation-id", correlationId],
        env
      )
      expect(auditCli.code).toBe(0)
      expect(auditCli.json.data.length).toBeGreaterThanOrEqual(2)
      expect(auditCli.json.data.every((e: any) => e.correlationId === correlationId)).toBe(true)

      // 5. Typed Client.ts HTTP calls
      const clientCreds = (await client.promise.listProviderCredentials({ sharedAgentDir })) as {
        readonly credentials: ReadonlyArray<{ providerId: string; configured: boolean }>
      }
      expect(clientCreds.credentials.some((c) => c.providerId === "openai" && c.configured)).toBe(true)

      const pRemove = await runCliJson(
        ["--db", dbPath, "--actor", "owner", "provider", "remove", "--provider-id", "openai", "--shared-agent-dir", sharedAgentDir],
        env
      )
      expect(pRemove.code).toBe(0)
    } finally {
      daemon.kill()
      await new Promise((r) => daemon.once("exit", () => r(undefined)))
      await new Promise((r) => setTimeout(r, 150))
      fs.rmSync(baseDir, { recursive: true, force: true })
    }
  }, 90_000)
})
