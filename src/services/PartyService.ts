import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as SqlClient from "effect/sql/SqlClient"
import { toStorageError } from "../domain/storageErrors.ts"
import { NotFound, StorageError, Unauthorized, ValidationFailed } from "../domain/errors.ts"
import { makeId } from "../domain/ids.ts"
import type { ActorContext, ContactKind } from "../domain/models.ts"
import { AuditService } from "./AuditService.ts"
import { requireMatterAccess } from "./Authorization.ts"

export interface PartyRecord {
  readonly id: string
  readonly contactId: string
  readonly name: string
  readonly kind: ContactKind
  readonly role: string
  readonly matterId: string | null
  readonly notes: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CreatePartyInput {
  readonly name: string
  readonly kind?: ContactKind
  readonly role: string
  readonly matterId?: string
  readonly email?: string
  readonly phone?: string
  readonly notes?: string
}

interface PartyRow {
  readonly id: string
  readonly contact_id: string
  readonly name: string
  readonly kind: ContactKind
  readonly role: string
  readonly matter_id: string | null
  readonly notes: string | null
  readonly created_at: string
  readonly updated_at: string
}

const mapParty = (row: PartyRow): PartyRecord => ({
  id: row.id,
  contactId: row.contact_id,
  name: row.name,
  kind: row.kind,
  role: row.role,
  matterId: row.matter_id,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

export class PartyService extends Context.Service<
  PartyService,
  {
    readonly create: (
      actor: ActorContext,
      input: CreatePartyInput
    ) => Effect.Effect<PartyRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
    readonly list: (
      actor: ActorContext,
      input?: { readonly matterId?: string }
    ) => Effect.Effect<ReadonlyArray<PartyRecord>, NotFound | Unauthorized | StorageError>
    readonly get: (actor: ActorContext, partyId: string) => Effect.Effect<PartyRecord, NotFound | Unauthorized | StorageError>
    readonly linkToMatter: (
      actor: ActorContext,
      input: { readonly partyId: string; readonly matterId: string; readonly role?: string }
    ) => Effect.Effect<PartyRecord, NotFound | Unauthorized | ValidationFailed | StorageError>
  }
>()("mvryks/PartyService") {
  static readonly layer: Layer.Layer<
    PartyService,
    never,
    SqlClient.SqlClient | AuditService
  > = Layer.effect(
    PartyService,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const audit = yield* AuditService

      const loadParty = (partyId: string) =>
        Effect.gen(function*() {
          const rows = yield* sql<PartyRow>`
            SELECT p.id, p.contact_id, c.name, c.kind, p.role, p.matter_id, p.notes, p.created_at, p.updated_at
            FROM parties p
            JOIN contacts c ON c.id = p.contact_id
            WHERE p.id = ${partyId}
            LIMIT 1
          `.pipe(Effect.mapError(toStorageError("PartyService.loadParty")))
          const row = rows[0]
          if (!row) return yield* new NotFound({ entity: "Party", id: partyId })
          return mapParty(row)
        })

      const resolvePartyContact = (input: CreatePartyInput) =>
        Effect.gen(function*() {
          const name = input.name.trim()
          if (!name) return yield* new ValidationFailed({ field: "name", reason: "Party name is required" })
          const kind = input.kind ?? "person"
          const email = input.email?.trim().toLowerCase() || null
          const phone = input.phone?.trim() || null
          const notes = input.notes?.trim() || null
          const existing = yield* sql<{ readonly id: string }>`
            SELECT id FROM contacts
            WHERE (${email} IS NOT NULL AND LOWER(email) = ${email})
               OR (${phone} IS NOT NULL AND phone = ${phone})
            ORDER BY created_at ASC LIMIT 1
          `.pipe(Effect.mapError(toStorageError("PartyService.resolveContact")))
          if (existing[0]) {
            return { contactId: existing[0].id }
          }
          const contactId = makeId("cnt")
          const now = new Date().toISOString()
          yield* sql`
            INSERT INTO contacts (id, kind, name, email, phone, notes, created_at, updated_at)
            VALUES (${contactId}, ${kind}, ${name}, ${email}, ${phone}, ${notes}, ${now}, ${now})
          `.pipe(Effect.mapError(toStorageError("PartyService.insertContact")))
          return { contactId }
        })

      const create = Effect.fn("PartyService.create")(function*(actor: ActorContext, input: CreatePartyInput) {
        const role = input.role.trim()
        if (!role) {
          return yield* new ValidationFailed({ field: "role", reason: "Party role is required" })
        }
        const matterId = input.matterId?.trim() || null
        if (matterId) {
          yield* requireMatterAccess(sql, actor, matterId, "party.create")
        }
        const resolved = yield* resolvePartyContact(input)
        const id = makeId("pty")
        const now = new Date().toISOString()
        const notes = input.notes?.trim() || null

        yield* sql
          .withTransaction(
            Effect.gen(function*() {
              yield* sql`
                INSERT INTO parties (id, contact_id, matter_id, role, notes, created_at, updated_at)
                VALUES (${id}, ${resolved.contactId}, ${matterId}, ${role}, ${notes}, ${now}, ${now})
              `
              yield* audit.append({
                actorUserId: actor.userId,
                performerKind: actor.performerKind,
                matterId,
                action: "party.created",
                subjectKind: "Party",
                subjectId: id,
                detail: { contactId: resolved.contactId, role }
              })
            })
          )
          .pipe(
            Effect.mapError((err) =>
              err instanceof StorageError ? err : toStorageError("PartyService.create.tx")(err)
            )
          )
        return yield* loadParty(id)
      })

      const list = Effect.fn("PartyService.list")(function*(actor: ActorContext, input?: { readonly matterId?: string }) {
        const matterId = input?.matterId?.trim() || null
        if (matterId) {
          yield* requireMatterAccess(sql, actor, matterId, "party.list")
        }
        const actorFilter = actor.role === "owner" ? null : actor.userId
        const rows = yield* sql<PartyRow>`
          SELECT p.id, p.contact_id, c.name, c.kind, p.role, p.matter_id, p.notes, p.created_at, p.updated_at
          FROM parties p
          JOIN contacts c ON c.id = p.contact_id
          WHERE (${matterId} IS NULL OR p.matter_id = ${matterId})
            AND (${actorFilter} IS NULL OR p.matter_id IS NULL OR p.matter_id IN (
              SELECT matter_id FROM matter_assignments WHERE user_id = ${actorFilter}
            ))
          ORDER BY c.name ASC
        `.pipe(Effect.mapError(toStorageError("PartyService.list")))
        return rows.map(mapParty)
      })

      const get = Effect.fn("PartyService.get")(function*(actor: ActorContext, partyId: string) {
        const party = yield* loadParty(partyId)
        if (party.matterId) {
          yield* requireMatterAccess(sql, actor, party.matterId, "party.get")
        }
        return party
      })

      const linkToMatter = Effect.fn("PartyService.linkToMatter")(function*(actor: ActorContext, input: {
        readonly partyId: string
        readonly matterId: string
        readonly role?: string
      }) {
        const matter = yield* requireMatterAccess(sql, actor, input.matterId, "party.linkToMatter")
        const party = yield* loadParty(input.partyId)
        const role = input.role?.trim() || party.role
        const now = new Date().toISOString()
        yield* sql`
          UPDATE parties SET matter_id = ${matter.id}, role = ${role}, updated_at = ${now}
          WHERE id = ${party.id}
        `.pipe(Effect.mapError(toStorageError("PartyService.linkToMatter")))
        yield* audit.append({
          actorUserId: actor.userId,
          performerKind: actor.performerKind,
          matterId: matter.id,
          action: "party.linked_to_matter",
          subjectKind: "Party",
          subjectId: party.id,
          detail: { role }
        })
        return { ...party, matterId: matter.id, role, updatedAt: now }
      })

      return PartyService.of({ create, list, get, linkToMatter })
    })
  )
}
