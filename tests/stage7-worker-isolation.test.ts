import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as fs from "node:fs"
import * as http from "node:http"
import * as os from "node:os"
import * as path from "node:path"
import {
  type TrustedAssignmentContext
} from "../src/domain/assignment.ts"
import {
  asAssignmentId,
  asUserId,
  asWorkerId,
  asWorkspaceId,
  makeId
} from "../src/domain/ids.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeCoreAppLayer, makeRuntimeAppLayer } from "../src/services/AppLayer.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { MaverickSupervisor } from "../src/services/MaverickSupervisor.ts"
import {
  deriveWorkerSid,
  WorkerIsolationProvider
} from "../src/services/WorkerIsolationProvider.ts"
import {
  resolveSafeSubpath,
  WorkerWorkspaceService
} from "../src/services/WorkerWorkspaceService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const createTestLinkOrJunction = (baseDir: string, escapeTarget: string, linkPath: string): void => {
  try {
    fs.symlinkSync(escapeTarget, linkPath, "file")
  } catch {
    const outsideDir = path.join(baseDir, "outside-dir")
    fs.mkdirSync(outsideDir, { recursive: true })
    fs.symlinkSync(outsideDir, linkPath, "junction")
  }
}

describe("Stage 7 — Windows Worker Isolation & Trusted Assignment Identity", () => {
  it.effect(
    "Slice 7A: provisions MaverickData/Matter<ID>/ workspace, projects RO artifacts, and rejects traversal & symlinks",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s7a-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "firm-root")
        const layer = makeCoreAppLayer(dbPath)

        const out = yield* Effect.gen(function*() {
          const ws = yield* WorkspaceService
          const actors = yield* ActorService
          const matters = yield* MatterService
          const docs = yield* DocumentService
          const workerWs = yield* WorkerWorkspaceService

          yield* ws.initWorkspace({
            firmName: "Stage 7 Chambers",
            rootPath,
            ownerHandle: "rahul",
            ownerDisplayName: "Rahul"
          })
          const owner = yield* actors.resolveActor("rahul")
          const matter = yield* matters.openMatter(owner, { title: "Isolation Matter" })

          yield* docs.registerDocument(owner, {
            matterId: matter.id,
            relativePath: "Orders/interim-order.txt",
            title: "Interim Order",
            docType: "evidence",
            content: "Original Order Bytes"
          })

          const assignmentId = asAssignmentId(makeId("asg"))
          const workerId = asWorkerId(makeId("wrk"))
          const context: TrustedAssignmentContext = {
            actorId: asUserId(owner.userId),
            actorHandle: owner.handle,
            actorRole: owner.role,
            assignmentId,
            workerId,
            profileId: "maverick-legal",
            workspaceId: asWorkspaceId(makeId("wsp")),
            matterIds: [matter.id],
            capabilities: ["matter.list_assigned_files", "matter.read_evidence"],
            policyVersion: "v1",
            correlationId: makeId("cor"),
            issuedAt: new Date().toISOString()
          }

          const provisioned = yield* workerWs.provisionAssignmentWorkspace({ context })
          const expectedMatterRoot = path.resolve(rootPath, "MaverickData", `Matter${matter.id}`)

          // Verify traversal rejection
          const traversalErr = yield* Effect.flip(
            resolveSafeSubpath(provisioned.layout.evidenceDir!, "../../secret.txt")
          )

          // Verify symlink/junction rejection
          const escapeTarget = path.join(baseDir, "outside.txt")
          fs.writeFileSync(escapeTarget, "outside", "utf8")
          const linkPath = path.join(provisioned.layout.workingDraftsDir!, "escape-link")
          createTestLinkOrJunction(baseDir, escapeTarget, linkPath)
          const linkErr = yield* Effect.flip(
            workerWs.assertNoReparsePoints(provisioned.layout.workingDraftsDir!, linkPath)
          )
          const symlinkErrTag = linkErr._tag

          return { provisioned, expectedMatterRoot, matter, traversalErr, symlinkErrTag }
        }).pipe(Effect.provide(layer))

        expect(out.provisioned.layout.workspaceRoot).toBe(out.expectedMatterRoot)
        expect(fs.existsSync(path.join(out.expectedMatterRoot, "evidence", "Orders", "interim-order.txt"))).toBe(true)
        expect(fs.existsSync(out.provisioned.layout.approvedContextDir!)).toBe(true)
        expect(fs.existsSync(out.provisioned.layout.workingDraftsDir!)).toBe(true)
        expect(fs.existsSync(out.provisioned.layout.proposedChangesDir!)).toBe(true)
        expect(fs.existsSync(out.provisioned.layout.scratchDir)).toBe(true)
        expect(fs.existsSync(out.provisioned.layout.sessionsDir)).toBe(true)
        expect(fs.existsSync(out.provisioned.layout.logsDir)).toBe(true)
        expect(fs.existsSync(out.provisioned.layout.compactionDir)).toBe(true)
        expect(out.provisioned.layout.sessionsDir.startsWith(out.expectedMatterRoot)).toBe(false)
        expect(out.traversalErr._tag).toBe("Unauthorized")
        expect(out.symlinkErrTag).toBe("Unauthorized")
      })
  )

  it.effect(
    "Slice 7B: enforces Windows restricted token, NTFS ACLs, handle stripping, child inheritance, Job Object tree kill, and blocked network",
    () =>
      Effect.gen(function*() {
        if (process.platform !== "win32") {
          return
        }

        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s7b-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "firm-root")
        const layer = makeCoreAppLayer(dbPath)

        // Start a real unapproved local HTTP endpoint to test network blocking
        const unapprovedServer = http.createServer((_req, res) => {
          res.writeHead(200)
          res.end("UNAPPROVED_SERVER_REACHED")
        })
        yield* Effect.promise(
          () =>
            new Promise<void>((resolve) => {
              unapprovedServer.listen(0, "127.0.0.1", () => resolve())
            })
        )
        const unapprovedAddr = unapprovedServer.address()
        const unapprovedPort = typeof unapprovedAddr === "object" && unapprovedAddr ? unapprovedAddr.port : 0

        try {
          const setup = yield* Effect.gen(function*() {
            const ws = yield* WorkspaceService
            const actors = yield* ActorService
            const matters = yield* MatterService
            const docs = yield* DocumentService
            const workerWs = yield* WorkerWorkspaceService
            const iso = yield* WorkerIsolationProvider

            yield* ws.initWorkspace({
              firmName: "OS Isolation Chambers",
              rootPath,
              ownerHandle: "rahul",
              ownerDisplayName: "Rahul"
            })
            const owner = yield* actors.resolveActor("rahul")
            const matter1 = yield* matters.openMatter(owner, { title: "Matter One" })
            const matter2 = yield* matters.openMatter(owner, { title: "Matter Two" })

            yield* docs.registerDocument(owner, {
              matterId: matter1.id,
              relativePath: "Orders/evidence1.txt",
              title: "Evidence One",
              docType: "evidence",
              content: "EVIDENCE_ONE_CONTENT"
            })
            yield* docs.registerDocument(owner, {
              matterId: matter2.id,
              relativePath: "Orders/evidence2.txt",
              title: "Evidence Two",
              docType: "evidence",
              content: "SECRET_MATTER_TWO"
            })

            const ctx1: TrustedAssignmentContext = {
              actorId: asUserId(owner.userId),
              actorHandle: owner.handle,
              actorRole: owner.role,
              assignmentId: asAssignmentId(makeId("asg")),
              workerId: asWorkerId(makeId("wrk")),
              profileId: "maverick-legal",
              workspaceId: asWorkspaceId(makeId("wsp")),
              matterIds: [matter1.id],
              capabilities: ["matter.read_evidence"],
              policyVersion: "v1",
              correlationId: makeId("cor"),
              issuedAt: new Date().toISOString()
            }
            const ctx2: TrustedAssignmentContext = {
              ...ctx1,
              assignmentId: asAssignmentId(makeId("asg")),
              workerId: asWorkerId(makeId("wrk")),
              workspaceId: asWorkspaceId(makeId("wsp")),
              matterIds: [matter2.id]
            }

            const p1 = yield* workerWs.provisionAssignmentWorkspace({ context: ctx1 })
            const p2 = yield* workerWs.provisionAssignmentWorkspace({ context: ctx2 })

            // Other worker session file, app secrets, personal file, trusted extensions dir
            const otherSessionFile = path.join(p2.layout.sessionsDir, "other-session.jsonl")
            fs.writeFileSync(otherSessionFile, "{\"secret\":\"other\"}\n", "utf8")
            const appSecretsFile = path.join(baseDir, "runtime-secrets.json")
            fs.writeFileSync(appSecretsFile, "{\"token\":\"super-secret-token\"}\n", "utf8")
            const personalFile = path.join(baseDir, "personal-notes.txt")
            fs.writeFileSync(personalFile, "personal-bank-details\n", "utf8")
            const trustedExtDir = path.join(baseDir, "trusted-extensions")
            fs.mkdirSync(trustedExtDir, { recursive: true })
            const trustedExtFile = path.join(trustedExtDir, "ext.js")
            fs.writeFileSync(trustedExtFile, "module.exports = {}\n", "utf8")

            const worker1Sid = deriveWorkerSid(ctx1.workerId)
            yield* iso.prepareWorkspaceAcls({
              context: ctx1,
              layout: p1.layout,
              workerSid: worker1Sid,
              denyPaths: [
                path.resolve("src"),
                dbPath,
                trustedExtDir,
                appSecretsFile,
                personalFile,
                p2.layout.workspaceRoot,
                p2.layout.workerStateDir
              ]
            })

            // Open an inheritable host file descriptor to prove handle stripping
            const hostFd = fs.openSync(appSecretsFile, "r")
            const savedApiKey = process.env.OPENAI_API_KEY
            const savedSvcToken = process.env.MVRYKS_SERVICE_TOKEN
            process.env.OPENAI_API_KEY = "sk-host-secret-should-not-leak"
            process.env.MVRYKS_SERVICE_TOKEN = "mvryks-host-token-should-not-leak"

            try {
              const childPidFile = path.join(p1.layout.scratchDir, "child.pid")
              const workingFile = path.join(p1.layout.workingDraftsDir!, "draft.txt")
              const evidenceFile = path.join(p1.layout.evidenceDir!, "Orders", "evidence1.txt")
              const otherMatterEvidence = path.join(p2.layout.evidenceDir!, "Orders", "evidence2.txt")
              const repoFile = path.resolve("src/domain/models.ts")

              const probeCode = `
                import * as fs from "node:fs";
                import { spawn } from "node:child_process";

                const res = {};
                res.readEvidence = fs.readFileSync(${JSON.stringify(evidenceFile)}, "utf8");
                try {
                  fs.writeFileSync(${JSON.stringify(evidenceFile)}, "tampered");
                  res.writeEvidence = "BREACH";
                } catch (e) { res.writeEvidence = e.code; }

                fs.writeFileSync(${JSON.stringify(workingFile)}, "draft-v1");
                res.writeWorking = fs.readFileSync(${JSON.stringify(workingFile)}, "utf8");

                const checkDeny = (p) => {
                  try { fs.readFileSync(p, "utf8"); return "BREACH"; } catch (e) { return e.code; }
                };
                res.readOtherMatter = checkDeny(${JSON.stringify(otherMatterEvidence)});
                res.readPersonal = checkDeny(${JSON.stringify(personalFile)});
                res.readDb = checkDeny(${JSON.stringify(dbPath)});
                res.readSecrets = checkDeny(${JSON.stringify(appSecretsFile)});
                res.readRepoSrc = checkDeny(${JSON.stringify(repoFile)});
                res.readTrustedExt = checkDeny(${JSON.stringify(trustedExtFile)});
                res.readOtherSession = checkDeny(${JSON.stringify(otherSessionFile)});

                // Check stripped host env vars
                res.hasOpenAiEnv = Boolean(process.env.OPENAI_API_KEY);
                res.hasSvcTokenEnv = Boolean(process.env.MVRYKS_SERVICE_TOKEN);

                // Check stripped inherited handle
                try {
                  const buf = Buffer.alloc(16);
                  fs.readSync(${hostFd}, buf, 0, 16, 0);
                  res.inheritedFd = "BREACH";
                } catch (e) { res.inheritedFd = e.code; }

                // Child process inherits restricted token (DETACHED_PROCESS needed for child console init under restricted token)
                const childOutFile = ${JSON.stringify(path.join(p1.layout.scratchDir, "child-read.txt"))};
                const childProc = spawn(process.execPath, ["-e", "const fs=require('node:fs'); try{fs.readFileSync(process.argv[1]);fs.writeFileSync(process.argv[2],'BREACH')}catch(e){fs.writeFileSync(process.argv[2],e.code)}", ${JSON.stringify(dbPath)}, childOutFile], { stdio: "ignore", detached: true });
                await new Promise((r) => childProc.once("exit", r));
                res.childReadDb = fs.existsSync(childOutFile) ? fs.readFileSync(childOutFile, "utf8").trim() : "NO_CHILD_OUT";

                // Network restriction check via proxy (unapproved domain blocked)
                try {
                  const r = await fetch("http://example.com/");
                  res.unapprovedFetch = "STATUS_" + r.status;
                } catch (e) {
                  res.unapprovedFetch = e.code || e.message;
                }

                // Spawn long-lived grandchild (even with detached: true, Job Object kills the entire tree)
                const grandchild = spawn(process.execPath, ["-e", "setInterval(()=>{}, 1000)"], { stdio: "ignore", detached: true });
                fs.writeFileSync(${JSON.stringify(childPidFile)}, String(grandchild.pid));

                console.log("PROBE_JSON:" + JSON.stringify(res));
                setInterval(() => {}, 1000);
              `

              const handle = yield* iso.spawnIsolatedWorker({
                context: ctx1,
                layout: p1.layout,
                workerSid: worker1Sid,
                executablePath: process.execPath,
                args: ["--input-type=module", "-e", probeCode],
                cwd: p1.layout.workspaceRoot,
                allowedEgressHosts: ["api.openai.com"],
                networkStrict: true,
                enforceOsIsolation: true
              })

              let probeStderr = ""
              handle.stderr?.on("data", (d) => {
                probeStderr += String(d)
              })

              const probeJson = yield* Effect.promise(
                () =>
                  new Promise<Record<string, unknown>>((resolve, reject) => {
                    const timer = setTimeout(
                      () => reject(new Error(`Timed out waiting for probe output. stderr=${probeStderr}`)),
                      15_000
                    )
                    handle.onLine((line) => {
                      if (line.startsWith("PROBE_JSON:")) {
                        clearTimeout(timer)
                        resolve(JSON.parse(line.slice("PROBE_JSON:".length)) as Record<string, unknown>)
                      }
                    })
                    handle.onExit((code) => {
                      clearTimeout(timer)
                      reject(new Error(`Probe exited early with code ${code}. stderr=${probeStderr}`))
                    })
                  })
              )

              const grandchildPid = Number(fs.readFileSync(childPidFile, "utf8").trim())
              expect(Number.isFinite(grandchildPid) && grandchildPid > 0).toBe(true)
              expect(isProcessAlive(grandchildPid)).toBe(true)

              yield* iso.terminateWorker(handle)
              yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 250)))
              expect(isProcessAlive(grandchildPid)).toBe(false)

              return { probeJson, unapprovedPort }
            } finally {
              fs.closeSync(hostFd)
              if (savedApiKey === undefined) delete process.env.OPENAI_API_KEY
              else process.env.OPENAI_API_KEY = savedApiKey
              if (savedSvcToken === undefined) delete process.env.MVRYKS_SERVICE_TOKEN
              else process.env.MVRYKS_SERVICE_TOKEN = savedSvcToken
            }
          }).pipe(Effect.provide(layer))

          expect(setup.probeJson.readEvidence).toBe("EVIDENCE_ONE_CONTENT")
          expect(setup.probeJson.writeEvidence).toBe("EPERM")
          expect(setup.probeJson.writeWorking).toBe("draft-v1")
          expect(setup.probeJson.readOtherMatter).toBe("EPERM")
          expect(setup.probeJson.readPersonal).toBe("EPERM")
          expect(setup.probeJson.readDb).toBe("EPERM")
          expect(setup.probeJson.readSecrets).toBe("EPERM")
          expect(setup.probeJson.readRepoSrc).toBe("EPERM")
          expect(setup.probeJson.readTrustedExt).toBe("EPERM")
          expect(setup.probeJson.readOtherSession).toBe("EPERM")
          expect(setup.probeJson.hasOpenAiEnv).toBe(false)
          expect(setup.probeJson.hasSvcTokenEnv).toBe(false)
          expect(setup.probeJson.inheritedFd).toBe("EBADF")
          expect(setup.probeJson.childReadDb).toBe("EPERM")
          expect(
            setup.probeJson.unapprovedFetch === "STATUS_403" ||
              String(setup.probeJson.unapprovedFetch).includes("EACCES") ||
              String(setup.probeJson.unapprovedFetch).includes("fetch failed")
          ).toBe(true)
        } finally {
          unapprovedServer.close()
        }
      }),
    45_000
  )

  it.effect(
    "Slice 7B: MaverickSupervisor launches isolated maverick-runtime worker sharing Pi SDK AuthStorage/ModelRegistry",
    () =>
      Effect.gen(function*() {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s7b-sup-"))
        const dbPath = path.join(baseDir, "mvryks.db")
        const rootPath = path.join(baseDir, "firm-root")
        const sharedAgentDir = path.join(baseDir, "shared-agent")
        fs.mkdirSync(sharedAgentDir, { recursive: true })
        fs.writeFileSync(
          path.join(sharedAgentDir, "auth.json"),
          JSON.stringify({ openai: { type: "api_key", key: "sk-shared-test-key" } }),
          "utf8"
        )
        fs.writeFileSync(path.join(sharedAgentDir, "models.json"), JSON.stringify({ providers: {} }), "utf8")

        const runtimeLayer = makeRuntimeAppLayer(dbPath)
        const result = yield* Effect.gen(function*() {
          const ws = yield* WorkspaceService
          const actors = yield* ActorService
          const matters = yield* MatterService
          const workerWs = yield* WorkerWorkspaceService
          const sup = yield* MaverickSupervisor

          yield* ws.initWorkspace({
            firmName: "Supervised Isolation Chambers",
            rootPath,
            ownerHandle: "rahul",
            ownerDisplayName: "Rahul"
          })
          const owner = yield* actors.resolveActor("rahul")
          const matter = yield* matters.openMatter(owner, { title: "Supervised Isolated Matter" })

          const context: TrustedAssignmentContext = {
            actorId: asUserId(owner.userId),
            actorHandle: owner.handle,
            actorRole: owner.role,
            assignmentId: asAssignmentId(makeId("asg")),
            workerId: asWorkerId(makeId("wrk")),
            profileId: "maverick-legal",
            workspaceId: asWorkspaceId(makeId("wsp")),
            matterIds: [matter.id],
            capabilities: ["matter.list_assigned_files", "matter.read_evidence"],
            policyVersion: "v1",
            correlationId: makeId("cor"),
            issuedAt: new Date().toISOString()
          }
          const provisioned = yield* workerWs.provisionAssignmentWorkspace({ context })

          const snapshot = yield* sup.startWorker({
            actorHandle: owner.handle,
            actorRole: owner.role,
            dbPath,
            workspaceCwd: provisioned.layout.workspaceRoot,
            matterId: matter.id,
            agentDir: provisioned.layout.agentDir,
            sharedAgentDir,
            context,
            layout: provisioned.layout,
            enforceOsIsolation: process.platform === "win32"
          })

          const activeList = yield* sup.listWorkers
          const stopRes = yield* sup.stopWorker(context.assignmentId)
          return { snapshot, activeList, stopRes, context }
        }).pipe(Effect.provide(runtimeLayer))

        expect(result.snapshot.assignmentId).toBe(result.context.assignmentId)
        expect(result.snapshot.status).toBe("running")
        expect(result.snapshot.session?.sessionId).toBeTruthy()
        expect(result.activeList.some((w) => w.assignmentId === result.context.assignmentId)).toBe(true)
        expect(result.stopRes.stopped).toBe(true)
      }),
    45_000
  )
})
