import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { FileConflict, NotFound, Unauthorized, ValidationFailed } from "../src/domain/errors.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { AuditService } from "../src/services/AuditService.ts"
import { ConverterService } from "../src/services/ConverterService.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { EditorSessionService } from "../src/services/EditorSessionService.ts"
import { HearingService } from "../src/services/HearingService.ts"
import { MatterContextService } from "../src/services/MatterContextService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { TaskService } from "../src/services/TaskService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-stage1a-"))
  return {
    dir,
    dbPath: path.join(dir, "mvryks.db"),
    rootPath: path.join(dir, "workspace")
  }
}

describe("Stage 1A — Canonical Services Consolidation", () => {
  it.effect(
    "registers template documents, exports PDFs via DocumentService, and composes MatterContextService.getTodayQueue",
    () =>
      Effect.gen(function*() {
        const env = makeTempEnv()
        const layer = makeAppLayer(env.dbPath)
        try {
          const out = yield* Effect.gen(function*() {
            const ws = yield* WorkspaceService
            const actors = yield* ActorService
            const matters = yield* MatterService
            const docs = yield* DocumentService
            const tasks = yield* TaskService
            const hearings = yield* HearingService
            const ctx = yield* MatterContextService
            const audit = yield* AuditService

            yield* ws.initWorkspace({
              firmName: "Canonical Chambers",
              rootPath: env.rootPath,
              ownerHandle: "owner",
              ownerDisplayName: "Owner"
            })
            const owner = yield* actors.resolveActor("owner", "human")
            const staffUser = yield* actors.createStaffUser(owner, {
              handle: "alice",
              displayName: "Alice"
            })
            const staff = yield* actors.resolveActor(staffUser.id, "human")

            const m1 = yield* matters.openMatter(owner, { title: "Assigned Matter" })
            const m2 = yield* matters.openMatter(owner, { title: "Private Owner Matter" })
            yield* matters.assignStaff(owner, m1.id, staff.userId)

            // Template registration (.docx and .xlsx)
            const docxReg = yield* docs.registerDocument(owner, {
              matterId: m1.id,
              relativePath: "Drafts/motion.docx",
              title: "Motion Draft",
              docType: "pleading",
              template: "docx"
            })
            const xlsxReg = yield* docs.registerDocument(owner, {
              matterId: m1.id,
              relativePath: "Drafts/damages.xlsx",
              title: "Damages Schedule",
              docType: "schedule",
              template: "xlsx"
            })

            const unassignedErr = yield* Effect.flip(
              docs.registerDocument(staff, {
                matterId: m2.id,
                relativePath: "Drafts/secret.docx",
                title: "Secret",
                docType: "pleading",
                template: "docx"
              })
            )

            // Export PDF v1
            const pdf1 = yield* docs.exportDocumentPdf(owner, {
              documentId: docxReg.document.id
            })
            // Export xlsx into the same targetRelativePath -> updates existing PDF document to v2
            const pdf2 = yield* docs.exportDocumentPdf(owner, {
              documentId: xlsxReg.document.id,
              targetRelativePath: "Drafts/motion.pdf"
            })

            // Reject escaping targetRelativePath
            const escapeErr = yield* Effect.flip(
              docs.exportDocumentPdf(owner, {
                documentId: docxReg.document.id,
                targetRelativePath: "../escape.pdf"
              })
            )

            // Today queue isolation
            yield* tasks.assignTask(owner, {
              matterId: m1.id,
              title: "Staff Task",
              dueAt: "2026-12-20T10:00:00.000Z"
            })
            yield* tasks.assignTask(owner, {
              matterId: m2.id,
              title: "Owner Only Task",
              dueAt: "2026-12-21T10:00:00.000Z"
            })
            yield* hearings.upsertHearing(owner, {
              matterId: m1.id,
              forum: "High Court",
              scheduledAt: "2026-12-22T10:00:00.000Z",
              purpose: "Arguments"
            })
            yield* hearings.upsertHearing(owner, {
              matterId: m2.id,
              forum: "Supreme Court",
              scheduledAt: "2026-12-23T10:00:00.000Z",
              purpose: "Mention"
            })

            const ownerToday = yield* ctx.getTodayQueue(owner)
            const staffToday = yield* ctx.getTodayQueue(staff)
            const events = yield* audit.listRecent(30)

            return {
              docxReg,
              xlsxReg,
              unassignedErr,
              pdf1,
              pdf2,
              escapeErr,
              ownerToday,
              staffToday,
              events
            }
          }).pipe(Effect.provide(layer))

          expect(out.docxReg.versions[0]?.source).toBe("template")
          expect(out.xlsxReg.versions[0]?.source).toBe("template")
          expect(out.unassignedErr).toBeInstanceOf(Unauthorized)
          expect(out.pdf1.document.relativePath).toBe("Drafts/motion.pdf")
          expect(out.pdf1.versions[0]?.versionNo).toBe(1)
          expect(out.pdf2.document.id).toBe(out.pdf1.document.id)
          expect(out.pdf2.versions[0]?.versionNo).toBe(2)
          expect(out.escapeErr).toBeInstanceOf(ValidationFailed)
          expect(out.ownerToday.openTasks).toHaveLength(2)
          expect(out.ownerToday.calendar).toHaveLength(4)
          expect(out.staffToday.openTasks).toHaveLength(1)
          expect(out.staffToday.calendar).toHaveLength(2)
          expect(out.events.some((e) => e.action === "document.exported_pdf")).toBe(true)
        } finally {
          fs.rmSync(env.dir, { recursive: true, force: true })
        }
      }),
    30_000
  )

  it.effect(
    "manages EditorSessionService lifecycle, FileConflict, and enforces read-only policy for approved documents",
    () =>
      Effect.gen(function*() {
        const env = makeTempEnv()
        const layer = makeAppLayer(env.dbPath)
        try {
          const out = yield* Effect.gen(function*() {
            const sql = yield* SqlClient.SqlClient
            const ws = yield* WorkspaceService
            const actors = yield* ActorService
            const matters = yield* MatterService
            const docs = yield* DocumentService
            const conv = yield* ConverterService
            const editor = yield* EditorSessionService

            yield* ws.initWorkspace({
              firmName: "Editor Chambers",
              rootPath: env.rootPath,
              ownerHandle: "owner",
              ownerDisplayName: "Owner"
            })
            const owner = yield* actors.resolveActor("owner", "human")
            const matter = yield* matters.openMatter(owner, { title: "Editor Matter" })
            const reg = yield* docs.registerDocument(owner, {
              matterId: matter.id,
              relativePath: "Drafts/brief.docx",
              title: "Brief",
              docType: "pleading",
              template: "docx"
            })

            const session = yield* editor.openSession(owner, {
              documentId: reg.document.id
            })
            expect(session.readOnly).toBe(false)
            expect(session.kind).toBe("word")

            const info = yield* editor.getSessionInfo(session.token)
            const bin = yield* editor.getSessionBinary(session.token)
            expect(info.documentId).toBe(reg.document.id)
            expect(bin.byteLength).toBeGreaterThan(100)

            // Stale expectedSha256 raises FileConflict
            const staleErr = yield* Effect.flip(
              editor.saveSessionBytes(owner, {
                token: session.token,
                documentId: reg.document.id,
                expectedSha256: "0".repeat(64),
                bytes: bin
              })
            )

            // Save modified Editor.bin
            const eoRoot = yield* conv.getEuroOfficeRoot
            const bin2 = yield* conv.fileToEditorBin(path.join(eoRoot, "converter", "empty", "en-US", "new.docx"))
            const v2 = yield* editor.saveSessionBytes(owner, {
              token: session.token,
              documentId: reg.document.id,
              expectedSha256: session.baseSha256,
              bytes: bin2
            })

            yield* editor.closeSession(session.token)
            const closedErr = yield* Effect.flip(editor.getSessionInfo(session.token))

            // Mark document approved and verify read-only policy cannot be bypassed
            yield* sql`UPDATE documents SET status = 'approved' WHERE id = ${reg.document.id}`
            const approvedSession = yield* editor.openSession(owner, {
              documentId: reg.document.id,
              readOnly: false
            })
            const writeApprovedErr = yield* Effect.flip(
              editor.saveSessionBytes(owner, {
                token: approvedSession.token,
                documentId: reg.document.id,
                expectedSha256: approvedSession.baseSha256,
                bytes: bin2
              })
            )

            return { staleErr, v2, closedErr, approvedSession, writeApprovedErr }
          }).pipe(Effect.provide(layer))

          expect(out.staleErr).toBeInstanceOf(FileConflict)
          expect(out.v2.versionNo).toBeGreaterThanOrEqual(1)
          expect(out.closedErr).toBeInstanceOf(NotFound)
          expect(out.approvedSession.readOnly).toBe(true)
          expect(out.writeApprovedErr).toBeInstanceOf(ValidationFailed)
        } finally {
          fs.rmSync(env.dir, { recursive: true, force: true })
        }
      }),
    30_000
  )
})
