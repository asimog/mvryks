import { describe, expect, it } from "@effect/vitest"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import { afterEach } from "vitest"
import { createMvryksContextExtension } from "../packages/maverick-runtime/src/extensions/mvryks-context.ts"
import type { TrustedAssignmentContext } from "../src/domain/assignment.ts"
import { asAssignmentId, asWorkerId, asWorkspaceId } from "../src/domain/ids.ts"
import type { VerificationStatus } from "../src/domain/models.ts"
import { ALWAYS_DENIED_FOR_AGENTS } from "../src/domain/policyRules.ts"
import { DocumentService, reanchorLocator } from "../src/features/documents/public.ts"
import { EditorSessionService } from "../src/features/editor/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import {
  VerificationService,
  allowedVerificationTransitions,
  canTransitionVerificationStatus
} from "../src/features/verification/public.ts"
import { runServiceDaemon } from "../src/service/Server.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { ApprovalService } from "../src/services/ApprovalService.ts"
import { AssignmentProfileService } from "../src/services/AssignmentProfileService.ts"
import { ContextAssembler } from "../src/services/ContextAssembler.ts"
import { ExtensionRegistryService } from "../src/services/ExtensionRegistryService.ts"
import { evaluatePolicyDecision } from "../src/services/PolicyService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"
import { WorkspaceSessionService } from "../src/services/WorkspaceSessionService.ts"
import { makeMvryksTransportClient } from "../src/transport/Client.ts"
import { readRuntimeDiscovery } from "../src/transport/Discovery.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const checkerPath = path.join(repoRoot, "tools/check-features.mjs")

const tempDirs: Array<string> = []
const makeTempDir = (prefix = "mvryks-step6-"): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

const makeRng = (seed: number) => {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 0x1_0000_0000
  }
}

const waitFor = async <T>(fn: () => T | null | undefined, timeoutMs = 15_000): Promise<T> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const val = fn()
    if (val !== null && val !== undefined) return val
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error("Timed out waiting for condition")
}

describe("Step 6: Property tests — Anchors & Verification State Machine", () => {
  it("reanchorLocator preserves anchors across prefix/suffix edits, whitespace normalization, and detaches on deletion", () => {
    const rand = makeRng(20261202)
    const words = ["whereas", "indemnity", "confidential", "liability", "jurisdiction", "termination", "arbitration", "damages"]
    const pickWord = () => words[Math.floor(rand() * words.length)]!

    for (let i = 0; i < 60; i += 1) {
      const prefix = Array.from({ length: 4 }, pickWord).join(" ")
      const quote = `Clause ${i}: ${pickWord()} ${pickWord()} obligation`
      const suffix = Array.from({ length: 4 }, pickWord).join(" ")
      const oldText = `${prefix}\n${quote}\n${suffix}`
      const startOffset = prefix.length + 1
      const endOffset = startOffset + quote.length
      const baseAnchor = {
        status: "anchored" as const,
        kind: "text_range" as const,
        locator: {
          quote,
          prefix: oldText.slice(Math.max(0, startOffset - 24), startOffset),
          suffix: oldText.slice(endOffset, endOffset + 24),
          startOffset,
          endOffset
        },
        quote,
        versionNo: 1,
        versionSha256: "a".repeat(64)
      }

      // 1. Idempotency when text unchanged
      const unchanged = reanchorLocator(baseAnchor, oldText, oldText, 1, "a".repeat(64))
      expect(unchanged.status).toBe("anchored")
      expect(unchanged.locator.startOffset).toBe(startOffset)
      expect(unchanged.locator.endOffset).toBe(endOffset)

      // 2. Prefix/suffix insertions shift offsets while keeping quote matched
      const inserted = `Preamble ${pickWord()} ${i}\n\n${oldText}\n\nClosing ${pickWord()}`
      const shifted = reanchorLocator(baseAnchor, oldText, inserted, 2, "b".repeat(64))
      expect(shifted.status).toBe("reanchored")
      expect(inserted.slice(shifted.locator.startOffset!, shifted.locator.endOffset!)).toBe(quote)
      expect(shifted.versionNo).toBe(2)

      // 3. Whitespace normalization re-anchors cleanly
      const spaced = `${prefix}\n${quote.replace(/ /g, "   ")}\n${suffix}`
      const normRes = reanchorLocator(baseAnchor, oldText, spaced, 3, "c".repeat(64))
      expect(normRes.status).toBe("reanchored")
      expect(normRes.locator.startOffset).toBeGreaterThanOrEqual(0)

      // 4. Deletion detaches cleanly without crashing
      const deleted = `${prefix}\n[REDACTED]\n${suffix}`
      const detached = reanchorLocator(baseAnchor, oldText, deleted, 4, "d".repeat(64))
      expect(detached.status).toBe("detached")
      expect(detached.quote).toBe(quote)

      // 5. Resolved anchors remain resolved across version bumps
      const resolved = reanchorLocator({ ...baseAnchor, status: "resolved" }, oldText, deleted, 5, "e".repeat(64))
      expect(resolved.status).toBe("resolved")
    }
  })

  it("verification state machine allows only valid transitions and terminates at verified/rejected", () => {
    const statuses: ReadonlyArray<VerificationStatus> = [
      "unverified",
      "in_review",
      "verified",
      "rejected",
      "needs_more_evidence"
    ]
    for (const from of statuses) {
      const allowed = allowedVerificationTransitions(from)
      for (const to of statuses) {
        expect(canTransitionVerificationStatus(from, to)).toBe(allowed.includes(to))
      }
    }
    expect(canTransitionVerificationStatus("unverified", "verified")).toBe(false)
    expect(canTransitionVerificationStatus("needs_more_evidence", "verified")).toBe(false)
    expect(allowedVerificationTransitions("verified")).toEqual([])
    expect(allowedVerificationTransitions("rejected")).toEqual([])
  })
})

describe("Step 6: Workload #1 (Anchored Documents + Editor) & Workload #2 (Verification)", () => {
  it.effect("runs anchored documents, version bump re-anchoring, SHA conflict, fork/diff/merge, editor adapter selection, and verification lifecycle", () => {
    const baseDir = makeTempDir("mvryks-step6-e2e-")
    const dbPath = path.join(baseDir, "mvryks.db")
    const rootPath = path.join(baseDir, "firm-root")
    const layer = makeCoreAppLayer(dbPath)

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const editor = yield* EditorSessionService
      const registry = yield* ExtensionRegistryService
      const verification = yield* VerificationService
      const sessions = yield* WorkspaceSessionService

      yield* workspace.initWorkspace({
        firmName: "Step 6 Chambers",
        rootPath,
        ownerHandle: "owner",
        ownerDisplayName: "Senior Counsel"
      })
      const owner = yield* actors.resolveActor("owner")
      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const staff = yield* actors.resolveActor("asha")
      const agentOwner = yield* actors.resolveAssignmentActor("owner")
      const matter = yield* matters.openMatter(owner, { title: "Acme NDA" })
      const otherMatter = yield* matters.openMatter(owner, { title: "Unrelated Matter" })
      yield* matters.assignStaff(owner, matter.id, "asha")

      // 1. Anchored documents: register -> anchor -> version bump -> re-anchor -> SHA conflict
      const reg = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/nda.md",
        title: "NDA Draft",
        docType: "contract",
        content: "# Nondisclosure Agreement\n\nSection 1: Confidential Information shall remain protected for 5 years.\n"
      })
      const v1 = reg.versions[0]!
      const anchor = yield* docs.createAnchor(owner, {
        documentId: reg.document.id,
        kind: "text_range",
        locator: { quote: "Confidential Information shall remain protected for 5 years." },
        title: "Survival term",
        body: "Verify 5-year term against client instructions",
        expectedSha256: v1.sha256
      })
      expect(anchor.versionNo).toBe(1)
      expect(anchor.originSha256).toBe(v1.sha256)

      // Stale expectedSha256 triggers FileConflict
      const staleRes = yield* Effect.result(
        docs.commitNewVersion(owner, {
          documentId: reg.document.id,
          expectedSha256: "0".repeat(64),
          newContent: "should fail"
        })
      )
      expect(staleRes._tag).toBe("Failure")
      if (staleRes._tag === "Failure") expect(staleRes.failure._tag).toBe("FileConflict")

      // Version bump shifts anchor offsets and re-anchors
      const v2 = yield* docs.commitNewVersion(owner, {
        documentId: reg.document.id,
        expectedSha256: v1.sha256,
        newContent:
          "# Nondisclosure Agreement\n\nRecitals: Parties enter this agreement on 2026-12-02.\n\nSection 1: Confidential Information shall remain protected for 5 years.\n"
      })
      const anchorsAfterBump = yield* docs.listAnchors(owner, reg.document.id)
      expect(anchorsAfterBump).toHaveLength(1)
      expect(anchorsAfterBump[0]!.status).toBe("reanchored")
      expect(anchorsAfterBump[0]!.versionNo).toBe(2)
      expect(anchorsAfterBump[0]!.versionSha256).toBe(v2.sha256)
      expect(anchorsAfterBump[0]!.originVersionNo).toBe(1)
      expect(anchorsAfterBump[0]!.originSha256).toBe(v1.sha256)

      const reply = yield* docs.replyToAnchor(staff, {
        anchorId: anchor.id,
        body: "Confirmed 5 years matches term sheet."
      })
      expect(reply.body).toContain("Confirmed")
      const resolved = yield* docs.resolveAnchor(owner, { anchorId: anchor.id, resolved: true })
      expect(resolved.status).toBe("resolved")

      // 2. Fork, diff, proposeMerge, applyMerge
      const fork = yield* docs.forkDocument(staff, {
        documentId: reg.document.id,
        relativePath: "Drafts/nda-fork.md",
        title: "NDA Fork"
      })
      expect(fork.document.parentDocumentId).toBe(reg.document.id)
      expect(fork.document.parentVersionNo).toBe(2)
      const forkAnchors = yield* docs.listAnchors(staff, fork.document.id)
      expect(forkAnchors).toHaveLength(1)

      const forkV2 = yield* docs.commitNewVersion(staff, {
        documentId: fork.document.id,
        expectedSha256: fork.versions[0]!.sha256,
        newContent:
          "# Nondisclosure Agreement\n\nRecitals: Parties enter this agreement on 2026-12-02.\n\nSection 1: Confidential Information shall remain protected for 7 years.\n"
      })
      expect(forkV2.versionNo).toBe(2)

      const diff = yield* docs.diffDocuments(owner, {
        documentId: reg.document.id,
        targetDocumentId: fork.document.id
      })
      expect(diff.added).toBeGreaterThanOrEqual(1)
      expect(diff.removed).toBeGreaterThanOrEqual(1)

      const proposal = yield* docs.proposeMerge(staff, {
        sourceDocumentId: fork.document.id,
        targetDocumentId: reg.document.id,
        summary: "Extend survival term to 7 years"
      })
      expect(proposal.status).toBe("proposed")

      const merged = yield* docs.applyMerge(owner, {
        mergeId: proposal.id,
        expectedTargetSha256: v2.sha256
      })
      expect(merged.merge.status).toBe("applied")
      expect(merged.version.versionNo).toBe(3)

      // 3. Editor adapters + ExtensionRegistryService.selectProvider + editorRefs persistence
      const adapters = yield* editor.listAdapters()
      expect(adapters.some((a) => a.id === "mvryks.editor.euro-office" && a.selected)).toBe(true)
      expect(adapters.some((a) => a.id === "mvryks.viewer.pdfjs" && a.selected)).toBe(true)
      expect(adapters.some((a) => a.id === "mvryks.editor.plain-text" && a.selected)).toBe(true)

      expect(yield* registry.selectProvider("editor.engine.text")).toBe("mvryks.editor.plain-text")
      expect(yield* registry.selectProvider("viewer.engine.pdf")).toBe("mvryks.viewer.pdfjs")

      const openedText = yield* editor.openSession(owner, { documentId: reg.document.id })
      expect(openedText.adapterId).toBe("mvryks.editor.plain-text")
      expect(openedText.kind).toBe("text")
      expect(openedText.readOnly).toBe(false)

      const savedV4 = yield* editor.saveSessionBytes(owner, {
        token: openedText.token,
        documentId: reg.document.id,
        expectedSha256: openedText.baseSha256,
        bytes: Buffer.from("# Updated via plain-text editor\n", "utf8")
      })
      expect(savedV4.versionNo).toBe(4)
      yield* editor.closeSession(openedText.token, owner)

      // PDF opens read-only through pdfjs adapter
      const pdfDoc = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Orders/order.pdf",
        title: "Court Order",
        docType: "order",
        bytes: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF", "utf8")
      })
      const openedPdf = yield* editor.openSession(owner, { documentId: pdfDoc.document.id })
      expect(openedPdf.adapterId).toBe("mvryks.viewer.pdfjs")
      expect(openedPdf.readOnly).toBe(true)
      yield* editor.closeSession(openedPdf.token, owner)

      // WorkspaceSession persists editorRefs
      const wsSess = yield* sessions.create(owner, { matterId: matter.id, selectedView: "documents" })
      const updatedWsSess = yield* sessions.update(owner, {
        sessionId: wsSess.id,
        editorRefs: [{ documentId: reg.document.id, versionNo: 4, baseSha256: savedV4.sha256, adapterId: "mvryks.editor.plain-text" }]
      })
      expect(updatedWsSess.editorRefs).toHaveLength(1)

      // 4. Verification lifecycle + hash/cross-matter validation + strict human-owner guard
      expect(ALWAYS_DENIED_FOR_AGENTS).toContain("verification.decide")
      const verReq = yield* verification.request(agentOwner, {
        matterId: matter.id,
        subjectKind: "Document",
        subjectId: reg.document.id,
        title: "Verify NDA survival clause",
        claim: "7-year survival term matches client instruction",
        targetSha256: savedV4.sha256,
        targetVersionNo: 4
      })
      expect(verReq.status).toBe("unverified")

      // Tampered SHA fails with FileConflict
      const badEv = yield* Effect.result(
        verification.submitEvidence(agentOwner, {
          verificationId: verReq.id,
          sourceKind: "document",
          documentId: reg.document.id,
          sha256: "f".repeat(64)
        })
      )
      expect(badEv._tag).toBe("Failure")
      if (badEv._tag === "Failure") expect(badEv.failure._tag).toBe("FileConflict")

      // Cross-matter document rejected
      const otherDoc = yield* docs.registerDocument(owner, {
        matterId: otherMatter.id,
        relativePath: "Notes/other.txt",
        title: "Other",
        docType: "note",
        content: "Unrelated"
      })
      const crossEv = yield* Effect.result(
        verification.submitEvidence(owner, {
          verificationId: verReq.id,
          sourceKind: "document",
          documentId: otherDoc.document.id,
          sha256: otherDoc.versions[0]!.sha256
        })
      )
      expect(crossEv._tag).toBe("Failure")
      if (crossEv._tag === "Failure") expect(crossEv.failure._tag).toBe("Unauthorized")

      // Valid hash-validated evidence transitions to in_review
      const inReview = yield* verification.submitEvidence(agentOwner, {
        verificationId: verReq.id,
        sourceKind: "document",
        documentId: reg.document.id,
        sha256: savedV4.sha256,
        excerpt: "Updated via plain-text editor"
      })
      expect(inReview.record.status).toBe("in_review")
      expect(inReview.evidence).toHaveLength(1)

      // Staff human and agent owner are strictly denied on verification.decide
      const staffDecide = yield* Effect.result(
        verification.decide(staff, { verificationId: verReq.id, decision: "verified" })
      )
      expect(staffDecide._tag).toBe("Failure")
      if (staffDecide._tag === "Failure") expect(staffDecide.failure._tag).toBe("Unauthorized")

      const agentDecide = yield* Effect.result(
        verification.decide(agentOwner, { verificationId: verReq.id, decision: "verified" })
      )
      expect(agentDecide._tag).toBe("Failure")
      if (agentDecide._tag === "Failure") expect(agentDecide.failure._tag).toBe("Unauthorized")

      // Human owner transitions in_review -> needs_more_evidence -> in_review -> verified
      const needsMore = yield* verification.decide(owner, {
        verificationId: verReq.id,
        decision: "needs_more_evidence",
        rationale: "Attach order PDF"
      })
      expect(needsMore.record.status).toBe("needs_more_evidence")

      const backToReview = yield* verification.submitEvidence(staff, {
        verificationId: verReq.id,
        sourceKind: "document",
        documentId: pdfDoc.document.id,
        sha256: pdfDoc.versions[0]!.sha256
      })
      expect(backToReview.record.status).toBe("in_review")

      const verified = yield* verification.decide(owner, {
        verificationId: verReq.id,
        decision: "verified",
        rationale: "Evidence verified"
      })
      expect(verified.record.status).toBe("verified")
      expect(verified.record.decidedBy).toBe(owner.userId)
      expect(verified.checks.some((c) => c.checkName === "human_owner_decision" && c.outcome === "passed")).toBe(true)

      // 5. R6 ContextAssembler prompt check + no duplicate customPrompt in mvryks-context
      const assembler = yield* ContextAssembler
      const assembled = yield* assembler.assemble({
        actorHandle: "asha",
        actor: staff,
        purpose: "drafting",
        matterIds: [matter.id]
      })
      expect(assembled.promptSections.mvryks_identity).toContain("original_evidence")
      expect(assembled.promptSections.mvryks_identity).toContain("Only the human owner may approve documents")
      expect(assembled.promptSections.mvryks_identity).toContain("Drafting discipline")

      let ctxHandler: ((e: unknown) => void) | undefined
      void createMvryksContextExtension(() => ({
        actorHandle: "asha",
        actorRole: "staff",
        promptSections: assembled.promptSections
      }))({
        on: (ev: string, fn: (e: unknown) => void) => {
          if (ev === "before_agent_start") ctxHandler = fn
        }
      } as never)
      const promptOpts: { customPrompt?: string; sections: Record<string, string> } = { sections: {} }
      ctxHandler!({ systemPromptOptions: promptOpts })
      expect(promptOpts.customPrompt).toBeUndefined()
      expect(promptOpts.sections.mvryks_identity).toContain("Drafting discipline")

      // Policy check on verification.decide for assignment
      const assignment: TrustedAssignmentContext = {
        actorId: staff.userId,
        actorHandle: staff.handle,
        actorRole: staff.role,
        assignmentId: asAssignmentId("asg_ver"),
        workerId: asWorkerId("wrk_ver"),
        profileId: "maverick-legal",
        workspaceId: asWorkspaceId("wsp_1"),
        matterIds: [matter.id],
        capabilities: ["*"],
        policyVersion: "legal-default-v1",
        correlationId: "cor_ver",
        issuedAt: new Date().toISOString()
      }
      expect(
        evaluatePolicyDecision({
          assignment,
          actor: { ...owner, performerKind: "agent" },
          capability: "verification.decide",
          action: "verification.decide"
        }).decision
      ).toBe("DENY")
    }).pipe(
      Effect.provide(layer),
      Effect.ensuring(Effect.sync(() => fs.rmSync(baseDir, { recursive: true, force: true })))
    )
  })

  it("enforces editor-only-documents-public in check-features.mjs on real repo and synthetic violation", () => {
    const cleanRes = spawnSync(process.execPath, [checkerPath, "--json", "--root", repoRoot], {
      cwd: repoRoot,
      encoding: "utf8"
    })
    expect(cleanRes.status).toBe(0)

    const synthRoot = makeTempDir("mvryks-editor-boundary-")
    fs.mkdirSync(path.join(synthRoot, "src/features/documents"), { recursive: true })
    fs.mkdirSync(path.join(synthRoot, "src/features/editor"), { recursive: true })
    fs.writeFileSync(path.join(synthRoot, "src/features/documents/public.ts"), "export const ok = 1\n", "utf8")
    fs.writeFileSync(path.join(synthRoot, "src/features/documents/service.ts"), "export const secret = 1\n", "utf8")
    fs.writeFileSync(
      path.join(synthRoot, "src/features/editor/service.ts"),
      'import { secret } from "../documents/service.ts"\nexport const bad = secret\n',
      "utf8"
    )
    const badRes = spawnSync(process.execPath, [checkerPath, "--json", "--root", synthRoot], {
      cwd: repoRoot,
      encoding: "utf8"
    })
    expect(badRes.status).toBe(1)
    const report = JSON.parse(badRes.stdout) as { violations: ReadonlyArray<{ rule: string }> }
    expect(report.violations.some((v) => v.rule === "editor-only-documents-public")).toBe(true)
  })

  it(
    "completes D11 automated AG-UI pause-and-resume: ApprovalRequired emits INTERRUPT with approvalId and approval.decide auto-reinvokes + emits RUN_RESUMED",
    { timeout: 45_000 },
    async () => {
      const baseDir = makeTempDir("mvryks-d11-daemon-")
      const firmRoot = path.join(baseDir, "firm")
      const dbPath = path.join(baseDir, "mvryks.sqlite")
      const runtimeFile = path.join(baseDir, "runtime.json")
      const masterToken = "d11-master-token"
      const capturedTokenPath = path.join(baseDir, "worker-token.txt")

      const mockRuntimePath = path.join(baseDir, "mock-d11-runtime.mjs")
      fs.writeFileSync(
        mockRuntimePath,
        `import fs from "node:fs";
import http from "node:http";
if (process.env.MVRYKS_MCP_TOKEN) {
  fs.writeFileSync(${JSON.stringify(capturedTokenPath)}, process.env.MVRYKS_MCP_TOKEN, "utf8");
}
const sseClients = new Set();
const runs = new Map();
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const bodyText = Buffer.concat(chunks).toString("utf8").trim();
  const body = bodyText ? JSON.parse(bodyText) : {};

  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, pid: process.pid, session: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", sessionId: "sess_d11", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 } }));
    return;
  }
  if (req.method === "GET" && url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(": connected\\n\\n");
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }
  if (req.method === "POST" && url.pathname === "/sessions") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: { sessionId: "sess_d11", state: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", sessionId: "sess_d11", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 } } }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/sessions/current/context") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: { updated: true } }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/sessions/current/runs") {
    const runId = "run_d11_" + (runs.size + 1);
    const run = { runId, sessionId: "sess_d11", status: "running", prompt: body.prompt || "", error: null, startedAt: new Date().toISOString(), finishedAt: null };
    runs.set(runId, run);
    for (const c of sseClients) c.write("data: " + JSON.stringify({ type: "run_status", sessionId: "sess_d11", runId, data: run }) + "\\n\\n");
    res.writeHead(202, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: run }));
    return;
  }
  if (req.method === "POST" && /^\\/runs\\/[^/]+\\/pause$/.test(url.pathname)) {
    const runId = url.pathname.split("/")[2];
    const current = runs.get(runId) || { runId, sessionId: "sess_d11", status: "running", prompt: "", error: null, startedAt: new Date().toISOString(), finishedAt: null };
    const paused = { ...current, status: "paused" };
    runs.set(runId, paused);
    for (const c of sseClients) c.write("data: " + JSON.stringify({ type: "run_status", sessionId: "sess_d11", runId, data: paused }) + "\\n\\n");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: paused }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/shutdown") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, shuttingDown: true }));
    setTimeout(() => process.exit(0), 20);
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, data: {} }));
});
server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  process.stdout.write(JSON.stringify({ type: "maverick_control_ready", pid: process.pid, port, baseUrl: "http://127.0.0.1:" + port }) + "\\n");
});
`,
        "utf8"
      )

      const prevAllow = process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
      process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = "1"
      const daemonFiber = Effect.runFork(
        runServiceDaemon({
          dbPath,
          port: 0,
          runtimeFile,
          token: masterToken,
          maverickCliPath: mockRuntimePath
        })
      )

      try {
        const discovery = await waitFor(() => readRuntimeDiscovery(runtimeFile))
        const baseUrl = `http://127.0.0.1:${discovery.port}`
        const bootstrapClient = makeMvryksTransportClient({ baseUrl, token: masterToken })
        await bootstrapClient.promise.executeCapability({
          capability: "workspace.init",
          payload: {
            firmName: "D11 Chambers",
            rootPath: firmRoot,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })
        const ownerToken = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
        const ownerClient = makeMvryksTransportClient({ baseUrl, token: ownerToken })

        const matter = (await ownerClient.promise.executeCapability({
          capability: "matter.open",
          payload: { title: "D11 Case" }
        })) as { id: string }

        const initialBytes = Buffer.from("Original approved content", "utf8")
        const created = (await ownerClient.promise.executeCapability({
          capability: "document.register",
          payload: {
            matterId: matter.id,
            relativePath: "Drafts/approved.txt",
            title: "Approved Doc",
            docType: "contract",
            bytesBase64: initialBytes.toString("base64")
          }
        })) as { document: { id: string }; versions: ReadonlyArray<{ sha256: string }> }
        const v1Sha = created.versions[0]!.sha256

        await ownerClient.promise.executeCapability({
          capability: "document.approve",
          payload: {
            documentId: created.document.id,
            expectedSha256: v1Sha,
            targetLifecycleState: "lawyer_approved"
          }
        })

        const assigned = (await ownerClient.promise.executeCapability({
          capability: "agent.assign",
          payload: {
            profileId: "maverick-legal",
            matterIds: [matter.id],
            startWorker: true,
            enforceOsIsolation: false
          }
        })) as { context: { assignmentId: string } }
        const assignmentId = assigned.context.assignmentId
        const workerToken = fs.readFileSync(capturedTokenPath, "utf8").trim()

        // Start a run on the mock runtime
        await ownerClient.promise.submitAgentRun({
          prompt: "Update approved document",
          assignmentId,
          wait: false
        })

        // Subscribe to /events SSE
        const sseCtrl = new AbortController()
        const sseRes = await fetch(`${baseUrl}/events`, {
          headers: { Authorization: `Bearer ${ownerToken}` },
          signal: sseCtrl.signal
        })
        const reader = sseRes.body!.getReader()
        const decoder = new TextDecoder()
        const events: Array<Record<string, unknown>> = []
        let connected = false
        const pump = (async () => {
          let buf = ""
          while (!sseCtrl.signal.aborted) {
            const { value, done } = await reader.read()
            if (done) break
            buf += decoder.decode(value, { stream: true })
            if (buf.includes(": connected")) connected = true
            const frames = buf.split(/\r?\n\r?\n/)
            buf = frames.pop() ?? ""
            for (const f of frames) {
              for (const line of f.split(/\r?\n/)) {
                if (!line.startsWith("data:")) continue
                try {
                  const parsed = JSON.parse(line.slice(5).trim()) as { channel?: string; event?: Record<string, unknown> }
                  if (parsed.channel === "agui" && parsed.event) events.push(parsed.event)
                } catch {
                  // ignore
                }
              }
            }
          }
        })().catch(() => undefined)
        await waitFor(() => (connected ? true : null))

        // Worker attempts to overwrite approved document via /mcp -> ApprovalRequired -> auto-creates Approval + pauses run + emits INTERRUPT
        const mcpInit = await fetch(`${baseUrl}/mcp`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${workerToken}`,
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream"
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-03-26",
              capabilities: {},
              clientInfo: { name: "d11-test", version: "1.0.0" }
            }
          })
        })
        expect(mcpInit.status).toBe(200)
        const mcpSessionId = mcpInit.headers.get("mcp-session-id")
        const mcpHeaders: Record<string, string> = {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(mcpSessionId ? { "mcp-session-id": mcpSessionId } : {})
        }
        await fetch(`${baseUrl}/mcp`, {
          method: "POST",
          headers: mcpHeaders,
          body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })
        })

        const updatedBytes = Buffer.from("Revised approved content", "utf8")
        const workerAttempt = await fetch(`${baseUrl}/mcp`, {
          method: "POST",
          headers: mcpHeaders,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "document_save_bytes",
              arguments: {
                documentId: created.document.id,
                expectedSha256: v1Sha,
                bytesBase64: updatedBytes.toString("base64")
              }
            }
          })
        })
        const workerAttemptText = await workerAttempt.text()
        expect(workerAttempt.status).toBe(200)
        expect(workerAttemptText).toContain("ApprovalRequired")

        const interrupt = await waitFor(() =>
          events.find((e) => e.type === "INTERRUPT" && e.capability === "document.saveBytes")
        )
        expect(typeof interrupt.approvalId).toBe("string")
        expect(interrupt.runId).toBe("run_d11_1")
        const approvalId = interrupt.approvalId as string

        // Human owner decides approval -> auto-reinvokes document.saveBytes with approvalId + emits RUN_RESUMED + resumes run
        await ownerClient.promise.executeCapability({
          capability: "approval.decide",
          payload: {
            approvalId,
            decision: "approved",
            rationale: "Approved for v2 revision"
          }
        })

        const resumed = await waitFor(() =>
          events.find((e) => e.type === "RUN_RESUMED" && e.approvalId === approvalId)
        )
        expect(resumed.decision).toBe("approved")
        expect(resumed.assignmentId).toBe(assignmentId)

        // Verify the gated capability actually ran upon approval and committed v2!
        const hist = (await ownerClient.promise.executeCapability({
          capability: "document.history",
          payload: { documentId: created.document.id }
        })) as { versions: ReadonlyArray<{ versionNo: number; sha256: string; approvalId: string | null }> }
        expect(hist.versions).toHaveLength(2)
        expect(hist.versions[0]!.versionNo).toBe(2)
        expect(hist.versions[0]!.sha256).toBe(createHash("sha256").update(updatedBytes).digest("hex"))
        expect(hist.versions[0]!.approvalId).toBe(approvalId)

        sseCtrl.abort()
        await pump
      } finally {
        if (prevAllow === undefined) delete process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
        else process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = prevAllow
        await Effect.runPromise(Fiber.interrupt(daemonFiber))
      }
    }
  )
})

describe("Step 6 Remediation: Splits, Duplicate Anchors, Atomic Fork/Merge, Verification Guards & SQLite D11 Restart Recovery", () => {
  it.effect("enforces viewer vs editor 3-way split, duplicate-clause normalized re-anchoring, atomic fork replies, merge list/reject, verification guards, and maverick-legal allowlist", () => {
    const baseDir = makeTempDir("mvryks-step6-remediation-")
    const dbPath = path.join(baseDir, "mvryks.db")
    const rootPath = path.join(baseDir, "firm-root")
    const layer = makeCoreAppLayer(dbPath)

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const editor = yield* EditorSessionService
      const verification = yield* VerificationService
      const profiles = yield* AssignmentProfileService
      const approvals = yield* ApprovalService

      yield* workspace.initWorkspace({
        firmName: "Remediation Chambers",
        rootPath,
        ownerHandle: "owner",
        ownerDisplayName: "Counsel"
      })
      const owner = yield* actors.resolveActor("owner")
      const agentOwner = yield* actors.resolveAssignmentActor("owner")
      const matter = yield* matters.openMatter(owner, { title: "Remediation Matter" })

      // 1. Duplicate-clause normalized re-anchoring chooses closest occurrence
      const duplicateText = [
        "Section 1: Confidential Information shall be protected.",
        "Middle commentary paragraph with extra text.",
        "Section 9: Confidential Information shall be protected."
      ].join("\n")
      const firstIdx = duplicateText.indexOf("Confidential Information")
      const secondIdx = duplicateText.lastIndexOf("Confidential Information")
      const nearSecondAnchor = {
        status: "anchored" as const,
        kind: "text_range" as const,
        locator: {
          quote: "Confidential Information shall be protected.",
          startOffset: secondIdx,
          endOffset: secondIdx + "Confidential Information shall be protected.".length
        },
        quote: "Confidential Information shall be protected.",
        versionNo: 1,
        versionSha256: "a".repeat(64)
      }
      const shiftedDuplicateText = [
        "Section 1: Confidential   Information shall be protected.",
        "Middle commentary paragraph with extra text.",
        "Section 9: Confidential   Information shall be protected."
      ].join("\n")
      const reanchoredSecond = reanchorLocator(nearSecondAnchor, duplicateText, shiftedDuplicateText, 2, "b".repeat(64))
      expect(reanchoredSecond.status).toBe("reanchored")
      expect(reanchoredSecond.locator.startOffset!).toBeGreaterThan(firstIdx + 30)

      // 2. Atomic forkDocument copies anchors and replies
      const orig = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/master.md",
        title: "Master Agreement",
        docType: "contract",
        content: duplicateText
      })
      const origSha = orig.versions[0]!.sha256
      const anchor = yield* docs.createAnchor(owner, {
        documentId: orig.document.id,
        kind: "text_range",
        locator: { quote: "Section 1: Confidential Information shall be protected." },
        title: "Section 1",
        expectedSha256: origSha
      })
      yield* docs.replyToAnchor(owner, { anchorId: anchor.id, body: "Keep 5-year survival" })
      const forked = yield* docs.forkDocument(owner, {
        documentId: orig.document.id,
        relativePath: "Drafts/master.fork.md",
        title: "Master Fork"
      })
      const forkAnchors = yield* docs.listAnchors(owner, forked.document.id)
      expect(forkAnchors).toHaveLength(1)
      expect((forkAnchors[0]!.replies ?? []).some((r) => r.body === "Keep 5-year survival")).toBe(true)

      // 3. listMerges & rejectMerge
      const forkSave = yield* docs.commitNewVersion(owner, {
        documentId: forked.document.id,
        expectedSha256: forked.versions[0]!.sha256,
        newBytes: Buffer.from(`${duplicateText}\nAdded Clause 10.`, "utf8"),
        source: "editor"
      })
      expect(forkSave.versionNo).toBe(2)
      const proposed = yield* docs.proposeMerge(owner, {
        sourceDocumentId: forked.document.id,
        targetDocumentId: orig.document.id,
        summary: "Propose adding Clause 10"
      })
      const listedMerges = yield* docs.listMerges(owner, { matterId: matter.id })
      expect(listedMerges.some((m) => m.id === proposed.id && m.status === "proposed")).toBe(true)
      const rejectedMerge = yield* docs.rejectMerge(owner, { mergeId: proposed.id, reason: "Superseding revision" })
      expect(rejectedMerge.status).toBe("rejected")

      // 4. Viewer vs Editor adapter split + ApprovalRequired instead of ValidationFailed on approved saveSessionBytes
      const realDocx = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/pleading.docx",
        title: "Pleading",
        docType: "pleading",
        template: "docx"
      })
      const exportedPdf = yield* docs.exportDocumentPdf(owner, {
        documentId: realDocx.document.id,
        targetRelativePath: "Evidence/exhibit.pdf"
      })
      const pdfView = yield* editor.openSession(owner, {
        documentId: exportedPdf.document.id,
        readOnly: true,
        mode: "view"
      })
      expect(pdfView.adapterId).toBe("mvryks.viewer.pdfjs")
      yield* editor.closeSession(pdfView.token, owner)

      const pdfEdit = yield* editor.openSession(owner, {
        documentId: exportedPdf.document.id,
        readOnly: false,
        mode: "edit"
      })
      expect(pdfEdit.adapterId).toBe("mvryks.editor.euro-office")
      yield* editor.closeSession(pdfEdit.token, owner)

      const docxView = yield* editor.openSession(owner, {
        documentId: realDocx.document.id,
        readOnly: true,
        mode: "view"
      })
      expect(docxView.adapterId).toBe("mvryks.viewer.mammoth")
      yield* editor.closeSession(docxView.token, owner)

      yield* docs.approveDocument(owner, {
        documentId: orig.document.id,
        expectedSha256: origSha,
        targetLifecycleState: "lawyer_approved"
      })
      const modifyApproval = yield* approvals.requestApproval(agentOwner, {
        matterId: matter.id,
        resource: "Document",
        operation: "document.modify_approved",
        targetDocId: orig.document.id,
        targetVersion: orig.versions[0]!.versionNo,
        contentHash: origSha,
        policyVersion: "v1"
      })
      yield* approvals.decideApproval(owner, {
        approvalId: modifyApproval.id,
        decision: "approved",
        rationale: "Authorize approved-document edit"
      })
      const agentEditApproved = yield* editor.openSession(agentOwner, {
        documentId: orig.document.id,
        readOnly: false,
        mode: "edit",
        approvalId: modifyApproval.id
      })
      const editedApprovedBytes = Buffer.from("Edited approved content", "utf8")
      const saveErr = yield* Effect.flip(
        editor.saveSessionBytes(agentOwner, {
          token: agentEditApproved.token,
          documentId: orig.document.id,
          expectedSha256: origSha,
          bytes: editedApprovedBytes
        })
      )
      expect(saveErr._tag).toBe("ApprovalRequired")
      expect((saveErr as { readonly contentHash?: string }).contentHash).toBe(
        createHash("sha256").update(editedApprovedBytes).digest("hex")
      )
      yield* editor.closeSession(agentEditApproved.token, agentOwner)

      // 5. VerificationService rejects detached anchor & target_sha256 drift at decide("verified") time
      const drifted = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/drift.md",
        title: "Drift Brief",
        docType: "memo",
        content: "Initial claim paragraph.\nUniqueAnchorClause\n"
      })
      const driftV1 = drifted.versions[0]!
      const driftAnchor = yield* docs.createAnchor(owner, {
        documentId: drifted.document.id,
        kind: "text_range",
        locator: { quote: "UniqueAnchorClause" },
        title: "Anchor",
        expectedSha256: driftV1.sha256
      })
      // Commit v2 deleting the anchored clause so driftAnchor becomes detached and target sha drifts
      const driftV2 = yield* docs.commitNewVersion(owner, {
        documentId: drifted.document.id,
        expectedSha256: driftV1.sha256,
        newBytes: Buffer.from("Completely replaced brief text.", "utf8"),
        source: "editor"
      })
      const verReq = yield* verification.request(owner, {
        matterId: matter.id,
        subjectKind: "Document",
        subjectId: drifted.document.id,
        title: "Verify drifted doc",
        claim: "Supported by clause",
        targetVersionNo: 1,
        targetSha256: driftV1.sha256
      })
      const detachedErr = yield* Effect.flip(
        verification.submitEvidence(owner, {
          verificationId: verReq.id,
          sourceKind: "anchor",
          documentId: drifted.document.id,
          anchorId: driftAnchor.id,
          versionNo: 2,
          sha256: driftV2.sha256,
          provenance: { source: "test" }
        })
      )
      expect(detachedErr._tag).toBe("ValidationFailed")

      // Submit valid document-hash evidence pointing to v1 sha, then try deciding verified when current version is v2 -> ValidationFailed
      yield* verification.submitEvidence(owner, {
        verificationId: verReq.id,
        sourceKind: "document",
        documentId: drifted.document.id,
        versionNo: 1,
        sha256: driftV1.sha256,
        provenance: { source: "test" }
      })
      const decideDriftErr = yield* Effect.flip(
        verification.decide(owner, {
          verificationId: verReq.id,
          decision: "verified",
          rationale: "Should fail due to stale target sha vs latest document"
        })
      )
      expect(decideDriftErr._tag).toBe("ValidationFailed")

      // 6. maverick-legal profile dynamically includes LEGAL_ALLOWED_PREFIXES capabilities
      const legalProfile = yield* profiles.getProfile("maverick-legal")
      for (const prefix of ["document.diff", "document.fork", "document.applyMerge", "document.anchor.reply", "viewer.open", "editor.open", "verification.submitEvidence"]) {
        expect(
          legalProfile.capabilityAllowlist.some((allowed) =>
            allowed === "*"
              ? true
              : allowed.endsWith(".")
                ? prefix.startsWith(allowed)
                : allowed.endsWith(".*")
                  ? prefix.startsWith(allowed.slice(0, -1))
                  : allowed === prefix
          )
        ).toBe(true)
      }
      expect((ALWAYS_DENIED_FOR_AGENTS as ReadonlyArray<string>).includes("approval.decide")).toBe(true)
    }).pipe(Effect.provide(layer))
  })

  it(
    "recovers pending D11 interrupt from SQLite 0019 across daemon restart and auto-reinvokes document.applyMerge with contentHash",
    { timeout: 45_000 },
    async () => {
      const baseDir = makeTempDir("mvryks-d11-restart-")
      const firmRoot = path.join(baseDir, "firm")
      const dbPath = path.join(baseDir, "mvryks.sqlite")
      const runtimeFile1 = path.join(baseDir, "runtime-1.json")
      const runtimeFile2 = path.join(baseDir, "runtime-2.json")
      const masterToken = "d11-restart-token"
      const capturedTokenPath = path.join(baseDir, "worker-token.txt")
      const mockRuntimePath = path.join(baseDir, "mock-d11-restart.mjs")

      fs.writeFileSync(
        mockRuntimePath,
        `import fs from "node:fs";
import http from "node:http";
if (process.env.MVRYKS_MCP_TOKEN) {
  fs.writeFileSync(${JSON.stringify(capturedTokenPath)}, process.env.MVRYKS_MCP_TOKEN, "utf8");
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, pid: process.pid, session: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", sessionId: "sess_r", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 } }));
    return;
  }
  if (req.method === "GET" && url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(": connected\\n\\n");
    return;
  }
  if (req.method === "POST" && url.pathname === "/sessions") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: { sessionId: "sess_r", state: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", sessionId: "sess_r", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 } } }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/sessions/current/runs") {
    res.writeHead(202, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: { runId: "run_r1", sessionId: "sess_r", status: "running", prompt: "", error: null, startedAt: new Date().toISOString(), finishedAt: null } }));
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, data: {} }));
});
server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  process.stdout.write(JSON.stringify({ type: "maverick_control_ready", pid: process.pid, port, baseUrl: "http://127.0.0.1:" + port }) + "\\n");
});
`,
        "utf8"
      )

      const prevAllow = process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
      process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = "1"
      const daemonFiber1 = Effect.runFork(
        runServiceDaemon({
          dbPath,
          port: 0,
          runtimeFile: runtimeFile1,
          token: masterToken,
          maverickCliPath: mockRuntimePath
        })
      )

      let approvalId = ""
      let targetDocId = ""
      let forkedBytesSha = ""
      let ownerToken = ""

      try {
        const discovery1 = await waitFor(() => readRuntimeDiscovery(runtimeFile1))
        const baseUrl1 = `http://127.0.0.1:${discovery1.port}`
        const boot1 = makeMvryksTransportClient({ baseUrl: baseUrl1, token: masterToken })
        await boot1.promise.executeCapability({
          capability: "workspace.init",
          payload: {
            firmName: "Restart Chambers",
            rootPath: firmRoot,
            ownerHandle: "owner",
            ownerDisplayName: "Owner"
          }
        })
        ownerToken = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
        const ownerClient1 = makeMvryksTransportClient({ baseUrl: baseUrl1, token: ownerToken })
        const matter = (await ownerClient1.promise.executeCapability({
          capability: "matter.open",
          payload: { title: "Merge Restart Case" }
        })) as { id: string }

        const targetDoc = (await ownerClient1.promise.executeCapability({
          capability: "document.register",
          payload: {
            matterId: matter.id,
            relativePath: "Drafts/target.txt",
            title: "Target",
            docType: "contract",
            bytesBase64: Buffer.from("Base target text", "utf8").toString("base64")
          }
        })) as { document: { id: string }; versions: ReadonlyArray<{ sha256: string }> }
        targetDocId = targetDoc.document.id
        const targetV1Sha = targetDoc.versions[0]!.sha256

        await ownerClient1.promise.executeCapability({
          capability: "document.approve",
          payload: {
            documentId: targetDocId,
            expectedSha256: targetV1Sha,
            targetLifecycleState: "lawyer_approved"
          }
        })

        const forked = (await ownerClient1.promise.executeCapability({
          capability: "document.fork",
          payload: { documentId: targetDocId, relativePath: "Drafts/target.fork.txt", title: "Target Fork" }
        })) as { document: { id: string }; versions: ReadonlyArray<{ sha256: string }> }
        const mergedText = Buffer.from("Merged approved text v2", "utf8")
        forkedBytesSha = createHash("sha256").update(mergedText).digest("hex")
        const forkedSave = (await ownerClient1.promise.executeCapability({
          capability: "document.saveBytes",
          payload: {
            documentId: forked.document.id,
            expectedSha256: forked.versions[0]!.sha256,
            bytesBase64: mergedText.toString("base64")
          }
        })) as { versionNo: number }
        const merge = (await ownerClient1.promise.executeCapability({
          capability: "document.proposeMerge",
          payload: {
            sourceDocumentId: forked.document.id,
            targetDocumentId: targetDocId,
            summary: `Merge approved doc v${forkedSave.versionNo}`
          }
        })) as { id: string }

        await ownerClient1.promise.executeCapability({
          capability: "agent.assign",
          payload: {
            profileId: "maverick-legal",
            matterIds: [matter.id],
            startWorker: true,
            enforceOsIsolation: false
          }
        })
        const workerToken = fs.readFileSync(capturedTokenPath, "utf8").trim()
        const mcpInit = await fetch(`${baseUrl1}/mcp`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${workerToken}`,
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream"
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "restart-test", version: "1.0.0" } }
          })
        })
        const mcpSessionId = mcpInit.headers.get("mcp-session-id")
        const mcpHeaders: Record<string, string> = {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(mcpSessionId ? { "mcp-session-id": mcpSessionId } : {})
        }
        await fetch(`${baseUrl1}/mcp`, {
          method: "POST",
          headers: mcpHeaders,
          body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })
        })

        // Trigger ApprovalRequired on document.applyMerge -> persisted in SQLite approvals via 0019
        const mergeAttempt = await fetch(`${baseUrl1}/mcp`, {
          method: "POST",
          headers: mcpHeaders,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
              name: "document_apply_merge",
              arguments: { mergeId: merge.id, expectedTargetSha256: targetV1Sha }
            }
          })
        })
        expect(mergeAttempt.status).toBe(200)
        expect(await mergeAttempt.text()).toContain("ApprovalRequired")

        let pendingId: string | null = null
        for (let attempt = 0; attempt < 40 && !pendingId; attempt += 1) {
          const list = (await ownerClient1.promise.executeCapability({
            capability: "approval.list",
            payload: { status: "pending" }
          })) as ReadonlyArray<{ id: string; interruptId?: string | null }>
          pendingId = list.find((a) => Boolean(a.interruptId))?.id ?? null
          if (!pendingId) await new Promise((resolve) => setTimeout(resolve, 40))
        }
        expect(pendingId).toBeTruthy()
        approvalId = pendingId!
      } finally {
        await Effect.runPromise(Fiber.interrupt(daemonFiber1))
      }

      // Start fresh daemon #2 pointing at the SAME SQLite dbPath -> no in-memory pendingInterrupts map!
      const daemonFiber2 = Effect.runFork(
        runServiceDaemon({
          dbPath,
          port: 0,
          runtimeFile: runtimeFile2,
          token: masterToken,
          maverickCliPath: mockRuntimePath
        })
      )
      try {
        const discovery2 = await waitFor(() => readRuntimeDiscovery(runtimeFile2))
        const baseUrl2 = `http://127.0.0.1:${discovery2.port}`
        const ownerToken2 = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
        const ownerClient2 = makeMvryksTransportClient({ baseUrl: baseUrl2, token: ownerToken2 })
        const sseCtrl2 = new AbortController()
        const res2 = await fetch(`${baseUrl2}/events`, {
          headers: { Authorization: `Bearer ${ownerToken2}` },
          signal: sseCtrl2.signal
        })
        const reader2 = res2.body!.getReader()
        const decoder2 = new TextDecoder()
        const events2: Array<Record<string, unknown>> = []
        let connected2 = false
        const pump2 = (async () => {
          let buf = ""
          while (!sseCtrl2.signal.aborted) {
            const { value, done } = await reader2.read()
            if (done) break
            buf += decoder2.decode(value, { stream: true })
            if (buf.includes(": connected")) connected2 = true
            const frames = buf.split(/\r?\n\r?\n/)
            buf = frames.pop() ?? ""
            for (const f of frames) {
              for (const line of f.split(/\r?\n/)) {
                if (!line.startsWith("data:")) continue
                try {
                  const parsed = JSON.parse(line.slice(5).trim()) as {
                    channel?: string
                    event?: Record<string, unknown>
                  }
                  if (parsed.channel === "agui" && parsed.event) events2.push(parsed.event)
                } catch {
                  // ignore
                }
              }
            }
          }
        })().catch(() => undefined)
        await waitFor(() => (connected2 ? true : null))

        // Decide on daemon #2 -> recovers interrupt from SQLite 0019, auto-reinvokes document.applyMerge with contentHash!
        await ownerClient2.promise.executeCapability({
          capability: "approval.decide",
          payload: {
            approvalId,
            decision: "approved",
            rationale: "Approved across daemon restart"
          }
        })

        const resumed2 = await waitFor(() =>
          events2.find((e) => e.type === "RUN_RESUMED" && e.approvalId === approvalId)
        )
        expect(resumed2.decision).toBe("approved")

        const hist = (await ownerClient2.promise.executeCapability({
          capability: "document.history",
          payload: { documentId: targetDocId }
        })) as { versions: ReadonlyArray<{ versionNo: number; sha256: string; approvalId: string | null }> }
        expect(hist.versions).toHaveLength(2)
        expect(hist.versions[0]!.versionNo).toBe(2)
        expect(hist.versions[0]!.sha256).toBe(forkedBytesSha)
        expect(hist.versions[0]!.approvalId).toBe(approvalId)

        sseCtrl2.abort()
        await pump2
      } finally {
        if (prevAllow === undefined) delete process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
        else process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = prevAllow
        await Effect.runPromise(Fiber.interrupt(daemonFiber2))
      }
    }
  )
})
