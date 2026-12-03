import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../../domain/storageErrors.ts"
import { NotFound, StorageError, ValidationFailed } from "../../domain/errors.ts"
import { makeId } from "../../domain/ids.ts"
import type { ActorContext } from "../../domain/models.ts"
import { AuditService } from "../../services/AuditService.ts"

export interface LegalAuthorityRecord {
  readonly id: string
  readonly citation: string
  readonly title: string
  readonly court: string | null
  readonly decidedAt: string | null
  readonly hierarchyRank: number
  readonly authorityKind: string
  readonly binding: boolean
  readonly treatment: string | null
  readonly sourceRef: string | null
  readonly extensionId: string | null
  readonly createdAt: string
}

export interface RecordAuthorityInput {
  readonly citation: string
  readonly title: string
  readonly court?: string
  readonly decidedAt?: string
  readonly hierarchyRank?: number
  readonly authorityKind?: string
  readonly binding?: boolean
  readonly treatment?: string
  readonly sourceRef?: string
  readonly extensionId?: string
}

interface AuthorityRow {
  readonly id: string
  readonly citation: string
  readonly title: string
  readonly court: string | null
  readonly decided_at: string | null
  readonly hierarchy_rank: number
  readonly authority_kind: string
  readonly binding: number
  readonly treatment: string | null
  readonly source_ref: string | null
  readonly extension_id: string | null
  readonly created_at: string
}

const mapAuthority = (row: AuthorityRow): LegalAuthorityRecord => ({
  id: row.id,
  citation: row.citation,
  title: row.title,
  court: row.court,
  decidedAt: row.decided_at,
  hierarchyRank: row.hierarchy_rank,
  authorityKind: row.authority_kind,
  binding: row.binding === 1,
  treatment: row.treatment,
  sourceRef: row.source_ref,
  extensionId: row.extension_id,
  createdAt: row.created_at
})

const normalizeCitation = (citation: string): string =>
  citation.toLowerCase().replace(/\s+/g, " ").replace(/[.,;]+$/g, "").trim()

export class LegalAuthorityService extends Context.Service<
  LegalAuthorityService,
  {
    readonly record: (
      actor: ActorContext,
      input: RecordAuthorityInput
    ) => Effect.Effect<LegalAuthorityRecord, ValidationFailed | StorageError>
    readonly list: Effect.Effect<ReadonlyArray<LegalAuthorityRecord>, StorageError>
    readonly resolveCitation: (
      actor: ActorContext,
      citation: string
    ) => Effect.Effect<LegalAuthorityRecord, NotFound | ValidationFailed | StorageError>
    readonly compare: (
      actor: ActorContext,
      input: { readonly leftId: string; readonly rightId: string }
    ) => Effect.Effect<
      { readonly outranks: "left" | "right" | "equal"; readonly reason: string },
      NotFound | StorageError
    >
  }
>()("mvryks/LegalAuthorityService") {
  static readonly layer: Layer.Layer<LegalAuthorityService, never, SqlClient.SqlClient | AuditService> = Layer.effect(
    LegalAuthorityService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const record = Effect.fn("LegalAuthorityService.record")(function*(
        actor: ActorContext,
        input: RecordAuthorityInput
      ) {
        const citation = normalizeCitation(input.citation)
        const title = input.title.trim()
        if (!citation) {
          return yield* new ValidationFailed({ field: "citation", reason: "Citation is required" })
        }
        if (!title) {
          return yield* new ValidationFailed({ field: "title", reason: "Title is required" })
        }
        const id = makeId("laut")
        const now = new Date().toISOString()
        const binding = input.binding ?? true
        const hierarchyRank = input.hierarchyRank ?? 0
        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO legal_authorities (
                  id, citation, title, court, decided_at, hierarchy_rank, authority_kind, binding,
                  treatment, source_ref, extension_id, created_at
                ) VALUES (
                  ${id}, ${citation}, ${title}, ${input.court?.trim() || null}, ${input.decidedAt ?? null},
                  ${hierarchyRank}, ${input.authorityKind?.trim() || "statute"}, ${binding ? 1 : 0},
                  ${input.treatment?.trim() || null}, ${input.sourceRef?.trim() || null},
                  ${input.extensionId?.trim() || null}, ${now}
                )
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                action: "authority.recorded",
                subjectKind: "LegalAuthority",
                subjectId: id,
                detail: { citation, title, binding, hierarchyRank }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("LegalAuthorityService.record.tx")(err)
            )
          )
        return {
          id,
          citation,
          title,
          court: input.court?.trim() || null,
          decidedAt: input.decidedAt ?? null,
          hierarchyRank,
          authorityKind: input.authorityKind?.trim() || "statute",
          binding,
          treatment: input.treatment?.trim() || null,
          sourceRef: input.sourceRef?.trim() || null,
          extensionId: input.extensionId?.trim() || null,
          createdAt: now
        } satisfies LegalAuthorityRecord
      })

      const list = Effect.gen(function*() {
        const rows = yield* sql<AuthorityRow>`
          SELECT id, citation, title, court, decided_at, hierarchy_rank, authority_kind, binding,
                 treatment, source_ref, extension_id, created_at
          FROM legal_authorities
          ORDER BY created_at DESC
        `.pipe(Effect.mapError(toStorageError("LegalAuthorityService.list")))
        return rows.map(mapAuthority)
      }).pipe(Effect.withSpan("LegalAuthorityService.list"))

      const resolveCitation = Effect.fn("LegalAuthorityService.resolveCitation")(function*(
        _actor: ActorContext,
        citation: string
      ) {
        const normalized = normalizeCitation(citation)
        if (!normalized) {
          return yield* new ValidationFailed({ field: "citation", reason: "Citation is required" })
        }
        const rows = yield* sql<AuthorityRow>`
          SELECT id, citation, title, court, decided_at, hierarchy_rank, authority_kind, binding,
                 treatment, source_ref, extension_id, created_at
          FROM legal_authorities
          WHERE citation = ${normalized}
          ORDER BY decided_at DESC
          LIMIT 1
        `.pipe(Effect.mapError(toStorageError("LegalAuthorityService.resolveCitation")))
        const row = rows[0]
        if (!row) {
          return yield* new NotFound({ entity: "LegalAuthority", id: citation })
        }
        return mapAuthority(row)
      })

      const compare = Effect.fn("LegalAuthorityService.compare")(function*(
        _actor: ActorContext,
        input: { readonly leftId: string; readonly rightId: string }
      ) {
        const rows = yield* sql<AuthorityRow>`
          SELECT id, citation, title, court, decided_at, hierarchy_rank, authority_kind, binding,
                 treatment, source_ref, extension_id, created_at
          FROM legal_authorities
          WHERE id IN (${input.leftId}, ${input.rightId})
        `.pipe(Effect.mapError(toStorageError("LegalAuthorityService.compare")))
        const left = rows.find((row) => row.id === input.leftId)
        const right = rows.find((row) => row.id === input.rightId)
        if (!left) return yield* new NotFound({ entity: "LegalAuthority", id: input.leftId })
        if (!right) return yield* new NotFound({ entity: "LegalAuthority", id: input.rightId })

        if (left.binding !== right.binding) {
          return left.binding === 1
            ? { outranks: "left" as const, reason: "binding authority outranks non-binding material" }
            : { outranks: "right" as const, reason: "binding authority outranks non-binding material" }
        }
        if ((left.decided_at ?? "") !== (right.decided_at ?? "")) {
          return (left.decided_at ?? "") > (right.decided_at ?? "")
            ? { outranks: "left" as const, reason: "newer authority outranks older authority" }
            : { outranks: "right" as const, reason: "newer authority outranks older authority" }
        }
        if (left.hierarchy_rank !== right.hierarchy_rank) {
          return left.hierarchy_rank > right.hierarchy_rank
            ? { outranks: "left" as const, reason: "higher court hierarchy rank" }
            : { outranks: "right" as const, reason: "higher court hierarchy rank" }
        }
        return { outranks: "equal" as const, reason: "authorities are equivalent" }
      })

      return LegalAuthorityService.of({ record, list, resolveCitation, compare })
    })
  )
}

export const normalizeAuthorityCitation = normalizeCitation
