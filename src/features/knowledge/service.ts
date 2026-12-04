import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext, DocumentScopeKind } from "../../domain/models.ts"
import { sha256Hex } from "../../extensions/artifact.ts"
import { type ContentScope, requireContentScopeAccess } from "../../services/Authorization.ts"
import { DocumentService, normalizeDocumentScope } from "../documents/public.ts"
import { ExtensionRegistryService } from "../extensions/public.ts"

export interface KnowledgeHit {
  readonly documentId: string
  readonly scopeKind: DocumentScopeKind
  readonly matterId: string | null
  readonly scopeOwnerId: string | null
  readonly legalSourceId: string | null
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

interface KnowledgeScopeRow {
  readonly scope_kind: DocumentScopeKind
  readonly matter_id: string | null
  readonly scope_owner_id: string | null
  readonly legal_source_id: string | null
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

const scopeFromKnowledgeRow = (row: KnowledgeScopeRow): ContentScope => {
  if (row.scope_kind === "matter") return { kind: "matter", matterId: row.matter_id ?? "" }
  if (row.scope_kind === "personal") return { kind: "personal", ownerId: row.scope_owner_id ?? "" }
  if (row.scope_kind === "firm") return { kind: "firm" }
  return { kind: "legal_source", legalSourceId: row.legal_source_id ?? "" }
}

export class KnowledgeService extends Context.Service<
  KnowledgeService,
  {
    readonly indexDocument: (input: {
      readonly actor: ActorContext
      readonly matterId?: string
      readonly documentId: string
      readonly providerId?: string
    }) => Effect.Effect<
      { readonly documentId: string; readonly chunks: number; readonly providerId: string },
      NotFound | Unauthorized | ValidationFailed | StorageError
    >
    readonly removeDocument: (input: {
      readonly actor: ActorContext
      readonly documentId: string
    }) => Effect.Effect<{ readonly removed: boolean }, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly query: (input: {
      readonly actor: ActorContext
      readonly scopeKind?: DocumentScopeKind
      readonly matterId?: string
      readonly legalSourceId?: string
      readonly query: string
      readonly limit?: number
      readonly providerId?: string
    }) => Effect.Effect<ReadonlyArray<KnowledgeHit>, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly status: (input: {
      readonly actor: ActorContext
      readonly scopeKind?: DocumentScopeKind
      readonly matterId?: string
      readonly legalSourceId?: string
    }) => Effect.Effect<KnowledgeStatus, NotFound | Unauthorized | ValidationFailed | StorageError>
  }
>()("mvryks/KnowledgeService") {
  static readonly layer: Layer.Layer<
    KnowledgeService,
    never,
    SqlClient.SqlClient | DocumentService | ExtensionRegistryService
  > = Layer.effect(
    KnowledgeService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const documents = yield* DocumentService
      const registry = yield* ExtensionRegistryService

      const providerOr = Effect.fn("KnowledgeService.providerOr")(function*(providerId?: string) {
        if (providerId?.trim()) return providerId.trim()
        const selected = yield* registry.selectProvider("knowledge.retrieval").pipe(Effect.option)
        return selected._tag === "Some" ? selected.value : "mvryks.knowledge-rag.local-hybrid"
      })

      const indexDocument = Effect.fn("KnowledgeService.indexDocument")(function*(input: {
        readonly actor: ActorContext
        readonly matterId?: string
        readonly documentId: string
        readonly providerId?: string
      }) {
        const history = yield* documents.getDocumentHistory(input.actor, input.documentId)
        const document = history.document
        const requestedMatterId = input.matterId?.trim() || null
        if (requestedMatterId !== null) {
          if (document.scopeKind !== "matter" || document.matterId !== requestedMatterId) {
            return yield* new ValidationFailed({
              field: "matterId",
              reason: `Document "${input.documentId}" is not in Matter "${requestedMatterId}"`
            })
          }
        }
        const latest = history.versions[0]
        const sha256 = latest?.sha256
        if (!sha256) {
          return yield* new ValidationFailed({
            field: "documentId",
            reason: `Document "${input.documentId}" has no recorded version`
          })
        }
        const extracted = yield* documents.extractDocumentText(input.actor, document.id)
        const text = extracted.text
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
                  id, scope_kind, matter_id, scope_owner_id, legal_source_id, document_id, version_sha256,
                  title, provider_id, chunk_count, indexed_at
                ) VALUES (
                  ${knowledgeDocumentId}, ${document.scopeKind}, ${document.matterId}, ${document.scopeOwnerId},
                  ${document.legalSourceId}, ${document.id}, ${sha256}, ${document.title},
                  ${providerId}, ${chunks.length}, ${now}
                )
              `
              for (const [index, chunk] of chunks.entries()) {
                yield* sql`
                  INSERT INTO knowledge_chunks (id, knowledge_document_id, chunk_no, content, token_count, metadata_json)
                  VALUES (${makeId("kchk")}, ${knowledgeDocumentId}, ${index}, ${chunk}, ${tokenize(chunk).length},
                          ${JSON.stringify({ sourceSha256: sha256, relativePath: document.relativePath })})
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
        const docs = yield* sql<KnowledgeScopeRow>`
          SELECT scope_kind, matter_id, scope_owner_id, legal_source_id
          FROM knowledge_documents WHERE document_id = ${input.documentId} LIMIT 1
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.removeDocument.lookup")))
        const row = docs[0]
        if (!row) return { removed: false }
        yield* requireContentScopeAccess(
          sql,
          input.actor,
          scopeFromKnowledgeRow(row),
          "read",
          "knowledge.removeDocument"
        )
        yield* sql`DELETE FROM knowledge_chunks WHERE knowledge_document_id IN (
          SELECT id FROM knowledge_documents WHERE document_id = ${input.documentId}
        )`.pipe(Effect.mapError(toStorageError("KnowledgeService.removeDocument.chunks")))
        yield* sql`DELETE FROM knowledge_documents WHERE document_id = ${input.documentId}`.pipe(
          Effect.mapError(toStorageError("KnowledgeService.removeDocument.documents"))
        )
        return { removed: true }
      })

      const query = Effect.fn("KnowledgeService.query")(function*(input: {
        readonly actor: ActorContext
        readonly scopeKind?: DocumentScopeKind
        readonly matterId?: string
        readonly legalSourceId?: string
        readonly query: string
        readonly limit?: number
        readonly providerId?: string
      }) {
        const scope = yield* normalizeDocumentScope(input.actor, {
          ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
          ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
          ...(input.legalSourceId !== undefined ? { legalSourceId: input.legalSourceId } : {})
        })
        yield* requireContentScopeAccess(sql, input.actor, scope, "read", "knowledge.query")
        const queryTokens = tokenize(input.query)
        if (queryTokens.length === 0) {
          return []
        }
        const scopeMatterId = scope.kind === "matter" ? scope.matterId : null
        const scopeOwnerId = scope.kind === "personal" ? scope.ownerId : null
        const scopeLegalSourceId = scope.kind === "legal_source" ? scope.legalSourceId : null
        const rows = yield* sql<
          ChunkRow & {
            readonly title: string
            readonly document_id: string
            readonly version_sha256: string
            readonly scope_kind: DocumentScopeKind
            readonly matter_id: string | null
            readonly scope_owner_id: string | null
            readonly legal_source_id: string | null
          }
        >`
          SELECT c.id, c.knowledge_document_id, c.chunk_no, c.content, c.token_count, c.metadata_json,
                 d.title, d.document_id, d.version_sha256, d.scope_kind, d.matter_id, d.scope_owner_id, d.legal_source_id
          FROM knowledge_chunks c
          JOIN knowledge_documents d ON d.id = c.knowledge_document_id
          WHERE d.scope_kind = ${scope.kind}
            AND (${scopeMatterId} IS NULL OR d.matter_id = ${scopeMatterId})
            AND (${scopeOwnerId} IS NULL OR d.scope_owner_id = ${scopeOwnerId})
            AND (${scopeLegalSourceId} IS NULL OR d.legal_source_id = ${scopeLegalSourceId})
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
              scopeKind: row.scope_kind,
              matterId: row.matter_id,
              scopeOwnerId: row.scope_owner_id,
              legalSourceId: row.legal_source_id,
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
        readonly scopeKind?: DocumentScopeKind
        readonly matterId?: string
        readonly legalSourceId?: string
      }) {
        const hasScope =
          input.scopeKind !== undefined || input.matterId !== undefined || input.legalSourceId !== undefined
        let scopeKind: DocumentScopeKind | null = null
        let scopeMatterId: string | null = null
        let scopeOwnerId: string | null = null
        let scopeLegalSourceId: string | null = null
        if (hasScope) {
          const scope = yield* normalizeDocumentScope(input.actor, {
            ...(input.scopeKind !== undefined ? { scopeKind: input.scopeKind } : {}),
            ...(input.matterId !== undefined ? { matterId: input.matterId } : {}),
            ...(input.legalSourceId !== undefined ? { legalSourceId: input.legalSourceId } : {})
          })
          yield* requireContentScopeAccess(sql, input.actor, scope, "read", "knowledge.status")
          scopeKind = scope.kind
          scopeMatterId = scope.kind === "matter" ? scope.matterId : null
          scopeOwnerId = scope.kind === "personal" ? scope.ownerId : null
          scopeLegalSourceId = scope.kind === "legal_source" ? scope.legalSourceId : null
        }
        const visibilityUserId = hasScope ? null : input.actor.role === "owner" ? null : input.actor.userId
        const docs = yield* sql<{ readonly count: number }>`
          SELECT COUNT(*) AS count FROM knowledge_documents d
          WHERE (${scopeKind} IS NULL OR d.scope_kind = ${scopeKind})
            AND (${scopeMatterId} IS NULL OR d.matter_id = ${scopeMatterId})
            AND (${scopeOwnerId} IS NULL OR d.scope_owner_id = ${scopeOwnerId})
            AND (${scopeLegalSourceId} IS NULL OR d.legal_source_id = ${scopeLegalSourceId})
            AND (${visibilityUserId} IS NULL
                 OR d.scope_kind IN ('firm', 'legal_source')
                 OR (d.scope_kind = 'matter' AND d.matter_id IN (
                   SELECT matter_id FROM matter_assignments WHERE user_id = ${visibilityUserId}
                 )))
        `.pipe(Effect.mapError(toStorageError("KnowledgeService.status.documents")))
        const chunks = yield* sql<{ readonly count: number }>`
          SELECT COUNT(*) AS count FROM knowledge_chunks c
          JOIN knowledge_documents d ON d.id = c.knowledge_document_id
          WHERE (${scopeKind} IS NULL OR d.scope_kind = ${scopeKind})
            AND (${scopeMatterId} IS NULL OR d.matter_id = ${scopeMatterId})
            AND (${scopeOwnerId} IS NULL OR d.scope_owner_id = ${scopeOwnerId})
            AND (${scopeLegalSourceId} IS NULL OR d.legal_source_id = ${scopeLegalSourceId})
            AND (${visibilityUserId} IS NULL
                 OR d.scope_kind IN ('firm', 'legal_source')
                 OR (d.scope_kind = 'matter' AND d.matter_id IN (
                   SELECT matter_id FROM matter_assignments WHERE user_id = ${visibilityUserId}
                 )))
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
