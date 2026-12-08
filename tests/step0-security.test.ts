import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import { createHash } from "node:crypto"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import * as zlib from "node:zlib"
import { afterEach } from "vitest"
import { toAguiEvents } from "../packages/maverick-runtime/src/agui-adapter.ts"
import { startMaverickControlServer } from "../packages/maverick-runtime/src/control-server.ts"
import { createMvryksGuardExtension } from "../packages/maverick-runtime/src/extensions/mvryks-guard.ts"
import { createMvryksSkillsExtension } from "../packages/maverick-runtime/src/extensions/mvryks-skills.ts"
import { executeCapability } from "../src/capabilities/catalogue.ts"
import type { ActorContext } from "../src/domain/models.ts"
import { asAssignmentId, asWorkerId, asWorkspaceId } from "../src/domain/ids.ts"
import { runServiceDaemon } from "../src/service/Server.ts"
import { ActorService } from "../src/features/actors/public.ts"
import { makeCoreAppLayer } from "../src/services/AppLayer.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { requireAuthority, requireOwner } from "../src/services/Authorization.ts"
import { ContextAssembler } from "../src/features/context/public.ts"
import { CustomFieldService } from "../src/features/custom-fields/public.ts"
import { DocumentService } from "../src/features/documents/public.ts"
import { ExtensionRegistryService } from "../src/features/extensions/public.ts"
import { KnowledgeService } from "../src/features/knowledge/public.ts"
import { MatterService } from "../src/features/matters/public.ts"
import { WorkerWorkspaceService } from "../src/services/WorkerWorkspaceService.ts"
import { WorkspaceService } from "../src/features/workspace/public.ts"
import { makeMvryksTransportClient } from "../src/transport/Client.ts"
import { readRuntimeDiscovery } from "../src/transport/Discovery.ts"

const tempDirs: Array<string> = []
const makeTempDir = (prefix = "mvryks-step0-"): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  delete process.env.MVRYKS_GUARD
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// Fixture builders (PDF / DOCX / XLSX)
// ---------------------------------------------------------------------------

function makePdfFixture(text: string): Uint8Array {
  const escaped = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
  const streamBody = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    `4 0 obj << /Length ${Buffer.byteLength(streamBody, "utf8")} >> stream\n${streamBody}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj"
  ]
  let pdf = "%PDF-1.4\n"
  const offsets = [0]
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, "utf8"))
    pdf += `${obj}\n`
  }
  const xrefPos = Buffer.byteLength(pdf, "utf8")
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  return new Uint8Array(Buffer.from(pdf, "utf8"))
}

function makeStoredZip(entries: ReadonlyArray<readonly [string, string | Buffer]>): Uint8Array {
  const locals: Array<Buffer> = []
  const centrals: Array<Buffer> = []
  let offset = 0
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, "utf8")
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8")
    const crc = zlib.crc32(dataBuf) >>> 0

    const local = Buffer.alloc(30 + nameBuf.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(dataBuf.length, 18)
    local.writeUInt32LE(dataBuf.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(local, 30)
    locals.push(local, dataBuf)

    const central = Buffer.alloc(46 + nameBuf.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(dataBuf.length, 20)
    central.writeUInt32LE(dataBuf.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    nameBuf.copy(central, 46)
    centrals.push(central)
    offset += local.length + dataBuf.length
  }
  const centralSize = centrals.reduce((acc, b) => acc + b.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(offset, 16)
  return new Uint8Array(Buffer.concat([...locals, ...centrals, eocd]))
}

function makeDocxFixture(paragraphText: string): Uint8Array {
  return makeStoredZip([
    [
      "[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
    ],
    [
      "_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
    ],
    [
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${paragraphText}</w:t></w:r></w:p></w:body></w:document>`
    ]
  ])
}

function makeXlsxFixture(cellLabel: string, amount: number): Uint8Array {
  return makeStoredZip([
    [
      "[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
    ],
    [
      "_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    ],
    [
      "xl/workbook.xml",
      '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Damages" sheetId="1" r:id="rId1"/></sheets></workbook>'
    ],
    [
      "xl/_rels/workbook.xml.rels",
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
    ],
    [
      "xl/worksheets/sheet1.xml",
      `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${cellLabel}</t></is></c><c r="B1" t="n"><v>${amount}</v></c></row></sheetData></worksheet>`
    ]
  ])
}

async function waitFor<T>(fn: () => T | null, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const val = fn()
    if (val !== null) return val
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error("Timed out waiting for condition")
}

// ---------------------------------------------------------------------------
// 1. B2 — requireOwner rejects agents even when role === "owner"
// ---------------------------------------------------------------------------

describe("B2: requireOwner human-only authority", () => {
  it.effect("rejects agent performerKind even with owner role", () => {
    const baseDir = makeTempDir("mvryks-b2-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const assembler = yield* ContextAssembler
      const customFields = yield* CustomFieldService

      yield* workspace.initWorkspace({
        firmName: "Owner Auth Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })

      const humanOwner: ActorContext = yield* actors.resolveActor("owner", "human")
      const agentOwner: ActorContext = yield* actors.resolveActor("owner", "agent")

      yield* requireOwner(humanOwner, "test.owner_action")

      const err = yield* Effect.flip(requireOwner(agentOwner, "test.owner_action"))
      expect(err._tag).toBe("Unauthorized")

      const staffErr = yield* Effect.flip(
        actors.createStaffUser(agentOwner, { handle: "sneaky", displayName: "Sneaky" })
      )
      expect(staffErr._tag).toBe("Unauthorized")

      const policyErr = yield* Effect.flip(
        assembler.setFirmPolicy(agentOwner, {
          name: "Agent Policy",
          fields: { jurisdiction: "Mars" }
        })
      )
      expect(policyErr._tag).toBe("Unauthorized")

      const suggestErr = yield* Effect.flip(customFields.listSuggestions(agentOwner))
      expect(suggestErr._tag).toBe("Unauthorized")


      yield* actors.createStaffUser(humanOwner, { handle: "staffone", displayName: "Staff One" })
      const humanStaff: ActorContext = yield* actors.resolveActor("staffone", "human")
      const agentStaff: ActorContext = yield* actors.resolveActor("staffone", "agent")

      const govErr = yield* Effect.flip(
        requireAuthority(humanStaff, {
          action: "provider.route",
          authority: "workspace_owner",
          delegation: "none",
          delegatedHuman: true
        })
      )
      expect(govErr._tag).toBe("Unauthorized")

      const ungrantedErr = yield* Effect.flip(
        requireAuthority(humanStaff, {
          action: "document.approve",
          authority: "matter_authority",
          delegation: "human_delegate"
        })
      )
      expect(ungrantedErr._tag).toBe("Unauthorized")

      yield* requireAuthority(humanStaff, {
        action: "document.approve",
        authority: "matter_authority",
        delegation: "human_delegate",
        delegatedHuman: true
      })

      const agentDelegateErr = yield* Effect.flip(
        requireAuthority(agentStaff, {
          action: "document.approve",
          authority: "matter_authority",
          delegation: "human_delegate",
          delegatedHuman: true
        })
      )
      expect(agentDelegateErr._tag).toBe("Unauthorized")

      yield* requireAuthority(agentStaff, {
        action: "document.commitVersion",
        authority: "authenticated_actor",
        delegation: "agent_assignment"
      })

    }).pipe(Effect.provide(layer))
  })
})

// ---------------------------------------------------------------------------
// 2. B1 — document.register rejects sourcePath for all performers; template works
// ---------------------------------------------------------------------------

describe("B1: document.register sourcePath removal", () => {
  it.effect("rejects sourcePath for owner human, staff human, and agent while keeping template creation working", () => {
    const baseDir = makeTempDir("mvryks-b1-")
    const secretFile = path.join(baseDir, "host-secret.txt")
    fs.writeFileSync(secretFile, "TOP SECRET HOST FILE", "utf8")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService

      yield* workspace.initWorkspace({
        firmName: "Doc Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      yield* actors.createStaffUser(owner, { handle: "asha", displayName: "Asha" })
      const matter = yield* matters.openMatter(owner, { title: "Acme v Beta" })
      yield* matters.assignStaff(owner, matter.id, "asha")

      for (const [actorHandle, performerKind] of [
        ["owner", "human"],
        ["asha", "human"],
        ["owner", "agent"]
      ] as const) {
        const res = yield* Effect.result(
          executeCapability(
            "document.register",
            actorHandle,
            {
              matterId: matter.id,
              relativePath: `Drafts/stolen-${actorHandle}-${performerKind}.txt`,
              title: "Stolen",
              docType: "pleading",
              sourcePath: secretFile
            },
            { performerKind }
          )
        )
        expect(res._tag).toBe("Failure")
        if (res._tag === "Failure") {
          expect(res.failure._tag).toMatch(/ValidationFailed|Unauthorized/)
        }
      }

      const templated = (yield* executeCapability("document.register", "owner", {
        matterId: matter.id,
        relativePath: "Drafts/blank-template.docx",
        title: "Blank Template",
        docType: "pleading",
        template: "docx"
      })) as { document: { id: string }; versions: Array<{ source: string; byteSize: number }> }
      expect(templated.versions[0]?.source).toBe("template")
      expect(templated.versions[0]?.byteSize).toBeGreaterThan(0)

      const imported = (yield* executeCapability("document.register", "owner", {
        matterId: matter.id,
        relativePath: "Drafts/uploaded.txt",
        title: "Uploaded",
        docType: "pleading",
        bytesBase64: Buffer.from("clean-bytes-upload", "utf8").toString("base64")
      })) as { document: { id: string }; versions: Array<{ sha256: string }> }
      expect(imported.versions[0]?.sha256).toBe(
        createHash("sha256").update("clean-bytes-upload", "utf8").digest("hex")
      )
    }).pipe(Effect.provide(layer))
  })
})

// ---------------------------------------------------------------------------
// 3. B4 — Pure-JS PDF / DOCX / XLSX extraction without UTF-8 binary corruption
// ---------------------------------------------------------------------------

describe("B4: Pure-JS document text extraction", () => {
  it.effect("extracts real text via DocumentService and KnowledgeService for PDF, DOCX, and XLSX fixtures", () => {
    const baseDir = makeTempDir("mvryks-b4-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const knowledge = yield* KnowledgeService

      yield* workspace.initWorkspace({
        firmName: "Extraction Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      const matter = yield* matters.openMatter(owner, { title: "Contract Review" })

      const pdfDoc = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Orders/order-2026.pdf",
        title: "Court Order PDF",
        docType: "evidence",
        bytes: makePdfFixture("Injunction Granted Against Beta Corp")
      })
      const docxDoc = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Drafts/nda.docx",
        title: "NDA Draft",
        docType: "pleading",
        bytes: makeDocxFixture("Confidentiality survives five years")
      })
      const xlsxDoc = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Evidence/damages.xlsx",
        title: "Damages Schedule",
        docType: "evidence",
        bytes: makeXlsxFixture("LiquidatedDamages", 95000)
      })

      const pdfExt = yield* docs.extractText(
        { actor: owner },
        { matterId: matter.id, documentId: pdfDoc.document.id }
      )
      expect(pdfExt.extractedText).toContain("Injunction Granted Against Beta Corp")
      expect(pdfExt.extractedText).not.toContain("%PDF-1.4")

      const pdfRead = yield* docs.readEvidence(
        { actor: owner },
        { matterId: matter.id, documentId: pdfDoc.document.id }
      )
      expect(pdfRead.content).toContain("Injunction Granted Against Beta Corp")

      const docxRead = yield* docs.readDocument(
        { actor: owner },
        { matterId: matter.id, documentId: docxDoc.document.id }
      )
      expect(docxRead.content).toContain("Confidentiality survives five years")
      expect(docxRead.content).not.toContain("PK\x03\x04")

      const xlsxExt = yield* docs.extractText(
        { actor: owner },
        { matterId: matter.id, documentId: xlsxDoc.document.id }
      )
      expect(xlsxExt.extractedText).toContain("LiquidatedDamages")
      expect(xlsxExt.extractedText).toContain("95000")
      expect(xlsxExt.extractedText).not.toContain("PK\x03\x04")

      yield* knowledge.indexDocument({
        actor: owner,
        matterId: matter.id,
        documentId: pdfDoc.document.id
      })
      yield* knowledge.indexDocument({
        actor: owner,
        matterId: matter.id,
        documentId: docxDoc.document.id
      })
      yield* knowledge.indexDocument({
        actor: owner,
        matterId: matter.id,
        documentId: xlsxDoc.document.id
      })

      const pdfHits = yield* knowledge.query({
        actor: owner,
        matterId: matter.id,
        query: "Injunction Granted"
      })
      expect(pdfHits.some((h) => h.documentId === pdfDoc.document.id)).toBe(true)

      const docxHits = yield* knowledge.query({
        actor: owner,
        matterId: matter.id,
        query: "Confidentiality survives"
      })
      expect(docxHits.some((h) => h.documentId === docxDoc.document.id)).toBe(true)

      const xlsxHits = yield* knowledge.query({
        actor: owner,
        matterId: matter.id,
        query: "LiquidatedDamages"
      })
      expect(xlsxHits.some((h) => h.documentId === xlsxDoc.document.id)).toBe(true)
    }).pipe(Effect.provide(layer))
  })
})

// ---------------------------------------------------------------------------
// 4. G4 / B3 — Per-worker assignment token & Server route authorization matrix
// ---------------------------------------------------------------------------

describe("G4 / B3: Daemon route auth matrix & per-worker credentials", () => {
  it("enforces route auth matrix, scopes worker credentials without master token, and revokes on stopWorker", async () => {
    const baseDir = makeTempDir("mvryks-server-")
    const dbPath = path.join(baseDir, "mvryks.db")
    const runtimeFile = path.join(baseDir, "runtime.json")
    const firmRoot = path.join(baseDir, "firm")
    const masterToken = "master-daemon-secret-for-test"
    const capturedEnvPath = path.join(baseDir, "captured-worker-env.json")
    const fakeRuntimePath = path.join(baseDir, "fake-runtime.mjs")

    // Minimal fake runtime process that records its spawn env and serves the Runtime Control Contract
    fs.writeFileSync(
      fakeRuntimePath,
      `
import * as fs from "node:fs";
import * as http from "node:http";
const controlToken = process.env.MAVERICK_CONTROL_TOKEN || "";
const captured = {
  MVRYKS_MCP_TOKEN: process.env.MVRYKS_MCP_TOKEN ?? null,
  MVRYKS_MCP_URL: process.env.MVRYKS_MCP_URL ?? null,
  MVRYKS_SERVICE_TOKEN: process.env.MVRYKS_SERVICE_TOKEN ?? null,
  MVRYKS_USER_TOKEN: process.env.MVRYKS_USER_TOKEN ?? null,
  MAVERICK_ASSIGNMENT_ID: process.env.MAVERICK_ASSIGNMENT_ID ?? null,
};
fs.writeFileSync(${JSON.stringify(capturedEnvPath)}, JSON.stringify(captured));
let sessionsPayload = null;
const sseClients = new Set();
const broadcastSse = (payload) => {
  const line = "data: " + JSON.stringify({ ...payload, timestamp: new Date().toISOString() }) + "\\n\\n";
  for (const c of sseClients) {
    if (!c.writableEnded) c.write(line);
  }
};
const server = http.createServer(async (req, res) => {
  const auth = req.headers.authorization || "";
  if (auth !== "Bearer " + controlToken) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: { tag: "Unauthorized", reason: "bad token" } }));
    return;
  }
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, session: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", sessionId: "sess_fake_1", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 } }));
    return;
  }
  if (req.method === "GET" && url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    res.write(": connected\\n\\n");
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }
  if (req.method === "POST" && url.pathname === "/sessions") {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    sessionsPayload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    fs.writeFileSync(${JSON.stringify(capturedEnvPath + ".session.json")}, JSON.stringify(sessionsPayload));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: { sessionId: "sess_fake_1", state: { thinkingLevel: "off", isStreaming: false, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", sessionId: "sess_fake_1", autoCompactionEnabled: false, messageCount: 0, pendingMessageCount: 0 } } }));
    return;
  }
  if (req.method === "POST" && /^\\/sessions\\/[^/]+\\/context$/.test(url.pathname)) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: { updated: true } }));
    return;
  }
  if (req.method === "POST" && /^\\/sessions\\/[^/]+\\/runs$/.test(url.pathname)) {
    const run = { runId: "run_fake_1", sessionId: "sess_fake_1", status: "completed", prompt: "hi", error: null, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString() };
    broadcastSse({
      type: "agent_session_event",
      sessionId: "sess_fake_1",
      data: {
        type: "message_update",
        assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "owner-secret-delta", partial: {} }
      }
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, data: run }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/shutdown") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    setTimeout(() => process.exit(0), 20);
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, data: { runId: "run_1", sessionId: "sess_fake_1", status: "completed", prompt: "hi", error: null, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString() } }));
});
server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  process.stdout.write(JSON.stringify({ type: "maverick_control_ready", pid: process.pid, port, baseUrl: "http://127.0.0.1:" + port }) + "\\n");
});
`,
      "utf8"
    )

    const daemonFiber = Effect.runFork(
      runServiceDaemon({
        dbPath,
        port: 0,
        runtimeFile,
        token: masterToken,
        maverickCliPath: fakeRuntimePath
      })
    )

    try {
      const discovery = await waitFor(() => readRuntimeDiscovery(runtimeFile))
      const baseUrl = `http://127.0.0.1:${discovery.port}`
      const serviceClient = makeMvryksTransportClient({ baseUrl, token: masterToken })

      // Initialize workspace via service bootstrap capability
      await serviceClient.promise.executeCapability({
        capability: "workspace.init",
        payload: {
          firmName: "Server Auth Chambers",
          rootPath: firmRoot,
          ownerHandle: "owner",
          ownerDisplayName: "Owner"
        }
      })

      const ownerToken = fs.readFileSync(path.join(baseDir, "user.token"), "utf8").trim()
      const ownerClient = makeMvryksTransportClient({ baseUrl, token: ownerToken })

      // Create staff user & issue staff token + open two matters (one assigned to staff, one owner-only)
      await ownerClient.promise.executeCapability({
        capability: "actor.createStaff",
        payload: { handle: "asha", displayName: "Asha" }
      })
      const staffTokenRes = (await ownerClient.promise.executeCapability({
        capability: "auth.token.create",
        payload: { userHandle: "asha", name: "asha-test" }
      })) as { token: string }
      const staffClient = makeMvryksTransportClient({ baseUrl, token: staffTokenRes.token })

      const alpha = (await ownerClient.promise.executeCapability({
        capability: "matter.open",
        payload: { title: "Alpha" }
      })) as { id: string }
      const beta = (await ownerClient.promise.executeCapability({
        capability: "matter.open",
        payload: { title: "Beta" }
      })) as { id: string }
      await ownerClient.promise.executeCapability({
        capability: "matter.assign",
        payload: { matterId: alpha.id, user: "asha" }
      })

      // Unauthenticated requests rejected
      const unauthAgent = await fetch(`${baseUrl}/agent/status`)
      expect(unauthAgent.status).toBe(401)
      const unauthEvents = await fetch(`${baseUrl}/events`)
      expect(unauthEvents.status).toBe(401)
      const unauthEditor = await fetch(`${baseUrl}/editor/tok_fake/info`)
      expect(unauthEditor.status).toBe(401)

      // Service principal rejected on /agent/*, /events, /editor/*, /worker/*, non-bootstrap capabilities
      const svcStatus = await fetch(`${baseUrl}/agent/status`, {
        headers: { Authorization: `Bearer ${masterToken}` }
      })
      expect(svcStatus.status).toBe(403)
      const svcEvents = await fetch(`${baseUrl}/events`, {
        headers: { Authorization: `Bearer ${masterToken}` }
      })
      expect(svcEvents.status).toBe(403)
      const svcEditorInfo = await fetch(`${baseUrl}/editor/tok_fake/info`, {
        headers: { Authorization: `Bearer ${masterToken}` }
      })
      expect(svcEditorInfo.status).toBe(403)
      const svcEditorBin = await fetch(`${baseUrl}/editor/tok_fake/bin`, {
        headers: { Authorization: `Bearer ${masterToken}` }
      })
      expect(svcEditorBin.status).toBe(403)
      const svcWorker = await fetch(`${baseUrl}/worker/capabilities/execute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${masterToken}`,
          "Content-Type": "application/json",
          "x-mvryks-assignment": "asg_fake"
        },
        body: JSON.stringify({ capability: "matter.list", payload: {} })
      })
      expect(svcWorker.status).toBe(403)

      // Start an isolated worker (with unsandboxed allowed for fake test runtime) as owner on Beta
      const prevAllow = process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
      process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = "1"
      let assignmentId = ""
      try {
        const started = (await ownerClient.promise.agentStart({
          actor: "owner",
          workspaceCwd: firmRoot,
          matterId: beta.id,
          enforceOsIsolation: false
        })) as { assignment: { assignmentId: string } }
        assignmentId = started.assignment.assignmentId
      } finally {
        if (prevAllow === undefined) delete process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS
        else process.env.MVRYKS_ALLOW_UNSANDBOXED_WORKERS = prevAllow
      }

      const capturedEnv = JSON.parse(fs.readFileSync(capturedEnvPath, "utf8")) as Record<string, string | null>
      const capturedSession = JSON.parse(
        fs.readFileSync(`${capturedEnvPath}.session.json`, "utf8")
      ) as { mcpServerHeaders?: Record<string, string> }

      // Master token MUST NEVER appear in worker env or session config
      const workerToken = capturedEnv.MVRYKS_MCP_TOKEN
      expect(workerToken).toBeTruthy()
      expect(workerToken).not.toBe(masterToken)
      expect(capturedEnv.MVRYKS_SERVICE_TOKEN).toBeNull()
      expect(capturedSession.mcpServerHeaders?.Authorization).toBe(`Bearer ${workerToken}`)

      // Worker token works on /worker/capabilities/execute ONLY with matching x-mvryks-assignment
      const workerGood = await fetch(`${baseUrl}/worker/capabilities/execute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          "x-mvryks-assignment": assignmentId
        },
        body: JSON.stringify({ capability: "matter.get", payload: { matterId: beta.id } })
      })
      expect(workerGood.status).toBe(200)

      const workerMismatch = await fetch(`${baseUrl}/worker/capabilities/execute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          "x-mvryks-assignment": "asg_other"
        },
        body: JSON.stringify({ capability: "matter.get", payload: { matterId: beta.id } })
      })
      expect(workerMismatch.status).toBe(403)

      // Worker token CANNOT call /agent/*, /events, /editor/*, or /capabilities/execute
      const workerOnAgent = await fetch(`${baseUrl}/agent/status`, {
        headers: { Authorization: `Bearer ${workerToken}` }
      })
      expect(workerOnAgent.status).toBe(403)
      const workerOnEvents = await fetch(`${baseUrl}/events`, {
        headers: { Authorization: `Bearer ${workerToken}` }
      })
      expect(workerOnEvents.status).toBe(403)
      const workerOnCap = await fetch(`${baseUrl}/capabilities/execute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ capability: "matter.list", payload: {} })
      })
      expect(workerOnCap.status).toBe(403)

      // Staff user cannot submit run or stop owner's assignment worker
      await expect(
        staffClient.promise.submitAgentRun({ prompt: "hi", assignmentId })
      ).rejects.toThrow(/Unauthorized|403/i)
      await expect(staffClient.promise.stopAgentWorker(assignmentId, "asha")).rejects.toThrow(
        /Unauthorized|403/i
      )

      // /mcp Streamable HTTP enforces per-worker token + matching x-mvryks-assignment
      const mcpInitBody = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" }
        }
      })
      const mcpMasterRes = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${masterToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "x-mvryks-assignment": assignmentId
        },
        body: mcpInitBody
      })
      const mcpMasterText = await mcpMasterRes.text()
      expect(mcpMasterRes.status).toBe(403)
      expect(mcpMasterText).toMatch(/Unauthorized|invalid|worker bearer token/i)

      const mcpMismatchRes = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "x-mvryks-assignment": "asg_wrong"
        },
        body: mcpInitBody
      })
      const mcpMismatchText = await mcpMismatchRes.text()
      expect(mcpMismatchRes.status).toBe(403)
      expect(mcpMismatchText).toMatch(/Unauthorized|x-mvryks-assignment/i)

      const mcpGoodRes = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "x-mvryks-assignment": assignmentId
        },
        body: mcpInitBody
      })
      expect(mcpGoodRes.status).toBe(200)
      const mcpGoodText = await mcpGoodRes.text()
      expect(mcpGoodText).toContain("protocolVersion")

      // Cross-user /editor/* protection: register doc on Alpha (accessible to asha), open session as owner,
      // then verify asha (staff) gets 403 on info/bin/save/close while owner succeeds
      const alphaDoc = (await ownerClient.promise.executeCapability({
        capability: "document.register",
        payload: {
          matterId: alpha.id,
          relativePath: "Drafts/shared-draft.docx",
          title: "Shared Draft",
          docType: "pleading",
          template: "docx"
        }
      })) as { document: { id: string } }
      const editorSession = await ownerClient.promise.openEditor({
        actor: "owner",
        documentId: alphaDoc.document.id
      })
      const ownerEditorInfo = await fetch(`${baseUrl}/editor/${encodeURIComponent(editorSession.token)}/info`, {
        headers: { Authorization: `Bearer ${ownerToken}` }
      })
      expect(ownerEditorInfo.status).toBe(200)
      const staffEditorInfo = await fetch(`${baseUrl}/editor/${encodeURIComponent(editorSession.token)}/info`, {
        headers: { Authorization: `Bearer ${staffTokenRes.token}` }
      })
      expect(staffEditorInfo.status).toBe(403)
      const staffEditorBin = await fetch(`${baseUrl}/editor/${encodeURIComponent(editorSession.token)}/bin`, {
        headers: { Authorization: `Bearer ${staffTokenRes.token}` }
      })
      expect(staffEditorBin.status).toBe(403)
      const staffEditorClose = await fetch(`${baseUrl}/editor/close`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${staffTokenRes.token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ token: editorSession.token })
      })
      expect(staffEditorClose.status).toBe(403)
      await ownerClient.promise.closeEditor(editorSession.token)

      // /events emits single AG-UI channel (never raw 'maverick') and filters owner worker events from staff
      const ownerSseCtrl = new AbortController()
      const staffSseCtrl = new AbortController()
      const readSseChunks = async (res: Response, chunks: Array<string>) => {
        if (!res.body) return
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        try {
          for (;;) {
            const { value, done } = await reader.read()
            if (done) break
            chunks.push(decoder.decode(value, { stream: true }))
          }
        } catch {
          // expected on abort
        }
      }
      const ownerSseRes = await fetch(`${baseUrl}/events`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
        signal: ownerSseCtrl.signal
      })
      const staffSseRes = await fetch(`${baseUrl}/events`, {
        headers: { Authorization: `Bearer ${staffTokenRes.token}` },
        signal: staffSseCtrl.signal
      })
      expect(ownerSseRes.status).toBe(200)
      expect(staffSseRes.status).toBe(200)
      const ownerChunks: Array<string> = []
      const staffChunks: Array<string> = []
      const ownerPump = readSseChunks(ownerSseRes, ownerChunks)
      const staffPump = readSseChunks(staffSseRes, staffChunks)
      await waitFor(() => ownerChunks.join("").includes(": connected") && staffChunks.join("").includes(": connected"))

      await ownerClient.promise.submitAgentRun({ prompt: "trigger sse", assignmentId })
      await waitFor(() => ownerChunks.join("").includes("owner-secret-delta"))
      await new Promise((r) => setTimeout(r, 80))

      const ownerSseText = ownerChunks.join("")
      const staffSseText = staffChunks.join("")
      expect(ownerSseText).toContain("event: agui")
      expect(ownerSseText).toContain("owner-secret-delta")
      expect(ownerSseText).not.toContain("event: maverick")
      expect(staffSseText).not.toContain("owner-secret-delta")

      ownerSseCtrl.abort()
      staffSseCtrl.abort()
      await Promise.allSettled([ownerPump, staffPump])

      // Stop worker -> worker token MUST be invalidated immediately for /worker/* and /mcp
      await ownerClient.promise.stopAgentWorker(assignmentId, "owner")
      const workerAfterStop = await fetch(`${baseUrl}/worker/capabilities/execute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          "x-mvryks-assignment": assignmentId
        },
        body: JSON.stringify({ capability: "matter.get", payload: { matterId: beta.id } })
      })
      expect(workerAfterStop.status).toBe(401)
      const mcpAfterStop = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${workerToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "x-mvryks-assignment": assignmentId
        },
        body: mcpInitBody
      })
      expect(await mcpAfterStop.text()).toMatch(/Unauthorized|revoked|invalid/i)
    } finally {
      await Effect.runPromise(Fiber.interrupt(daemonFiber))
    }
  }, 20_000)
})

// ---------------------------------------------------------------------------
// 5. G15 & §8.4 #12–#15, #22 — Skills, Extension, Evidence, Control Server, Guard, AG-UI
// ---------------------------------------------------------------------------

describe("G15 & §8.4 hardening checks", () => {
  it("skill_read rejects traversal and external descriptor locations outside allowed roots", async () => {
    const root = makeTempDir("mvryks-skills-")
    const outsideDir = makeTempDir("mvryks-outside-")
    const outsideFile = path.join(outsideDir, "secret.md")
    fs.writeFileSync(outsideFile, "SECRET OUTSIDE SKILL", "utf8")

    const validSkillDir = path.join(root, "valid-skill")
    fs.mkdirSync(validSkillDir, { recursive: true })
    fs.writeFileSync(path.join(validSkillDir, "SKILL.md"), "# Valid Skill\nBody", "utf8")

    const registeredTools = new Map<string, (id: string, params: unknown) => Promise<{ content: Array<{ text: string }> }>>()
    const fakePi = {
      registerTool(tool: { name: string; execute: (id: string, params: unknown) => Promise<{ content: Array<{ text: string }> }> }) {
        registeredTools.set(tool.name, tool.execute)
      }
    }
    const factory = createMvryksSkillsExtension({
      roots: [root],
      skills: [
        { name: "valid-skill", description: "Valid", location: path.join(validSkillDir, "SKILL.md") },
        { name: "escaped-skill", description: "Escaped", location: outsideFile }
      ]
    })
    void factory(fakePi as never)
    const skillRead = registeredTools.get("skill_read")!

    const okRes = await skillRead("1", { name: "valid-skill" })
    expect(okRes.content[0]?.text).toContain("Valid Skill")

    const escapedRes = await skillRead("2", { name: "escaped-skill" })
    expect(escapedRes.content[0]?.text).not.toContain("SECRET OUTSIDE SKILL")
    expect(escapedRes.content[0]?.text).toContain("not available")

    const travRes = await skillRead("3", { name: "../outside/secret.md" })
    expect(travRes.content[0]?.text).toContain("not available")
  })

  it.effect("extension.validate enforces canonical root containment and audit records actor.performerKind", () => {
    const baseDir = makeTempDir("mvryks-ext-val-")
    const outsideDir = makeTempDir("mvryks-ext-outside-")
    fs.writeFileSync(
      path.join(outsideDir, "extension.json"),
      JSON.stringify({
        schemaVersion: 1,
        id: "outside.evil",
        name: "Evil",
        version: "1.0.0",
        kind: "atomic",
        publicCategory: "Workflows",
        trustLevel: "Private",
        description: "Outside workspace"
      }),
      "utf8"
    )
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const audit = yield* AuditService
      const registry = yield* ExtensionRegistryService

      yield* workspace.initWorkspace({
        firmName: "Ext Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const agentOwner = yield* actors.resolveActor("owner", "agent")

      const outsideRes = yield* Effect.result(
        executeCapability("extension.validate", "owner", { path: outsideDir })
      )
      expect(outsideRes._tag).toBe("Failure")
      if (outsideRes._tag === "Failure") {
        expect(outsideRes.failure._tag).toMatch(/ValidationFailed|Unauthorized/)
      }

      // Verify audit provenance records actor.performerKind ("agent", not hardcoded "human")
      const extDir = path.join(baseDir, "firm", "Extensions", "src", "mvryks.contract-practice")
      fs.mkdirSync(extDir, { recursive: true })
      const manifest = {
        schemaVersion: 1,
        id: "mvryks.contract-practice",
        name: "Test Ext",
        version: "1.0.0",
        kind: "atomic" as const,
        publicCategory: "Workflows" as const,
        trustLevel: "Official" as const,
        publisher: "mvryks",
        description: "Test"
      }
      fs.writeFileSync(path.join(extDir, "extension.json"), JSON.stringify(manifest), "utf8")
      const validated = yield* registry.validatePath({ path: extDir })
      yield* registry.installVersion({
        actor: agentOwner,
        manifest: validated.manifest,
        manifestHash: validated.manifestHash,
        artifactHash: validated.artifactHash,
        installPath: extDir
      })

      const auditEvents = yield* audit.listRecent(10)
      const installedAudit = auditEvents.find((e) => e.action === "extension.installed")
      expect(installedAudit?.performerKind).toBe("agent")
    }).pipe(Effect.provide(layer))
  })

  it.effect("WorkerWorkspaceService verifies recorded SHA-256 before copying evidence", () => {
    const baseDir = makeTempDir("mvryks-ev-hash-")
    const layer = makeCoreAppLayer(path.join(baseDir, "mvryks.db"))

    return Effect.gen(function*() {
      const workspace = yield* WorkspaceService
      const actors = yield* ActorService
      const matters = yield* MatterService
      const docs = yield* DocumentService
      const workerWs = yield* WorkerWorkspaceService

      yield* workspace.initWorkspace({
        firmName: "Evidence Chambers",
        rootPath: path.join(baseDir, "firm"),
        ownerHandle: "owner",
        ownerDisplayName: "Owner"
      })
      const owner = yield* actors.resolveActor("owner", "human")
      const matter = yield* matters.openMatter(owner, { title: "Tamper Case" })
      const ev = yield* docs.registerDocument(owner, {
        matterId: matter.id,
        relativePath: "Evidence/original.txt",
        title: "Original Evidence",
        docType: "evidence",
        content: "AUTHENTIC EVIDENCE"
      })
      const absPath = yield* docs.resolveDocumentAbsolutePath(owner, ev.document.id)
      // Tamper bytes on disk without updating document_versions SHA-256
      fs.writeFileSync(absPath, "TAMPERED EVIDENCE", "utf8")

      const err = yield* Effect.flip(
        workerWs.provisionAssignmentWorkspace({
          context: {
            actorId: owner.userId,
            actorHandle: owner.handle,
            actorRole: owner.role,
            assignmentId: asAssignmentId("asg_test_ev"),
            workerId: asWorkerId("wrk_test_ev"),
            profileId: "maverick-legal",
            workspaceId: asWorkspaceId("wsp_1"),
            matterIds: [matter.id],
            capabilities: ["matter.read_evidence"],
            policyVersion: "legal-default-v1",
            correlationId: "cor_1",
            issuedAt: new Date().toISOString()
          },
          mode: "matter"
        })
      )
      expect(err._tag).toBe("StorageError")
    }).pipe(Effect.provide(layer))
  })

  it("runtime /health requires auth and /sessions rejects arbitrary paths outside allowed roots", async () => {
    const baseDir = makeTempDir("mvryks-ctl-")
    const agentDir = path.join(baseDir, "agent")
    const outsideDir = makeTempDir("mvryks-ctl-outside-")
    const outsideJsonl = path.join(outsideDir, "secret-session.jsonl")
    fs.mkdirSync(path.join(agentDir, "sessions"), { recursive: true })
    fs.writeFileSync(outsideJsonl, '{"type":"session","id":"evil","version":3}\n', "utf8")

    const ctl = await startMaverickControlServer({
      port: 0,
      token: "ctl-secret",
      agentDir
    })

    try {
      const unauthHealth = await fetch(`${ctl.baseUrl}/health`)
      expect(unauthHealth.status).toBe(401)

      const authHealth = await fetch(`${ctl.baseUrl}/health`, {
        headers: { Authorization: "Bearer ctl-secret" }
      })
      expect(authHealth.status).toBe(200)

      const escapedAgentDir = await fetch(
        `${ctl.baseUrl}/sessions?agentDir=${encodeURIComponent(outsideDir)}&all=true`,
        { headers: { Authorization: "Bearer ctl-secret" } }
      )
      expect(escapedAgentDir.status).toBeGreaterThanOrEqual(400)

      const escapedSessionFile = await fetch(
        `${ctl.baseUrl}/sessions/${encodeURIComponent(outsideJsonl)}`,
        { headers: { Authorization: "Bearer ctl-secret" } }
      )
      expect(escapedSessionFile.status).toBeGreaterThanOrEqual(400)
    } finally {
      await ctl.close()
    }
  })

  it("MVRYKS_GUARD=off has no effect and guard enforces assignment capability policy", () => {
    process.env.MVRYKS_GUARD = "off"
    let handler: ((event: unknown) => unknown) | undefined
    const fakePi = {
      on(event: string, fn: (e: unknown) => unknown) {
        if (event === "tool_call") handler = fn
      }
    }
    const factory = createMvryksGuardExtension({
      profileId: "maverick-legal",
      assignmentId: "asg_1",
      allowedCapabilities: ["matter.list", "matter.read_*"]
    })
    void factory(fakePi as never)
    expect(handler).toBeDefined()

    const blockedRead = handler!({ toolName: "read", input: { path: "secret.txt" } }) as { block?: boolean }
    expect(blockedRead?.block).toBe(true)

    const blockedMcpNested = handler!({
      toolName: "mcp__mvryks__matter_list",
      parentToolCallId: "cm_1",
      input: {}
    }) as { block?: boolean }
    expect(blockedMcpNested?.block).toBe(true)

    const allowedCap = handler!({ toolName: "mvryks_capability", input: { capability: "matter.list" } })
    expect(allowedCap).toBeUndefined()

    const deniedCap = handler!({ toolName: "mvryks_capability", input: { capability: "matter.open" } }) as {
      block?: boolean
    }
    expect(deniedCap?.block).toBe(true)

    const deniedMcpDirect = handler!({ toolName: "mcp__mvryks__document_register", input: {} }) as {
      block?: boolean
    }
    expect(deniedMcpDirect?.block).toBe(true)

    const allowedMcpRead = handler!({ toolName: "mcp__mvryks__matter_read_document", input: {} })
    expect(allowedMcpRead).toBeUndefined()

    const deniedCapExec = handler!({
      toolName: "mcp__mvryks__capability_execute",
      input: { capability: "approval.decide" }
    }) as { block?: boolean }
    expect(deniedCapExec?.block).toBe(true)
  })

  it("toAguiEvents maps assistantMessageEvent.delta without cumulative duplication", () => {
    const events = toAguiEvents({
      type: "message_update",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Hello world" }]
      },
      assistantMessageEvent: {
        type: "text_delta",
        contentIndex: 0,
        delta: " world",
        partial: { role: "assistant", content: [{ type: "text", text: "Hello world" }] }
      }
    })
    expect(events).toEqual([{ type: "TEXT_MESSAGE_CONTENT", delta: " world" }])

    // Non-text-delta message_update events must NOT fall back to cumulative item.message / item.content
    const startEvents = toAguiEvents({
      type: "message_update",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Cumulative snapshot" }]
      },
      assistantMessageEvent: {
        type: "text_end",
        contentIndex: 0,
        content: "Cumulative snapshot"
      }
    })
    expect(startEvents).toEqual([])
  })
})
