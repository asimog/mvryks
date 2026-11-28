import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as McpTest from "effect/ai/McpTest"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { runCli } from "../src/cli/main.ts"
import { MVRYKS_MCP_PROTOCOLS, makeMvryksMcpRegistrations } from "../src/mcp/server.ts"
import { ActorService } from "../src/services/ActorService.ts"
import { makeAppLayer } from "../src/services/AppLayer.ts"
import { DocumentService } from "../src/services/DocumentService.ts"
import { MatterService } from "../src/services/MatterService.ts"
import { WorkspaceService } from "../src/services/WorkspaceService.ts"

const makeTempEnv = () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvryks-s5-"))
  return {
    baseDir,
    dbPath: path.join(baseDir, "mvryks.db"),
    rootPath: path.join(baseDir, "workspace")
  }
}

describe("Slice 5 — Local Documents & Versions", () => {
  it.effect("tracks SHA-256 versions, detects external disk edits, and raises FileConflict on stale commit", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const layer = makeAppLayer(env.dbPath)

      const out = yield* Effect.gen(function*() {
        const ws = yield* WorkspaceService
        const actors = yield* ActorService
        const matters = yield* MatterService
        const docs = yield* DocumentService

        yield* ws.initWorkspace({
          firmName: "Chambers",
          rootPath: env.rootPath,
          ownerHandle: "rahul",
          ownerDisplayName: "Rahul"
        })
        const owner = yield* actors.resolveActor("rahul")
        const matter = yield* matters.openMatter(owner, { title: "Document Tracking Matter" })

        const traversalErr = yield* Effect.flip(
          docs.registerDocument(owner, {
            matterId: matter.id,
            relativePath: "../../etc/passwd",
            title: "Escape",
            docType: "other",
            content: "nope"
          })
        )

        const reg = yield* docs.registerDocument(owner, {
          matterId: matter.id,
          relativePath: "Drafts/petition.txt",
          title: "Writ Petition Draft",
          docType: "pleading",
          content: "Version 1 text"
        })

        const v1Hash = reg.versions[0]!.sha256
        const absPath = yield* docs.resolveDocumentAbsolutePath(owner, reg.document.id)

        // Simulate external edit on disk (e.g., opened and saved in desktop editor)
        fs.writeFileSync(absPath, "Version 2 edited externally", "utf8")

        // Stale commit with v1Hash must fail with FileConflict
        const conflictErr = yield* Effect.flip(
          docs.commitNewVersion(owner, {
            documentId: reg.document.id,
            expectedSha256: v1Hash,
            newContent: "Version 3 overwrite attempt"
          })
        )

        // Syncing from disk records v2 without erasing v1
        const v2 = yield* docs.syncDocumentFromDisk(owner, reg.document.id)
        const history = yield* docs.getDocumentHistory(owner, reg.document.id)

        return { traversalErr, reg, conflictErr, v2, history }
      }).pipe(Effect.provide(layer))

      expect(out.traversalErr._tag).toBe("ValidationFailed")
      expect(out.reg.versions).toHaveLength(1)
      expect(out.conflictErr._tag).toBe("FileConflict")
      expect(out.v2.versionNo).toBe(2)
      expect(out.history.versions).toHaveLength(2)
      expect(out.history.versions[0]?.versionNo).toBe(2)
      expect(out.history.versions[1]?.versionNo).toBe(1)
    }))

  it.effect("imports files via CLI and exposes document tools via MCP", () =>
    Effect.gen(function*() {
      const env = makeTempEnv()
      const sourceFile = path.join(env.baseDir, "order.txt")
      fs.writeFileSync(sourceFile, "High Court Order text", "utf8")

      yield* runCli([
        "workspace",
        "init",
        "--db",
        env.dbPath,
        "--firm",
        "Doc Firm",
        "--root",
        env.rootPath,
        "--owner-handle",
        "owner1",
        "--owner-name",
        "Owner One"
      ])

      const layer = makeAppLayer(env.dbPath)
      const matter = yield* Effect.gen(function*() {
        const actors = yield* ActorService
        const matters = yield* MatterService
        const owner = yield* actors.resolveActor("owner1")
        return yield* matters.openMatter(owner, { title: "Order Matter" })
      }).pipe(Effect.provide(layer))

      yield* runCli([
        "document",
        "register",
        "--db",
        env.dbPath,
        "--actor",
        "owner1",
        "--matter-id",
        matter.id,
        "--path",
        "Orders/hc-order.txt",
        "--title",
        "Interim Order",
        "--type",
        "order",
        "--source",
        sourceFile
      ])

      const regs = makeMvryksMcpRegistrations("owner1").pipe(Layer.provide(layer))
      const listed = yield* Effect.gen(function*() {
        const client = yield* McpTest.makeClient(regs, { protocols: MVRYKS_MCP_PROTOCOLS })
        return yield* client.callTool({
          name: "document_list",
          arguments: { matterId: matter.id }
        })
      }).pipe(Effect.scoped)

      expect(listed.isError).not.toBe(true)
    }))
})
