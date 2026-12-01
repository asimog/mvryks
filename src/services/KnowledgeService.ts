import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as fs from "node:fs"
import * as path from "node:path"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../db/errors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { makeId } from "../domain/ids.ts"
import type { ActorContext } from "../domain/models.ts"
import { sha256Hex } from "../extensions/artifact.ts"
import { requireMatterAccess } from "./Authorization.ts"
import { ExtensionRegistryService } from "./ExtensionRegistryService.ts"
import { WorkspaceService } from "./WorkspaceService.ts"

export interface KnowledgeHit {
  readonly documentId: string
  readonly matterId: string
  readonly title: string
  readonly chunkNo: number
  readonly score: number
  readonly snippet: string
  readonly sourceSha256: string
}

export interface KnowledgeStatus {
  readonly documents: number
  readonly chunks: number
  readonly providerId: string
}

interface DocumentRow {
  readonly id: string
  readonly matter_id: string
  readonly slug: string
  readonly title: string
  readonly relative_path: string
}

interface VersionRow {
  readonly sha256: string
}

interface ChunkRow {
  readonly id: string
  readonly knowledge_document_id: string
  readonly chunk_no: number
  readonly content: string
  readonly token_count: number
  readonly metadata_json: string
}

const DEFAULT_CHUNK_SIZE = 800
const DEFAULT_OVERLAP = 100
const DEFAULT_TOP_K = 5

const tokenize = (text: string): ReadonlyArray<string> =>
  Array.from(
    new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length > 2)
    )
  )

const chunkText = (
  text: string,
  chunkSize: number,
  overlap: number
): ReadonlyArray<string> => {
  const normalized = text.replace(/\r\n/g, "\n").trim()
  if (!normalized) return []
  const chunks: Array<string> = []
  const step = Math.max(1, chunkSize - overlap)
  for (let start = 0; start < normalized.length; start += step) {
    const end = Math.min(normalized.length, start + chunkSize)
    chunks.push(normalized.slice(start, end))
    if (end >= normalized.length) break
  }
  return chunks
}

export class KnowledgeService extends Context.Service<
  KnowledgeService,
  {
    readonly indexDocument: (input: {
      readonly actor: ActorContext
      readonly matterId: string
      readonly documentId: string
      readonly providerId?: string
    }) => Effect.Effect<
      { readonly documentId: string; readonly chunks: number; readonly providerId: string },
      NotFound | Unauthorized | ValidationFailed | StorageError
    >
    readonly removeDocument: (input: {
      readonly actor: ActorContext
      readonly documentId: string
    }) => Effect.Effect<{ readonly removed: boolean }, NotFound | Unauthorized | StorageError>
    readonly query: (input: {
      readonly actor: ActorContext
      readonly matterId: string
      readonly query: string
      readonly limit?: number
      readonly providerId?: string
    }) => Effect.Effect<ReadonlyArray<KnowledgeHit>, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly status: (input: {
      readonly actor: ActorContext
      readonly matterId?: string
    }) => Effect.Effect<KnowledgeStatus, NotFound | Unauthorized | StorageError>
  }
>()("mvryks/KnowledgeService") {
  static readonly layer: Layer.Layer<
    KnowledgeService,
    never,
    SqlClient.SqlClient | WorkspaceService | ExtensionRegistryService
  > = Layer.effect(
    KnowledgeService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const workspace = yield* WorkspaceService
      const registry = yield* ExtensionRegistryService

      const providerOr = Effect.fn("KnowledgeService.providerOr")(function*(providerId?: string) {
        if (providerId?.trim()) return providerId.trim()
        const selected = yield* registry.selectProvider("knowledge.retrieval").pipe(Effect.option)
        return selected._tag === "Some" ? selected.value : "mvryks.knowledge-rag.local-hybrid"
      })

      const indexDocument = Effect.fn("KnowledgeService.indexDocument")(function*(input: {
        readonly actor: ActorContext
        readonly matterId: string
        readonly documentId: string
        readonly providerId?: string
      }) {
        const matter = yield* requireMatterAccess(sql, input.actor, input.matterId, "knowledge.indexDocument")
        const docs = yield* sql<DocumentRow>`
          SELECT d.id, d.matter_id, d.title, d.relative_path, m.slug AS slug
          FROM documents d
          JOIN matters m ON m.id = d.matter_id
          WHERE d.id = ${input.documentId} AND d.matter_id = ${matter.id}
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.indexDocument.document")))
        const document = docs[0]
        if (!document) {
          return yield* new NotFound({ entity: "Document", id: input.documentId })
        }
        const versions = yield* sql<VersionRow>`
          SELECT sha256 FROM document_versions
          WHERE document_id = ${document.id}
          ORDER BY version_no DESC
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.indexDocument.version")))
        const sha256 = versions[0]?.sha256
        if (!sha256) {
          return yield* new ValidationFailed({
            field: "documentId",
            reason: `Document "${input.documentId}" has no recorded version`
          })
        }
        const ws = yield* workspace.getWorkspace
        const absolutePath = path.join(ws.rootPath, "Matters", document.slug, document.relative_path)
        const text = yield* Effect.gen(function*() {
          if (!fs.existsSync(absolutePath)) {
            return yield* new StorageError({
              operation: "KnowledgeService.indexDocument.read",
              detail: `File not found: ${absolutePath}`
            })
          }
          return yield* Effect.try({
            try: () => fs.readFileSync(absolutePath, "utf8"),
            catch: (err) =>
              new StorageError({
                operation: "KnowledgeService.indexDocument.read",
                detail: err instanceof Error ? err.message : String(err)
              })
          })
        })
        const providerId = yield* providerOr(input.providerId)
        const chunks = chunkText(text, DEFAULT_CHUNK_SIZE, DEFAULT_OVERLAP)
        const now = new Date().toISOString()
        const knowledgeDocumentId = makeId("kdoc")

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`DELETE FROM knowledge_chunks WHERE knowledge_document_id IN (
                SELECT id FROM knowledge_documents WHERE document_id = ${document.id}
              )`
              yield* sql`DELETE FROM knowledge_documents WHERE document_id = ${document.id}`
              yield* sql`
                INSERT INTO knowledge_documents (
                  id, matter_id, document_id, version_sha256, title, provider_id, chunk_count, indexed_at
                ) VALUES (
                  ${knowledgeDocumentId}, ${matter.id}, ${document.id}, ${sha256}, ${document.title},
                  ${providerId}, ${chunks.length}, ${now}
                )
              `
              for (const [index, chunk] of chunks.entries()) {
                yield* sql`
                  INSERT INTO knowledge_chunks (id, knowledge_document_id, chunk_no, content, token_count, metadata_json)
                  VALUES (${makeId("kchk")}, ${knowledgeDocumentId}, ${index}, ${chunk}, ${tokenize(chunk).length},
                          ${JSON.stringify({ sourceSha256: sha256, relativePath: document.relative_path })})
                `
              }
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("KnowledgeService.indexDocument.tx")(err)
            )
          )

        return { documentId: document.id, chunks: chunks.length, providerId }
      })

      const removeDocument = Effect.fn("KnowledgeService.removeDocument")(function*(input: {
        readonly actor: ActorContext
        readonly documentId: string
      }) {
        const docs = yield* sql<{ readonly matter_id: string }>`
          SELECT matter_id FROM knowledge_documents WHERE document_id = ${input.documentId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.removeDocument.lookup")))
        const matterId = docs[0]?.matter_id
        if (matterId) {
          yield* requireMatterAccess(sql, input.actor, matterId, "knowledge.removeDocument")
        }
        yield* sql`DELETE FROM knowledge_chunks WHERE knowledge_document_id IN (
          SELECT id FROM knowledge_documents WHERE document_id = ${input.documentId}
        )`.pipe(Effect.mapError(toStorageError("KnowledgeService.removeDocument.chunks")))
        yield* sql`DELETE FROM knowledge_documents WHERE document_id = ${input.documentId}`.pipe(
          Effect.mapError(toStorageError("KnowledgeService.removeDocument.documents"))
        )
        return { removed: matterId !== undefined }
      })

      const query = Effect.fn("KnowledgeService.query")(function*(input: {
        readonly actor: ActorContext
        readonly matterId: string
        readonly query: string
        readonly limit?: number
        readonly providerId?: string
      }) {
        const matter = yield* requireMatterAccess(sql, input.actor, input.matterId, "knowledge.query")
        const queryTokens = tokenize(input.query)
        if (queryTokens.length === 0) {
          return []
        }
        const rows = yield* sql<ChunkRow & { readonly title: string; readonly document_id: string; readonly version_sha256: string }>`
          SELECT c.id, c.knowledge_document_id, c.chunk_no, c.content, c.token_count, c.metadata_json,
                 d.title, d.document_id, d.version_sha256
          FROM knowledge_chunks c
          JOIN knowledge_documents d ON d.id = c.knowledge_document_id
          WHERE d.matter_id = ${matter.id}
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.query.chunks")))

        const limit = Math.max(1, Math.min(input.limit ?? DEFAULT_TOP_K, 50))
        const queryPhrase = input.query.toLowerCase().trim()
        const scored = rows
          .map((row): KnowledgeHit | null => {
            const content = row.content.toLowerCase()
            const tokenHits = queryTokens.filter((token) => content.includes(token)).length
            if (tokenHits === 0) return null
            const phraseBoost = content.includes(queryPhrase) ? 1.5 : 0
            const score = tokenHits / Math.sqrt(Math.max(1, row.token_count)) + phraseBoost
            return {
              documentId: row.document_id,
              matterId: matter.id,
              title: row.title,
              chunkNo: row.chunk_no,
              score: Number(score.toFixed(4)),
              snippet: row.content.slice(0, 400),
              sourceSha256: row.version_sha256
            }
          })
          .filter((hit): hit is KnowledgeHit => hit !== null)
          .sort((a, b) => b.score - a.score)
          .slice(0, limit)
        return scored
      })

      const status = Effect.fn("KnowledgeService.status")(function*(input: {
        readonly actor: ActorContext
        readonly matterId?: string
      }) {
        const matterId = input.matterId?.trim() || null
        if (matterId) {
          yield* requireMatterAccess(sql, input.actor, matterId, "knowledge.status")
        }
        const docs = yield* sql<{ readonly count: number }>`
          SELECT COUNT(*) AS count FROM knowledge_documents
          WHERE (${matterId} IS NULL OR matter_id = ${matterId})
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.status.documents")))
        const chunks = yield* sql<{ readonly count: number }>`
          SELECT COUNT(*) AS count FROM knowledge_chunks c
          JOIN knowledge_documents d ON d.id = c.knowledge_document_id
          WHERE (${matterId} IS NULL OR d.matter_id = ${matterId})
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.status.chunks")))
        const providerId = yield* providerOr()
        return {
          documents: docs[0]?.count ?? 0,
          chunks: chunks[0]?.count ?? 0,
          providerId
        }
      })

      return KnowledgeService.of({ indexDocument, removeDocument, query, status })
    })
  )
}

export const knowledgeSourceHash = (text: string): string => sha256Hex(text)
